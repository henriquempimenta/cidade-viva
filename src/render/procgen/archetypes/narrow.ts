import type { Archetype } from '../catalog';
import { box } from '../geom/primitives';
import { type Ctx } from '../grammar/context';
import { buildVolume, type GroundFloor } from '../grammar/facade';
import { bush, tree } from '../grammar/props';
import { roof } from '../grammar/roofs';
import { pave } from '../grammar/site';
import { slenderFloors } from '../grammar/slender';
import type { Rng } from '../rng';
import type { WindowKind } from '../styles';
import { shade } from '../styles';

/*
 * Arquétipos para lotes estreitos: 1×N (8 m de frente, fundo até 32 m) e N×1 (largo e raso).
 *
 * - Lote fundo (W ≤ D): um único edifício estreito na frente, quintal/pátio nos fundos.
 * - Lote raso (W > D): a frente é dividida em 2–4 unidades estreitas conjugadas, de alturas e
 *   cores diferentes (fileira), com o fundo cego e varandas só na frente.
 *
 * Tudo fica dentro do lote: recuo lateral de 0,5 m (cornija de 0,2 m e beiral ≤ 0,2 m ainda
 * cabem), varandas e marquises só avançam sobre o recuo frontal, nunca sobre a calçada.
 * A altura respeita o limite de esbeltez (`slenderFloors`) e o gabarito das políticas.
 */

export const NEON = [0xff3d7f, 0x35e0ff, 0xffd23d, 0x7dff5a, 0xb36bff, 0xff7a2e];
/** Recuo lateral mínimo de qualquer volume (cornija + beiral cabem no lote). */
export const SIDE = 0.5;

export interface Unit {
  i: number;
  cx: number;
  w: number;
  first: boolean;
  last: boolean;
  r: Rng;
}

export interface Layout {
  units: Unit[];
  /** Centro e profundidade dos volumes. */
  cz: number;
  d: number;
  /** Fachada frontal (z) e fundo do volume. */
  frontZ: number;
  backZ: number;
  /** Lote fundo (1×N): um único edifício. Raso (N×1): fileira de unidades. */
  deep: boolean;
}

export function layout(ctx: Ctx, r: Rng, o: { front: number; back: number; maxD: number; unitW?: [number, number] }): Layout {
  const { W, D } = ctx;
  const deep = W <= D;
  const frontZ = D / 2 - ctx.sidewalk - o.front;
  const avail = frontZ - (-D / 2 + o.back);
  const d = Math.max(2.5, Math.min(avail, o.maxD));
  const inner = W - 2 * SIDE;
  const [u0, u1] = o.unitW ?? [7, 9.5];
  const n = deep ? 1 : Math.max(1, Math.round(inner / r.range(u0, u1)));
  const uw = inner / n;
  const units: Unit[] = [];
  for (let i = 0; i < n; i++) {
    units.push({ i, cx: -inner / 2 + uw / 2 + i * uw, w: uw, first: i === 0, last: i === n - 1, r: r.fork(`u${i}`) });
  }
  return { units, cz: frontZ - d / 2, d, frontZ, backZ: frontZ - d, deep };
}

/** Varandas rasas (sacadas) só na fachada frontal, de `from` até o penúltimo andar. */
export function sacadas(
  ctx: Ctx, u: Unit, frontZ: number, y0: number, floors: number, fh: number,
  o: { depth: number; alt?: boolean; from?: number; glassRail?: boolean; flowers?: boolean },
): void {
  const { b, pal } = ctx;
  if (b.lod >= 2 || o.depth <= 0) return;
  const bw = Math.min(u.w - 1.4, 4.6);
  if (bw < 1.2) return;
  const rail = o.glassRail ? pal.glass : shade(pal.trim, -0.12);
  for (let f = o.from ?? 1; f < floors; f++) {
    if (o.alt && f % 2 === 0) continue;
    const y = y0 + f * fh;
    box(b, u.cx, y - 0.15, frontZ + o.depth / 2, bw, 0.15, o.depth, pal.concrete, { bottom: true, back: false });
    box(b, u.cx, y, frontZ + o.depth - 0.04, bw, 1.0, 0.08, rail, { group: o.glassRail ? 'glass' : 'base', bottom: false });
    if (b.lod === 0) {
      for (const s of [-1, 1]) box(b, u.cx + s * (bw / 2 - 0.04), y, frontZ + o.depth / 2, 0.08, 1.0, o.depth - 0.08, rail, { group: o.glassRail ? 'glass' : 'base', back: false });
      if (o.flowers) box(b, u.cx, y + 1.0, frontZ + o.depth - 0.12, bw * 0.8, 0.3, 0.25, pal.leaf);
    }
  }
}

