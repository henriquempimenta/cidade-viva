import type { Archetype } from '../../catalog';
import type { MeshBuilder, V3 } from '../../geom/MeshBuilder';
import { beam, box, cone, cylinder, vaultRoof } from '../../geom/primitives';
import { addArea, noteFloors, type Ctx } from '../../grammar/context';
import { buildVolume } from '../../grammar/facade';
import { cow, fenceRect, haybale, heap, silo, storageTank, tree, truck } from '../../grammar/props';
import { roof } from '../../grammar/roofs';
import { pave } from '../../grammar/site';
import { shade, vary } from '../../styles';
import { belt, block, chimney, hall, rectOf, smokeLevel, truckAt, yard, yardLife } from './common';

/** Celeiro de telhado gambrel (vermelho clássico ou madeira). */
function barn(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  const r = ctx.rng.fork(`barn${cx.toFixed(1)}`);
  const wall = r.pick([0xa8432f, 0x8f3b2c, 0x9c7a52, 0xd8d2c2]);
  const y = buildVolume(ctx, { cx, cz, w, d, floors: 1, fh: 4, wall, windows: 'none', bands: false, cornice: false });
  roof(ctx, { cx, cz, w, d, y, kind: 'gambrel', ridge: w >= d ? 'x' : 'z', color: r.pick([0x5a5f62, 0x7a3a2c, 0x6b6b5f]), wall });
  // portão do celeiro com "X"
  const { b } = ctx;
  if (b.lod < 2) {
    const z = cz + d / 2 + 0.03;
    b.quad([cx - 1.5, 0, z], [cx + 1.5, 0, z], [cx + 1.5, 3.2, z], [cx - 1.5, 3.2, z], shade(wall, -0.12));
    if (b.lod === 0) {
      beam(b, [cx - 1.4, 0.1, z + 0.05], [cx + 1.4, 3.1, z + 0.05], 0.12, 0xeeeae0);
      beam(b, [cx + 1.4, 0.1, z + 0.05], [cx - 1.4, 3.1, z + 0.05], 0.12, 0xeeeae0);
    }
  }
}

function tractor(ctx: Ctx, x: number, z: number, rot: number): void {
  const { b } = ctx;
  block(ctx, x, z, 3.2, 3.2);
  if (b.lod >= 2) return;
  b.push().translate(x, 0, z).rotateY(rot);
  box(b, 0, 0.6, 0, 1.4, 1.0, 2.6, 0x2f8f3f);
  box(b, 0, 1.6, -0.5, 1.2, 1.2, 1.2, 0x2f8f3f);
  if (b.lod >= 1) {
    // LOD1: rodas viram dois blocos (eixo traseiro alto, dianteiro baixo)
    box(b, 0, 0, -0.7, 2.0, 1.5, 1.4, 0x2a2a2a, { front: false, back: false });
    box(b, 0, 0, 0.9, 1.8, 0.9, 0.8, 0x2a2a2a, { front: false, back: false });
    b.pop();
    return;
  }
  cylinder(b, 0, 2.8, 0.8, 0.08, 0.6, 4, 0x333333);
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.8, 0.75, -0.7).rotateZ(Math.PI / 2);
    cylinder(b, 0, -0.2, 0, 0.75, 0.4, 8, 0x2a2a2a, { bottom: true });
    b.pop();
    b.push().translate(s * 0.75, 0.45, 0.9).rotateZ(Math.PI / 2);
    cylinder(b, 0, -0.15, 0, 0.45, 0.3, 6, 0x2a2a2a, { bottom: true });
    b.pop();
  }
  b.pop();
}

/** Quad visível dos dois lados. */
function dq(b: MeshBuilder, a: V3, c: V3, d: V3, e: V3, color: number): void {
  b.quad(a, c, d, e, color);
  b.quad(a, e, d, c, color);
}

/**
 * Cata-vento multipás (bomba d'água) sobre torre de quatro pernas, rotor voltado para +Z local.
 * Âncora `rotor` no cubo (eixo = normal do rotor). LOD0: 44 triângulos; LOD1: 32; LOD2: só a torre (8).
 */
