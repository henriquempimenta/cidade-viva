import type { Archetype } from '../../catalog';
import { beam, box, cone, cylinder, frame, vaultRoof } from '../../geom/primitives';
import { addArea, noteFloors, type Ctx } from '../../grammar/context';
import { buildVolume } from '../../grammar/facade';
import { heap, logPile, storageTank, tree, treeCrown, truck } from '../../grammar/props';
import { roof } from '../../grammar/roofs';
import { pave } from '../../grammar/site';
import { shade, vary } from '../../styles';
import { belt, block, chimney, emitter, hall, rectOf, smokeLevel, workers, yard, yardLife } from './common';

function cabin(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  const y = buildVolume(ctx, { cx, cz, w, d, floors: 1, fh: 3, wall: vary(ctx.pal.wood, ctx.rng.fork('cabin'), 0.04), windows: 'punched', ground: 'door', bands: false });
  roof(ctx, { cx, cz, w, d, y, kind: 'gable', ridge: 'x', pitch: 0.7, color: 0x4b5a4f });
}

/** Grua de carregamento de toras. */
function logLoader(ctx: Ctx, x: number, z: number, rot: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  b.push().translate(x, 0, z).rotateY(rot);
  box(b, 0, 0.3, 0, 2.4, 1.4, 4, 0xe2a32b);
  box(b, 0, 1.7, -0.8, 1.6, 1.4, 1.6, 0xe2a32b);
  beam(b, [0, 2.2, 0.5], [0, 5.2, 3.5], 0.35, 0x3a3f44);
  beam(b, [0, 5.2, 3.5], [0, 2.6, 6], 0.3, 0x3a3f44);
  b.anchor({ kind: 'crane', pos: [0, 2.2, 0.5], axis: [0, 1, 0], radius: 6, phase: 0 });
  b.pop();
}

/** Torre de vigia de incêndio: quatro pernas, escada e cabine envidraçada no topo. */
function lookout(ctx: Ctx, x: number, z: number, h: number): void {
  const { b, pal } = ctx;
  block(ctx, x, z, 2.6, 2.6);
  const leg = 0x6b5a45;
  if (b.lod >= 2) {
    cylinder(b, x, 0, z, 1.1, h, 4, leg, { rTop: 0.8, top: false });
    box(b, x, h, z, 2.2, 2.0, 2.2, 0xd9d2c0);
    return;
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) beam(b, [x + sx * 1.2, 0, z + sz * 1.2], [x + sx * 0.8, h, z + sz * 0.8], 0.16, leg);
  if (b.lod === 0) for (let k = 1; k <= 2; k++) frame(b, x, (h * k) / 3, z, 2.4 - k * 0.25, 2.4 - k * 0.25, 0.12, 0.08, leg);
  box(b, x, h, z, 2.3, 0.2, 2.3, leg);
  box(b, x, h + 0.2, z, 1.9, 1.0, 1.9, 0xd9d2c0);
  box(b, x, h + 1.2, z, 1.9, 0.7, 1.9, 0x8fb0c0, { group: 'lit' });
  cone(b, x, h + 1.9, z, 1.6, 0.9, 4, 0x8f3b2c);
  void pal;
}

/** Pórtico rolante de toras sobre o pátio (ao longo de X), com troli. Âncora `crane`. */
function logGantry(ctx: Ctx, cx: number, cz: number, span: number, d: number): void {
  const { b } = ctx;
  const h = 7, c = 0xe2a32b;
  block(ctx, cx, cz, span, d);
  for (const sx of [-1, 1]) {
    const x = cx + sx * (span / 2 - 0.3);
    beam(b, [x, 0, cz - d / 2 + 0.3], [x, h, cz], 0.35, c);
    beam(b, [x, 0, cz + d / 2 - 0.3], [x, h, cz], 0.35, c);
  }
  beam(b, [cx - span / 2 + 0.1, h, cz], [cx + span / 2 - 0.1, h, cz], 0.6, c);
  if (b.lod < 2) {
    const tx = cx + ctx.rng.fork('gantry').range(-span / 4, span / 4);
    box(b, tx, h - 0.9, cz, 1.2, 0.9, 1.0, 0x3a3f44);
    if (b.lod === 0) beam(b, [tx, h - 0.9, cz], [tx, 2.4, cz], 0.06, 0x222222);
    b.anchor({ kind: 'crane', pos: [tx, h - 0.5, cz], axis: [1, 0, 0], radius: span / 2 - 1, phase: 0 });
  }
}

