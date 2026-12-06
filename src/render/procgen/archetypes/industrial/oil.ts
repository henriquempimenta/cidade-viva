import type { Archetype } from '../../catalog';
import type { V3 } from '../../geom/MeshBuilder';
import { beam, box, cone, cylinder, cylinderH, frame } from '../../geom/primitives';
import { addArea, noteFloors, type Ctx } from '../../grammar/context';
import { buildVolume } from '../../grammar/facade';
import { derrick, pipeRun, pumpjack, smoke, sphereTank, storageTank } from '../../grammar/props';
import { roof } from '../../grammar/roofs';
import { shade } from '../../styles';
import { block, emitter, filtered, rectOf, smokeLevel, yard, yardLife } from './common';

/** Cavalo-de-pau com âncora `pumpjack` (pivô do balancim, eixo horizontal, raio = meio balancim). */
export function jack(ctx: Ctx, x: number, z: number, s: number, phase: number, rotY = 0): void {
  const { b, pal } = ctx;
  pumpjack(b, pal, x, z, s, phase, rotY);
  b.push().translate(x, 0, z).rotateY(rotY);
  b.anchor({ kind: 'pumpjack', pos: [0, 3.2 * s, 0], axis: [0, 0, 1], radius: 2.8 * s, phase });
  b.pop();
}

/**
 * Mancha de óleo no chão (polígono irregular escuro, 6 triângulos). Sem mancha com o filtro
 * de resíduos (operação mais limpa). Some no LOD2.
 */
export function oilStain(ctx: Ctx, x: number, z: number, r: number, tag: string): void {
  const { b } = ctx;
  const rr = ctx.rng.fork(`stain|${tag}`);
  const k: number[] = [];
  for (let i = 0; i < 7; i++) k.push(rr.range(0.6, 1.1));
  if (b.lod >= 2 || ctx.p.policies.filterIndustrialWaste) return;
  const lim = (v: number, half: number) => Math.max(-half + 0.35, Math.min(half - 0.35, v));
  const pts: V3[] = [];
  for (let i = 0; i < 7; i++) {
    const a = -(i / 7) * Math.PI * 2;
    pts.push([lim(x + Math.cos(a) * r * k[i], ctx.W / 2), 0.03, lim(z + Math.sin(a) * r * k[i] * 0.8, ctx.D / 2)]);
  }
  b.poly(pts, 0x1f1c1a);
}

/** Escada helicoidal em volta de um tanque (meia volta, 5 lances), só no LOD0. */
function helixStair(ctx: Ctx, x: number, z: number, r: number, h: number, a0: number): void {
  const { b } = ctx;
  if (b.lod > 0) return;
  const n = 5, R = r + 0.25;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const p = (t: number): V3 => [x + Math.cos(a0 + t * Math.PI) * R, t * h, z + Math.sin(a0 + t * Math.PI) * R];
    beam(b, p(t0), p(t1), 0.3, 0x5a5f62);
  }
}

/** Tanque de armazenamento com escada helicoidal. */
function tank(ctx: Ctx, color: number, x: number, z: number, r: number, h: number): void {
  storageTank(ctx.b, color, x, z, r, h);
  helixStair(ctx, x, z, r, h, ctx.rng.fork(`helix${x.toFixed(1)}`).range(0, 6.28));
  block(ctx, x, z, r * 2 + 0.6, r * 2 + 0.6);
}

/** Caminhão-tanque (cabine e tanque cilíndrico ao longo de Z, cabine para +Z). ≤ 60 triângulos. */
function tankerTruck(ctx: Ctx, x: number, z: number, rotY: number, color = 0xe9e9e4): void {
  const { b } = ctx;
  const cab = ctx.rng.fork(`tanker${x.toFixed(1)}`).pick([0xc0392b, 0x2e6da4, 0xe2b13c, 0xe8e4da]);
  if (b.lod >= 2) return;
  b.push().translate(x, 0, z).rotateY(rotY);
  box(b, 0, 0.4, 3.6, 2.3, 2.3, 2.0, cab);
  if (b.lod === 0) {
    b.quad([-1.0, 1.6, 4.61], [1.0, 1.6, 4.61], [1.0, 2.4, 4.61], [-1.0, 2.4, 4.61], 0x2b3a44, 'glass');
    box(b, 0, 0.0, 0, 2.0, 0.7, 9.0, 0x2f3336, { top: false });
    cylinderH(b, 0, 1.75, -0.8, 1.15, 7.2, 8, color, 'z');
  } else box(b, 0, 0.6, -0.8, 2.3, 2.3, 7.2, color);
  b.pop();
}

