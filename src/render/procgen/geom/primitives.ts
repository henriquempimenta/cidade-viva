import { Matrix4, Vector3 } from 'three';
import type { MatGroup, MeshBuilder, V3 } from './MeshBuilder';

/**
 * Primitivas low poly. Convenção: Y para cima, frente do lote em +Z.
 * A maioria das peças é posicionada pela base (centro x/z, y inferior).
 */

export interface BoxOpts {
  group?: MatGroup;
  /** Desenhar a face inferior (padrão: não, economiza triângulos). */
  bottom?: boolean;
  top?: boolean;
  topColor?: number;
  front?: boolean;
  back?: boolean;
  left?: boolean;
  right?: boolean;
}

export function box(
  b: MeshBuilder,
  cx: number, y0: number, cz: number,
  w: number, h: number, d: number,
  color: number, o: BoxOpts = {},
): void {
  if (w <= 0 || h <= 0 || d <= 0) return;
  const g = o.group ?? 'base';
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y0 + h, z0 = cz - d / 2, z1 = cz + d / 2;
  if (o.front !== false) b.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, g);
  if (o.back !== false) b.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, g);
  if (o.right !== false) b.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, g);
  if (o.left !== false) b.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, g);
  if (o.top !== false) b.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], o.topColor ?? color, g);
  if (o.bottom) b.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, g);
}

/** Caixa centrada em (cx, cy, cz) — útil para peças giradas. */
export function boxCentered(
  b: MeshBuilder, cx: number, cy: number, cz: number, w: number, h: number, d: number, color: number, o: BoxOpts = {},
): void {
  box(b, cx, cy - h / 2, cz, w, h, d, color, { bottom: true, ...o });
}

/** Moldura retangular (quatro caixas) — parapeitos, cercas baixas, bordas. */
export function frame(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, t: number, color: number,
  sides: { front?: boolean; back?: boolean; left?: boolean; right?: boolean } = {},
): void {
  if (sides.front !== false) box(b, cx, y0, cz + d / 2 - t / 2, w, h, t, color);
  if (sides.back !== false) box(b, cx, y0, cz - d / 2 + t / 2, w, h, t, color);
  if (sides.left !== false) box(b, cx - w / 2 + t / 2, y0, cz, t, h, d - 2 * t, color);
  if (sides.right !== false) box(b, cx + w / 2 - t / 2, y0, cz, t, h, d - 2 * t, color);
}

export interface CylOpts {
  group?: MatGroup;
  top?: boolean;
  bottom?: boolean;
  topColor?: number;
  /** Raio do topo (frustum). 0 = cone. */
  rTop?: number;
}

/** Cilindro/frustum vertical com base em y0. */
export function cylinder(
  b: MeshBuilder, cx: number, y0: number, cz: number, r: number, h: number, seg: number, color: number, o: CylOpts = {},
): void {
  if (r <= 0 || h <= 0) return;
  const g = o.group ?? 'base';
  const rt = o.rTop ?? r;
  const y1 = y0 + h;
  const inside: V3 = [cx, y0 + h / 2, cz];
  const n = Math.max(3, Math.round(seg));
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p0: V3 = [cx + r * c0, y0, cz + r * s0];
    const p1: V3 = [cx + r * c1, y0, cz + r * s1];
    if (rt > 0) {
      const q0: V3 = [cx + rt * c0, y1, cz + rt * s0];
      const q1: V3 = [cx + rt * c1, y1, cz + rt * s1];
      b.quad(p0, p1, q1, q0, color, g, inside);
      if (o.top !== false) b.tri([cx, y1, cz], q0, q1, o.topColor ?? color, g, inside);
    } else {
      b.tri(p0, p1, [cx, y1, cz], color, g, inside);
    }
    if (o.bottom) b.tri([cx, y0, cz], p0, p1, color, g, inside);
  }
}

export function cone(b: MeshBuilder, cx: number, y0: number, cz: number, r: number, h: number, seg: number, color: number, group: MatGroup = 'base'): void {
  cylinder(b, cx, y0, cz, r, h, seg, color, { rTop: 0, group });
}

/** Cilindro deitado ao longo do eixo X (ou Z), com centro em (cx, cy, cz). */
export function cylinderH(
  b: MeshBuilder, cx: number, cy: number, cz: number, r: number, len: number, seg: number, color: number,
  axis: 'x' | 'z' = 'x', group: MatGroup = 'base',
): void {
  b.push().translate(cx, cy, cz);
  if (axis === 'x') b.rotateZ(Math.PI / 2);
  else b.rotateX(Math.PI / 2);
  cylinder(b, 0, -len / 2, 0, r, len, seg, color, { bottom: true, group });
  b.pop();
}

/** Esfera low poly (UV). */
export function sphere(b: MeshBuilder, cx: number, cy: number, cz: number, r: number, color: number, seg = 7, rings = 4, group: MatGroup = 'base'): void {
  const inside: V3 = [cx, cy, cz];
  const pt = (i: number, j: number): V3 => {
    const th = (j / rings) * Math.PI;
    const ph = (i / seg) * Math.PI * 2;
    return [cx + r * Math.sin(th) * Math.cos(ph), cy + r * Math.cos(th), cz + r * Math.sin(th) * Math.sin(ph)];
  };
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      const a = pt(i, j), bb = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      if (j === 0) b.tri(a, c, d, color, group, inside);
      else if (j === rings - 1) b.tri(a, bb, c, color, group, inside);
      else b.quad(a, bb, c, d, color, group, inside);
    }
  }
}