/** Pilha cônica de cavaco alimentada por esteira inclinada que chega ao topo. */
function chipPile(ctx: Ctx, x: number, z: number, rad: number, from: [number, number, number]): void {
  const { b, pal } = ctx;
  const h = rad * 1.05;
  cone(b, x, 0, z, rad, h, b.lod === 0 ? 8 : 6, 0xc9a46b);
  if (b.lod === 0) cone(b, x, h * 0.6, z, rad * 0.42, h * 0.4 + 0.05, 8, 0xd9b57f);
  block(ctx, x, z, rad * 2, rad * 2);
  belt(ctx, pal.steel, from, [x, h + 1.2, z], 0.7);
}

/* ------------------------------------------------------------ extratores */

function logging(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('logging');
  const y = yard(ctx, 0.5);
  const clearD = Math.min(11, y.d * 0.4);
  // floresta plantada em fileiras no fundo
  const sp = 2.6;
  const nx = Math.floor(y.w / sp), nz = Math.max(1, Math.floor((y.d - clearD) / sp));
  // torre de vigia de incêndio no canto do fundo, no lugar de uma árvore (lotes maiores)
  const tower = nx >= 4 && ctx.D >= 16;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = y.x0 + (i + 0.5) * (y.w / nx) + r.range(-0.4, 0.4);
    const z = y.z0 + (j + 0.5) * ((y.d - clearD) / nz) + r.range(-0.4, 0.4);
    if (tower && j === 0 && (i === nx - 1 || i === nx - 2)) continue;
    if (j === nz - 1 && r.chance(0.4)) cylinder(b, x, 0, z, 0.3, 0.5, 5, shade(pal.wood, 0.1)); // toco (corte recente)
    else {
      // copa dentro do lote
      const th = r.range(6, 9), cr = treeCrown(th, 'pine');
      const lx = ctx.W / 2 - cr, lz = ctx.D / 2 - cr;
      tree(b, pal, Math.max(-lx, Math.min(lx, x)), Math.max(-lz, Math.min(lz, z)), th, 'pine');
    }
  }
  // clareira de trabalho
  const cz = y.z1 - clearD / 2;
  box(b, 0, 0, cz, y.w, 0.04, clearD, shade(pal.soil, 0.05));
  const lw = Math.min(y.w * 0.4, 8);
  const maxLen = 2 * (ctx.D / 2 - Math.abs(cz - 1)) - 0.2; // toras dentro do lote
  logPile(b, pal, y.x0 + lw / 2 + 0.5, cz - 1, lw, Math.min(7, maxLen), 3);
  if (y.w > 14) logPile(b, pal, y.x0 + lw * 1.5 + 1.5, cz - 1, lw * 0.7, Math.min(6, maxLen), 2);
  // grua virada para as pilhas; gira até a lança caber no lote
  for (const rot of [-0.6, -1.1, -1.6, -2.2, -2.8]) {
    const lx = y.x1 - 4, lz = cz - 1;
    const tx = lx + Math.sin(rot) * 6.3, tz = lz + Math.cos(rot) * 6.3;
    if (Math.abs(tx) <= ctx.W / 2 - 0.3 && Math.abs(tz) <= ctx.D / 2 - 0.3 && lz + 2.4 <= ctx.D / 2 && lz - 2.4 >= -ctx.D / 2) {
      logLoader(ctx, lx, lz, rot);
      break;
    }
  }
  if (y.w > 12) cabin(ctx, y.x1 - 3, y.z1 - 2, 4.5, 3.5);
  if (tower) lookout(ctx, y.x1 - y.w / nx, y.z0 + Math.min(1.5, (y.d - clearD) / nz / 2) + 0.2, 12);
  workers(ctx, rectOf(y.x0, y.x1, cz - clearD / 2, y.z1) ?? { cx: 0, cz, w: y.w, d: clearD }, 2);
  addArea(ctx, 30, 1, 1);
  noteFloors(ctx, 1);
}

