import type { MeshBuilder, V3 } from '../geom/MeshBuilder';
import { beam, box, boxCentered, cone, cylinder, cylinderH, ico, lattice, sphere } from '../geom/primitives';
import type { Rng } from '../rng';
import type { Palette } from '../styles';
import { shade } from '../styles';

/**
 * Adereços low poly reutilizáveis. Todos apoiados no chão (y0) salvo indicação.
 *
 * LOD (rodada 3, pacote C): o LOD0 é a referência e não muda. No LOD1 os adereços de chão
 * ficam com menos peças e no máximo 8 segmentos (veículos e animais viram uma caixa, pilhas
 * viram um bloco, rodas e detalhes somem); no LOD2 os pequenos (< 2 m) somem. Os sorteios do
 * `rng` recebido são sempre os mesmos em todos os LODs em que o adereço aparece, para não
 * deslocar os sorteios seguintes do chamador.
 */

/** Segmentos de uma curva conforme o LOD (cheio no LOD0, `lod1` no LOD1/2). */
function seg(b: MeshBuilder, lod0: number, lod1: number): number {
  return b.lod === 0 ? lod0 : lod1;
}

/** Raio da copa de `tree` (para manter a árvore dentro do lote). */
export function treeCrown(h: number, kind: 'round' | 'pine' | 'poplar' = 'round'): number {
  return h * (kind === 'pine' ? 0.32 : kind === 'poplar' ? 0.22 : 0.33);
}

export function tree(b: MeshBuilder, pal: Palette, x: number, z: number, h: number, kind: 'round' | 'pine' | 'poplar' = 'round', y0 = 0): void {
  const leaf = kind === 'pine' ? pal.leafDark : pal.leaf;
  if (b.lod >= 2) {
    cone(b, x, y0, z, h * 0.3, h, 4, leaf);
    return;
  }
  cylinder(b, x, y0, z, h * 0.06, h * 0.4, 5, pal.wood, { top: false });
  if (kind === 'pine') {
    cone(b, x, y0 + h * 0.22, z, h * 0.32, h * 0.55, 6, leaf);
    if (b.lod === 0) cone(b, x, y0 + h * 0.5, z, h * 0.24, h * 0.5, 6, shade(leaf, 0.04));
  } else if (kind === 'poplar') {
    ico(b, x, y0 + h * 0.62, z, h * 0.22, leaf, 1.9);
  } else {
    ico(b, x, y0 + h * 0.62, z, h * 0.33, leaf, 0.9);
  }
}

export function bush(b: MeshBuilder, pal: Palette, x: number, z: number, r: number, y0 = 0): void {
  if (b.lod >= 2) return;
  ico(b, x, y0 + r * 0.6, z, r, pal.leafDark, 0.7);
}

export function hedge(b: MeshBuilder, pal: Palette, cx: number, cz: number, w: number, d: number, h = 0.9): void {
  if (b.lod >= 2) return;
  box(b, cx, 0, cz, w, h, d, pal.leafDark);
}

/** Cerca entre dois pontos no chão. */
export function fence(b: MeshBuilder, a: [number, number], c: [number, number], color: number, h = 1.0, postEvery = 2.5): void {
  if (b.lod >= 2) return;
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  if (len < 0.1) return;
  beam(b, [a[0], h * 0.85, a[1]], [c[0], h * 0.85, c[1]], 0.06, color);
  if (b.lod === 0) beam(b, [a[0], h * 0.4, a[1]], [c[0], h * 0.4, c[1]], 0.06, color);
  const n = Math.max(1, Math.round(len / postEvery));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    box(b, a[0] + (c[0] - a[0]) * t, 0, a[1] + (c[1] - a[1]) * t, 0.1, h, 0.1, color);
  }
}

/** Cerca em volta de um retângulo, com abertura opcional na frente. */
export function fenceRect(b: MeshBuilder, cx: number, cz: number, w: number, d: number, color: number, h = 1.0, gate = 0): void {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  fence(b, [x0, z0], [x1, z0], color, h);
  fence(b, [x0, z0], [x0, z1], color, h);
  fence(b, [x1, z0], [x1, z1], color, h);
  if (gate > 0) {
    fence(b, [x0, z1], [cx - gate / 2, z1], color, h);
    fence(b, [cx + gate / 2, z1], [x1, z1], color, h);
  } else fence(b, [x0, z1], [x1, z1], color, h);
}

