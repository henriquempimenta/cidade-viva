import type { MatGroup } from '../geom/MeshBuilder';
import { box, brise, cylinder, decoCrown, fireEscape, giantNumber, ico, onFace, pilotis, type FaceSide } from '../geom/primitives';
import type { Rng } from '../rng';
import type { RoofKind, WindowKind } from '../styles';
import { shade } from '../styles';
import { buildable, growFloors, type Ctx, type Rect } from './context';
import { buildVolume, faceRoom } from './facade';
import { beacon } from './life';
import { roof } from './roofs';
import { slenderFloors } from './slender';

/* Gramática de torres: escolha de janelas/telhado de alta densidade e torre com pódio
 * (residencial, comercial, hotéis e escritórios), mais os "acessórios" de torre reutilizáveis:
 * identidade de estilo (`Style.tower`), roupa e plantas nas varandas, caixa d'água e
 * balizamento. Ver `docs/estilos.md`. */

export function highRoof(ctx: Ctx, r: Rng): RoofKind {
  if (ctx.eco) return 'flat';
  return r.weighted(ctx.style.highRoofs);
}

export function highWindows(ctx: Ctx, r: Rng, allowCurtain: boolean): WindowKind {
  const w = ctx.style.highWindows;
  if (ctx.eco) return r.chance(0.5) ? 'ribbon' : 'punched';
  if (w === 'curtain' && !allowCurtain) return 'ribbon';
  return w;
}

/* ------------------------------------------------------------------ acessórios de torre */

/** Corpo de uma torre/bloco já construído com `buildVolume` (espaço do lote, sem transformação). */
export interface TowerBody {
  cx: number;
  cz: number;
  w: number;
  d: number;
  /** Cota da base do volume. */
  y0: number;
  floors: number;
  fh: number;
  /** O mesmo modo de varanda passado ao `buildVolume`. */
  balconies: 'none' | 'single' | 'continuous';
}

/** Altura (m) a partir da qual o topo recebe balizamento (luz de obstáculo). */
export const BEACON_MIN_HEIGHT = 36;

/** Roupas coloridas penduradas nas varandas (quads). */
const LAUNDRY = [0xc0392b, 0x2e6da4, 0xf2c14e, 0xe8e4da, 0x3f7a4f, 0xe88fb4, 0x7a3f6e, 0xe07b39];

/**
 * Percorre as varandas que `buildVolume` desenhou (mesma regra de `facade.ts`: frente e fundos,
 * do 1º andar ao último, só onde cabe no lote) e chama `fn` no sistema de `onFace`
 * (X ao longo da face, Z = 0 na parede, para fora), com o trecho [u0, u1] e a profundidade.
 */
function eachBalcony(ctx: Ctx, t: TowerBody, fn: (face: FaceSide, f: number, y: number, u0: number, u1: number, depth: number) => void): void {
  const { b } = ctx;
  if (t.balconies === 'none' || t.floors < 2) return;
  const room = faceRoom(ctx, t.cx, t.cz, t.w, t.d);
  for (const face of ['front', 'back'] as const) {
    const depth = Math.min(1.1, room[face] - 0.05);
    if (depth < 0.6) continue;
    const span = t.w;
    onFace(b, t, face, t.y0, () => {
      for (let f = 1; f < t.floors; f++) {
        const y = f * t.fh;
        if (t.balconies === 'continuous' || b.lod === 1) fn(face, f, y, -span * 0.47, span * 0.47, depth);
        else {
          const n = Math.max(1, Math.round((span - 0.6) / ctx.style.bay));
          const pitch = (span - 0.4) / n;
          for (let i = 0; i < n; i++) {
            if ((i + f) % 2 === 1) continue;
            const u = -span / 2 + 0.2 + (i + 0.5) * pitch;
            fn(face, f, y, u - pitch * 0.4, u + pitch * 0.4, depth);
          }
        }
      }
    });
  }
}

/**
 * Vida nas varandas (só LOD0): roupas coloridas penduradas no guarda-corpo (`clothes`) e,
 * no "bosque vertical" da torre autossuficiente (`green`), arbustos em vasos sobre as lajes.
 * Canal próprio `fork('balcony-life|tag')`: não desloca outros sorteios.
 * Orçamento: no máximo 60 peças de roupa (2 triângulos cada) e 80 arbustos (~22 cada).
 */