function nursery(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('nursery');
  const y = yard(ctx, 0.5);
  // mudas em canteiros (reflorestamento)
  const rows = Math.max(2, Math.floor((y.d - 9) / 1.6));
  const cols = Math.max(2, Math.floor(y.w / 1.4));
  box(b, 0, 0, y.z0 + (y.d - 9) / 2, y.w, 0.05, y.d - 9, pal.soil);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (b.lod > 0 && (i + j) % 2) continue;
    const h = r.range(0.7, 1.6) * (0.6 + j / rows);
    cone(b, y.x0 + (i + 0.5) * (y.w / cols), 0.05, y.z0 + (j + 0.5) * ((y.d - 9) / rows), h * 0.35, h, 5, i % 3 ? pal.leafDark : pal.leaf);
  }
  // viveiro coberto + caixa d'água
  const gw = Math.min(y.w * 0.5, 12);
  vaultRoof(b, y.x0 + gw / 2, 0, y.z1 - 4, gw, 6, 3, 0xd8efe8, { ridge: 'x', group: 'glass', capGroup: 'glass' });
  storageTank(b, 0x5f8f9f, y.x1 - 2.5, y.z1 - 4, 1.6, 4);
  if (y.w > 16) cabin(ctx, y.x0 + gw + 4, y.z1 - 4, 5, 4);
  addArea(ctx, gw, 6, 1);
  noteFloors(ctx, 1);
}

/* ------------------------------------------------------------ processadores */

function sawmill(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('sawmill');
  const y = yard(ctx);
  // barracão aberto: telhado sobre pilares
  const sw = Math.min(y.w * 0.7, 28), sd = Math.min(y.d * 0.35, 12);
  const sx = y.x0 + sw / 2, sz = y.z0 + sd / 2;
  const h = 6;
  const n = Math.max(2, Math.round(sw / 5));
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) box(b, sx - sw / 2 + (i * sw) / n, 0, sz + (s * sd) / 2, 0.4, h, 0.4, pal.steel);
  roof(ctx, { cx: sx, cz: sz, w: sw, d: sd, y: h, kind: 'gable', ridge: 'x', pitch: 0.25, color: vary(0x7d8a8f, r, 0.03) });
  // serra/linha de produção dentro
  box(b, sx, 0, sz, sw * 0.8, 1.2, 1.6, 0x5a5f62);
  logPile(b, pal, sx - sw * 0.2, sz, 3, Math.min(sw * 0.3, sd * 0.9), 1);
  // tábuas empilhadas
  if (b.lod < 2) for (let i = 0; i < 4; i++) box(b, sx + sw * 0.15 + (i % 2) * 2.5, 0, sz + 2.2 + Math.floor(i / 2) * 0, 2, 0.6 + (i % 3) * 0.3, 3, 0xd9b57f);
  // pátio de toras
  const yardZ = (sz + sd / 2 + y.z1) / 2;
  const lw = Math.min(8, y.w * 0.35);
  const ll = Math.min(8, y.z1 - sz - sd / 2 - 1);
  logPile(b, pal, y.x0 + lw / 2 + 0.5, yardZ, lw, ll, 3);
  block(ctx, y.x0 + lw / 2 + 0.5, yardZ, lw, Math.max(0.1, ll));
  // pórtico rolante sobre o pátio de toras
  if (lw >= 5 && ll >= 4) logGantry(ctx, y.x0 + lw / 2 + 0.5, yardZ, lw + 1, Math.min(ll, 5));
  // pilha cônica de cavaco/serragem com esteira até o topo
  const hr = Math.min(3, y.w / 2, y.d / 2);
  const hx = y.x1 - hr, hz = y.z0 + hr;
  chipPile(ctx, hx, hz, hr, [sx + sw / 2, 4, sz]);
  if (W >= 24 && y.d > 14) {
    truck(b, r, y.x1 - 4, Math.min(yardZ, y.z1 - 5.8), 0, pal.wood);
    block(ctx, y.x1 - 4, Math.min(yardZ, y.z1 - 5.8) - 0.4, 2.6, 12);
  }
  yardLife(ctx, rectOf(y.x0, y.x1, sz + sd / 2 + 0.4, y.z1), { lights: 1, workers: 3, amount: 0.3, maxH: h });
  addArea(ctx, sw, sd, 1);
  noteFloors(ctx, 2);
}