const CAR_COLORS = [0xc0392b, 0x2e6da4, 0xe8e4da, 0x3a3f44, 0x9aa3a8, 0xd9a43a, 0x3f7a4f, 0x7a3f6e];

export function car(b: MeshBuilder, rng: Rng, x: number, z: number, rotY = 0, color?: number): void {
  if (b.lod >= 2) return;
  const c = color ?? rng.pick(CAR_COLORS);
  b.push().translate(x, 0, z).rotateY(rotY);
  if (b.lod >= 1) {
    // LOD1: um bloco só, com a cabine "fundida" (10 triângulos em vez de 22)
    box(b, 0, 0.25, 0, 1.8, 1.0, 4.0, c, { topColor: shade(c, 0.08) });
    b.pop();
    return;
  }
  box(b, 0, 0.25, 0, 1.8, 0.6, 4.0, c);
  box(b, 0, 0.85, -0.2, 1.6, 0.55, 2.1, shade(c, 0.08), { front: true });
  if (b.lod === 0) {
    b.quad([-0.78, 0.9, 0.86], [0.78, 0.9, 0.86], [0.78, 1.32, 0.86], [-0.78, 1.32, 0.86], 0x2b3a44, 'glass');
  }
  b.pop();
}

export function truck(b: MeshBuilder, rng: Rng, x: number, z: number, rotY = 0, trailer = 0xd9d6cc): void {
  if (b.lod >= 2) return;
  const cab = rng.pick([0xc0392b, 0x2e6da4, 0xe2b13c, 0x3f7a4f, 0xe8e4da]);
  b.push().translate(x, 0, z).rotateY(rotY);
  box(b, 0, 0.4, 4.6, 2.3, 2.4, 2.2, cab);
  if (b.lod === 0) b.quad([-1.0, 1.7, 5.71], [1.0, 1.7, 5.71], [1.0, 2.5, 5.71], [-1.0, 2.5, 5.71], 0x2b3a44, 'glass');
  box(b, 0, 0.6, -1.2, 2.5, 2.8, 9.0, trailer);
  // chassi entre a cabine e a carreta: só de perto
  if (b.lod === 0) box(b, 0, 0.0, 1.0, 2.0, 0.6, 12, 0x2f3336);
  b.pop();
}

/** Caminhão de ré numa doca (traseira em dockZ, cabine para +Z). Só coloca se couber até maxZ. */
export function dockTruck(b: MeshBuilder, rng: Rng, x: number, dockZ: number, maxZ: number, trailer?: number): boolean {
  if (maxZ - dockZ < 12.2) return false;
  truck(b, rng, x, dockZ + 6, 0, trailer);
  return true;
}

export function acUnit(b: MeshBuilder, pal: Palette, x: number, y: number, z: number, s = 1): void {
  if (b.lod >= 2) return;
  box(b, x, y, z, 1.4 * s, 0.9 * s, 1.0 * s, pal.metal);
  if (b.lod === 0) cylinder(b, x, y + 0.9 * s, z, 0.32 * s, 0.06, 6, pal.dark);
}

export function waterTankOnLegs(b: MeshBuilder, pal: Palette, x: number, y: number, z: number, s = 1): void {
  const r = 1.0 * s;
  if (b.lod >= 2) {
    // LOD2: um prisma só, com a mesma altura (silhueta estável)
    cylinder(b, x, y, z, r, 4.1 * s, 4, pal.wood, { rTop: r * 0.6, bottom: false });
    return;
  }
  if (b.lod === 0) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(b, x + sx * r * 0.6, y, z + sz * r * 0.6, 0.15, 1.6 * s, 0.15, pal.steel);
  else box(b, x, y, z, 0.5 * s, 1.6 * s, 0.5 * s, pal.steel, { top: false }); // LOD1: uma coluna central
  cylinder(b, x, y + 1.6 * s, z, r, 1.8 * s, seg(b, 8, 6), pal.wood);
  cone(b, x, y + 3.4 * s, z, r * 1.05, 0.7 * s, seg(b, 8, 6), pal.dark);
}

export function antenna(b: MeshBuilder, color: number, x: number, y: number, z: number, h: number): void {
  cylinder(b, x, y, z, 0.12, h, 4, color);
  if (b.lod === 0) {
    cylinder(b, x, y + h * 0.35, z, 0.5, 0.06, 6, color);
    cylinder(b, x, y + h * 0.7, z, 0.35, 0.06, 6, color);
  }
}

