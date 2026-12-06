import { GENERIC_FALLBACK } from './archetypes/fallback';
import type { Ctx } from './grammar/context';
import type { GroundKind } from './grammar/site';
import type { Rng } from './rng';
import { STYLES } from './styles';
import type { Density, IndustrySubtype, ResolvedParams, Specialization, StyleId, Zone } from './types';

export interface Archetype {
  id: string;
  /** Nome legível (pt-BR). */
  name: string;
  zone: Zone;
  specs: Specialization[];
  densities?: Density[];
  /** Faixa de nível visual [mín, máx]. */
  levels?: [number, number];
  subtype?: IndustrySubtype;
  /** Tamanho mínimo/máximo do lote em células. */
  minW?: number;
  minD?: number;
  maxW?: number;
  maxD?: number;
  /** Área mínima do lote em células (w × d), ex.: 2 = qualquer lote menos o 1×1. */
  minCells?: number;
  /** Estilos que preferem este arquétipo (peso ×3). */
  styles?: StyleId[];
  weight?: number;
  /**
   * Linha evolutiva (família). O lote sorteia a família uma única vez, sem o nível; quando o
   * nível sobe, o edifício troca apenas para outro membro da mesma família (o "sucessor"),
   * para parecer o mesmo empreendimento crescendo. Padrão: o próprio `id` (família de um membro).
   */
  family?: string;
  /** Porte dentro da família (0 = menor). A cadeia é percorrida em ordem crescente de `rank`. */
  rank?: number;
  /** Variante de grande altura: sai da cadeia quando há proibição de arranha-céus. */
  highRise?: boolean;
  /**
   * Predecessor de entrada, para arquétipos que só existem a partir de um nível > 1
   * (`levels[0] > 1`) e formam família própria: o lote começa como o arquétipo `from`
   * (ex.: prédio sem elevador) e evolui para este quando o nível entra na faixa
   * (ex.: quadra com pátio). Sem um membro válido no N1, a família não é sorteada.
   */
  from?: string;
  ground: GroundKind;
  build(ctx: Ctx): void;
}

const registry: Archetype[] = [];

export function registerArchetypes(list: Archetype[]): void {
  for (const a of list) {
    if (registry.some((r) => r.id === a.id)) throw new Error(`Arquétipo duplicado: ${a.id}`);
    registry.push(a);
  }
}

export function allArchetypes(): readonly Archetype[] {
  return registry;
}

function matches(a: Archetype, p: ResolvedParams, sized: boolean, anyLevel = false): boolean {
  if (a.zone !== p.zone || !a.specs.includes(p.specialization)) return false;
  if (a.densities && !a.densities.includes(p.density)) return false;
  if (!anyLevel && a.levels && (p.visualLevel < a.levels[0] || p.visualLevel > a.levels[1])) return false;
  if (a.subtype && a.subtype !== p.subtype) return false;
  if (sized) {
    const { w, d } = p.footprint;
    if (a.minW && w < a.minW) return false;
    if (a.minD && d < a.minD) return false;
    if (a.maxW && w > a.maxW) return false;
    if (a.maxD && d > a.maxD) return false;
    if (a.minCells && w * d < a.minCells) return false;
  }
  return true;
}

/** Arquétipo paramétrico usado quando nada do catálogo cabe no lote. */
export const FALLBACK_ARCHETYPE: Archetype = GENERIC_FALLBACK;

/** O arquétipo aceita um lote de `w`×`d` células? */
export function fitsFootprint(a: Archetype, w: number, d: number): boolean {
  return !((a.minW && w < a.minW) || (a.minD && d < a.minD) || (a.maxW && w > a.maxW) || (a.maxD && d > a.maxD) || (a.minCells && w * d < a.minCells));
}

const warned = new Set<string>();

function warnFallback(p: ResolvedParams): void {
  const key = `${p.zone}/${p.specialization}/${p.density}/N${p.visualLevel}/${p.subtype ?? '-'}/${p.footprint.w}x${p.footprint.d}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[procgen] Nenhum arquétipo cabe em ${key}: usando "${FALLBACK_ARCHETYPE.name}".`);
}

/**
 * Arquétipos que atendem à zona, especialização, densidade, nível e subtipo **e** cabem no lote.
 * Nunca ignora o tamanho: se nada couber, devolve só o genérico paramétrico (que sempre cabe)
 * e registra um aviso em desenvolvimento.
 */
export function candidates(p: ResolvedParams): Archetype[] {
  const list = registry.filter((a) => matches(a, p, true));
  if (list.length > 0) return list;
  if (import.meta.env?.DEV) warnFallback(p);
  return [FALLBACK_ARCHETYPE];
}

export const familyOf = (a: Archetype): string => a.family ?? a.id;

/**
 * Multiplicador de peso do estilo do lote para o arquétipo (`Style.archetypeWeights`, pela
 * chave `id` ou, na falta, pela família). 1 quando o estilo não diz nada; 0 = proibido.
 */
export function styleWeight(p: ResolvedParams, a: Archetype): number {
  const w = STYLES[p.style]?.archetypeWeights;
  if (!w) return 1;
  return Math.max(0, w[a.id] ?? w[familyOf(a)] ?? 1);
}