function paperMill(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('paper');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.6, 30), hd = Math.min(y.d * 0.5, 22);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: 10, kind: 'flat', wall: vary(0xc9cdc6, r, 0.02), docks: true });
  // torre de digestor e chaminés (vapor branco)
  const tx = hx + hw / 2 + 2.2;
  if (tx < y.x1 - 1) {
    cylinder(b, Math.min(tx, y.x1 - 1.5), 0, y.z0 + 3, 1.5, top + 8, 8, 0xd9dcd8);
    chimney(ctx, r, Math.min(tx, y.x1 - 1.5), y.z0 + 7.5, 0.9, top + 21, { amount: smokeLevel(ctx, 0.9) });
    emitter(ctx, 'steam', Math.min(tx, y.x1 - 1.5), top + 8.3, y.z0 + 3, 0.5, 1.2);
  }
  // pilhas cônicas de cavaco: a esteira do picador chega ao topo, outra leva ao digestor
  chipPile(ctx, y.x0 + 3.2, y.z1 - 3.5, 3.2, [hx, top - 1, hz + hd / 2]);
  if (y.w > 14) heap(b, 0xb98f5a, y.x0 + 9.5, y.z1 - 3.5, 3, 2.5);
  if (y.w > 14) block(ctx, y.x0 + 9.5, y.z1 - 3.5, 6, 6);
  storageTank(b, 0xe9e9e4, y.x1 - 2.5, y.z1 - 3, 2, 5);
  block(ctx, y.x1 - 2.5, y.z1 - 3, 4, 4);
  yardLife(ctx, rectOf(y.x0, y.x1, hz + hd / 2 + 0.4, y.z1), { lights: 2, workers: 2, amount: 0.3 });
  pave(ctx, hx, (hz + hd / 2 + y.z1) / 2, hw * 0.5, y.z1 - hz - hd / 2, pal.asphalt);
}

export const FORESTRY: Archetype[] = [
  { id: 'forest.logging', name: 'Extração madeireira', zone: 'industrial', specs: ['forestry'], subtype: 'extractor', weight: 3, ground: 'dirt', build: logging },
  { id: 'forest.nursery', name: 'Viveiro de reflorestamento', zone: 'industrial', specs: ['forestry'], subtype: 'extractor', minW: 2, minD: 2, weight: 1, ground: 'lawn', build: nursery },
  { id: 'forest.sawmill', name: 'Serraria', zone: 'industrial', specs: ['forestry'], subtype: 'processor', weight: 3, ground: 'dirt', build: sawmill },
  { id: 'forest.paper', name: 'Fábrica de papel e celulose', zone: 'industrial', specs: ['forestry'], subtype: 'processor', minW: 2, minD: 2, weight: 2, ground: 'gravel', build: paperMill },
];