/** Icosaedro (copas de árvore, pedras, fumaça). */
export function ico(b: MeshBuilder, cx: number, cy: number, cz: number, r: number, color: number, sy = 1, group: MatGroup = 'base'): void {
  const t = (1 + Math.sqrt(5)) / 2;
  const raw: V3[] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const k = r / Math.sqrt(1 + t * t);
  const v = raw.map(([x, y, z]) => [cx + x * k, cy + y * k * sy, cz + z * k] as V3);
  const f = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const inside: V3 = [cx, cy, cz];
  for (const [a, bb, c] of f) b.tri(v[a], v[bb], v[c], color, group, inside);
}

/**
 * Extrusão de um perfil convexo (no plano X/Y) ao longo de Z, de z0 a z1.
 * Base de telhados de duas águas, gambrel, abóbadas, dente-de-serra.
 */
export function extrudeProfile(
  b: MeshBuilder, profile: [number, number][], z0: number, z1: number, color: number,
  o: { capColor?: number; group?: MatGroup; caps?: boolean; bottom?: boolean; capGroup?: MatGroup } = {},
): void {
  const g = o.group ?? 'base';
  const n = profile.length;
  let cx = 0, cy = 0;
  for (const [x, y] of profile) {
    cx += x;
    cy += y;
  }
  const inside: V3 = [cx / n, cy / n, (z0 + z1) / 2];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = profile[i];
    const [bx, by] = profile[(i + 1) % n];
    // aresta da base (y mínimo em ambos) é omitida, salvo se pedido
    const isBottom = Math.abs(ay - by) < 1e-6 && ay <= Math.min(...profile.map((p) => p[1])) + 1e-6;
    if (isBottom && !o.bottom) continue;
    b.quad([ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1], color, g, inside);
  }
  if (o.caps !== false) {
    const cap = o.capColor ?? color;
    const cg = o.capGroup ?? g;
    b.poly(profile.map(([x, y]) => [x, y, z1] as V3), cap, cg, inside);
    b.poly(profile.map(([x, y]) => [x, y, z0] as V3), cap, cg, inside);
  }
}

/** Executa `fn` num sistema local em (cx, y0, cz) girado de forma que o eixo local Z = eixo pedido. */
export function along(b: MeshBuilder, cx: number, y0: number, cz: number, axis: 'x' | 'z', fn: () => void): void {
  b.push().translate(cx, y0, cz);
  if (axis === 'x') b.rotateY(Math.PI / 2);
  fn();
  b.pop();
}

/** Telhado de duas águas. A cumeeira segue o eixo `ridge`. */
export function gableRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number,
  o: { ridge?: 'x' | 'z'; gableColor?: number; overhang?: number } = {},
): void {
  const ridge = o.ridge ?? (w >= d ? 'x' : 'z');
  const ov = o.overhang ?? 0.3;
  const span = (ridge === 'x' ? d : w) + ov * 2;
  const len = (ridge === 'x' ? w : d) + ov * 2;
  along(b, cx, y0, cz, ridge, () => {
    // local: Z = cumeeira, X = vão
    const half = span / 2;
    const prof: [number, number][] = [[-half, 0], [half, 0], [0, h]];
    // águas
    extrudeProfile(b, prof, -len / 2, len / 2, color, { caps: false });
    // oitões no plano da parede (sem beiral)
    const g = o.gableColor ?? color;
    const wh = span / 2 - ov;
    const hz = len / 2 - ov;
    const gh = h * (wh / half);
    b.tri([-wh, 0, hz], [wh, 0, hz], [0, gh, hz], g, 'base', [0, 0, 0]);
    b.tri([-wh, 0, -hz], [wh, 0, -hz], [0, gh, -hz], g, 'base', [0, 0, 0]);
    // faixa de beiral
    b.quad([-half, 0, -len / 2], [half, 0, -len / 2], [half, 0, len / 2], [-half, 0, len / 2], color, 'base', [0, 1, 0]);
  });
}

/** Telhado de quatro águas (ridgeRatio 0 = pirâmide). */
export function hipRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number,
  o: { overhang?: number; ridgeRatio?: number } = {},
): void {
  const ov = o.overhang ?? 0.3;
  const W = w + ov * 2, D = d + ov * 2;
  const long = Math.max(W, D), short = Math.min(W, D);
  const ridgeLen = Math.max(0, (long - short) * (o.ridgeRatio ?? 1));
  const x0 = cx - W / 2, x1 = cx + W / 2, z0 = cz - D / 2, z1 = cz + D / 2, y1 = y0 + h;
  const inside: V3 = [cx, y0 + h * 0.3, cz];
  const rA: V3 = W >= D ? [cx - ridgeLen / 2, y1, cz] : [cx, y1, cz - ridgeLen / 2];
  const rB: V3 = W >= D ? [cx + ridgeLen / 2, y1, cz] : [cx, y1, cz + ridgeLen / 2];
  const c00: V3 = [x0, y0, z0], c10: V3 = [x1, y0, z0], c11: V3 = [x1, y0, z1], c01: V3 = [x0, y0, z1];
  if (W >= D) {
    b.quad(c01, c11, rB, rA, color, 'base', inside); // frente
    b.quad(c10, c00, rA, rB, color, 'base', inside); // fundo
    b.tri(c00, c01, rA, color, 'base', inside);
    b.tri(c11, c10, rB, color, 'base', inside);
  } else {
    b.quad(c11, c10, rA, rB, color, 'base', inside); // direita
    b.quad(c00, c01, rB, rA, color, 'base', inside); // esquerda
    b.tri(c01, c11, rB, color, 'base', inside);
    b.tri(c10, c00, rA, color, 'base', inside);
  }
  b.quad(c00, c10, c11, c01, color, 'base', [cx, y0 + 1, cz]);
}

