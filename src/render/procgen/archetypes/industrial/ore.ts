import type { Archetype } from '../../catalog';
import type { MeshBuilder } from '../../geom/MeshBuilder';
import { beam, box, cone, cylinder, cylinderH, ico, lattice } from '../../geom/primitives';
import { addArea, noteFloors, type Ctx } from '../../grammar/context';
import { buildVolume } from '../../grammar/facade';
import { heap, smoke } from '../../grammar/props';
import { roof } from '../../grammar/roofs';
import { shade, vary } from '../../styles';
import { belt, chimney, emitter, filtered, hall, rectOf, ring, smokeLevel, yard, yardLife } from './common';

const ORE = [0x8a6a5a, 0x6f6a66, 0x9a7a4a, 0x5f6a72];

function haulTruck(ctx: Ctx, x: number, y0: number, z: number, rot: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  b.push().translate(x, y0, z).rotateY(rot);
  box(b, 0, 0.8, 0, 2.6, 1.0, 4.4, 0xe2a32b);
  box(b, 0, 1.8, -0.6, 2.6, 1.0, 3.2, 0xe2a32b);
  box(b, 0, 1.8, 1.6, 1.4, 1.2, 1.0, 0xe8e4da);
  if (b.lod >= 1) {
    // LOD1: um bloco por eixo no lugar das quatro rodas de 6 lados (20 triângulos em vez de 96)
    for (const sz of [-1.4, 1.4]) box(b, 0, 0, sz, 3.2, 1.6, 1.4, 0x2a2a2a, { front: false, back: false });
  } else {
    for (const sx of [-1, 1]) for (const sz of [-1.4, 1.4]) cylinderH(b, sx * 1.3, 0.8, sz, 0.8, 0.6, 6, 0x2a2a2a, 'x');
  }
  b.pop();
}

/** Monte cônico com menos lados no LOD1. */
function pile(b: MeshBuilder, color: number, x: number, z: number, r: number, h: number, y0 = 0): void {
  cone(b, x, y0, z, r, h, b.lod === 0 ? 7 : 5, color);
}

/**
 * Vagonetes de minério sobre trilhos ao longo de X (de x0 a x1, em z, na cota y0).
 * LOD0: trilhos e dormentes, caçamba trapezoidal; LOD1: leito e caçambas em caixa.
 */
function railCarts(ctx: Ctx, x0: number, x1: number, z: number, y0: number, color: number): void {
  const { b, pal } = ctx;
  const len = x1 - x0;
  if (b.lod >= 2 || len < 3) return;
  if (b.lod === 0) {
    box(b, (x0 + x1) / 2, y0, z, len, 0.08, 1.4, 0x5a5048, { left: false, right: false });
    for (const s of [-0.4, 0.4]) box(b, (x0 + x1) / 2, y0 + 0.08, z + s, len, 0.1, 0.08, pal.steel, { left: false, right: false });
  } else box(b, (x0 + x1) / 2, y0, z, len, 0.15, 1.4, 0x5a5048, { left: false, right: false });
  const carts = Math.max(1, Math.min(3, Math.floor((len - 0.4) / 2.6)));
  for (let i = 0; i < carts; i++) {
    const cx = x0 + 1.3 + i * 2.6;
    if (b.lod === 0) {
      box(b, cx, y0 + 0.18, z, 1.6, 0.35, 0.9, 0x3a3f44);
      b.push().translate(cx, y0 + 0.53, z).rotateY(Math.PI / 4);
      cylinder(b, 0, 0, 0, 0.75, 0.75, 4, color, { rTop: 1.05, topColor: shade(color, -0.25) });
      b.pop();
    } else box(b, cx, y0 + 0.18, z, 2.0, 1.1, 1.3, color);
  }
}

function excavator(ctx: Ctx, x: number, y0: number, z: number, rot: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  b.push().translate(x, y0, z).rotateY(rot);
  box(b, 0, 0, 0, 2.8, 0.8, 3.4, 0x333333);
  box(b, 0, 0.8, -0.3, 2.4, 1.6, 2.6, 0xe2a32b);
  beam(b, [0.6, 1.8, 0.8], [0.6, 4.2, 3.4], 0.4, 0xe2a32b);
  beam(b, [0.6, 4.2, 3.4], [0.6, 1.0, 5.2], 0.35, 0xe2a32b);
  box(b, 0.6, 0.2, 5.4, 1.2, 0.8, 0.8, 0x444444);
  b.pop();
}

/* ------------------------------------------------------------ extratores */

/**
 * Cava a céu aberto em terraços. Para não exigir furo no terreno do jogo, a cava é
 * modelada acima do solo: bancadas de rejeito sobem em degraus do centro (y=0) até a borda.
 */