function controlRoom(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  const y = buildVolume(ctx, { cx, cz, w, d, floors: 1, fh: 3.2, wall: 0xe6e4dc, windows: 'ribbon', ground: 'door' });
  roof(ctx, { cx, cz, w, d, y, kind: 'flat', clutter: 0.6 });
}

/** Chama do flare (neon laranja) sobre uma torre fina. */
function flare(ctx: Ctx, x: number, z: number, h: number): void {
  const { b, pal } = ctx;
  cylinder(b, x, 0, z, 0.35, h, 6, pal.steel, { rTop: 0.25 });
  cylinder(b, x, h - 2, z, 0.5, 0.3, 6, 0xc0392b);
  cone(b, x, h, z, 0.7, 2.2, 6, 0xff8a2a, 'neon');
  if (b.lod === 0) cone(b, x, h + 0.2, z, 0.4, 1.5, 5, 0xffd23d, 'neon');
  smoke(b, ctx.rng.fork('flare'), x, h + 3, z, smokeLevel(ctx, 0.5), true);
  b.anchor({ kind: 'flare', pos: [x, h + 1.1, z], axis: [0, 1, 0], radius: 0.7, scale: 1 });
  block(ctx, x, z, 1, 1);
}

/* ------------------------------------------------------------ extratores */

function pumpField(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('pumps');
  const y = yard(ctx, 1);
  // Lote estreito (menos de 12 m úteis): uma coluna de bombas giradas ao longo de Z.
  const column = y.w < 12;
  // Tanques de coleta numa faixa própria na frente, só se sobrar fundo para as bombas.
  const strip = 4.4;
  const tanks = !column && y.d - strip >= 3;
  const band = y.d - (tanks ? strip : 0);
  const cell = 9;
  // pelo menos duas bombas quando cabem (senão vira a "bomba isolada")
  let nx = column ? 1 : Math.max(1, Math.floor(y.w / cell));
  let nz = Math.max(1, Math.floor(band / cell));
  if (!column && nx * nz < 2 && y.w >= 12) nx = 2;
  if (column && nz < 2 && band >= 11) nz = 2;
  const cw = y.w / nx, cd = band / nz;
  // o cavalo-de-pau mede ~6 s no comprimento e ~1,9 s na largura: cabe na própria célula
  const along = column ? cd : cw, across = column ? cw : cd;
  const s = Math.min(1.3, Math.max(0.55, Math.min(cw, cd) / 7), (along - 0.6) / 6.0, (across - 0.4) / 1.9);
  const heads: [number, number][] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = y.x0 + (i + 0.5) * cw, z = y.z0 + (j + 0.5) * cd;
    const phase = r.range(0, 6.28), flip = r.chance(0.5);
    const rot = (flip ? 0 : Math.PI) + (column ? Math.PI / 2 : 0);
    jack(ctx, x, z, s, phase, rot);
    // mancha sob a cabeça do poço (ponta +X local do balancim)
    oilStain(ctx, x + Math.cos(rot) * 3.1 * s, z - Math.sin(rot) * 3.1 * s, 0.9 * s, `${i}:${j}`);
    heads.push([x, z]);
  }
  if (tanks) {
    // tanques de coleta e tubulação ao longo da frente, fora da faixa das bombas
    const tz = y.z1 - strip / 2;
    tank(ctx, 0x3f4549, y.x1 - 2.5, tz, 1.8, 3.2);
    if (y.w > 12) tank(ctx, 0x3f4549, y.x1 - 6.5, tz, 1.8, 3.2);
    pipeRun(b, 0x2f2f2f, pal.steel, [y.x0 + 1, tz], [y.x1 - 4, tz], 0.6, 0.15, 3);
  } else {
    // sem espaço para tanques: só a linha de coleta, rente à divisa e longe das bombas
    const side = column ? Math.min(y.x1 - 0.4, y.x0 + cw / 2 + 0.95 * s + 0.6) : 0;
    if (column) pipeRun(b, 0x2f2f2f, pal.steel, [side, y.z0 + 0.6], [side, y.z1 - 0.6], 0.6, 0.15, 3);
  }
  addArea(ctx, heads.length * 10, 1, 1);
  noteFloors(ctx, 1);
}