export function windmill(ctx: Ctx, x: number, z: number, h: number, rotY: number): void {
  const { b } = ctx;
  const ph = ctx.rng.fork(`windmill${x.toFixed(1)}`).range(0, Math.PI * 2);
  block(ctx, x, z, 2.4, 2.4);
  const steel = 0x8a8f92;
  if (b.lod >= 2) {
    cylinder(b, x, 0, z, 1.0, h, 4, steel, { rTop: 0.15, top: false });
    return;
  }
  b.push().translate(x, 0, z).rotateY(rotY);
  // pernas: tiras finas dos dois lados
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const tx = -sz * 0.06, tz = sx * 0.06;
    const p: V3 = [sx * 1.0, 0, sz * 1.0], q: V3 = [sx * 0.18, h, sz * 0.18];
    dq(b, [p[0] - tx, 0, p[2] - tz], [p[0] + tx, 0, p[2] + tz], [q[0] + tx, h, q[2] + tz], [q[0] - tx, h, q[2] - tz], steel);
  }
  // rotor de pás triangulares e leme
  const R = Math.max(1.2, h * 0.16), hub: V3 = [0, h + 0.2, 0.45];
  const n = b.lod === 0 ? 12 : 6;
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * Math.PI * 2;
    const p: V3 = [Math.cos(a - 0.13) * R, hub[1] + Math.sin(a - 0.13) * R, 0.45];
    const q: V3 = [Math.cos(a + 0.13) * R, hub[1] + Math.sin(a + 0.13) * R, 0.45];
    b.tri(hub, p, q, 0xd9dcdc);
    b.tri(hub, q, p, 0xd9dcdc);
  }
  dq(b, [0, h - 0.1, 0.2], [0, h - 0.1, -2.2], [0, h + 0.8, -2.2], [0, h + 0.5, 0.2], 0xc0392b);
  b.anchor({ kind: 'rotor', pos: hub, axis: [0, 0, 1], radius: R, phase: ph });
  b.pop();
}

/** Colheitadeira estacionada (corpo, tanque, cabine, plataforma e rodas), plataforma para +Z. ≤ 58 triângulos. */
function combine(ctx: Ctx, x: number, z: number, rotY: number): void {
  const { b } = ctx;
  const color = ctx.rng.fork('combine').pick([0xc0392b, 0x2f8f3f, 0xd9a43a]);
  if (b.lod >= 2) return;
  b.push().translate(x, 0, z).rotateY(rotY);
  box(b, 0, 0.9, -0.6, 3.0, 2.2, 5.0, color);
  box(b, 0, 0.1, 2.6, 6.0, 0.9, 1.4, b.lod === 0 ? 0xd9a43a : color, { back: false });
  if (b.lod === 0) {
    box(b, 0, 3.1, -1.2, 2.4, 1.0, 2.6, shade(color, -0.1));
    box(b, 0, 3.1, 0.9, 1.6, 1.4, 1.4, 0x6f8fa0, { back: false, group: 'glass' });
    box(b, 0, 0, 0.8, 3.4, 1.7, 1.6, 0x2a2a2a, { top: false });
    beam(b, [1.2, 3.6, -1.5], [3.4, 4.0, -0.5], 0.3, shade(color, -0.2));
  }
  b.pop();
}

/** Espantalho (só LOD0). */
function scarecrow(ctx: Ctx, x: number, z: number): void {
  const { b } = ctx;
  if (b.lod > 0) return;
  box(b, x, 0, z, 0.1, 2.2, 0.1, 0x7a5a3c);
  box(b, x, 1.6, z, 1.6, 0.08, 0.08, 0x7a5a3c);
  box(b, x, 1.1, z, 0.5, 0.6, 0.3, 0x3a6fa4);
  box(b, x, 1.75, z, 0.3, 0.3, 0.3, 0xd9c08a);
  cone(b, x, 2.02, z, 0.35, 0.35, 4, 0x8a6a48);
}

/** Paleta do campo por estação: [fileira A, fileira B, altura]. `null` = mantém a sorteada. */
function seasonCrop(ctx: Ctx): [number, number, number] | null {
  const s = ctx.season;
  if (!s) return null;
  const r = ctx.rng.fork('season');
  switch (s) {
    case 'spring': return [0xa8d672, 0x92c25c, 0.35];
    case 'summer': return r.chance(0.5) ? [0x5f9f3e, 0x4f8a34, 1.3] : [0xe0c25a, 0xcfae48, 0.8];
    case 'autumn': return r.chance(0.5) ? [0xc9a046, 0xb88f3c, 0.6] : [0x9a7048, 0x8a6440, 0.25];
    case 'winter': return [0x8a7458, 0xcdb98a, 0.08];
  }
}