function openPit(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('pit');
  const y = yard(ctx, 0);
  const steps = Math.max(2, Math.min(5, Math.floor(Math.min(y.w, y.d) / 6)));
  const stepH = 1.6;
  const dirt = vary(0x9a8064, r, 0.03);
  const top = steps * stepH;
  // talude externo trapezoidal: a cava fica recuada e o rebordo desce em rampa até a divisa
  const slope = Math.min(top * 0.7, Math.min(y.w, y.d) * 0.12);
  const pw = y.w - 2 * slope, pd = y.d - 2 * slope;
  const tread = Math.min(pw, pd) / (steps * 2 + 2.5);
  // fundo da cava
  const iw0 = pw - tread * steps * 2, id0 = pd - tread * steps * 2;
  box(b, 0, -0.2, y.cz, iw0, 0.2, id0, shade(dirt, -0.2));
  box(b, -iw0 * 0.2, 0, y.cz, iw0 * 0.35, 0.05, id0 * 0.35, 0x5f7f86, { group: 'glass' });
  // bancadas: do anel interno (baixo) ao externo (alto)
  for (let s = 0; s < steps; s++) {
    const iw = iw0 + tread * s * 2, id = id0 + tread * s * 2;
    const c = shade(dirt, 0.08 - (steps - s) * 0.04);
    if (b.lod === 0) ring(ctx, 0, y.cz, iw + tread * 2, id + tread * 2, iw, id, -0.2, (s + 1) * stepH, c);
    else benchLod1(b, y.cz, iw + tread * 2, id + tread * 2, iw, id, s * stepH, (s + 1) * stepH, c);
  }
  // talude: quatro trapézios do rebordo (cota `top`) até o chão na divisa da área útil
  const ox = pw / 2, oz = pd / 2, X = y.w / 2, Z = y.d / 2, cz = y.cz;
  const tc = shade(dirt, 0.12), tc2 = shade(dirt, 0.04);
  b.quad([-X, 0, cz + Z], [X, 0, cz + Z], [ox, top, cz + oz], [-ox, top, cz + oz], tc);
  b.quad([X, 0, cz - Z], [-X, 0, cz - Z], [-ox, top, cz - oz], [ox, top, cz - oz], tc2);
  b.quad([X, 0, cz + Z], [X, 0, cz - Z], [ox, top, cz - oz], [ox, top, cz + oz], tc2);
  b.quad([-X, 0, cz - Z], [-X, 0, cz + Z], [-ox, top, cz + oz], [-ox, top, cz - oz], tc);
  excavator(ctx, iw0 * 0.15, 0, y.cz, r.range(0, 6));
  haulTruck(ctx, -(iw0 / 2 + tread * 0.5), stepH, y.cz, 0);
  // esteira subindo da cava até o monte no rebordo
  const hx = pw / 2 - tread, hz = y.cz - pd / 2 + tread;
  belt(ctx, pal.steel, [iw0 * 0.3, 1, y.cz + id0 * 0.3], [hx, top + 3, hz], 0.8);
  pile(b, r.pick(ORE), hx, hz, tread * 0.9, 3);
  pile(b, r.pick(ORE), -pw / 2 + tread, y.cz + pd / 2 - tread, tread * 0.8, 2.5, top);
  // vagonetes no trilho da bancada de cima (frente)
  if (tread >= 1.6) railCarts(ctx, -pw / 2 + tread * 2.2, pw / 2 - tread * 0.5, y.cz + pd / 2 - tread / 2, top, r.pick(ORE));
  addArea(ctx, 20, 1, 1);
  noteFloors(ctx, 1);
}

/** Bancada no LOD1: só o piso (moldura de 4 quads) e o talude interno (4 quads). */
function benchLod1(b: MeshBuilder, cz: number, ow: number, od: number, iw: number, id: number, y0: number, y1: number, c: number): void {
  const OX = ow / 2, OZ = od / 2, IX = iw / 2, IZ = id / 2;
  // piso
  b.quad([-OX, y1, cz + OZ], [OX, y1, cz + OZ], [IX, y1, cz + IZ], [-IX, y1, cz + IZ], c);
  b.quad([OX, y1, cz - OZ], [-OX, y1, cz - OZ], [-IX, y1, cz - IZ], [IX, y1, cz - IZ], c);
  b.quad([OX, y1, cz + OZ], [OX, y1, cz - OZ], [IX, y1, cz - IZ], [IX, y1, cz + IZ], c);
  b.quad([-OX, y1, cz - OZ], [-OX, y1, cz + OZ], [-IX, y1, cz + IZ], [-IX, y1, cz - IZ], c);
  // degrau voltado para dentro
  const d = shade(c, -0.08), yb = Math.max(-0.2, y0);
  b.quad([-IX, yb, cz - IZ], [IX, yb, cz - IZ], [IX, y1, cz - IZ], [-IX, y1, cz - IZ], d);
  b.quad([IX, yb, cz + IZ], [-IX, yb, cz + IZ], [-IX, y1, cz + IZ], [IX, y1, cz + IZ], d);
  b.quad([-IX, yb, cz + IZ], [-IX, yb, cz - IZ], [-IX, y1, cz - IZ], [-IX, y1, cz + IZ], d);
  b.quad([IX, yb, cz - IZ], [IX, yb, cz + IZ], [IX, y1, cz + IZ], [IX, y1, cz - IZ], d);
}