function drillRig(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('rig');
  const y = yard(ctx, 1);
  const h = r.range(16, 24);
  const dx = y.x0 + Math.min(7, y.w * 0.35), dz = y.z0 + Math.min(7, y.d * 0.35);
  derrick(b, pal, dx, dz, h);
  oilStain(ctx, dx + 1.5, dz + h * 0.25, 1.6, 'rig');
  // tanques de lama e tubos estocados
  for (let i = 0; i < 3; i++) box(b, Math.min(y.x1 - 2, dx + 6), 0, y.z0 + 2 + i * 3.2, 3, 2.2, 2.6, i % 2 ? 0x6f8f9f : 0x9f6f3f);
  if (b.lod < 2) for (let i = 0; i < 6; i++) box(b, dx, 0.2 + Math.floor(i / 3) * 0.4, Math.min(y.z1 - 3, dz + 6) + (i % 3) * 0.45, 9, 0.4, 0.4, 0x7a7f82);
  // contêineres-escritório
  controlRoom(ctx, y.x1 - 3.5, y.z1 - 2.5, 6, 3);
  flare(ctx, y.x0 + 1.5, y.z1 - 2, 6);
  addArea(ctx, 6, 3, 1);
  noteFloors(ctx, Math.round(h / 3));
}

/* ------------------------------------------------------------ processadores */

function refinery(ctx: Ctx): void {
  const { b, pal, W, D } = ctx;
  const r = ctx.rng.fork('refinery');
  const y = yard(ctx, 1);
  // colunas de destilação com plataformas
  const cols = Math.max(1, Math.min(4, Math.floor(y.w / 6)));
  const cz = y.z0 + 4;
  for (let i = 0; i < cols; i++) {
    const x = y.x0 + 3 + i * 4.5;
    const h = r.range(14, 26);
    const rad = r.range(0.9, 1.5);
    cylinder(b, x, 0, cz, rad, h, 8, 0xd9dcd8);
    cone(b, x, h, cz, rad, 0.8, 8, 0xb9bcb8);
    if (b.lod < 2) for (let k = 1; k <= Math.floor(h / 5); k++) cylinder(b, x, k * 5, cz, rad + 0.6, 0.2, 8, pal.steel);
  }
  // fornalha + chaminé
  const fx = y.x0 + 3 + cols * 4.5 + 1;
  if (fx < y.x1 - 3) {
    box(b, fx + 1.5, 0, cz, 4, 6, 4, 0x8f8a82);
    cylinder(b, fx + 1.5, 6, cz, 0.7, 14, 8, 0xb9bcb8, { rTop: 0.6 });
    smoke(b, r, fx + 1.5, 21, cz, smokeLevel(ctx, 0.7));
    emitter(ctx, filtered(ctx) ? 'steam' : 'smoke', fx + 1.5, 20.3, cz, smokeLevel(ctx, 0.7), 0.6);
  }
  // tanques esféricos e cilíndricos
  const tz = (cz + y.z1) / 2 + 1;
  const ns = Math.max(1, Math.min(3, Math.floor(y.w / 9)));
  for (let i = 0; i < ns; i++) sphereTank(b, 0xeeeeea, pal.steel, y.x0 + 3.5 + i * 7, tz, 2.6);
  for (let i = 0; i < Math.max(1, Math.floor(y.w / 10)); i++) {
    const x = y.x1 - 4 - i * 8.5;
    if (x < y.x0 + 3) break;
    tank(ctx, i % 2 ? 0xe9e9e4 : 0xdcd6c2, x, y.z1 - 4, 3.5, r.range(4, 7));
    if (b.lod === 0) frame(b, x, 0, y.z1 - 4, 8, 8, 0.8, 0.3, shade(pal.concrete, -0.05));
  }
  // pipe racks
  pipeRun(b, 0xb0412e, pal.steel, [y.x0 + 1, cz + 3], [y.x1 - 1, cz + 3], 4.2, 0.3, 4);
  pipeRun(b, 0xe2b13c, pal.steel, [y.x0 + 1, cz + 3.8], [y.x1 - 1, cz + 3.8], 3.4, 0.25, 4);
  pipeRun(b, 0x2f6f9f, pal.steel, [y.x1 - 1.5, cz + 3], [y.x1 - 1.5, y.z1 - 1], 3.0, 0.25, 4);
  flare(ctx, y.x1 - 1.5, y.z0 + 1.5, r.range(14, 20));
  if (W >= 24 && D >= 24) controlRoom(ctx, 0, y.z1 - 2, 6, 3);
  yardLife(ctx, rectOf(y.x0, y.x1, cz + 4.2, y.z1), { lights: 2, workers: 3, amount: 0 });
  addArea(ctx, 12, 8, 1);
  noteFloors(ctx, 6);
}