/** Telhado de uma água (cai para -Z por padrão, ou para `dir`). */
export function shedRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number,
  o: { dir?: 'z' | '-z' | 'x' | '-x'; wallColor?: number; overhang?: number } = {},
): void {
  const ov = o.overhang ?? 0.25;
  const dir = o.dir ?? '-z';
  const axis = dir === 'z' || dir === '-z' ? 'x' : 'z';
  const span = (axis === 'x' ? d : w) + ov * 2;
  const len = (axis === 'x' ? w : d) + ov * 2;
  const flip = dir === '-z' || dir === 'x' ? 1 : -1;
  along(b, cx, y0, cz, axis, () => {
    const half = span / 2;
    const prof: [number, number][] = [[-half, 0], [half, 0], [flip * half, h]];
    extrudeProfile(b, prof, -len / 2, len / 2, color, { capColor: o.wallColor ?? color });
  });
}

/** Mansarda: frustum íngreme + topo plano/baixo. */
export function mansardRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number, topColor: number,
): void {
  const inset = Math.min(w, d) * 0.18;
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const y1 = y0 + h;
  const i0 = x0 + inset, i1 = x1 - inset, k0 = z0 + inset, k1 = z1 - inset;
  const inside: V3 = [cx, y0 + h / 2, cz];
  b.quad([x0, y0, z1], [x1, y0, z1], [i1, y1, k1], [i0, y1, k1], color, 'base', inside);
  b.quad([x1, y0, z0], [x0, y0, z0], [i0, y1, k0], [i1, y1, k0], color, 'base', inside);
  b.quad([x1, y0, z1], [x1, y0, z0], [i1, y1, k0], [i1, y1, k1], color, 'base', inside);
  b.quad([x0, y0, z0], [x0, y0, z1], [i0, y1, k1], [i0, y1, k0], color, 'base', inside);
  b.quad([i0, y1, k1], [i1, y1, k1], [i1, y1, k0], [i0, y1, k0], topColor, 'base', [cx, y0, cz]);
}

/** Telhado de celeiro (gambrel). Cumeeira ao longo de `ridge`. */
export function gambrelRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number,
  o: { ridge?: 'x' | 'z'; gableColor?: number; overhang?: number } = {},
): void {
  const ridge = o.ridge ?? (w >= d ? 'x' : 'z');
  const ov = o.overhang ?? 0.25;
  const span = (ridge === 'x' ? d : w) + ov * 2;
  const len = (ridge === 'x' ? w : d) + ov * 2;
  along(b, cx, y0, cz, ridge, () => {
    const s = span / 2;
    const prof: [number, number][] = [[-s, 0], [s, 0], [s * 0.62, h * 0.62], [0, h], [-s * 0.62, h * 0.62]];
    extrudeProfile(b, prof, -len / 2, len / 2, color, { capColor: o.gableColor ?? color });
  });
}

/** Abóbada (meio cilindro) — estufas, galerias, hangares. */
export function vaultRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number,
  o: { ridge?: 'x' | 'z'; seg?: number; group?: MatGroup; capColor?: number; capGroup?: MatGroup } = {},
): void {
  const ridge = o.ridge ?? (w >= d ? 'x' : 'z');
  const span = ridge === 'x' ? d : w;
  const len = ridge === 'x' ? w : d;
  const seg = o.seg ?? 6;
  along(b, cx, y0, cz, ridge, () => {
    const prof: [number, number][] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI;
      prof.push([Math.cos(a) * span / 2, Math.sin(a) * h]);
    }
    extrudeProfile(b, prof, -len / 2, len / 2, color, { group: o.group, capColor: o.capColor, capGroup: o.capGroup });
  });
}

/** Telhado dente-de-serra: `n` dentes ao longo de X, com faixa envidraçada vertical. */
export function sawtoothRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, n: number, color: number, glass: number,
): void {
  const tw = w / n;
  for (let i = 0; i < n; i++) {
    const x0 = cx - w / 2 + i * tw;
    along(b, x0 + tw / 2, y0, cz, 'z', () => {
      const prof: [number, number][] = [[-tw / 2, 0], [tw / 2, 0], [tw / 2, h]];
      extrudeProfile(b, prof, -d / 2, d / 2, color);
    });
    // vidro na face vertical (voltada para +X)
    b.quad([x0 + tw + 0.02, y0 + h * 0.1, cz + d / 2 - 0.2], [x0 + tw + 0.02, y0 + h * 0.1, cz - d / 2 + 0.2],
      [x0 + tw + 0.02, y0 + h * 0.9, cz - d / 2 + 0.2], [x0 + tw + 0.02, y0 + h * 0.9, cz + d / 2 - 0.2], glass, 'glass', [x0, y0, cz]);
  }
}

const up = new Vector3(0, 1, 0);
const tmpA = new Vector3(), tmpB = new Vector3(), tmpX = new Vector3(), tmpZ = new Vector3();
const basis = new Matrix4();

/** Viga de seção quadrada entre dois pontos. */
export function beam(b: MeshBuilder, a: V3, c: V3, t: number, color: number, group: MatGroup = 'base'): void {
  tmpA.set(a[0], a[1], a[2]);
  tmpB.set(c[0], c[1], c[2]);
  const dir = tmpB.sub(tmpA);
  const len = dir.length();
  if (len < 1e-4) return;
  dir.normalize();
  const ref = Math.abs(dir.dot(up)) > 0.95 ? tmpX.set(1, 0, 0) : up;
  tmpZ.crossVectors(ref, dir).normalize(); // perpendicular
  const xAxis = new Vector3().crossVectors(dir, tmpZ).normalize();
  basis.makeBasis(xAxis, dir, tmpZ);
  basis.setPosition(a[0], a[1], a[2]);
  b.push().multiply(basis);
  box(b, 0, 0, 0, t, len, t, color, { group, bottom: true });
  b.pop();
}