/* ------------------------------------------------------------ extratores */

function crops(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('crops');
  const y = yard(ctx, 0.4);
  const picked = r.weighted<[number, number, number]>([
    [[0x7fa64a, 0x6c9440, 0.5], 2], // verde (soja/hortaliças)
    [[0xd8be5a, 0xc9ac48, 0.7], 2], // trigo maduro
    [[0x5f8f3e, 0x4f7a34, 1.4], 1], // milho alto
    [[0xb86fa8, 0x8f6aa8, 0.45], 1], // lavanda / flores
  ]);
  // estação: primavera verde-claro, verão verde/dourado, outono dourado/marrom, inverno terra/palha
  const crop = seasonCrop(ctx) ?? picked;
  const farmD = Math.min(10, y.d * 0.3);
  const fz0 = y.z0 + farmD, fz1 = y.z1;
  const fd = fz1 - fz0, fcz = (fz0 + fz1) / 2;
  // fileiras de cultivo (LOD1: fileiras vizinhas fundidas em faixas de 4)
  const rowW = 1.4;
  const n = Math.max(3, Math.floor(y.w / rowW));
  box(b, 0, 0, fcz, y.w, 0.05, fd, ctx.season === 'winter' ? shade(pal.soil, -0.05) : pal.soil);
  if (b.lod === 0) {
    for (let i = 0; i < n; i++) {
      const x = y.x0 + (i + 0.5) * (y.w / n);
      box(b, x, 0.05, fcz, rowW * 0.55, crop[2], fd - 0.6, i % 2 ? crop[0] : crop[1]);
    }
  } else {
    const k = Math.max(1, Math.round(n / 4));
    for (let i = 0; i < k; i++) {
      const x = y.x0 + (i + 0.5) * (y.w / k);
      box(b, x, 0.05, fcz, (y.w / k) * 0.8, crop[2], fd - 0.6, i % 2 ? crop[0] : crop[1], { back: false });
    }
  }
  // fardos redondos no campo colhido (trigo maduro, outono, verão dourado)
  const harvested = crop[0] === 0xd8be5a || crop[0] === 0xc9a046 || crop[0] === 0x9a7048 || crop[0] === 0xe0c25a;
  const rb = r.fork('bales');
  if (harvested && fd > 4) {
    const nb = Math.min(6, Math.floor(y.w / 4));
    for (let i = 0; i < nb; i++) {
      const bx = y.x0 + 2 + i * ((y.w - 4) / Math.max(1, nb - 1));
      const bz = fcz + rb.range(-fd * 0.3, fd * 0.3);
      haybale(b, bx, bz, rb.chance(0.5) ? 'x' : 'z');
    }
  }
  // sede: celeiro + silo
  const bw = Math.min(10, y.w * 0.45), bd = Math.min(7, farmD - 1);
  if (bd > 3) {
    barn(ctx, y.x0 + bw / 2 + 0.5, y.z0 + bd / 2 + 0.3, bw, bd);
    if (W >= 16) silo(b, 0xd9dcd8, y.x0 + bw + 3, y.z0 + 2.5, 1.6, r.range(7, 10));
    tractor(ctx, y.x1 - 3, y.z0 + farmD / 2, r.range(0, 3));
    // cata-vento atrás do celeiro e colheitadeira estacionada no terreiro
    const wx = y.x0 + bw + (W >= 16 ? 6.5 : 2);
    if (wx + 1.3 < y.x1 - 5 && farmD > 4) windmill(ctx, wx, y.z0 + 1.5, Math.min(9, 5 + farmD * 0.4), 0.3);
    if (W >= 24 && farmD >= 8) combine(ctx, y.x1 - 9, y.z0 + 3.8, -Math.PI / 2);
  }
  // espantalho no meio do campo
  if (fd > 4) scarecrow(ctx, y.x0 + y.w * r.fork('scare').range(0.3, 0.7), fcz);
  yardLife(ctx, rectOf(y.x0, y.x1, y.z0, fz0), { lights: 0, workers: 1, amount: 0 });
  addArea(ctx, y.w * (fz1 - fz0) * 0.1, 1, 1);
  noteFloors(ctx, 1);
}