/** Quanto a fumaça pode passar da divisa do lote, na horizontal (m). */
export const SMOKE_MAX_OVERHANG = 1;

/**
 * Nuvem de fumaça low poly. Sobe derivando para +X; marcada como efeito (`beginFx`).
 * Com `b.lot` definido, a deriva é contida para não passar mais de `SMOKE_MAX_OVERHANG` além do lote.
 */
export function smoke(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, amount: number, dark = false): void {
  if (b.lod > 0 || amount <= 0) return;
  const n = Math.round(2 + amount * 4);
  let px = x, py = y, pz = z, r = 0.9;
  const lim = b.lot;
  const clampTo = (v: number, half: number, rr: number) => {
    const m = Math.max(0, half + SMOKE_MAX_OVERHANG - 0.05 - rr);
    return Math.max(-m, Math.min(m, v));
  };
  b.beginFx();
  for (let i = 0; i < n; i++) {
    const c = dark ? shade(0x6b6b6b, i * 0.035) : shade(0xd6d8d8, -i * 0.01);
    const cx = lim ? clampTo(px, lim.hw, r) : px;
    const cz = lim ? clampTo(pz, lim.hd, r) : pz;
    ico(b, cx, py, cz, r, c, 0.85);
    px = cx + rng.range(0.2, 0.55);
    py += rng.range(0.7, 1.2);
    pz = cz + rng.range(-0.4, 0.4);
    r *= 1.12;
  }
  b.endFx();
}

/** Chaminé industrial com faixas, filtro opcional e fumaça. */
export function smokestack(
  b: MeshBuilder, pal: Palette, rng: Rng, x: number, z: number, r: number, h: number,
  o: { brick?: boolean; filter?: boolean; smokeAmount?: number; y0?: number } = {},
): void {
  const y0 = o.y0 ?? 0;
  const col = o.brick ? pal.brick : 0xb9bcb8;
  cylinder(b, x, y0, z, r, h, 8, col, { rTop: r * 0.8 });
  if (b.lod < 2) {
    cylinder(b, x, y0 + h * 0.82, z, r * 0.88, h * 0.05, 8, o.brick ? pal.white : 0xc0392b, { rTop: r * 0.86 });
    if (!o.brick && b.lod === 0) cylinder(b, x, y0 + h * 0.66, z, r * 0.92, h * 0.05, 8, 0xc0392b, { rTop: r * 0.9 });
  }
  const top = y0 + h;
  if (o.filter) {
    box(b, x, top, z, r * 2.2, r * 1.2, r * 2.2, pal.metal);
    box(b, x, top + r * 1.2, z, r * 1.6, 0.25, r * 1.6, 0x2fa8a0);
    smoke(b, rng, x, top + r * 2, z, (o.smokeAmount ?? 0.5) * 0.3);
  } else smoke(b, rng, x, top + 1.2, z, o.smokeAmount ?? 0.5, (o.smokeAmount ?? 0) > 0.7);
}

/** Silo/tanque vertical com tampa cônica. */
export function silo(b: MeshBuilder, color: number, x: number, z: number, r: number, h: number, capColor?: number, y0 = 0): void {
  cylinder(b, x, y0, z, r, h, seg(b, 10, 6), color, { top: false });
  cone(b, x, y0 + h, z, r * 1.02, r * 0.55, seg(b, 10, 6), capColor ?? shade(color, -0.12));
  if (b.lod === 0) {
    for (let i = 1; i < 4; i++) cylinder(b, x, y0 + (h * i) / 4, z, r * 1.03, 0.12, 10, shade(color, -0.08), { top: false });
  }
}

/** Tanque de armazenamento largo e baixo (petróleo, água). */
export function storageTank(b: MeshBuilder, color: number, x: number, z: number, r: number, h: number): void {
  cylinder(b, x, 0, z, r, h, seg(b, 12, 8), color, { topColor: shade(color, -0.06) });
  if (b.lod === 0) {
    cylinder(b, x, h, z, r * 0.94, 0.25, 12, shade(color, -0.1), { rTop: r * 0.7 });
    // escada espiral simplificada
    beam(b, [x + r + 0.15, 0, z], [x + r * 0.7, h, z + r * 0.7], 0.12, 0x5a5f62);
  }
}