/** Torre treliçada de 4 pernas (sondas, castelete de mina, antenas). */
export function lattice(
  b: MeshBuilder, cx: number, y0: number, cz: number, baseW: number, topW: number, h: number, levels: number, t: number, color: number,
  braces = true,
): void {
  const corner = (y: number, sx: number, sz: number): V3 => {
    const k = (y - y0) / h;
    const hw = (baseW + (topW - baseW) * k) / 2;
    return [cx + sx * hw, y, cz + sz * hw];
  };
  const sides: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of sides) beam(b, corner(y0, sx, sz), corner(y0 + h, sx, sz), t, color);
  for (let l = 1; l <= levels; l++) {
    const ya = y0 + (h * (l - 1)) / levels, yb = y0 + (h * l) / levels;
    for (let i = 0; i < 4; i++) {
      const [sx, sz] = sides[i], [tx, tz] = sides[(i + 1) % 4];
      beam(b, corner(yb, sx, sz), corner(yb, tx, tz), t * 0.7, color);
      if (braces && b.lod === 0) beam(b, corner(ya, sx, sz), corner(yb, tx, tz), t * 0.5, color);
    }
  }
}

/** Quad fino com orientação explícita (janelas, letreiros) no plano Z = z, voltado para +Z. */
export function panelZ(b: MeshBuilder, cx: number, cy: number, z: number, w: number, h: number, color: number, group: MatGroup = 'base'): void {
  b.quad([cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z], color, group);
}

/* ============================================================== rodada 3 · pacote H
 * Primitivas de identidade de estilo. Todas são low poly, com número de segmentos limitado
 * (curvas com no máximo 4 segmentos no LOD0 e 2 no LOD1) e decidem sozinhas o que desenhar
 * em cada LOD a partir de `b.lod`. Os orçamentos de triângulos estão em `PRIMITIVE_BUDGET`
 * e são verificados em `test/primitives.test.ts`.
 */

/**
 * Orçamento máximo de triângulos de cada primitiva nova, por LOD ([LOD0, LOD1, LOD2]).
 * Para as primitivas repetidas (brise, escada de incêndio, pilotis, número), o valor é o
 * teto da chamada inteira, já com os limites internos de repetição aplicados.
 */
export const PRIMITIVE_BUDGET = {
  hanokRoof: [128, 50, 12],
  brise: [144, 72, 0],
  fireEscape: [24 * 20 + 16, 24 * 16, 0],
  pilotis: [192, 108, 32],
  decoCrown: [60, 44, 30],
  giantNumber: [56, 56, 56],
  woodenWaterTank: [60, 30, 12],
} as const;

/** Face de um retângulo em planta (frente = +Z, como no resto da gramática). */
export type FaceSide = 'front' | 'back' | 'left' | 'right';

/**
 * Executa `fn` no sistema local de uma face de um volume retangular: X local corre ao longo
 * da face (de -span/2 a +span/2, da esquerda para a direita de quem olha a fachada), Y para
 * cima a partir de `y0`, e Z local = 0 no plano da parede, crescendo para fora.
 * É o sistema esperado por `brise`, `fireEscape` e `giantNumber`.
 *
 * @example
 * // brises verticais na fachada lateral direita de uma torre 12×16 m, do 1º ao 9º andar
 * onFace(b, { cx: 0, cz: -2, w: 12, d: 16 }, 'right', 0, (span) => {
 *   brise(b, span, 3, 9 * 3, { dir: 'vertical', color: pal.trim });
 * });
 */
export function onFace(
  b: MeshBuilder, rect: { cx: number; cz: number; w: number; d: number }, face: FaceSide, y0: number, fn: (span: number) => void,
): void {
  b.push();
  switch (face) {
    case 'front': b.translate(rect.cx, y0, rect.cz + rect.d / 2); break;
    case 'back': b.translate(rect.cx, y0, rect.cz - rect.d / 2).rotateY(Math.PI); break;
    case 'right': b.translate(rect.cx + rect.w / 2, y0, rect.cz).rotateY(Math.PI / 2); break;
    case 'left': b.translate(rect.cx - rect.w / 2, y0, rect.cz).rotateY(-Math.PI / 2); break;
  }
  fn(face === 'front' || face === 'back' ? rect.w : rect.d);
  b.pop();
}

/* -------------------------------------------------------------- telhado hanok */

export interface HanokOpts {
  /** Eixo da cumeeira (padrão: o lado maior). */
  ridge?: 'x' | 'z';
  /** Beiral (m) além das paredes, nas quatro águas. O chamador limita à divisa. Padrão 0,6. */
  overhang?: number;
  /** Segmentos da curva do beiral no LOD0 (3 ou 4; o LOD1 usa 2). Padrão 3. */
  segments?: number;
  /** Quanto os cantos do beiral sobem (m). Padrão: 45 % da altura, até 1,1 m. */
  lift?: number;
  /** Cor da cumeeira saliente (argamassa clara). Padrão: a cor do telhado clareada. */
  ridgeColor?: number;
  /** Cor do forro sob o beiral. Padrão: a cor do telhado escurecida. */
  soffitColor?: number;
}

/** Altura da cumeeira saliente do hanok (soma-se à altura `h` das águas). */
export const HANOK_RIDGE_H = 0.32;