/** Mina subterrânea: castelete (headframe) com roda, casa de guinchos e esteira. */
function shaftMine(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('shaft');
  const y = yard(ctx);
  // castelete, casa de guinchos e silo encolhem para caber em lotes pequenos (1×1)
  const base = Math.min(6, y.w * 0.4, y.d * 0.6);
  const hx = y.x0 + Math.max(base / 2 + 0.3, Math.min(6, y.w * 0.3));
  const hz = y.z0 + Math.max(base / 2 + 0.3, Math.min(6, y.d * 0.3));
  const h = r.range(14, 20);
  const red = r.chance(0.5) ? 0xb0412e : 0x4f5a62;
  lattice(b, hx, 0, hz, base, base / 2, h, 4, 0.35, red);
  box(b, hx, h, hz, base * 0.6, 0.5, base * 0.6, red);
  // roda do guincho (vertical)
  const wheel = Math.min(1.6, base * 0.45);
  b.push().translate(hx, h + 1.8, hz);
  cylinderH(b, 0, 0, 0, wheel, 0.3, b.lod === 0 ? 8 : 4, 0x2f3336, 'z');
  b.anchor({ kind: 'rotor', pos: [0, 0, 0], axis: [0, 0, 1], radius: wheel, phase: 0 });
  b.pop();
  // cabo até a casa de guinchos (só se houver espaço ao lado do castelete)
  const ww = Math.min(7, y.x1 - (hx + base / 2) - 1), wd = Math.min(6, y.d * 0.8);
  if (ww >= 3.5) {
    const wx = Math.min(y.x1 - ww / 2 - 0.2, hx + 12), wz = Math.min(y.z1 - wd / 2, Math.max(y.z0 + wd / 2, hz));
    beam(b, [hx, h + 1.8, hz], [wx, 5, wz], 0.08, 0x222222);
    const top = buildVolume(ctx, { cx: wx, cz: wz, w: ww, d: wd, floors: 1, fh: 5.5, wall: vary(pal.brick, r, 0.04), windows: 'arched', ground: 'door', cornice: true });
    roof(ctx, { cx: wx, cz: wz, w: ww, d: wd, y: top, kind: 'gable', ridge: 'z' });
  }
  // silo de minério (bunker) e esteira
  const bs = Math.min(4, y.d * 0.4, y.w * 0.4);
  const bx = hx, bz = Math.min(y.z1 - bs / 2 - 0.2, hz + 10);
  box(b, bx, 3, bz, bs, 4, bs, 0x6f787c);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, bx + sx * bs * 0.42, 0, bz + sz * bs * 0.42, 0.3, 3, 0.3, pal.steel);
  belt(ctx, pal.steel, [hx, h * 0.5, hz + Math.min(1.5, base / 4)], [bx, 7, bz - bs * 0.37], 0.8);
  const hr = Math.min(3, y.d * 0.4, y.w * 0.3);
  pile(b, r.pick(ORE), Math.min(y.x1 - hr, bx + 7), Math.min(y.z1 - hr, bz), hr, 3.5 * (hr / 3));
  // vagonetes nos trilhos
  railCarts(ctx, y.x0 + 0.3, y.x1 - 0.3, y.z1 - 1.5, 0, 0x7a4f3a);
  addArea(ctx, 7, 6, 1);
  noteFloors(ctx, Math.round(h / 3));
}

/* ------------------------------------------------------------ processadores */