function tankFarm(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('tankfarm');
  const y = yard(ctx, 1);
  const sp = 9;
  // faixa da tubulação na frente só quando sobra fundo para os tanques (no 1×1 não sobra)
  const strip = y.d - 4 >= 4 ? 4 : 0;
  const band = y.d - strip;
  const nx = Math.max(1, Math.floor(y.w / sp)), nz = Math.max(1, Math.floor(band / sp));
  const cw = y.w / nx, cd = band / nz;
  let top = 0; // tanque mais alto: limita o mastro do holofote
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = y.x0 + (i + 0.5) * cw, z = y.z0 + (j + 0.5) * cd;
    const rad = Math.min(cw, cd) * 0.38;
    const color = r.pick([0xeeeeea, 0xdcd6c2, 0xc9cdc9]), th = r.range(4, 8);
    tank(ctx, color, x, z, rad, th);
    top = Math.max(top, th);
    const fr = Math.min(rad * 2 + 2, cw + 1.6, cd + 1.6);
    if (b.lod < 2) frame(b, x, 0, z, fr, fr, 0.8, 0.3, shade(pal.concrete, -0.05));
  }
  if (strip) pipeRun(b, 0x2f2f2f, pal.steel, [y.x0 + 1, y.z1 - 2], [y.x1 - 1, y.z1 - 2], 1.5, 0.25, 4);
  if (W >= 16 && ctx.D >= 16) {
    // caminhão-tanque no pátio
    tankerTruck(ctx, y.x1 - 6, y.z1 - 5, Math.PI / 2);
    block(ctx, y.x1 - 6, y.z1 - 5, 10, 2.6);
  }
  yardLife(ctx, rectOf(y.x0, y.x1, y.z1 - strip, y.z1), { lights: 1, workers: 2, amount: 0, maxH: top - 0.5 }); // topo do mastro ≈ meio metro acima do tanque
  addArea(ctx, nx * nz * 8, 1, 1);
  noteFloors(ctx, 2);
}

export const OIL: Archetype[] = [
  // 1×1 é da bomba isolada (oil.pump1): o campo sempre tem duas ou mais bombas
  { id: 'oil.pumps', name: 'Campo de bombas de petróleo', zone: 'industrial', specs: ['oil'], subtype: 'extractor', minCells: 2, weight: 3, ground: 'dirt', build: pumpField },
  { id: 'oil.rig', name: 'Sonda de perfuração', zone: 'industrial', specs: ['oil'], subtype: 'extractor', minW: 2, minD: 2, weight: 2, ground: 'gravel', build: drillRig },
  { id: 'oil.refinery', name: 'Refinaria', zone: 'industrial', specs: ['oil'], subtype: 'processor', minW: 2, minD: 2, weight: 3, ground: 'gravel', build: refinery },
  { id: 'oil.tankfarm', name: 'Parque de tanques', zone: 'industrial', specs: ['oil'], subtype: 'processor', weight: 2, ground: 'gravel', build: tankFarm },
];