/**
 * Telhado coreano (hanok, quatro águas): as águas são côncavas (beiral quase plano que
 * empina perto da cumeeira, em 3–4 segmentos), os cantos do beiral sobem e a cumeeira é
 * uma viga saliente com as pontas levantadas. Base em `y0`, centrado em (cx, cz) sobre o
 * volume `w`×`d` (sem o beiral). Retorna a cota mais alta (topo da cumeeira).
 *
 * LOD0 ≤ 100 triângulos com 3 segmentos (≤ 128 com 4), LOD1 ≤ 50 (2 segmentos), LOD2 = quatro águas simples com a mesma
 * altura total (silhueta estável).
 *
 * @example
 * const top = hanokRoof(b, 0, 3.2, 0, 10, 7, 2.2, 0x3f555a, { overhang: 0.6, ridgeColor: 0xe8e4da });
 */
export function hanokRoof(
  b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, color: number, o: HanokOpts = {},
): number {
  const ov = Math.max(0, o.overhang ?? 0.6);
  const ridgeTop = y0 + h + HANOK_RIDGE_H;
  if (b.lod >= 2) {
    hipRoof(b, cx, y0, cz, w, d, h + HANOK_RIDGE_H, color, { overhang: ov, ridgeRatio: 0.7 });
    return ridgeTop;
  }
  const ridge = o.ridge ?? (w >= d ? 'x' : 'z');
  const nt = b.lod === 0 ? Math.min(4, Math.max(3, Math.round(o.segments ?? 3))) : 2;
  const nsLong = b.lod === 0 ? 4 : 2;
  const lift = o.lift ?? Math.min(1.1, h * 0.45);
  const rc = o.ridgeColor ?? ridgeShade(color, 0.28);
  const sc = o.soffitColor ?? ridgeShade(color, -0.12);
  // local (via along): Z = cumeeira, X = vão
  const Ls = (ridge === 'x' ? d : w) / 2 + ov;
  const Lr = (ridge === 'x' ? w : d) / 2 + ov;
  const rl = Math.max(0, Math.min(Lr - 0.3, Math.max(Lr - Ls, Lr * 0.35)));
  const f = (t: number) => Math.pow(t, 2);
  const inside: V3 = [0, -50, 0];
  along(b, cx, y0, cz, ridge, () => {
    type Edge = (s: number) => V3;
    const surf = (E: Edge, R: Edge, ns: number, apex: boolean) => {
      const P = (s: number, t: number): V3 => {
        const e = E(s), r = R(s);
        return [e[0] + (r[0] - e[0]) * t, e[1] + (h - e[1]) * f(t), e[2] + (r[2] - e[2]) * t];
      };
      for (let i = 0; i < ns; i++) {
        const s0 = -1 + (2 * i) / ns, s1 = -1 + (2 * (i + 1)) / ns;
        for (let j = 0; j < nt; j++) {
          const t0 = j / nt, t1 = (j + 1) / nt;
          if (apex && j === nt - 1) b.tri(P(s0, t0), P(s1, t0), P(0, 1), color, 'base', inside);
          else b.quad(P(s0, t0), P(s1, t0), P(s1, t1), P(s0, t1), color, 'base', inside);
        }
      }
    };
    for (const sx of [-1, 1]) {
      // águas longas (paralelas à cumeeira)
      surf((s) => [sx * Ls, lift * s * s, s * Lr], (s) => [0, h, s * rl], nsLong, false);
    }
    for (const sz of [-1, 1]) {
      // águas das pontas (tacaniças), fechando num ponto da cumeeira
      surf((s) => [s * Ls, lift * s * s, sz * Lr], () => [0, h, sz * rl], 2, true);
    }
    // forro sob o beiral
    b.quad([-Ls, 0, -Lr], [Ls, 0, -Lr], [Ls, 0, Lr], [-Ls, 0, Lr], sc, 'base', [0, 1, 0]);
    // cumeeira saliente com as pontas levantadas
    const rw = 0.34, ext = 0.25;
    box(b, 0, h - 0.06, 0, rw, HANOK_RIDGE_H + 0.06, 2 * (rl + ext), rc, { top: true });
    if (b.lod === 0) {
      for (const sz of [-1, 1]) {
        b.push().translate(0, h + HANOK_RIDGE_H * 0.5, sz * (rl + ext)).rotateX(sz * 0.6);
        box(b, 0, 0, 0, rw * 1.1, HANOK_RIDGE_H * 0.9, 0.5, rc);
        b.pop();
      }
    }
  });
  return ridgeTop;
}

function ridgeShade(hex: number, dl: number): number {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, bl = hex & 255;
  const k = (v: number) => Math.round(Math.min(255, Math.max(0, dl >= 0 ? v + (255 - v) * dl : v * (1 + dl))));
  return (k(r) << 16) | (k(g) << 8) | k(bl);
}

/* -------------------------------------------------------------------- brises */

export interface BriseOpts {
  /** Lâminas verticais (aletas) ou horizontais (quebra-sol em faixas). */
  dir: 'vertical' | 'horizontal';
  color: number;
  /** Passo entre lâminas (m). Padrão 1,2 (vertical) ou 0,75 (horizontal). */
  spacing?: number;
  /** Profundidade da lâmina, para fora da parede (m). Padrão 0,55. */
  depth?: number;
  /** Espessura da lâmina (m). Padrão 0,1. */
  thickness?: number;
  /** Afastamento da parede (m), para não brigar com o vidro. Padrão 0,05. */
  gap?: number;
}

/** Máximo de lâminas por chamada (o passo cresce se a face for maior). */
export const BRISE_MAX = 24;

/**
 * Brise-soleil sobre uma face, no sistema de `onFace` (X ao longo da face, Z para fora).
 * Cobre a faixa de `span` m × `h` m a partir de `y` (relativo ao `y0` de `onFace`).
 * Cada lâmina tem 3 faces visíveis (6 triângulos); no máximo `BRISE_MAX` lâminas.
 * LOD1 desenha uma lâmina sim, outra não; LOD2 não desenha nada (cabe na caixa do volume).
 * Projeta `gap + depth` m para fora: o chamador confere a folga até a divisa (`faceRoom`).
 *
 * @example
 * onFace(b, rect, 'front', 0, (span) => brise(b, span, 3, 24, { dir: 'vertical', color: pal.trim }));
 */