/** Linha evolutiva sorteada para um lote (independe do nível). */
export interface LotFamily {
  family: string;
  /** Membros em ordem de porte (`rank`), já filtrados pelo tamanho do lote e pelas políticas. */
  chain: Archetype[];
  /** Atraso (0 ou 1 nível) na troca para o sucessor: alguns lotes demoram mais para virar torre. */
  lag: number;
}

/** Arquétipos que servem ao lote em qualquer nível (zona, especialização, densidade, subtipo e tamanho). */
function lotPool(p: ResolvedParams): Archetype[] {
  const list = registry.filter((a) => matches(a, p, true, true));
  if (list.length > 0) return list;
  if (import.meta.env?.DEV) warnFallback(p);
  return [FALLBACK_ARCHETYPE];
}

/**
 * Sorteia a família do lote. O resultado depende só da identidade do lote (seed, zona,
 * especialização, densidade, subtipo, footprint, estilo e políticas), nunca do nível.
 */
export function selectFamily(p: ResolvedParams, rng: Rng): LotFamily {
  const pool = lotPool(p);
  if (pool.length === 0) throw new Error(`Nenhum arquétipo para ${p.zone}/${p.specialization}/${p.density}/${p.subtype ?? '-'}`);
  const fams = new Map<string, Archetype[]>();
  for (const a of pool) {
    const k = familyOf(a);
    const list = fams.get(k);
    if (list) list.push(a);
    else fams.set(k, [a]);
  }
  const chains = new Map<string, Archetype[]>();
  for (const [k, list] of fams) {
    const chain = familyChain(p, list);
    if (chain) chains.set(k, chain);
  }
  // nenhuma família começa no N1 (não deveria acontecer): mantém o comportamento antigo
  if (chains.size === 0) for (const [k, list] of fams) chains.set(k, list.slice().sort(byRank));
  const weightOf = (a: Archetype) => (a.weight ?? 1) * (a.styles?.includes(p.style) ? 3 : 1) * styleWeight(p, a);
  // o peso é o dos membros próprios da família (o predecessor emprestado não conta)
  let weighted = [...chains.keys()].map((k) => [k, Math.max(...fams.get(k)!.map(weightOf))] as const);
  // estilo que proíbe todas as famílias do lote: ignora a proibição em vez de falhar
  if (!weighted.some(([, w]) => w > 0)) weighted = weighted.map(([k]) => [k, 1] as const);
  const family = rng.weighted(weighted);
  const chain = chains.get(family)!;
  return { family, chain, lag: chain.length > 1 && rng.fork('lag').chance(0.4) ? 1 : 0 };
}

const byRank = (a: Archetype, b: Archetype) => (a.rank ?? 0) - (b.rank ?? 0);
const entryOf = (a: Archetype) => a.levels?.[0] ?? 1;

/**
 * Cadeia de uma família para o lote: membros por `rank`, sem as torres quando há proibição
 * de arranha-céus, e começando sempre por um membro válido no N1 (encadeia o predecessor
 * `from` quando o primeiro membro só existe a partir de um nível maior). `null` se a família
 * não tem como começar no N1 neste lote.
 */
function familyChain(p: ResolvedParams, members: Archetype[]): Archetype[] | null {
  let chain = members.slice().sort(byRank);
  if (p.policies.highRiseBan) {
    const low = chain.filter((a) => !a.highRise);
    if (low.length) chain = low;
  }
  // membros proibidos pelo estilo (peso 0) saem da cadeia, desde que sobre algum
  const allowed = chain.filter((a) => styleWeight(p, a) > 0);
  if (allowed.length) chain = allowed;
  for (let guard = 0; entryOf(chain[0]) > 1 && guard < 4; guard++) {
    const from = chain[0].from;
    const pre = from ? registry.find((a) => a.id === from && matches(a, p, true, true) && !(p.policies.highRiseBan && a.highRise)) : undefined;
    if (!pre || chain.includes(pre)) break;
    chain = [pre, ...chain];
  }
  return entryOf(chain[0]) > 1 ? null : chain;
}

/** Nível a partir do qual o membro `i` da cadeia assume o lote. */
function entryLevel(f: LotFamily, i: number): number {
  if (i === 0) return 1;
  const [lo, hi] = f.chain[i].levels ?? [1, 99];
  // o atraso nunca deixa o membro anterior passar do fim da própria faixa
  const prevHi = f.chain[i - 1].levels?.[1] ?? 99;
  return Math.min(hi, lo + f.lag, prevHi + 1);
}

/**
 * Membro da família para um nível: o de maior porte que já "entrou" no lote. Fora da faixa
 * declarada em `levels`, o membro continua crescendo (ex.: o último da cadeia segue até o Nmáx).
 */
export function familyMember(f: LotFamily, level: number): Archetype {
  let pick = f.chain[0];
  for (let i = 1; i < f.chain.length; i++) if (entryLevel(f, i) <= level) pick = f.chain[i];
  return pick;
}

export function selectArchetype(p: ResolvedParams, rng: Rng): Archetype {
  return familyMember(selectFamily(p, rng), p.visualLevel);
}