/** Tanque esférico sobre pernas. */
export function sphereTank(b: MeshBuilder, color: number, steel: number, x: number, z: number, r: number): void {
  const cy = r * 1.1 + r;
  if (b.lod < 2) {
    const legs = b.lod === 0 ? 6 : 4;
    for (let i = 0; i < legs; i++) {
      const a = (i / legs) * Math.PI * 2;
      box(b, x + Math.cos(a) * r * 0.85, 0, z + Math.sin(a) * r * 0.85, 0.25, cy, 0.25, steel);
    }
  }
  sphere(b, x, cy, z, r, color, b.lod === 0 ? 10 : 6, b.lod === 0 ? 6 : 4);
}

/** Tubulação horizontal apoiada em pilares. */
export function pipeRun(b: MeshBuilder, color: number, support: number, a: [number, number], c: [number, number], y: number, r = 0.25, supportsEvery = 5): void {
  beam(b, [a[0], y, a[1]], [c[0], y, c[1]], r * 2, color);
  if (b.lod >= 2) return;
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
  // LOD1: metade dos pilares (as pontas ficam)
  const n = Math.max(1, Math.round(len / (supportsEvery * (b.lod === 0 ? 1 : 2))));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    box(b, a[0] + (c[0] - a[0]) * t, 0, a[1] + (c[1] - a[1]) * t, 0.2, y - r, 0.2, support, { top: b.lod === 0 });
  }
}

/** Esteira transportadora inclinada entre dois pontos. */
export function conveyor(b: MeshBuilder, color: number, a: V3, c: V3, width = 0.9): void {
  beam(b, a, c, width, color);
  if (b.lod >= 2) return;
  const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 6));
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const p: V3 = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
    if (p[1] > 0.6) box(b, p[0], 0, p[2], 0.25, p[1] - 0.3, 0.25, 0x5a5f62);
  }
}

/** Cavalo-de-pau (bomba de petróleo), orientado ao longo de X. */
export function pumpjack(b: MeshBuilder, pal: Palette, x: number, z: number, s: number, phase: number, rotY = 0): void {
  b.push().translate(x, 0, z).rotateY(rotY);
  box(b, 0, 0, 0, 5.5 * s, 0.35, 1.8 * s, pal.concrete);
  const h = 3.2 * s;
  // tripé (sansão); de longe, só o "A" lateral
  beam(b, [-0.6 * s, 0.35, -0.6 * s], [0, h, 0], 0.2 * s, pal.steel);
  beam(b, [-0.6 * s, 0.35, 0.6 * s], [0, h, 0], 0.2 * s, pal.steel);
  if (b.lod === 0) beam(b, [0.9 * s, 0.35, 0], [0, h, 0], 0.2 * s, pal.steel);
  // balancim inclinado conforme a fase
  const tilt = Math.sin(phase) * 0.25;
  const L = 2.8 * s;
  const front: V3 = [L, h + Math.sin(tilt) * L, 0];
  const back: V3 = [-L * 0.75, h - Math.sin(tilt) * L * 0.75, 0];
  beam(b, back, front, 0.38 * s, 0x2f4f6f);
  // cabeça de cavalo
  box(b, front[0], front[1] - 0.9 * s, 0, 0.5 * s, 1.5 * s, 0.5 * s, 0x2f4f6f);
  // haste polida até o poço
  if (b.lod === 0) beam(b, [front[0] + 0.2 * s, front[1] - 0.9 * s, 0], [front[0] + 0.2 * s, 0.35, 0], 0.07, pal.dark);
  // manivela e contrapeso (LOD1/2: só o bloco do contrapeso, na cor das manivelas)
  if (b.lod >= 1) box(b, -L * 0.75, 0.35, 0, 1.2 * s, 2.0 * s, 1.4 * s, 0x8f3a2e);
  else {
    box(b, -L * 0.75, 0.35, 0, 1.2 * s, 1.0 * s, 1.0 * s, 0x5c6266);
    cylinderH(b, -L * 0.75, 1.7 * s, 0.7 * s, 0.7 * s, 0.25, 8, 0xc0392b, 'z');
    cylinderH(b, -L * 0.75, 1.7 * s, -0.7 * s, 0.7 * s, 0.25, 8, 0xc0392b, 'z');
  }
  b.pop();
}