function pasture(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('pasture');
  const y = yard(ctx, 0.4);
  box(b, 0, 0, y.cz, y.w, 0.04, y.d, shade(pal.grass, 0.05));
  fenceRect(b, 0, y.cz, y.w - 0.4, y.d - 0.4, 0xeeeae0, 1.2, 3);
  const bw = Math.min(12, y.w * 0.45), bd = Math.min(8, y.d * 0.35);
  barn(ctx, y.x1 - bw / 2 - 1, y.z0 + bd / 2 + 1, bw, bd);
  const herd = Math.max(2, Math.round((y.w * y.d) / 90));
  for (let i = 0; i < Math.min(herd, 12); i++) cow(b, r, r.range(y.x0 + 2, y.x1 - 2), r.range(y.z0 + bd + 3, y.z1 - 2), r.range(0, 6.28));
  for (let i = 0; i < Math.min(4, Math.round(W / 8)); i++) haybale(b, y.x0 + 2 + i * 1.8, y.z0 + 2, i % 2 ? 'x' : 'z');
  // bebedouro e árvore de sombra
  box(b, y.x0 + 3, 0, y.cz, 3, 0.6, 1, 0x7a7f82);
  box(b, y.x0 + 3, 0.6, y.cz, 2.8, 0.05, 0.8, pal.water, { group: 'glass' });
  tree(b, pal, y.x0 + 5, y.cz + 3, 6, 'round');
  if (y.d > 12 && W >= 16) windmill(ctx, y.x0 + 1.6, y.cz - 2.2, 8, 0.6);
  addArea(ctx, bw, bd, 1);
  noteFloors(ctx, 1);
}

function greenhouses(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('gh');
  const y = yard(ctx, 0.6);
  const ghW = 7;
  const n = Math.max(1, Math.floor(y.w / (ghW + 1.5)));
  const ghD = Math.max(4, y.d - 8);
  for (let i = 0; i < n; i++) {
    const x = y.x0 + (i + 0.5) * (y.w / n);
    box(b, x, 0, y.z0 + ghD / 2, ghW, 1.6, ghD, 0xcfe7df, { group: 'glass' });
    vaultRoof(b, x, 1.6, y.z0 + ghD / 2, ghW, ghD, 2.4, 0xd8efe8, { ridge: 'z', group: 'glass', capGroup: 'glass', seg: b.lod === 0 ? 6 : 3 });
    if (b.lod === 0) for (let k = 0; k < 3; k++) box(b, x - 2 + k * 2, 0, y.z0 + ghD / 2, 1, 0.8, ghD - 1, pal.leaf);
    addArea(ctx, ghW, ghD, 1);
  }
  // galpão de embalagem e caixa d'água
  const sw = Math.min(10, y.w * 0.5);
  const top = buildVolume(ctx, { cx: y.x0 + sw / 2, cz: y.z1 - 3, w: sw, d: 5, floors: 1, fh: 4, windows: 'high', ground: 'dock', wall: 0xd9d4c6 });
  roof(ctx, { cx: y.x0 + sw / 2, cz: y.z1 - 3, w: sw, d: 5, y: top, kind: 'shed', solar: true });
  storageTank(b, 0x6f8f9f, y.x1 - 2.5, y.z1 - 3, 1.8, 4);
  noteFloors(ctx, 1);
  void r;
}

function orchard(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('orchard');
  const y = yard(ctx, 0.6);
  box(b, 0, 0, y.cz, y.w, 0.04, y.d, shade(pal.grass, -0.03));
  const fruit = r.pick([0xd9452f, 0xf2a01c, 0xe8d36a]);
  const sp = 3.2;
  const nx = Math.floor(y.w / sp), nz = Math.floor((y.d - 6) / sp);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = y.x0 + (i + 0.5) * (y.w / nx), z = y.z0 + 6 + (j + 0.5) * ((y.d - 6) / nz);
    tree(b, pal, x, z, r.range(2.8, 3.6), 'round');
    if (b.lod === 0 && r.chance(0.5)) box(b, x + 0.6, 1.9, z + 0.6, 0.25, 0.25, 0.25, fruit);
  }
  const sw = Math.min(9, y.w * 0.5);
  const top = buildVolume(ctx, { cx: y.x0 + sw / 2, cz: y.z0 + 2.5, w: sw, d: 4.5, floors: 1, fh: 3.5, windows: 'none', wall: pal.wood });
  roof(ctx, { cx: y.x0 + sw / 2, cz: y.z0 + 2.5, w: sw, d: 4.5, y: top, kind: 'gable', ridge: 'x', wall: pal.wood });
  for (let i = 0; i < 4; i++) box(b, y.x0 + sw + 1.5 + (i % 2) * 1.2, Math.floor(i / 2) * 0.9, y.z0 + 2.5, 1, 0.8, 1, 0x9c7a52);
  noteFloors(ctx, 1);
}