export function dressBalconies(ctx: Ctx, t: TowerBody, o: { clothes?: boolean; green?: boolean; tag?: string }): void {
  const { b, pal } = ctx;
  if (b.lod !== 0 || (!o.clothes && !o.green)) return;
  const r = ctx.rng.fork(`balcony-life|${o.tag ?? ''}`);
  let pieces = 0, bushes = 0;
  // o bosque vertical cobre andares alternados quando a torre é alta (limite de triângulos)
  const greenEvery = Math.max(1, Math.ceil(t.floors / 16));
  eachBalcony(ctx, t, (_face, f, y, u0, u1, depth) => {
    const len = u1 - u0;
    if (o.green && f % greenEvery === 0 && bushes < 80) {
      const n = Math.max(1, Math.min(4, Math.floor(len / 2.4)));
      const rad = Math.min(0.75, depth * 0.62);
      for (let i = 0; i < n && bushes < 80; i++) {
        const x = u0 + (i + 0.5) * (len / n) + r.range(-0.3, 0.3);
        box(b, x, y, depth * 0.45, 1.0, 0.45, 0.55, shade(pal.concrete, -0.12));
        // copa acima do guarda-corpo (1 m): o verde aparece de longe
        const rr = rad * r.range(0.85, 1.1);
        ico(b, x, y + 0.45 + rr * 0.8, depth * 0.45, rr, r.chance(0.5) ? pal.leaf : pal.leafDark, 1.15);
        bushes++;
      }
    }
    if (o.clothes && pieces < 60 && r.chance(len > 4 ? 0.45 : 0.3)) {
      const k = r.int(1, len > 4 ? 3 : 2);
      for (let i = 0; i < k && pieces < 60; i++) {
        const w = r.range(0.35, 0.7), h = r.range(0.4, 0.7);
        const x = r.range(u0 + w / 2, Math.max(u0 + w / 2, u1 - w / 2));
        const z = depth + 0.03, yt = y + 1.0;
        b.quad([x - w / 2, yt - h, z], [x + w / 2, yt - h, z], [x + w / 2, yt, z], [x - w / 2, yt, z], r.pick(LAUNDRY));
        pieces++;
      }
    }
  });
}

/**
 * Identidade de estilo na fachada de uma torre (`Style.tower`): escada de incêndio nas
 * empenas (Internacional, Retrô; só em torres médias, `midRise`), brises verticais nas
 * laterais (Mid-Century) e o apateu coreano (faixa colorida + número gigante em neon na empena
 * direita, que deve ter sido construída cega: ver `numberedFace`). Canais próprios de RNG.
 */
export function styleFacade(ctx: Ctx, t: TowerBody, tag = ''): void {
  const { b, pal } = ctx;
  const st = ctx.style.tower;
  if (!st) return;
  const room = faceRoom(ctx, t.cx, t.cz, t.w, t.d);
  const mid = !st.midRise || (t.floors >= st.midRise[0] && t.floors <= st.midRise[1]);
  const numbered = numberedFace(ctx);
  if (st.fireEscape && mid && t.floors >= 3) {
    const face: FaceSide | null = room.left >= 1.2 && numbered !== 'left' ? 'left' : room.right >= 1.2 && numbered !== 'right' ? 'right' : null;
    if (face) onFace(b, t, face, t.y0, (span) => fireEscape(b, span * 0.15, t.floors, t.fh, { color: pal.dark, width: Math.min(3, span * 0.4) }));
  }
  if (st.brise && t.floors >= 3) {
    for (const face of ['left', 'right'] as const) {
      if (room[face] < 0.75 || face === numbered) continue;
      onFace(b, t, face, t.y0, (span) => brise(b, span * 0.9, t.fh, (t.floors - 1) * t.fh, { dir: st.brise!, color: pal.trim }));
    }
  }
  if (numbered && t.floors >= 4) {
    const rn = ctx.rng.fork(`tower-number|${tag}`);
    const n = 101 + rn.int(0, 8) * 100 + rn.int(0, 8);
    const H = t.floors * t.fh;
    onFace(b, t, numbered, t.y0, (span) => {
      if (st.colorBand) box(b, -span * 0.32, 0, 0.05, span / 5, H, 0.1, pal.accent);
      const h = Math.min(4.5, span * 0.28, H * 0.25);
      giantNumber(b, n, span * 0.12, H - h - 1.5, h, pal.accent2);
    });
  }
}

