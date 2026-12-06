import type { MeshBuilder } from '../geom/MeshBuilder';
import type { Rng } from '../rng';
import type { Palette, Style } from '../styles';
import type { Corner, ResolvedParams, Season } from '../types';

/** Contexto compartilhado por todas as etapas da gramática de um edifício. */
export interface Ctx {
  b: MeshBuilder;
  p: ResolvedParams;
  /** RNG raiz do lote (use `ctx.rng.fork('canal')` para fluxos estáveis). */
  rng: Rng;
  style: Style;
  pal: Palette;
  /** Lote em metros. Origem no centro; frente (rua) em +Z. */
  W: number;
  D: number;
  /** Nível visual. */
  L: number;
  lod: number;
  eco: boolean;
  wallToWall: boolean;
  /** Profundidade da calçada na frente do lote. */
  sidewalk: number;
  /** Fração de janelas acesas à noite. */
  litChance: number;
  stats: { floors: number; floorArea: number; tags: string[] };
  /**
   * Piso de crescimento: presente quando o lote acabou de trocar para um membro maior da
   * família. O novo arquétipo deve chegar pelo menos a esta altura e área construída.
   */
  grow?: { minHeight: number; minArea: number };
  /** Estação (`null` = neutra). Exposta para os pacotes de zona; sem efeito por enquanto. */
  season: Season | null;
  /** Lado de esquina do lote (`null` = meio de quadra). Sem efeito por enquanto. */
  corner: Corner | null;
  /** Testada (m) voltada para a rua; padrão = W. Sem efeito por enquanto. */
  frontage: number;
  /**
   * Retângulos já ocupados por volumes construídos (no espaço do lote, alinhados aos eixos),
   * alimentados por `buildVolume`. Serve para `sprinkle` (life.ts) não pôr adereços dentro
   * dos edifícios.
   */
  occupied: Rect[];
}

export function addArea(ctx: Ctx, w: number, d: number, floors: number): void {
  ctx.stats.floorArea += w * d * floors;
}

export function noteFloors(ctx: Ctx, floors: number): void {
  ctx.stats.floors = Math.max(ctx.stats.floors, floors);
}

/** Limita andares pela política de gabarito. */
export function capFloors(ctx: Ctx, floors: number): number {
  return Math.max(1, Math.min(Math.round(floors), ctx.p.maxFloors));
}

/**
 * Andares de um volume considerando o piso de crescimento (`ctx.grow`): o bastante para
 * alcançar a altura mínima (topo do volume) e completar a área mínima. Respeita o gabarito.
 */
export function growFloors(ctx: Ctx, floors: number, o: { fh: number; area: number; y0?: number; otherArea?: number }): number {
  const g = ctx.grow;
  let n = Math.round(floors);
  if (g) {
    const byH = Math.ceil((g.minHeight - (o.y0 ?? 0)) / o.fh - 1e-6);
    const byA = o.area > 0 ? Math.ceil((g.minArea - (o.otherArea ?? 0)) / o.area - 1e-6) : 0;
    n = Math.max(n, byH, byA);
  }
  return capFloors(ctx, n);
}

/** Retângulo edificável depois dos recuos (frente = +Z). */
export interface Rect {
  cx: number;
  cz: number;
  w: number;
  d: number;
}

/**
 * Folga mínima entre a parede e as divisas laterais/de fundo: cabe a cornija (0,2 m),
 * o beiral padrão (0,35 m) e as faixas de laje sem passar do lote.
 * Varandas, marquises e docas também se limitam ao espaço até a divisa (ver `faceRoom`).
 */
export const EAVE_MARGIN = 0.35;

/**
 * Retângulo edificável depois dos recuos (frente = +Z, calçada já descontada).
 * Recuos laterais e de fundo nunca ficam abaixo de `EAVE_MARGIN` (exceto as laterais
 * de conjugados, que são cegas e encostam na divisa). Sempre cabe no lote.
 */
export function buildable(ctx: Ctx, front: number, back: number, side: number): Rect {
  const s = ctx.wallToWall ? 0 : Math.max(EAVE_MARGIN, side);
  const zFront = ctx.D / 2 - ctx.sidewalk - Math.max(0, front);
  const zBack = -ctx.D / 2 + Math.max(EAVE_MARGIN, back);
  const w = Math.max(Math.min(2, ctx.W), ctx.W - 2 * s);
  const d = Math.max(2, zFront - zBack);
  return { cx: 0, cz: zFront - d / 2, w, d };
}