/** Letreiro vertical "bandeira" preso à fachada, dentro do lote. */
export function bladeSign(ctx: Ctx, x: number, z: number, y0: number, h: number, color: number): void {
  const { b, pal } = ctx;
  if (b.lod >= 2 || h < 1) return;
  box(b, x, y0, z + 0.15, 0.12, 0.2, 0.3, pal.steel);
  box(b, x, y0 + 0.2, z + 0.55, 0.25, h, 0.7, color, { group: 'neon', bottom: true });
}

/** Letreiro de cobertura (caixa neon sobre estrutura). */
export function roofSign(ctx: Ctx, cx: number, y: number, z: number, w: number, color: number): void {
  const { b, pal } = ctx;
  // LOD2: só a caixa do letreiro (mantém a altura); os pés ficam para LOD0/1
  if (b.lod < 2) for (const s of [-1, 1]) box(b, cx + s * w * 0.35, y, z, 0.15, 1.0, 0.15, pal.steel);
  box(b, cx, y + 1.0, z, w, Math.min(1.4, w * 0.22), 0.3, color, { group: 'neon' });
}

export interface StackOpts {
  /** Andares desejados (inclui térreo e sobreloja). */
  floors: number;
  fh: number;
  ground: GroundFloor;
  /** Térreo alto separado (lojas, saguão). */
  groundFh?: number;
  /** Sobreloja: faixa envidraçada baixa logo acima da loja. */
  mezzanine?: boolean;
  windows: WindowKind;
  wall: number;
  groundWall?: number;
  sign?: number | null;
  awning?: number | null;
  /** Último andar recuado (cobertura com terraço na frente). */
  penthouse?: boolean;
  shutters?: boolean;
  pilasters?: boolean;
  cornice?: boolean;
  blindBack?: boolean;
  /** Recuo do corpo superior em relação ao térreo (cada lado). */
  upperInset?: number;
}

export interface StackResult {
  top: number;
  /** Cota da laje do último andar "cheio" e o volume do topo. */
  roofY: number;
  roofW: number;
  roofD: number;
  roofCz: number;
  bodyY0: number;
  bodyFloors: number;
}