/** Face cega que recebe o número gigante no estilo coreano (`numbering`), ou `null`. */
export function numberedFace(ctx: Ctx): FaceSide | null {
  return ctx.style.tower?.numbering ? 'right' : null;
}

/**
 * Caixa d'água sobre a laje (`y`): de madeira (Nova York) quando o estilo pede
 * (`Style.tower.waterTank`), azul no Coreano e de concreto nos demais. Retorna o topo.
 */
export function roofTank(ctx: Ctx, x: number, y: number, z: number, s = 1): number {
  const { b, pal, style } = ctx;
  const legs = 1.2 * s, tw = 2.6 * s, th = 1.9 * s;
  const color = style.id === 'korean' ? 0x2e6da4 : shade(pal.concrete, 0.12);
  if (b.lod < 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, x + sx * (tw / 2 - 0.2), y, z + sz * (tw / 2 - 0.2), 0.2, legs, 0.2, pal.steel);
  else box(b, x, y, z, tw * 0.6, legs, tw * 0.6, pal.steel, { top: false });
  box(b, x, y + legs, z, tw, th, tw, color);
  if (b.lod === 0) box(b, x, y + legs + th, z, tw + 0.15, 0.12, tw + 0.15, shade(color, -0.15));
  return y + legs + th + (b.lod === 0 ? 0.12 : 0);
}

/**
 * Balizamento: luzes vermelhas de obstáculo (âncoras `beacon`) em dois cantos opostos do
 * topo e no ponto mais alto, quando a cota passa de `BEACON_MIN_HEIGHT`. `slabY` é a laje
 * do último volume e `top`, o ponto mais alto (coroa, caixa d'água, pináculo).
 */
export function topBeacons(ctx: Ctx, r: Rect, slabY: number, top: number, tag = '', peakOnly = false): void {
  if (top < BEACON_MIN_HEIGHT) return;
  const ph = ctx.rng.fork(`beacon|${tag}`).next();
  const y = slabY + 0.25 + 0.6 + 0.15;
  if (peakOnly) {
    beacon(ctx.b, r.cx, top + 0.15, r.cz, { phase: ph });
    return;
  }
  beacon(ctx.b, r.cx - r.w / 2 + 0.3, y, r.cz + r.d / 2 - 0.3, { phase: ph });
  beacon(ctx.b, r.cx + r.w / 2 - 0.3, y, r.cz - r.d / 2 + 0.3, { phase: (ph + 0.5) % 1 });
  if (top > y + 1) beacon(ctx.b, r.cx, top + 0.15, r.cz, { phase: ph });
}

/**
 * `decoCrown` com a mesma altura em todos os LODs: no LOD1/LOD2 (sem leque completo nem
 * pináculo) desenha um pináculo de 4 lados até a cota que o LOD0 alcança. Retorna o topo.
 */
export function decoCrownStable(ctx: Ctx, cx: number, y0: number, cz: number, w: number, d: number): number {
  const { b, pal } = ctx;
  const o = { color: pal.trim, accent: 0xc9a14e };
  const top = decoCrown(b, cx, y0, cz, w, d, o);
  if (b.lod === 0) return top;
  const H = Math.min(9, Math.max(3, Math.min(w, d) * 0.45));
  const yS = y0 + 3 * (H / 4.2);
  const r = Math.min(w * 0.78 ** 3 * 0.48, H * 0.55);
  const full = yS + r + Math.max(1.5, H * 0.5) - 0.2;
  cylinder(b, cx, yS, cz, 0.3, full - yS, 4, o.accent, { rTop: 0 });
  return full;
}

/* ------------------------------------------------------------------ acessórios de escritório (F) */