function smelter(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('smelter');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.55, 26), hd = Math.min(y.d * 0.45, 20);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: 11, kind: 'gable', ridge: 'x', wall: vary(0x8f8a82, r, 0.03), roofColor: 0x5a5148, docks: true });
  // alto-forno: frustums empilhados
  const fx = Math.min(y.x1 - 3, hx + hw / 2 + 3.5), fz = y.z0 + 4;
  cylinder(b, fx, 0, fz, 2.6, 4, 10, 0x4a4440, { rTop: 3 });
  cylinder(b, fx, 4, fz, 3, 7, 10, 0x5a524c, { rTop: 2.2 });
  cylinder(b, fx, 11, fz, 2.2, 4, 10, 0x4a4440, { rTop: 1.4 });
  if (b.lod < 2) {
    for (let i = 0; i < 3; i++) cylinder(b, fx, 3 + i * 4, fz, 3.15 - i * 0.3, 0.3, 10, pal.rust);
    // brilho do metal fundido
    box(b, fx, 0, fz + 2.8, 1.6, 1.2, 0.3, 0xff7a2e, { group: 'neon' });
  }
  smoke(b, r, fx, 16, fz, smokeLevel(ctx, 0.9), !filtered(ctx));
  emitter(ctx, filtered(ctx) ? 'steam' : 'smoke', fx, 15.2, fz, smokeLevel(ctx, 0.9), 1.4);
  // chaminés altas
  const n = y.w >= 24 ? 2 : 1;
  for (let i = 0; i < n; i++) chimney(ctx, r.fork(i), hx - hw / 2 + 2 + i * 4, hz - hd / 2 - 0.2 + 2, 1.1, top + 16 + i * 5, { amount: smokeLevel(ctx, 1) });
  // montes de minério e escória
  const zh = (hz + hd / 2 + y.z1) / 2;
  heap(b, r.pick(ORE), y.x0 + 3.5, zh, 3, 3);
  heap(b, 0x3f3b38, y.x1 - 3.5, y.z1 - 3, 3, 2.5);
  belt(ctx, pal.steel, [y.x0 + 3.5, 2.5, zh], [fx, 14, fz], 0.8);
  yardLife(ctx, rectOf(y.x0 + 7, y.x1 - 7, hz + hd / 2 + 0.4, y.z1), { lights: 2, workers: 3, amount: 0.3 });
}

function crusher(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('crusher');
  const y = yard(ctx);
  // edifício escalonado (britagem por gravidade)
  const steps = 3;
  const bw = Math.min(y.w * 0.22, 8), bd = Math.min(y.d * 0.4, 12);
  const bz = y.z0 + bd / 2;
  let x = y.x0 + bw / 2;
  for (let i = 0; i < steps; i++) {
    const fh = 4;
    const floors = steps - i + 1;
    const top = buildVolume(ctx, { cx: x, cz: bz, w: bw, d: bd, floors, fh, wall: vary(0x9aa1a3, r, 0.03), windows: 'high', bands: false, blind: { left: i > 0 } });
    roof(ctx, { cx: x, cz: bz, w: bw, d: bd, y: top, kind: 'shed', color: 0x5f666a });
    x += bw;
  }
  // esteiras para montes de produtos classificados
  const colors = [r.pick(ORE), shade(r.pick(ORE), 0.1), 0x8a8580];
  const hr = Math.min(3, y.w / 6, y.d * 0.3);
  const hz = Math.max(y.z0 + hr, y.z1 - 4);
  for (let i = 0; i < 3; i++) {
    const hx = y.x0 + hr + 1 + i * ((y.w - 2 * (hr + 1)) / 2);
    heap(b, colors[i], hx, hz, hr, (3 + i * 0.5) * (hr / 3));
    belt(ctx, pal.steel, [y.x0 + bw * (steps - 0.5), 6, bz + bd / 2], [hx, 4 + i * 0.5, hz], 0.6);
  }
  if (b.lod === 0) for (let i = 0; i < 6; i++) ico(b, r.range(y.x0, y.x1), 0.4, r.range(y.cz, y.z1), 0.6, 0x7a746e, 0.8);
  void pal;
}

export const ORE_ARCHETYPES: Archetype[] = [
  { id: 'ore.pit', name: 'Mina a céu aberto', zone: 'industrial', specs: ['ore'], subtype: 'extractor', minW: 2, minD: 2, weight: 3, ground: 'none', build: openPit },
  { id: 'ore.shaft', name: 'Mina subterrânea (castelete)', zone: 'industrial', specs: ['ore'], subtype: 'extractor', weight: 2, ground: 'gravel', build: shaftMine },
  { id: 'ore.smelter', name: 'Fundição', zone: 'industrial', specs: ['ore'], subtype: 'processor', minW: 2, minD: 2, weight: 3, ground: 'gravel', build: smelter },
  { id: 'ore.crusher', name: 'Beneficiamento e britagem', zone: 'industrial', specs: ['ore'], subtype: 'processor', weight: 2, ground: 'gravel', build: crusher },
];