export function brise(b: MeshBuilder, span: number, y: number, h: number, o: BriseOpts): void {
  if (b.lod >= 2 || span <= 0 || h <= 0) return;
  const depth = o.depth ?? 0.55, t = o.thickness ?? 0.1, gap = o.gap ?? 0.05;
  const z0 = gap, z1 = gap + depth;
  const vertical = o.dir === 'vertical';
  const len = vertical ? span : h;
  let step = o.spacing ?? (vertical ? 1.2 : 0.75);
  let n = Math.max(1, Math.floor(len / step));
  if (n > BRISE_MAX) {
    n = BRISE_MAX;
    step = len / n;
  }
  const c = o.color;
  for (let i = 0; i < n; i++) {
    if (b.lod === 1 && i % 2 === 1) continue;
    if (vertical) {
      const x = -span / 2 + (i + 0.5) * (span / n);
      const xa = x - t / 2, xb = x + t / 2, ya = y, yb = y + h;
      b.quad([xa, ya, z1], [xb, ya, z1], [xb, yb, z1], [xa, yb, z1], c); // frente
      b.quad([xb, ya, z1], [xb, ya, z0], [xb, yb, z0], [xb, yb, z1], c); // lado +x
      b.quad([xa, ya, z0], [xa, ya, z1], [xa, yb, z1], [xa, yb, z0], c); // lado -x
    } else {
      const yy = y + (i + 0.5) * (h / n);
      const ya = yy - t / 2, yb = yy + t / 2, xa = -span / 2, xb = span / 2;
      b.quad([xa, ya, z1], [xb, ya, z1], [xb, yb, z1], [xa, yb, z1], c); // frente
      b.quad([xa, yb, z1], [xb, yb, z1], [xb, yb, z0], [xa, yb, z0], c); // topo
      b.quad([xa, ya, z0], [xb, ya, z0], [xb, ya, z1], [xa, ya, z1], c); // fundo (visto da rua)
    }
  }
}

/* --------------------------------------------------------- escada de incêndio */

export interface FireEscapeOpts {
  color: number;
  /** Largura dos patamares (m). Padrão 3. */
  width?: number;
  /** Profundidade dos patamares, para fora da parede (m). Padrão 1,1. */
  depth?: number;
  /** Primeiro andar com patamar (o térreo fica livre). Padrão 1. */
  fromFloor?: number;
}

/** Máximo de patamares por escada (torres médias). */
export const FIRE_ESCAPE_MAX_FLOORS = 24;

/**
 * Escada de incêndio metálica (Nova York) presa a uma face, no sistema de `onFace`:
 * um patamar com guarda-corpo por andar e lances inclinados em zigue-zague entre eles,
 * centrados em `x`. `floors` andares de `fh` m a partir de y = 0 (o `y0` de `onFace`).
 * Por andar: patamar 10 + guarda-corpo 4 + lance 6 = 20 triângulos (LOD0), mais 2 montantes
 * (16). LOD1: patamar e lance; LOD2: nada. No máximo `FIRE_ESCAPE_MAX_FLOORS` patamares.
 * Projeta `depth` m para fora da parede: o chamador confere a folga (`faceRoom`).
 *
 * @example
 * // escada na empena esquerda de um prédio de 8 andares com pé-direito de 3 m
 * onFace(b, rect, 'left', 0, () => fireEscape(b, 0, 8, 3, { color: pal.dark }));
 */
export function fireEscape(b: MeshBuilder, x: number, floors: number, fh: number, o: FireEscapeOpts): void {
  if (b.lod >= 2 || floors < 2) return;
  const w = o.width ?? 3, dep = o.depth ?? 1.1, c = o.color;
  const from = Math.max(1, o.fromFloor ?? 1);
  const last = Math.min(floors - 1, from + FIRE_ESCAPE_MAX_FLOORS - 1);
  const xa = x - w / 2, xb = x + w / 2;
  for (let i = from; i <= last; i++) {
    const y = i * fh;
    box(b, x, y - 0.12, dep / 2, w, 0.12, dep, c, { back: false, bottom: true });
    if (b.lod === 0) {
      // guarda-corpo: duas barras finas na frente
      for (const hy of [0.5, 0.95]) b.quad([xa, y + hy, dep], [xb, y + hy, dep], [xb, y + hy + 0.05, dep], [xa, y + hy + 0.05, dep], c);
    }
    if (i < last) {
      // lance em zigue-zague até o patamar de cima, na metade externa do patamar
      const left = (i - from) % 2 === 0;
      const sx0 = left ? xa + 0.25 : xb - 0.25, sx1 = left ? xb - 0.25 : xa + 0.25;
      const za = dep * 0.5, zb = dep - 0.06;
      const p0: V3 = [sx0, y, za], p1: V3 = [sx1, y + fh - 0.12, za], p2: V3 = [sx1, y + fh - 0.12, zb], p3: V3 = [sx0, y, zb];
      b.quad(p0, p1, p2, p3, c, 'base', [x, y - 5, dep * 0.75]);
      b.quad(p0, p1, p2, p3, c, 'base', [x, y + fh + 5, dep * 0.75]);
      if (b.lod === 0) b.quad([sx0, y, zb], [sx1, y + fh - 0.12, zb], [sx1, y + fh + 0.6, zb], [sx0, y + 0.72, zb], c, 'base', [x, y, 0]);
    }
  }
  if (b.lod === 0) {
    const yTop = last * fh + 1;
    for (const px of [xa + 0.05, xb - 0.05]) box(b, px, from * fh - 0.12, dep - 0.05, 0.08, yTop - from * fh + 0.12, 0.08, c, { top: false });
  }
}