/**
 * (F) Heliponto: plataforma octogonal escura (8 lados no LOD0, 4 no LOD1, caixa no LOD2) de
 * diâmetro `size` sobre a laje `y`, com o "H" e quatro luzes de borda em neon (LOD0).
 * A plataforma tem 0,3 m em todos os LODs (silhueta estável). ≤ 60 triângulos. Retorna o topo.
 */
export function helipad(ctx: Ctx, cx: number, y: number, cz: number, size: number): number {
  const { b } = ctx;
  const r = size / 2;
  if (b.lod >= 2) box(b, cx, y, cz, size * 0.8, 0.3, size * 0.8, 0x3f4549);
  else cylinder(b, cx, y, cz, r, 0.3, b.lod === 0 ? 8 : 4, 0x3f4549, { top: true });
  const top = y + 0.3;
  if (b.lod === 0) {
    // "H" pintado (3 faixas rentes) e luzes de borda verdes/âmbar (brilham à noite)
    const h = Math.min(4, size * 0.45), t = h * 0.16;
    for (const s of [-1, 1]) box(b, cx + s * (h * 0.32), top, cz, t, 0.02, h, 0xe8e4da, { bottom: false });
    box(b, cx, top, cz, h * 0.64, 0.02, t, 0xe8e4da, { bottom: false });
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * (Math.PI / 2);
      box(b, cx + Math.cos(a) * r * 0.82, top, cz + Math.sin(a) * r * 0.82, 0.22, 0.12, 0.22, 0x8cff6a, { group: 'neon' });
    }
  }
  return top;
}

/**
 * (F) Contorno iluminado (neon) no topo de um volume: faixa de 0,35 m em volta do parapeito,
 * a coroa iluminada à noite das torres de escritório. LOD0/LOD1. 16 triângulos (sem fundo).
 */
export function neonRing(ctx: Ctx, cx: number, y: number, cz: number, w: number, d: number, color: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  const cw = w + 0.12, cd = d + 0.12;
  for (const s of [-1, 1]) {
    box(b, cx, y, cz + s * (cd / 2 - 0.05), cw, 0.35, 0.1, color, { group: 'neon', top: false });
    box(b, cx + s * (cw / 2 - 0.05), y, cz, 0.1, 0.35, cd - 0.1, color, { group: 'neon', top: false });
  }
}

/** (F) Topo da torre de `towerOnPodium`, entregue a `TowerOpts.onTop`. */
export interface TowerTop {
  cx: number;
  cz: number;
  w: number;
  d: number;
  /** Laje do último volume (sem parapeito). */
  slabY: number;
  /** Ponto mais alto até aqui (cobertura, coroa, caixa d'água). */
  top: number;
  /** Andares da torre (sem o pódio). */
  floors: number;
  /** Coroa do estilo aplicada (`fan`, `mansard`...), ou `undefined`. */
  crown?: string;
}

/* ------------------------------------------------------------------ torre com pódio */

/**
 * Opções de `towerOnPodium`. As marcadas "(D)" foram criadas no pacote D (residencial) e são
 * todas opcionais: sem elas, a torre é a mesma de antes (comercial, escritórios, hotéis).
 */
