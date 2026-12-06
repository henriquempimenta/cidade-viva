import type { Archetype } from '../../catalog';
import { beam, box, cone, cylinder, cylinderH, frame } from '../../geom/primitives';
import { addArea, noteFloors, type Ctx } from '../../grammar/context';
import { buildVolume } from '../../grammar/facade';
import { barrels, fenceRect, heap, logPile, silo, storageTank } from '../../grammar/props';
import { roof } from '../../grammar/roofs';
import { pave } from '../../grammar/site';
import { shade, vary } from '../../styles';
import { yard } from './common';
import { jack, oilStain } from './oil';

/*
 * Variantes pequenas (lotes até 2×2) das indústrias especializadas que normalmente pedem
 * lote grande: uma única bomba, um único silo, uma pequena serraria, uma boca de mina.
 * Tudo dentro do lote (margem ≥ 0,5 m), sem fumaça.
 */

/** Uma única bomba de petróleo cercada, com tanque de coleta. */
function singlePump(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('pump1');
  const y = yard(ctx, 0.6);
  // faixa da frente (tanque, cabeça de poço extra, tambores) e fundos (cavalo-de-pau): não se cruzam
  const tr = Math.min(1.4, y.w * 0.14);
  const front = 2 * tr + 0.8;
  const band = y.d - front;
  // o cavalo-de-pau mede ~5,8 s no eixo X e ~1,9 s em Z: gira se o lote for estreito
  const alongX = y.w >= y.d || y.w >= 7;
  const span = alongX ? y.w : band;
  const s = Math.min(1.2, Math.max(0.55, (span - 1) / 6.2), ((alongX ? band : y.w) - 0.3) / 1.9);
  const pz = y.z0 + band / 2;
  const phase = r.range(0, 6.28);
  const rotY = alongX ? (r.chance(0.5) ? 0 : Math.PI) : Math.PI / 2;
  jack(ctx, 0, pz, s, phase, rotY);
  oilStain(ctx, Math.cos(rotY) * 3.1 * s, pz - Math.sin(rotY) * 3.1 * s, 0.8 * s, 'pump1');
  const tx = y.x1 - tr - 0.3;
  storageTank(b, 0x3f4549, tx, y.z1 - tr - 0.3, tr, 2.6);
  if (b.lod < 2) {
    const nb = Math.min(4, Math.floor(y.w / 2));
    barrels(b, r, y.x0 + 0.6, y.z1 - front + 0.6, nb, 0x2f2f2f);
    // cabeça de poço extra ao lado dos tambores, se sobrar espaço antes do tanque
    const hx = y.x0 + 0.6 + Math.min(3, nb) * 0.75 + 0.5;
    if (hx + 0.5 < tx - tr - 0.2) box(b, hx, 0, y.z1 - front / 2, 0.8, 1.0, 0.8, 0xc0392b);
    fenceRect(b, 0, y.cz, y.w + 0.6, y.d + 0.6, pal.steel, 1.6, 3);
  }
  addArea(ctx, 12, 1, 1);
  noteFloors(ctx, 1);
}

/** Um único silo de grãos com elevador e galpãozinho de recebimento. */
function singleSilo(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('silo1');
  const y = yard(ctx, 0.6);
  const rad = Math.min(2.8, y.w * 0.3, y.d * 0.25);
  const sh = r.range(9, 13) * Math.min(1, rad / 2.4 + 0.2);
  const sx = y.x0 + rad + 0.3, sz = y.z0 + rad + 0.3;
  const color = r.pick([0xd9dcd8, 0xc9c2b2, 0xb8bcbc]);
  silo(b, color, sx, sz, rad, sh);
  // elevador de canecas ao lado
  const ex = Math.min(y.x1 - 0.9, sx + rad + 1.2), eh = sh + rad * 0.55 + 2;
  box(b, ex, 0, sz, 1.4, eh, 1.4, vary(0xbfb39b, r, 0.03));
  roof(ctx, { cx: ex, cz: sz, w: 1.4, d: 1.4, y: eh, kind: 'gable', ridge: 'z', overhang: 0.1 });
  beam(b, [ex - 0.7, eh - 0.8, sz], [sx, sh + rad * 0.5, sz], 0.4, pal.steel);
  b.anchor({ kind: 'conveyor', pos: [ex, eh / 2, sz], axis: [0, 1, 0], radius: 0.6, scale: eh });
  // galpão de recebimento na frente
  const hd = Math.min(5, y.d - 2 * rad - 1.2);
  if (hd > 2.5) {
    const hw = Math.min(y.w, 9);
    const hz = y.z1 - hd / 2;
    const top = buildVolume(ctx, { cx: 0, cz: hz, w: hw, d: hd, floors: 1, fh: 4, wall: vary(pal.wood, r, 0.04), windows: 'none', ground: 'dock', bands: false, cornice: false });
    roof(ctx, { cx: 0, cz: hz, w: hw, d: hd, y: top, kind: 'gable', ridge: 'x', overhang: 0.15, color: shade(pal.metal, 0.05) });
  } else if (b.lod < 2) {
    heap(b, 0xd8b65a, y.x1 - 1.4, y.z1 - 1.4, 1.2, 1.2);
  }
  addArea(ctx, rad * rad * 3, 1, 1);
  noteFloors(ctx, Math.round(sh / 3));
}