/* ------------------------------------------------------------------- pilotis */

export interface PilotisOpts {
  color: number;
  /** Passo alvo entre colunas (m). Padrão 5. */
  spacing?: number;
  /** Lado (ou diâmetro) da coluna (m). Padrão 0,45. */
  size?: number;
  /** Colunas cilíndricas de 6 lados (12 tri.) em vez de prismas quadrados (8 tri.). */
  round?: boolean;
  /** Recuo das colunas em relação às bordas da laje (m). Padrão 0,6. */
  inset?: number;
}

/**
 * Pilotis: grade de colunas de altura `h` a partir de `y0` sob uma laje `w`×`d` centrada em
 * (cx, cz) (o térreo livre do modernismo). No máximo 4×4 colunas no LOD0 (3×3 no LOD1 e
 * só os 4 cantos no LOD2); colunas sem tampas: ≤ 192 triângulos (redondas) ou 128 (quadradas). A laje em si fica a cargo do chamador.
 *
 * @example
 * // bloco mid-century erguido 3,5 m sobre pilotis
 * pilotis(b, 0, 0, 0, 18, 10, 3.5, { color: pal.trim, round: true });
 * buildVolume(ctx, { cx: 0, cz: 0, w: 18, d: 10, y: 3.5, floors: 6, ... });
 */
export function pilotis(b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, h: number, o: PilotisOpts): void {
  if (h <= 0) return;
  const s = o.size ?? 0.45, ins = o.inset ?? 0.6, step = o.spacing ?? 5;
  const cap = b.lod === 0 ? 4 : b.lod === 1 ? 3 : 2;
  const nx = Math.min(cap, Math.max(2, Math.round((w - 2 * ins) / step) + 1));
  const nz = Math.min(cap, Math.max(2, Math.round((d - 2 * ins) / step) + 1));
  const ux = Math.max(0, w / 2 - ins - s / 2), uz = Math.max(0, d / 2 - ins - s / 2);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const x = cx - ux + (2 * ux * i) / (nx - 1), z = cz - uz + (2 * uz * j) / (nz - 1);
      if (o.round && b.lod < 2) cylinder(b, x, y0, z, s / 2, h, 6, o.color, { top: false });
      else box(b, x, y0, z, s, h, s, o.color, { top: false });
    }
  }
}

/* ---------------------------------------------------------- coroa Art Déco */

export interface DecoCrownOpts {
  /** Cor dos degraus (pedra/argamassa). */
  color: number;
  /** Cor dos raios do leque (dourado, por exemplo). */
  accent: number;
  /** Segunda cor dos raios (alterna com `accent`). Padrão: `color`. */
  accent2?: number;
  /** Altura total da coroa sem o pináculo (m). Padrão: 45 % do lado menor, de 3 a 9 m. */
  h?: number;
  /** Degraus (2 ou 3). Padrão 3. */
  tiers?: number;
  /** Leque (sunburst) de frente e de fundo sobre o último degrau. Padrão true. */
  fan?: boolean;
  /** Pináculo no topo. Padrão true. */
  spire?: boolean;
}

/**
 * Coroa Art Déco: degraus recuados (zigurate) sobre o topo `w`×`d` de uma torre, com um
 * leque semicircular de raios alternados (visível de frente e de fundo) e um pináculo.
 * Base em `y0`. Retorna a cota mais alta. LOD0 ≤ 60 triângulos; LOD1 sem pináculo e com
 * leque de 3 raios (≤ 44); LOD2 só os degraus (≤ 30).
 *
 * @example
 * const top = decoCrown(b, tower.cx, roofY, tower.cz, tower.w, tower.d, { color: pal.trim, accent: 0xc9a14e });
 */
export function decoCrown(b: MeshBuilder, cx: number, y0: number, cz: number, w: number, d: number, o: DecoCrownOpts): number {
  const tiers = Math.min(3, Math.max(2, Math.round(o.tiers ?? 3)));
  const H = o.h ?? Math.min(9, Math.max(3, Math.min(w, d) * 0.45));
  const th = H / (tiers + 1.2);
  let y = y0, tw = w, td = d;
  for (let i = 0; i < tiers; i++) {
    tw *= 0.78;
    td *= 0.78;
    box(b, cx, y, cz, tw, th, td, i % 2 ? ridgeShade(o.color, -0.06) : o.color);
    y += th;
  }
  let top = y;
  if (b.lod < 2 && o.fan !== false) {
    // leque: semicírculo vertical de `n` raios, como uma placa de 0,3 m de espessura
    const n = b.lod === 0 ? 5 : 3;
    const r = Math.min(tw * 0.48, H * 0.55);
    const t = Math.min(0.3, td * 0.3);
    const a2 = o.accent2 ?? o.color;
    const ctr: V3 = [cx, y, cz];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
      const p0x = cx + Math.cos(a0) * r, p0y = y + Math.sin(a0) * r;
      const p1x = cx + Math.cos(a1) * r, p1y = y + Math.sin(a1) * r;
      const col = i % 2 ? a2 : o.accent;
      for (const sz of [-1, 1]) b.tri([cx, y, cz + sz * t / 2], [p0x, p0y, cz + sz * t / 2], [p1x, p1y, cz + sz * t / 2], col, 'base', ctr);
      b.quad([p0x, p0y, cz - t / 2], [p1x, p1y, cz - t / 2], [p1x, p1y, cz + t / 2], [p0x, p0y, cz + t / 2], o.color, 'base', ctr);
    }
    top = y + r;
    if (b.lod === 0 && o.spire !== false) {
      cylinder(b, cx, top - 0.2, cz, 0.25, Math.max(1.5, H * 0.5), 4, o.accent, { rTop: 0 });
      top += Math.max(1.5, H * 0.5) - 0.2;
    }
  }
  return top;
}

