import { ensureArchetypes } from './archetypes';
import { computeCapacity, computeModifiers } from './capacity';
import { familyMember, selectFamily, type Archetype, type LotFamily } from './catalog';
import { MAT_GROUPS, MeshBuilder, type GroupArrays, type MatGroup } from './geom/MeshBuilder';
import type { Ctx } from './grammar/context';
import { lotGround } from './grammar/site';
import { LruCache } from './lru';
import { resolveParams, specInfo } from './resolve';
import { Rng } from './rng';
import { makePalette, STYLES } from './styles';
import type { Anchor, BuildingMeta, BuildingParams, Lod, ResolvedParams } from './types';

/**
 * Versão do gerador gravada em `meta.generatorVersion`. Suba-a sempre que a saída para os
 * mesmos parâmetros mudar (o snapshot de `test/snapshot.test.ts` foi regenerado), para o jogo
 * poder invalidar caches persistidos.
 */
export const GENERATOR_VERSION = '0.4.0';

export interface BuildingData {
  params: ResolvedParams;
  arrays: Record<MatGroup, GroupArrays>;
  meta: BuildingMeta;
}

/** Os três LODs de um lote, montados a partir de um único plano. */
export interface BuildingLods {
  /** Parâmetros resolvidos (LOD0). */
  params: ResolvedParams;
  /** Meta canônica (a do LOD0). Arquétipo, andares, área e capacidade são iguais nos 3 LODs. */
  meta: BuildingMeta;
  /** Dados por LOD: `lods[0]` completo, `lods[1]` simplificado, `lods[2]` volumes. */
  lods: [BuildingData, BuildingData, BuildingData];
}

type Grow = Ctx['grow'];

/**
 * Plano de um nível visual: o membro da família exibido, o piso de crescimento que ele recebeu
 * e as medidas canônicas (LOD0, sem terreno) que servem de piso ao nível seguinte.
 */
interface LevelPlan {
  archetype: Archetype;
  grow: Grow;
  height: number;
  floorArea: number;
}

/** Memória de um lote: a família sorteada (independe do nível) e o plano de cada nível visual. */
interface LotMemo {
  family: LotFamily;
  plans: (LevelPlan | undefined)[];
}

/**
 * Memória dos planos por **lote** (identidade sem nível, `lod` e `ground`), em LRU. Os planos
 * de todos os níveis do lote ficam juntos: subir de nível reaproveita os anteriores, e os três
 * LODs compartilham a entrada. O nível estatístico e o histórico não entram na chave: a
 * geometria só depende do nível visual.
 */
const lotMemo = new LruCache<string, LotMemo>(1024);

/** Ajusta o tamanho da memória de planos (em lotes). */
export function setPlanCacheLimit(n: number): void {
  lotMemo.resize(n);
}

/** Esquece todos os planos (testes de desempenho e de determinismo). */
export function clearPlanCache(): void {
  lotMemo.clear();
}

/** Estado da memória de planos (para testes e diagnóstico). */
export function planCacheInfo(): { size: number; max: number; keys: string[] } {
  return { size: lotMemo.size, max: lotMemo.max, keys: lotMemo.keys() };
}

/** Parâmetros no LOD canônico em que toda decisão de evolução é tomada. */
const canonical = (params: BuildingParams, level?: number): BuildingParams => ({
  ...params, level: level ?? params.level, lod: 0, ground: false,
});

/** Identidade do lote para a memória de planos: tudo o que muda a geometria, menos nível e LOD. */
export function lotKey(p: ResolvedParams): string {
  const { historic: _h, ...pol } = p.policies;
  return JSON.stringify([
    p.zone, p.specialization, p.density, p.footprint.w, p.footprint.d, p.style, p.seed,
    p.subtype, pol, p.neighbors, p.cellSize, p.season, p.corner, p.frontage, p.sidewalk, p.skipPeople,
  ]);
}

const lotRng = (p: ResolvedParams) => new Rng(`${p.seed}|${p.zone}|${p.specialization}|${p.density}`);

function memoFor(p: ResolvedParams): LotMemo {
  const key = lotKey(p);
  let m = lotMemo.get(key);
  if (!m) {
    // Família (linha evolutiva) sorteada sem o nível: subir de nível mantém o empreendimento.
    const family = selectFamily(p, lotRng(p).fork(`archetype|${p.subtype}|${p.footprint.w}x${p.footprint.d}`));
    m = { family, plans: [] };
    lotMemo.set(key, m);
  }
  return m;
}

/** Geometria do edifício (sem terreno) num LOD, antes da meta. */
interface Body {
  arrays: Record<MatGroup, GroupArrays>;
  stats: Ctx['stats'];
  eco: boolean;
  wallToWall: boolean;
  anchors: Anchor[];
  /** Medidas sem terreno (calculadas uma vez, sob demanda). */
  measured?: ReturnType<typeof measure>;
}

const measureBody = (b: Body) => (b.measured ??= measure(b.arrays));