export interface TowerOpts {
  floors: number;
  podiumFloors: number;
  ground: 'lobby' | 'shop';
  windows: WindowKind;
  balconies: 'none' | 'single' | 'continuous';
  coverage?: number;
  cx?: number;
  cz?: number;
  maxW?: number;
  maxD?: number;
  podium?: boolean;
  fh?: number;
  crown?: boolean;
  rngTag?: string;
  litCrown?: boolean;
  /** (D) Janelas do pódio (padrão `curtain`). Residencial usa janelas comuns: nunca pele de vidro. */
  podiumWindows?: WindowKind;
  /**
   * (D) Aplica `Style.tower` (ver `docs/estilos.md`): pilotis no lugar do pódio (Mid-Century),
   * base em arcos de tijolo (Retrô), volumes deslocados e terraços verdes (Moderno), escada de
   * incêndio, brises e número gigante (`styleFacade`) e a coroa do estilo (`fan` = coroa em
   * leque, `mansard` = mansarda com lucarnas, `garden` = cobertura verde).
   */
  styleTower?: boolean;
  /** (D) Roupas coloridas penduradas nas varandas (LOD0). */
  clothes?: boolean;
  /** (D) "Bosque vertical": arbustos em vasos nas varandas (LOD0). */
  greenBalconies?: boolean;
  /** (D) Caixa d'água na cobertura (de madeira se o estilo pedir; azul no Coreano). */
  waterTank?: boolean;
  /** (D) Balizamento vermelho (âncoras `beacon`) quando o topo passa de `BEACON_MIN_HEIGHT`. */
  beacon?: boolean;
  /**
   * (F) Heliponto com "H" (`helipad`) no lugar do heliponto sorteado: em torres com mais de 20
   * andares e cobertura plana (sem coroa em leque, mansarda ou zigurate). O sorteio antigo
   * (`chance(0.5)`) continua sendo consumido, para não deslocar a sequência.
   */
  helipad?: boolean;
  /** (F) Cor do contorno de `litCrown` (padrão `pal.accent`). */
  litCrownColor?: number;
  /**
   * (F) Equipamentos próprios no topo (antenas, satélites, painéis): chamado depois da coroa e
   * antes do balizamento, sem transformação ativa. Retorne a nova cota mais alta (ou nada).
   */
  onTop?: (t: TowerTop) => number | void;
}