/** Empilha térreo (+ sobreloja) + corpo + cobertura recuada de uma unidade estreita. */
export function stack(ctx: Ctx, u: Unit, lay: Layout, o: StackOpts): StackResult {
  const { cz, d } = lay;
  const blind = { left: !lay.deep && !u.first, right: !lay.deep && !u.last, back: !!o.blindBack };
  const minSide = Math.min(u.w, d);
  let y = 0;
  let left = o.floors;
  if (o.groundFh) {
    y = buildVolume(ctx, {
      cx: u.cx, cz, w: u.w, d, floors: 1, fh: o.groundFh, ground: o.ground, windows: o.windows, wall: o.groundWall ?? o.wall,
      sign: o.sign, awning: o.awning, blind, bands: false, cornice: false, rng: u.r.fork('g'),
    });
    left--;
    if (o.mezzanine && left > 0) {
      y = buildVolume(ctx, {
        cx: u.cx, cz, w: u.w, d, y0: y, floors: 1, fh: 2.7, windows: 'ribbon', winH: 0.5, wall: shade(o.groundWall ?? o.wall, -0.04),
        blind, bands: false, cornice: false, rng: u.r.fork('m'),
      });
      left--;
    }
  }
  // esbeltez: o topo do corpo não passa de 6,5 × o menor lado da unidade
  left = Math.min(left, slenderFloors(minSide, o.fh, y, 0));
  const inset = o.upperInset ?? 0;
  const bw = u.w - 2 * inset;
  const pent = !!o.penthouse && left >= 3;
  const bodyFloors = pent ? left - 1 : left;
  const bodyY0 = y;
  if (bodyFloors > 0) {
    y = buildVolume(ctx, {
      cx: u.cx, cz, w: bw, d, y0: y, floors: bodyFloors, fh: o.fh, windows: o.windows, ground: y === 0 ? o.ground : 'none',
      wall: o.wall, blind, // venezianas só com janelas estreitas: com vãos largos elas passariam da quina do volume
      shutters: !!o.shutters && ctx.style.windowWidth <= 0.5, pilasters: o.pilasters, cornice: o.cornice, sign: o.sign, awning: o.awning, rng: u.r.fork('b'),
    });
  }
  let roofW = bw, roofD = d, roofCz = cz;
  if (pent) {
    // cobertura recuada para o fundo, com terraço e guarda-corpo na frente
    const pd = Math.max(2.4, d * 0.6);
    const pcz = cz - d / 2 + pd / 2;
    const ty = y;
    roof(ctx, { cx: u.cx, cz, w: bw, d, y: ty, kind: 'flat', parapet: true, clutter: 0, green: ctx.eco });
    y = buildVolume(ctx, {
      cx: u.cx, cz: pcz, w: bw - 0.6, d: pd, y0: ty + 0.25, floors: 1, fh: o.fh, windows: 'curtain', wall: shade(o.wall, 0.05),
      blind, bands: false, cornice: false, rng: u.r.fork('p'),
    });
    // floreira no terraço
    const tz = (pcz + pd / 2 + cz + d / 2) / 2;
    if (ctx.b.lod === 0 && cz + d / 2 - (pcz + pd / 2) > 1.2) box(ctx.b, u.cx, ty + 0.25, tz, Math.min(2.4, bw - 1.6), 0.5, 0.5, ctx.pal.leafDark);
    roofW = bw - 0.6; roofD = pd; roofCz = pcz;
  }
  return { top: y, roofY: y, roofW, roofD, roofCz, bodyY0, bodyFloors };
}

/** Quintal/pátio nos fundos de lotes fundos (árvores pequenas sempre dentro do lote). */
export function backyard(ctx: Ctx, r: Rng, lay: Layout, paved: boolean): void {
  const { W, D, b } = ctx;
  const z0 = -D / 2 + 0.3, z1 = lay.backZ - 0.3;
  const yd = z1 - z0;
  if (yd < 2) return;
  if (paved) pave(ctx, 0, (z0 + z1) / 2, W - 0.6, yd, 0xc8c2b0);
  if (b.lod >= 2 || yd < 3.2) return;
  const n = Math.min(3, Math.floor(yd / 4));
  for (let i = 0; i < n; i++) {
    const h = r.range(2.6, 3.4);
    const rad = h * 0.34 + 0.15;
    const x = r.range(-W / 2 + rad, W / 2 - rad);
    const z = z0 + rad + (i + 0.5) * ((yd - 2 * rad) / Math.max(1, n));
    tree(b, ctx.pal, x, Math.min(z, z1 - rad), h, r.pick(['round', 'poplar'] as const));
  }
  if (yd > 5) bush(b, ctx.pal, -W / 2 + 1, z1 - 1, 0.6);
}

/** Cumeeira perpendicular à rua: oitão voltado para a frente (casas de canal, sobrados). */
export function ridgeOf(_lay: Layout): 'x' | 'z' {
  return 'z';
}

/* ------------------------------------------------------------ catálogo */

export type NarrowDef = Omit<Archetype, 'minW' | 'minD' | 'maxW' | 'maxD'> & { rowName: string };

/**
 * Cada arquétipo estreito entra duas vezes no catálogo: lote fundo (largura 1) e
 * lote raso (profundidade 1, largura ≥ 2), que vira uma fileira de unidades estreitas.
 */
export function pair(a: NarrowDef): Archetype[] {
  const { rowName, ...base } = a;
  return [
    { family: base.id, ...base, maxW: 1 },
    { family: base.id, ...base, id: `${base.id}Row`, name: rowName, minW: 2, maxD: 1 },
  ];
}