/**
 * Plano do nível visual de `params`, decidido sempre no LOD canônico (LOD0, sem terreno), para
 * que arquétipo, andares, área e capacidade não dependam da distância da câmera.
 * Numa família com mais de um membro, o nível L é comparado com o que foi exibido no nível L−1:
 * - mesmo membro: herda o mesmo piso de crescimento (o membro já cresce por construção);
 * - troca para o sucessor: o sucessor recebe como piso a altura e a área do nível anterior;
 *   se ainda assim ficar menor (gabarito, esbeltez, recorte ao lote), o membro anterior
 *   continua crescendo neste nível. Assim altura e área nunca diminuem.
 *
 * Devolve também o corpo canônico (LOD0) quando acabou de montá-lo, para não refazê-lo.
 */
function planFor(params: BuildingParams): { plan: LevelPlan; memo: LotMemo; body?: Body } {
  const q = canonical(params);
  const p = resolveParams(q);
  const memo = memoFor(p);
  return { ...planIn(memo, q, p), memo };
}

function planIn(memo: LotMemo, q: BuildingParams, p: ResolvedParams): { plan: LevelPlan; body?: Body } {
  const L = p.visualLevel;
  const hit = memo.plans[L];
  if (hit) return { plan: hit };
  const { family } = memo;
  const cand = familyMember(family, L);
  let archetype = cand;
  let grow: Grow;
  let body: Body;
  if (L <= 1 || family.chain.length <= 1) {
    body = makeBody(p, cand, undefined);
  } else {
    const q1 = { ...q, level: L - 1 };
    const prev = planIn(memo, q1, resolveParams(q1)).plan;
    if (prev.archetype === cand) {
      grow = prev.grow;
      body = makeBody(p, cand, grow);
    } else {
      grow = { minHeight: prev.height, minArea: prev.floorArea };
      body = makeBody(p, cand, grow);
      const m = measureBody(body);
      if (m.height < prev.height - 1e-6 || Math.round(body.stats.floorArea) < prev.floorArea - 1e-6) {
        // o sucessor não coube maior: o membro anterior segue crescendo neste nível
        archetype = prev.archetype;
        grow = prev.grow;
        body = makeBody(p, archetype, grow);
      }
    }
  }
  const plan: LevelPlan = { archetype, grow, height: measureBody(body).height, floorArea: Math.round(body.stats.floorArea) };
  memo.plans[L] = plan;
  return { plan, body };
}

/**
 * Gera os dados geométricos (arrays de posição/cor por material) e os metadados.
 * Não cria objetos de cena: pode rodar em Web Worker ou Node.
 */
export function buildBuildingData(params: BuildingParams): BuildingData {
  ensureArchetypes();
  const p = resolveParams(params);
  const { plan, memo, body } = planFor(params);
  // Mesmo plano (membro + piso de crescimento) montado no LOD pedido; o terreno entra à parte.
  const b = body && p.lod === 0 ? body : makeBody(p, plan.archetype, plan.grow);
  return finish(p, memo.family, plan.archetype, b);
}

/**
 * Os três LODs de um lote com um único resolve e um único plano (seleção de família e
 * evolução de nível). Equivale a `buildBuildingData` com `lod` 0, 1 e 2, mas sem repetir
 * o planejamento: o corpo canônico do plano é reaproveitado como LOD0.
 */
export function buildLods(params: BuildingParams): BuildingLods {
  ensureArchetypes();
  const p0 = resolveParams({ ...params, lod: 0 });
  const { plan, memo, body } = planFor(params);
  const at = (lod: Lod): ResolvedParams => (lod === 0 ? p0 : { ...p0, lod });
  const lods = ([0, 1, 2] as const).map((lod) => {
    const p = at(lod);
    const b = body && lod === 0 ? body : makeBody(p, plan.archetype, plan.grow);
    return finish(p, memo.family, plan.archetype, b);
  }) as BuildingLods['lods'];
  return { params: p0, meta: lods[0].meta, lods };
}

function makeCtx(p: ResolvedParams, b: MeshBuilder, grow: Grow): Ctx {
  const style = STYLES[p.style];
  const root = lotRng(p);
  return {
    b, p, rng: root.fork('geometry'), style,
    pal: makePalette(style, root.fork('palette'), p.visualLevel),
    W: p.W, D: p.D, L: p.visualLevel, lod: p.lod,
    eco: p.specialization === 'selfSufficient',
    wallToWall: !!specInfo(p.zone, p.specialization).wallToWall,
    sidewalk: p.sidewalk,
    litChance: p.zone === 'residential' ? 0.4 : p.zone === 'office' ? 0.55 : 0.35,
    stats: { floors: 0, floorArea: 0, tags: [] },
    grow,
    season: p.season,
    corner: p.corner,
    frontage: p.frontage,
    occupied: [],
  };
}

/** Monta o arquétipo no LOD de `p`, sem o terreno do lote (que não consome RNG e vem antes). */
function makeBody(p: ResolvedParams, archetype: Archetype, grow: Grow): Body {
  const b = new MeshBuilder(p.lod);
  b.skipPeople = p.skipPeople;
  const ctx = makeCtx(p.ground ? { ...p, ground: false } : p, b, grow);
  lotGround(ctx, archetype.ground); // só registra os limites do lote no builder
  archetype.build(ctx);
  return { arrays: b.toArrays(), stats: ctx.stats, eco: ctx.eco, wallToWall: ctx.wallToWall, anchors: b.anchors() };
}