/* ------------------------------------------------------------ processadores */

function grainSilos(ctx: Ctx): void {
  const { b, pal, W, D } = ctx;
  const r = ctx.rng.fork('silos');
  const y = yard(ctx);
  const n = Math.max(2, Math.min(6, Math.floor(y.w / 4.2)));
  const rad = Math.min(1.9, y.w / n / 2.3);
  const sh = r.range(12, 18);
  const sz = y.z0 + rad + 1;
  const color = r.pick([0xd9dcd8, 0xc9c2b2, 0xb8bcbc]);
  for (let i = 0; i < n; i++) silo(b, color, y.x0 + rad + 0.5 + i * (rad * 2 + 0.4), sz, rad, sh);
  block(ctx, y.x0 + 0.5 + (n * (rad * 2 + 0.4)) / 2, sz, n * (rad * 2 + 0.4), rad * 2);
  // elevador de grãos: perna alta e estreita, casa de máquinas no topo e bicas para cada silo
  const tx = y.x1 - 2.5, tz = sz;
  const th = sh + 8;
  box(b, tx, 0, tz, 1.8, th, 1.8, vary(0xbfb39b, r, 0.03));
  box(b, tx, th, tz, 3.0, 2.2, 3.0, vary(0xd8d2c2, r, 0.03));
  roof(ctx, { cx: tx, cz: tz, w: 3.0, d: 3.0, y: th + 2.2, kind: 'gable', ridge: 'z' });
  b.anchor({ kind: 'conveyor', pos: [tx, th / 2, tz + 0.95], axis: [0, 1, 0], radius: 0.5, scale: th });
  for (let i = 0; i < n; i++) {
    if (b.lod >= 1 && i > 0 && i < n - 1) continue;
    beam(b, [tx - 1.5, th + 0.6, tz], [y.x0 + rad + 0.5 + i * (rad * 2 + 0.4), sh + rad * 0.5, sz], i === 0 ? 0.6 : 0.3, pal.steel);
  }
  if (b.lod === 0) box(b, tx + 0.95, 0, tz, 0.1, th, 0.5, 0x5a5f62, { back: false });
  block(ctx, tx, tz, 3, 3);
  // galpão de recebimento
  // (só se couber entre os silos e a frente do pátio)
  const hz0 = sz + rad + 2;
  const hw = Math.min(y.w * 0.6, 20), hd = Math.min(8, y.d * 0.35, y.z1 - hz0);
  if (hd >= 3) hall(ctx, { cx: y.x0 + hw / 2, cz: hz0 + hd / 2, w: hw, d: hd, h: 6, kind: 'gable', ridge: 'x', docks: true });
  const hr = Math.min(3, y.d * 0.4, y.w * 0.25);
  heap(b, 0xd8b65a, Math.min(y.x1 - 4, y.x1 - hr), Math.max(y.z0 + hr, y.z1 - 4), hr, 2.2 * (hr / 3));
  block(ctx, Math.min(y.x1 - 4, y.x1 - hr), Math.max(y.z0 + hr, y.z1 - 4), hr * 2, hr * 2);
  if (W >= 24 && D >= 24) {
    truck(b, r, 0, y.z1 - 7, 0, 0xd8b65a);
    block(ctx, 0, y.z1 - 7.4, 2.6, 12);
  }
  yardLife(ctx, rectOf(y.x0, y.x1, sz + rad + 0.4, y.z1), { lights: 1, workers: 2, amount: 0.3 });
  addArea(ctx, n * rad * rad * 3, 1, 1);
  noteFloors(ctx, Math.round(th / 3));
}