/** Caixas empilhadas espalhadas em volta de (x, z), sem passar do lote (`b.lot`, coordenadas do lote). */
export function crates(b: MeshBuilder, rng: Rng, x: number, z: number, n: number, color = 0x9c7a52): void {
  if (b.lod >= 2) return;
  const keep = (v: number, half: number | undefined, s: number) => (half === undefined ? v : Math.max(-half + s / 2, Math.min(half - s / 2, v)));
  for (let i = 0; i < n; i++) {
    const s = rng.range(0.8, 1.2);
    const px = keep(x + rng.range(-1.5, 1.5), b.lot?.hw, s), pz = keep(z + rng.range(-1.5, 1.5), b.lot?.hd, s);
    const stack = rng.int(1, 2);
    const tones: number[] = [];
    for (let k = 0; k < stack; k++) tones.push(shade(color, rng.jitter(0, 0.05)));
    // LOD1: a pilha vira um bloco só (mesmos sorteios)
    if (b.lod >= 1) box(b, px, 0, pz, s, s * stack, s, tones[0]);
    else for (let k = 0; k < stack; k++) box(b, px, k * s, pz, s, s, s, tones[k]);
  }
}

export function barrels(b: MeshBuilder, rng: Rng, x: number, z: number, n: number, color = 0x2f6f9f): void {
  if (b.lod >= 2) return;
  const cols = Math.min(3, n), rows = Math.ceil(n / 3);
  const tones: number[] = [];
  for (let i = 0; i < n; i++) tones.push(rng.chance(0.25) ? 0xc0392b : color);
  if (b.lod >= 1) {
    // LOD1: o grupo vira um bloco (mesma pegada e altura, mesmos sorteios)
    box(b, x + (cols - 1) * 0.375, 0, z + (rows - 1) * 0.375, (cols - 1) * 0.75 + 0.66, 1.0, (rows - 1) * 0.75 + 0.66, tones[0]);
    return;
  }
  for (let i = 0; i < n; i++) {
    cylinder(b, x + (i % 3) * 0.75, 0, z + Math.floor(i / 3) * 0.75, 0.33, 1.0, 6, tones[i]);
  }
}

/** Pilha de toras (troncos ao longo de Z). */
export function logPile(b: MeshBuilder, pal: Palette, x: number, z: number, w: number, len: number, rows: number): void {
  const r = 0.35;
  for (let row = 0; row < rows; row++) {
    const n = Math.max(1, Math.floor(w / (r * 2)) - row);
    for (let i = 0; i < n; i++) {
      const px = x - ((n - 1) * r) + i * r * 2;
      cylinderH(b, px, r + row * r * 1.7, z, r, len, b.lod === 0 ? 6 : 4, row % 2 ? pal.wood : shade(pal.wood, 0.06), 'z');
    }
    if (b.lod >= 1 && row > 0) break;
  }
}

/** Monte cônico (minério, cavaco, grãos, cascalho). */
export function heap(b: MeshBuilder, color: number, x: number, z: number, r: number, h: number): void {
  cone(b, x, 0, z, r, h, 7, color);
}

export function haybale(b: MeshBuilder, x: number, z: number, axis: 'x' | 'z' = 'x'): void {
  if (b.lod >= 2) return;
  if (b.lod === 1) {
    // LOD1: prisma de 4 lados (16 triângulos em vez de 28)
    cylinderH(b, x, 0.65, z, 0.65, 1.2, 4, 0xd8b65a, axis);
    return;
  }
  cylinderH(b, x, 0.65, z, 0.65, 1.2, 7, 0xd8b65a, axis);
}

export function cow(b: MeshBuilder, rng: Rng, x: number, z: number, rotY: number): void {
  if (b.lod >= 2) return;
  const c = rng.pick([0xf2efe8, 0x4a3a30, 0x8a5a3a, 0x2f2f2f]);
  b.push().translate(x, 0, z).rotateY(rotY);
  if (b.lod >= 1) {
    // LOD1: só o corpo, apoiado no chão
    box(b, 0, 0, 0, 0.7, 1.35, 1.8, c, { topColor: shade(c, -0.05) });
    b.pop();
    return;
  }
  box(b, 0, 0.6, 0, 0.7, 0.75, 1.6, c);
  box(b, 0, 1.05, 0.95, 0.45, 0.45, 0.5, shade(c, -0.05));
  if (b.lod === 0) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(b, sx * 0.25, 0, sz * 0.6, 0.14, 0.6, 0.14, shade(c, -0.1));
  b.pop();
}