/** Torre com pódio. Usada também por escritórios e hotéis. Retorna a cota do topo (+2 m). */
export function towerOnPodium(ctx: Ctx, o: TowerOpts): number {
  const { b, pal, style } = ctx;
  const r = ctx.rng.fork(o.rngTag ?? 'tower');
  const st = o.styleTower ? style.tower : undefined;
  const rect = buildable(ctx, 1.0, 1.0, 1.0);
  const cx = o.cx ?? rect.cx;
  const cz = o.cz ?? rect.cz;
  const fh = o.fh ?? style.floorHeight;
  const pw = o.maxW ? Math.min(rect.w, o.maxW) : rect.w;
  const pd = o.maxD ? Math.min(rect.d, o.maxD) : rect.d;
  // mínimo de 6 m, mas nunca maior que o pódio/retângulo útil (não invade o lote)
  const sizeOf = (cov: number) => ({ w: Math.min(pw, Math.max(6, Math.min(pw * cov, 30))), d: Math.min(pd, Math.max(6, Math.min(pd * cov, 26))) });
  let tw = 0, td = 0;
  let y = 0;
  let podiumArea = 0;
  const wantPodium = o.podium !== false && o.podiumFloors > 0;
  if (wantPodium && st?.pilotis) {
    // Mid-Century: térreo livre sobre pilotis, com um saguão envidraçado no miolo
    ({ w: tw, d: td } = sizeOf(o.coverage ?? r.range(0.55, 0.72)));
    const tz = cz - (pd - td) * 0.2;
    const ph = fh * 1.3;
    pilotis(b, cx, 0, tz, tw, td, ph, { color: pal.trim, round: true });
    const lw = Math.max(3, tw * 0.4), ld = Math.max(3, td * 0.4);
    buildVolume(ctx, { cx, cz: tz, w: lw, d: ld, floors: 1, fh: ph, ground: 'lobby', groundFaces: ['front', 'back', 'left', 'right'], windows: 'curtain', wall: pal.wall2, bands: false, noArea: true, rng: r.fork('pilotis-lobby') });
    box(b, cx, ph, tz, tw, 0.25, td, shade(pal.concrete, -0.05), { bottom: true });
    y = ph;
  } else if (wantPodium) {
    const arcade = !!st?.brickArcade;
    y = buildVolume(ctx, {
      cx, cz, w: pw, d: pd, floors: o.podiumFloors, fh: fh * 1.25, ground: o.ground, groundFaces: ['front', 'left', 'right'],
      windows: arcade ? 'arched' : o.podiumWindows ?? 'curtain', wall: arcade ? pal.brick : pal.wall2, bands: false, pilasters: arcade || undefined, rng: r.fork('podium'),
    });
    podiumArea = pw * pd * o.podiumFloors;
    roof(ctx, { cx, cz, w: pw, d: pd, y, kind: 'flat', clutter: 0.2, green: ctx.eco || r.chance(0.3) });
  }
  // mesma ordem de sorteios de antes (pódio, depois a cobertura da torre)
  if (!(wantPodium && st?.pilotis)) ({ w: tw, d: td } = sizeOf(o.coverage ?? r.range(0.55, 0.72)));
  const tz = cz - (pd - td) * 0.2;
  const tiersMax = style.steppedCrown ? 3 : 2;
  let towerFloors = Math.max(1, o.floors - o.podiumFloors);
  if (ctx.grow) {
    // sucessor na família: a torre não pode ficar abaixo do porte do nível anterior
    towerFloors = growFloors(ctx, towerFloors, {
      fh, area: tw * td * 0.8, y0: y + (y > 0 ? 0.25 : 0), otherArea: podiumArea,
    });
  }
  // esbeltez: topo da torre (medido do chão) até 6,5 × o menor lado da base da torre
  towerFloors = Math.min(towerFloors, slenderFloors(Math.min(tw, td), fh, y + 0.25 * (st?.offsetVolumes ? 3 : tiersMax)));
  // escalonamento sorteado por lote (não pelo número de andares): assim mais andares
  // sempre significam mais altura e mais área, sem trocar a silhueta entre níveis
  const stepped = r.chance(0.35);
  const offset = !!st?.offsetVolumes && towerFloors >= 6;
  const tiers = towerFloors < 3 ? 1 : offset ? 3 : style.steppedCrown ? 3 : stepped ? 2 : 1;
  const shares = offset ? [0.4, 0.33, 0.27] : tiers === 3 ? [0.62, 0.25, 0.13] : tiers === 2 ? [0.8, 0.2] : [1];
  const shrink = offset ? 0.9 : 0.78;
  const numbered = st ? numberedFace(ctx) : null;
  const offDir = offset ? (ctx.rng.fork('tower-offset').chance(0.5) ? 1 : -1) : 0;
  let remaining = towerFloors;
  let tcx = cx;
  let last: TowerBody | null = null;
  for (let t = 0; t < tiers; t++) {
    const n = t === tiers - 1 ? remaining : Math.max(1, Math.round(towerFloors * shares[t]));
    remaining -= n;
    if (n <= 0) break;
    if (offset && t > 0) {
      // Moderno: blocos empilhados com deslocamento lateral alternado (sem sair do pódio)
      const room = Math.max(0, (pw - tw) / 2 - 0.05);
      // (o bloco de cima volta ao eixo: cada bloco apoia o centro do seguinte)
      tcx = cx + (t % 2 ? offDir * Math.min(2.5, room, tw / 2 - 0.5) : 0);
    }
    const y0 = y + (y > 0 ? 0.25 : 0);
    const balc = t === 0 ? o.balconies : 'none';
    y = buildVolume(ctx, {
      cx: tcx, cz: tz, w: tw, d: td, y0, floors: n, fh, windows: o.windows,
      ground: y === 0 ? o.ground : 'none', balconies: balc, rng: r.fork(`tier${t}`),
      pilasters: style.pilasters && tiers > 1, blind: numbered && t === 0 ? { [numbered]: true } : undefined,
    });
    last = { cx: tcx, cz: tz, w: tw, d: td, y0, floors: n, fh, balconies: balc };
    if (t === 0) {
      if (o.clothes || o.greenBalconies) dressBalconies(ctx, last, { clothes: o.clothes, green: o.greenBalconies, tag: o.rngTag ?? 'tower' });
      if (st) styleFacade(ctx, last, o.rngTag ?? 'tower');
    }
    if (t < tiers - 1) {
      roof(ctx, { cx: tcx, cz: tz, w: tw, d: td, y, kind: 'flat', clutter: 0, green: ctx.eco || !!st?.greenTerrace });
      tw *= shrink;
      td *= shrink;
    }
  }
  const crown = st?.crown;
  const woodTank = !!o.waterTank && st?.waterTank === 'wood';
  let top: number;
  if (crown === 'mansard' && towerFloors >= 3) {
    top = roof(ctx, { cx: tcx, cz: tz, w: tw, d: td, y, kind: 'mansard', ridge: 'x' });
  } else {
    top = roof(ctx, {
      cx: tcx, cz: tz, w: tw, d: td, y, kind: 'flat', clutter: woodTank ? 0.7 : o.waterTank ? 0.3 : 0.7, solar: ctx.eco,
      green: crown === 'garden' ? true : undefined, waterTank: woodTank,
    });
  }
  if (o.waterTank && !woodTank && crown !== 'fan') {
    // caixa d'água num canto da cobertura (na mansarda, sobre o platô do topo)
    const onMansard = crown === 'mansard' && towerFloors >= 3;
    const s = Math.min(1, (Math.min(tw, td) - (onMansard ? 4 : 1.6)) / 3);
    if (s > 0.45) {
      const ty = onMansard ? top : y + 0.25;
      const tx = tcx + (onMansard ? 0 : (tw / 2 - 1.7 * s - 0.4) * (r.fork('tank').chance(0.5) ? 1 : -1));
      const tzz = tz - (onMansard ? 0 : td / 2 - 1.7 * s - 0.4);
      top = Math.max(top, roofTank(ctx, tx, ty, tzz, s));
    }
  }
  if (o.litCrown && b.lod < 2) {
    // coroamento iluminado: faixa neon contornando o parapeito (marca de nível máximo)
    const cw = tw + 0.12, cd = td + 0.12, cy = y + 0.3;
    const g: MatGroup = 'neon';
    for (const s of [-1, 1]) {
      box(b, tcx, cy, tz + s * (cd / 2 - 0.05), cw, 0.35, 0.1, o.litCrownColor ?? pal.accent, { group: g });
      box(b, tcx + s * (cw / 2 - 0.05), cy, tz, 0.1, 0.35, cd - 0.1, o.litCrownColor ?? pal.accent, { group: g });
    }
  }
  if (o.crown !== false) {
    // o coroamento escalonado e o pináculo definem a silhueta: ficam em todos os LODs
    // (no LOD2 são só uma caixa e um prisma), para a altura não "pular" com a distância
    if (crown === 'fan' && towerFloors >= 3) {
      top = Math.max(top, decoCrownStable(ctx, tcx, y + 0.25, tz, tw, td));
    } else if (style.steppedCrown) {
      box(b, tcx, top - 0.6, tz, tw * 0.4, 3, td * 0.4, pal.trim);
      cylinder(b, tcx, top + 2.4, tz, 0.35, Math.min(12, towerFloors * 0.4), 4, pal.trim, { rTop: 0.05 });
    } else if (o.helipad && towerFloors > 20 && crown !== 'mansard') {
      // (F) heliponto com "H" em todos os LODs (o sorteio antigo é consumido do mesmo jeito)
      r.chance(0.5);
      top = Math.max(top, helipad(ctx, tcx, y + 0.85, tz, Math.min(tw, td, 16) * 0.7));
    } else if (towerFloors > 20 && r.chance(0.5) && b.lod < 2 && crown !== 'mansard') {
      // heliponto
      cylinder(b, tcx, top, tz, Math.min(tw, td) * 0.35, 0.3, 10, 0x3f4549);
      if (b.lod === 0) box(b, tcx, top + 0.3, tz, 1.2, 0.02, 4, 0xe8e4da);
    }
  }
  let extra = -Infinity;
  if (o.onTop) {
    const t = o.onTop({ cx: tcx, cz: tz, w: tw, d: td, slabY: y, top, floors: towerFloors, crown: crown && towerFloors >= 3 ? crown : undefined });
    if (typeof t === 'number') extra = t;
  }
  if (o.beacon && last) {
    const peak = crown === 'fan' || style.steppedCrown ? top + (style.steppedCrown && crown !== 'fan' ? 2.4 + Math.min(12, towerFloors * 0.4) : 0) : top;
    topBeacons(ctx, { cx: tcx, cz: tz, w: tw, d: td }, y, Math.max(peak, extra), o.rngTag ?? 'tower', crown === 'mansard' && towerFloors >= 3);
  }
  top = Math.max(top, extra);
  return o.crown !== false ? top + 2 : top;
}