/** Pequena serraria: barracão aberto com bancada de serra, toras e tábuas. */
function smallSawmill(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('saw1');
  const y = yard(ctx, 0.6);
  const sw = Math.min(y.w - 0.6, 12), sd = Math.min(y.d * 0.5, 6);
  const sx = 0, sz = y.z0 + sd / 2 + 0.3;
  const h = 4.2;
  const n = Math.max(1, Math.round(sw / 4));
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) box(b, sx - sw / 2 + 0.2 + (i * (sw - 0.4)) / n, 0, sz + s * (sd / 2 - 0.2), 0.3, h, 0.3, pal.wood);
  roof(ctx, { cx: sx, cz: sz, w: sw, d: sd, y: h, kind: 'gable', ridge: 'x', pitch: 0.3, overhang: 0.15, color: vary(0x7d8a8f, r, 0.03), wall: pal.wood });
  // bancada de serra com lâmina
  box(b, sx, 0, sz, sw * 0.7, 0.9, 1.2, 0x5a5f62);
  if (b.lod < 2) cylinderH(b, sx, 1.0, sz, 0.6, 0.05, 10, 0xd0d4d6, 'z');
  // toras no pátio e tábuas empilhadas
  const free = y.z1 - (sz + sd / 2);
  if (free > 2) {
    const len = Math.min(5, free - 0.6);
    logPile(b, pal, y.x0 + 1.4, y.z1 - len / 2 - 0.3, 2.2, len, 2);
    if (b.lod < 2) for (let i = 0; i < 2; i++) box(b, y.x1 - 1.4, 0, y.z1 - 1.4 - i * 2, 1.6, 0.5 + i * 0.3, 1.6, 0xd9b57f);
  }
  if (b.lod < 2) cone(b, y.x1 - 1.1, 0, sz, Math.min(1.2, sd / 2 - 0.2), 1.2, 6, 0xd9b57f);
  addArea(ctx, sw, sd, 1);
  noteFloors(ctx, 1);
}

/** Boca de mina: encosta de rejeito com portal escorado, trilho e vagonete. */
function adit(ctx: Ctx): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('adit');
  const y = yard(ctx, 0.5);
  const dirt = vary(0x8a6a5a, r, 0.04);
  // encosta em degraus no fundo (monte de terra)
  const hd = Math.min(y.d * 0.55, 9);
  const hz = y.z0 + hd / 2;
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const k = 1 - i * 0.28;
    box(b, 0, i * 1.4, hz - (hd * (1 - k)) / 2, y.w * k, 1.4, hd * k, shade(dirt, i * 0.04), { bottom: false });
  }
  // portal de madeira na face da encosta
  const fz = y.z0 + hd;
  frame(b, 0, 0, fz, 3.2, 0.6, 3.2, 0.4, pal.wood, { back: false });
  b.quad([-1.2, 0, fz + 0.01], [1.2, 0, fz + 0.01], [1.2, 2.8, fz + 0.01], [-1.2, 2.8, fz + 0.01], 0x1f1c1a);
  box(b, 0, 2.8, fz, 3.6, 0.45, 0.8, shade(pal.wood, -0.05));
  // trilho e vagonete até a frente; monte de minério
  if (b.lod < 2) {
    for (const s of [-0.45, 0.45]) beam(b, [s, 0.06, fz], [s, 0.06, y.z1 - 0.3], 0.08, pal.steel);
    box(b, 0, 0.2, Math.min(y.z1 - 1.2, fz + 2.2), 1.3, 1.0, 1.8, 0x7a4f3a);
  }
  heap(b, r.pick([0x8a6a5a, 0x6f6a66, 0x9a7a4a]), y.x1 - Math.min(1.6, y.w * 0.18), y.z1 - 1.8, Math.min(1.6, y.w * 0.18), 1.6);
  // casinha de ferramentas
  if (y.w >= 7) {
    const cx = y.x0 + 1.4, cz = y.z1 - 1.4;
    const top = buildVolume(ctx, { cx, cz, w: 2.4, d: 2.2, floors: 1, fh: 2.6, wall: vary(pal.wood, r, 0.04), windows: 'punched', ground: 'door', bands: false, cornice: false });
    roof(ctx, { cx, cz, w: 2.4, d: 2.2, y: top, kind: 'shed', overhang: 0.1 });
  }
  cylinder(b, y.x1 - 0.4, 0, fz + 0.6, 0.08, 4, 4, pal.steel);
  box(b, y.x1 - 0.4, 3.6, fz + 0.6, 0.3, 0.3, 0.3, 0xffd23d, { group: 'lit' });
  if (ctx.b.lod === 0) pave(ctx, 0, (fz + y.z1) / 2, 2.4, Math.max(0.1, y.z1 - fz), 0x8a7d6c);
  addArea(ctx, 10, 1, 1);
  noteFloors(ctx, 1);
}

const SMALL = { maxW: 2, maxD: 2 } as const;

export const INDUSTRY_SMALL: Archetype[] = [
  { id: 'oil.pump1', name: 'Bomba de petróleo isolada', zone: 'industrial', specs: ['oil'], subtype: 'extractor', ...SMALL, weight: 4, ground: 'dirt', build: singlePump },
  { id: 'farm.silo1', name: 'Silo único', zone: 'industrial', specs: ['farming'], subtype: 'processor', ...SMALL, weight: 4, ground: 'gravel', build: singleSilo },
  { id: 'forest.sawmill1', name: 'Pequena serraria', zone: 'industrial', specs: ['forestry'], subtype: 'processor', ...SMALL, weight: 4, ground: 'dirt', build: smallSawmill },
  { id: 'ore.adit', name: 'Boca de mina', zone: 'industrial', specs: ['ore'], subtype: 'extractor', ...SMALL, weight: 4, ground: 'gravel', build: adit },
];