export function pool(b: MeshBuilder, pal: Palette, cx: number, cz: number, w: number, d: number): void {
  box(b, cx, 0, cz, w + 0.8, 0.12, d + 0.8, 0xe6e1d3);
  box(b, cx, 0, cz, w, 0.14, d, pal.water, { group: 'glass' });
}

export function umbrellaTable(b: MeshBuilder, color: number, x: number, z: number): void {
  if (b.lod >= 2) return;
  cylinder(b, x, 0, z, 0.5, 0.75, seg(b, 6, 4), 0xe8e4da);
  if (b.lod === 0) cylinder(b, x, 0.75, z, 0.05, 1.4, 4, 0x555555);
  cone(b, x, 1.9, z, 1.3, 0.5, seg(b, 6, 4), color);
}

export function streetLamp(b: MeshBuilder, x: number, z: number, h = 4.5): void {
  if (b.lod >= 1) return;
  cylinder(b, x, 0, z, 0.08, h, 4, 0x4a4f52);
  box(b, x, h, z, 0.5, 0.18, 0.3, 0xffe7a8, { group: 'lit' });
}

/** Placa vertical sobre poste (posto, lanchonete, motel). Em neon à noite. */
export function poleSign(b: MeshBuilder, x: number, z: number, h: number, w: number, color: number): void {
  // LOD2: mastro e placa como prismas mínimos (a silhueta alta do totem continua)
  cylinder(b, x, 0, z, 0.15, h, b.lod >= 2 ? 3 : b.lod === 1 ? 4 : 5, 0x5a5f62, b.lod >= 2 ? { top: false, bottom: false } : {});
  box(b, x, h, z, w, w * 0.6, 0.35, color, { group: 'neon' });
}

/** Painel solar inclinado sobre o plano local y0. */
export function solarArray(b: MeshBuilder, pal: Palette, cx: number, y0: number, cz: number, w: number, d: number): void {
  if (b.lod >= 2) {
    box(b, cx, y0, cz, w, 0.15, d, pal.solar, { group: 'glass' });
    return;
  }
  const rows = Math.max(1, Math.floor(d / 2.2));
  const pd = d / rows;
  for (let i = 0; i < rows; i++) {
    const z = cz - d / 2 + (i + 0.5) * pd;
    b.push().translate(cx, y0 + 0.45, z).rotateX(-0.45);
    // módulo de profundidade fixa: a altura do painel não muda quando o telhado cresce
    boxCentered(b, 0, 0, 0, w, 0.1, Math.min(pd, 2.2) * 0.8, pal.solar, { group: 'glass' });
    b.pop();
    if (b.lod === 0) box(b, cx, y0, z, w * 0.9, 0.4, 0.12, pal.steel);
  }
}

export function windTurbine(b: MeshBuilder, x: number, y0: number, z: number, h: number, phase: number): void {
  cylinder(b, x, y0, z, h * 0.025, h, 6, 0xf2f2ee, { rTop: h * 0.015 });
  boxCentered(b, x, y0 + h, z + 0.1, h * 0.05, h * 0.05, h * 0.1, 0xf2f2ee);
  // as pás ficam em todos os LODs (são 3 caixas): definem a altura da silhueta
  for (let i = 0; i < 3; i++) {
    const a = phase + (i * Math.PI * 2) / 3;
    beam(b, [x, y0 + h, z + h * 0.07], [x + Math.cos(a) * h * 0.45, y0 + h + Math.sin(a) * h * 0.45, z + h * 0.07], h * 0.025, 0xf2f2ee);
  }
}

/** Torre de perfuração (sonda) treliçada. */
export function derrick(b: MeshBuilder, pal: Palette, x: number, z: number, h: number): void {
  box(b, x, 0, z, h * 0.42, 1.2, h * 0.42, pal.steel);
  lattice(b, x, 1.2, z, h * 0.3, h * 0.07, h, Math.max(3, Math.round(h / 4)), 0.22, 0xc0392b);
  box(b, x, h + 1.2, z, h * 0.12, 0.6, h * 0.12, pal.dark);
}