function mill(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('mill');
  const y = yard(ctx);
  const mw = Math.min(y.w * 0.5, 16), md = Math.min(y.d * 0.4, 12);
  const mx = y.x0 + mw / 2, mz = y.z0 + md / 2;
  const top = buildVolume(ctx, { cx: mx, cz: mz, w: mw, d: md, floors: r.int(3, 5), fh: 3.4, wall: vary(pal.brick, r, 0.03), windows: 'arched', ground: 'door', cornice: true });
  roof(ctx, { cx: mx, cz: mz, w: mw, d: md, y: top, kind: 'gable', ridge: 'x' });
  // silos laterais e moega
  const sx = mx + mw / 2 + 2.5;
  for (let i = 0; i < 2; i++) if (sx + i * 3.4 + 1.6 <= ctx.W / 2) {
    silo(b, 0xd9dcd8, sx + i * 3.4, y.z0 + 2, 1.5, top * 0.9);
    block(ctx, sx + i * 3.4, y.z0 + 2, 3, 3);
  }
  belt(ctx, pal.steel, [sx, top * 0.9 + 0.5, y.z0 + 2], [mx + mw / 2, top - 1, mz], 0.7);
  hall(ctx, { cx: y.x1 - 4, cz: y.z1 - 4, w: Math.min(8, y.w * 0.3), d: 6, h: 5, kind: 'flat', docks: true });
  heap(b, 0xe8dcb0, mx, y.z1 - 3, 2.5, 1.6);
  block(ctx, mx, y.z1 - 3, 5, 5);
  yardLife(ctx, rectOf(y.x0, y.x1, mz + md / 2 + 0.4, y.z1), { lights: 1, workers: 2, amount: 0.3 });
  noteFloors(ctx, 4);
}

function foodPlant(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('food');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.7, 30), hd = Math.min(y.d * 0.5, 22);
  const hz = y.z0 + hd / 2;
  const top = hall(ctx, { cx: -y.w * 0.1, cz: hz, w: hw, d: hd, h: 8, kind: 'flat', wall: 0xeeeeea, docks: true });
  box(b, -y.w * 0.1, 5.5, hz + hd / 2, hw, 0.9, 0.12, r.pick([0x2f8f3f, 0xd7322f, 0x1f6fbf]), { back: false, group: 'neon' });
  const tx = -y.w * 0.1 + hw / 2 + 2.5;
  for (let i = 0; i < 3; i++) if (tx + 0.5 < y.x1 && y.z0 + 2 + i * 4.2 + 1.9 <= ctx.D / 2) {
    storageTank(b, 0xe9ece9, Math.min(tx, y.x1 - 2), y.z0 + 2 + i * 4.2, 1.8, 5 + i);
    block(ctx, Math.min(tx, y.x1 - 2), y.z0 + 2 + i * 4.2, 3.6, 3.6);
  }
  chimney(ctx, r, -y.w * 0.1 - hw / 2 + 2, hz - hd / 2 + 2, 0.5, top + 4, { amount: smokeLevel(ctx, 0.35) });
  pave(ctx, 0, (hz + hd / 2 + y.z1) / 2, W - 1, y.z1 - hz - hd / 2, pal.asphalt);
  truckAt(ctx, r, -y.w * 0.1, hz + hd / 2, y.z1, 0xeeeeea);
  yardLife(ctx, rectOf(y.x0, y.x1, hz + hd / 2 + 0.4, y.z1), { lights: 2, workers: 2, amount: 0.4 });
}

export const FARMING: Archetype[] = [
  { id: 'farm.crops', name: 'Lavoura com celeiro', zone: 'industrial', specs: ['farming'], subtype: 'extractor', weight: 3, ground: 'field', build: crops },
  { id: 'farm.pasture', name: 'Pasto e estábulo', zone: 'industrial', specs: ['farming'], subtype: 'extractor', minW: 2, minD: 2, weight: 2, ground: 'lawn', build: pasture },
  { id: 'farm.greenhouses', name: 'Estufas agrícolas', zone: 'industrial', specs: ['farming'], subtype: 'extractor', minW: 2, minD: 2, weight: 2, ground: 'dirt', build: greenhouses },
  { id: 'farm.orchard', name: 'Pomar', zone: 'industrial', specs: ['farming'], subtype: 'extractor', minW: 2, minD: 2, weight: 1, ground: 'lawn', build: orchard },
  { id: 'farm.silos', name: 'Bateria de silos', zone: 'industrial', specs: ['farming'], subtype: 'processor', weight: 3, ground: 'gravel', build: grainSilos },
  { id: 'farm.mill', name: 'Moinho de grãos', zone: 'industrial', specs: ['farming'], subtype: 'processor', minW: 2, minD: 2, weight: 2, styles: ['retroIndustrial', 'european', 'countryside'], ground: 'gravel', build: mill },
  { id: 'farm.food', name: 'Processadora de alimentos', zone: 'industrial', specs: ['farming'], subtype: 'processor', minW: 2, minD: 2, weight: 2, ground: 'paved', build: foodPlant },
];