/* ---------------------------------------------------- número gigante de empena */

/** Segmentos acesos de cada dígito (a b c d e f g), à moda do display de 7 segmentos. */
const SEG7: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g',
};

export interface GiantNumberOpts {
  /** Grupo do material: `neon` (brilha à noite, padrão) ou `base` (pintado na cor da parede). */
  group?: MatGroup;
  /** Espessura do traço, em fração da altura. Padrão 0,14. */
  stroke?: number;
  /** Afastamento da parede (m), contra z-fighting. Padrão 0,04. */
  gap?: number;
}

/** Máximo de caracteres de `giantNumber`. */
export const GIANT_NUMBER_MAX = 4;

/**
 * Número gigante de empena (apateu coreano: "101", "203"...), em quads de 7 segmentos,
 * no plano Z = gap do sistema de `onFace`, voltado para fora. Centrado em `cx`, com a base
 * em `y` e altura `h`. Aceita dígitos e "-", até `GIANT_NUMBER_MAX` caracteres
 * (≤ 14 triângulos por dígito; o mesmo em todos os LODs, pois é marca de longe).
 * Retorna a largura total ocupada (m).
 *
 * @example
 * // "103" na empena direita, perto do topo, em neon na cor de destaque
 * onFace(b, rect, 'right', 0, (span) => giantNumber(b, 103, 0, roofY - 6, 4.5, pal.accent));
 */
export function giantNumber(b: MeshBuilder, value: string | number, cx: number, y: number, h: number, color: number, o: GiantNumberOpts = {}): number {
  const text = String(value).slice(0, GIANT_NUMBER_MAX);
  const g = o.group ?? 'neon';
  const z = o.gap ?? 0.04;
  const t = h * (o.stroke ?? 0.14);
  const dw = h * 0.56, sp = h * 0.22;
  const total = text.length * dw + (text.length - 1) * sp;
  const rect = (xa: number, ya: number, xb: number, yb: number) => b.quad([xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z], color, g);
  for (let k = 0; k < text.length; k++) {
    const segs = SEG7[text[k]];
    if (!segs) continue;
    const x0 = cx - total / 2 + k * (dw + sp), x1 = x0 + dw;
    const ym = y + h / 2;
    for (const s of segs) {
      switch (s) {
        case 'a': rect(x0, y + h - t, x1, y + h); break;
        case 'g': rect(x0, ym - t / 2, x1, ym + t / 2); break;
        case 'd': rect(x0, y, x1, y + t); break;
        // verticais cobrem os cantos (o "1" vira um traço contínuo); sobreposição na mesma cor
        case 'f': rect(x0, ym, x0 + t, y + h); break;
        case 'b': rect(x1 - t, ym, x1, y + h); break;
        case 'e': rect(x0, y, x0 + t, ym); break;
        case 'c': rect(x1 - t, y, x1, ym); break;
      }
    }
  }
  return total;
}

/* --------------------------------------------- caixa d'água de madeira (NY) */

export interface WoodenTankOpts {
  /** Madeira do barril. */
  wood: number;
  /** Aço das pernas. */
  steel: number;
  /** Chapéu cônico. Padrão: madeira escurecida. */
  roof?: number;
}

/** Altura total de `woodenWaterTank` com escala 1 (pernas 1,8 + barril 2,2 + chapéu 0,9). */
export const WOODEN_TANK_H = 4.9;

/**
 * Caixa d'água de madeira sobre pernas de aço, à moda dos telhados de Nova York: barril
 * levemente cônico, chapéu cônico e quatro pernas. Base em (x, y, z), raio 1,1·s, altura
 * total `WOODEN_TANK_H`·s. Retorna a cota do topo. LOD0 ≤ 60 triângulos; LOD1 ≤ 30
 * (5 lados, 2 pernas largas); LOD2: um prisma com a mesma altura.
 *
 * @example
 * const top = woodenWaterTank(b, x, roofY, z, 0.85, { wood: pal.wood, steel: pal.steel });
 */
export function woodenWaterTank(b: MeshBuilder, x: number, y: number, z: number, s: number, o: WoodenTankOpts): number {
  const r = 1.1 * s, legH = 1.8 * s, barH = 2.2 * s, capH = 0.9 * s;
  const top = y + WOODEN_TANK_H * s;
  const roofC = o.roof ?? ridgeShade(o.wood, -0.35);
  if (b.lod >= 2) {
    cylinder(b, x, y, z, r, WOODEN_TANK_H * s, 4, o.wood, { rTop: r * 0.45, top: true });
    return top;
  }
  if (b.lod === 0) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(b, x + sx * r * 0.62, y, z + sz * r * 0.62, 0.16 * s, legH, 0.16 * s, o.steel, { top: false });
  } else {
    box(b, x, y, z, r * 1.4, legH, 0.18 * s, o.steel, { top: false });
    box(b, x, y, z, 0.18 * s, legH, r * 1.4, o.steel, { top: false, front: false, back: false });
  }
  const seg = b.lod === 0 ? 7 : 5;
  cylinder(b, x, y + legH, z, r, barH, seg, o.wood, { rTop: r * 0.93, top: false });
  cylinder(b, x, y + legH + barH, z, r * 1.02, capH, seg, roofC, { rTop: 0 });
  return top;
}