/** Terreno do lote (chão e calçada) no LOD de `p`. */
function groundArrays(p: ResolvedParams, archetype: Archetype): Record<MatGroup, GroupArrays> {
  const b = new MeshBuilder(p.lod);
  lotGround(makeCtx(p, b, undefined), archetype.ground);
  return b.toArrays();
}

/** Concatena o terreno (primeiro) e o corpo, como se tivessem sido emitidos pelo mesmo builder. */
function mergeArrays(first: Record<MatGroup, GroupArrays>, second: Record<MatGroup, GroupArrays>): Record<MatGroup, GroupArrays> {
  const out = {} as Record<MatGroup, GroupArrays>;
  for (const g of MAT_GROUPS) {
    const a = first[g], b = second[g];
    if (a.position.length === 0) {
      out[g] = b;
      continue;
    }
    const cat = (x: Float32Array, y: Float32Array) => {
      const r = new Float32Array(x.length + y.length);
      r.set(x);
      r.set(y, x.length);
      return r;
    };
    const o: GroupArrays = { ...b, position: cat(a.position, b.position), color: cat(a.color, b.color) };
    if (a.lit || b.lit) o.lit = cat(a.lit ?? new Float32Array(a.position.length / 3), b.lit ?? new Float32Array(b.position.length / 3));
    const shift = a.position.length;
    const fx = [...(a.fx ?? []), ...(b.fx ?? []).map((v) => v + shift)];
    if (fx.length) o.fx = fx;
    else delete o.fx;
    out[g] = o;
  }
  return out;
}

/** Caixa envolvente e altura (sem os efeitos, como a fumaça, que variam com o LOD e as políticas). */
function measure(arrays: Record<MatGroup, GroupArrays>): { min: [number, number, number]; max: [number, number, number]; height: number } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let height = 0;
  for (const g of MAT_GROUPS) {
    const a = arrays[g].position;
    const fx = arrays[g].fx ?? [];
    let f = 0;
    for (let i = 0; i < a.length; i += 3) {
      while (f < fx.length && i >= fx[f + 1]) f += 2;
      const inFx = f < fx.length && i >= fx[f];
      for (let k = 0; k < 3; k++) {
        const v = a[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
      if (!inFx && a[i + 1] > height) height = a[i + 1];
    }
  }
  return { min, max, height };
}

/** Medidas do terreno + corpo a partir das do corpo: só percorre os vértices do terreno. */
function measureWith(mb: ReturnType<typeof measure>, all: Record<MatGroup, GroupArrays>, bodyArrays: Record<MatGroup, GroupArrays>): ReturnType<typeof measure> {
  const ground = {} as Record<MatGroup, GroupArrays>;
  for (const g of MAT_GROUPS) {
    const n = all[g].position.length - bodyArrays[g].position.length;
    ground[g] = { position: all[g].position.subarray(0, n), color: all[g].color.subarray(0, n) };
  }
  const mg = measure(ground);
  return {
    min: [0, 1, 2].map((k) => Math.min(mg.min[k], mb.min[k])) as [number, number, number],
    max: [0, 1, 2].map((k) => Math.max(mg.max[k], mb.max[k])) as [number, number, number],
    height: Math.max(mg.height, mb.height),
  };
}

function finish(p: ResolvedParams, family: LotFamily, archetype: Archetype, body: Body): BuildingData {
  const arrays = p.ground ? mergeArrays(groundArrays(p, archetype), body.arrays) : body.arrays;
  const { min, max, height } = p.ground ? measureWith(measureBody(body), arrays, body.arrays) : measureBody(body);
  let triangleCount = 0;
  for (const g of MAT_GROUPS) triangleCount += arrays[g].position.length / 9;
  const floors = Math.max(1, body.stats.floors);
  const tags = [...body.stats.tags, p.zone, p.specialization, p.density];
  if (body.eco) tags.push('eco');
  if (body.wallToWall) tags.push('conjugado');
  if (p.policies.historic) tags.push('historico');
  if (p.subtype) tags.push(p.subtype);

  const meta: BuildingMeta = {
    archetype: archetype.id,
    archetypeName: archetype.name,
    family: family.family,
    zone: p.zone,
    specialization: p.specialization,
    density: p.density,
    statLevel: p.level,
    visualLevel: p.visualLevel,
    subtype: p.subtype,
    floors,
    floorArea: Math.round(body.stats.floorArea),
    height,
    lot: { w: p.footprint.w, d: p.footprint.d, widthM: p.W, depthM: p.D },
    boundingBox: { min, max },
    triangleCount,
    capacity: computeCapacity(p, body.stats.floorArea, p.W * p.D),
    modifiers: computeModifiers(p),
    tags,
    anchors: body.anchors.map((a) => ({ ...a })),
    generatorVersion: GENERATOR_VERSION,
  };
  return { params: p, arrays, meta };
}
