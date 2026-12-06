import type { Archetype } from '../../catalog';
import { beam, box, cylinder, frame } from '../../geom/primitives';
import type { Ctx, Rect } from '../../grammar/context';
import type { Rng } from '../../rng';
import { addArea, noteFloors } from '../../grammar/context';
import { buildVolume } from '../../grammar/facade';
import { bike, container, forklift } from '../../grammar/life';
import { acUnit, antenna, barrels, bush, car, crates, fenceRect, logPile, pipeRun, silo, solarArray, storageTank, tree, windTurbine } from '../../grammar/props';
import { roof } from '../../grammar/roofs';
import { parking, pave, scatterTrees } from '../../grammar/site';
import { shade, vary } from '../../styles';
import {
  adminBlock, agv, apply40, block, chimney, CYAN, freeSpot, hall, i40, inLot, rectOf, rollDoor, smokeLevel, truckAt, yard, yardLife,
} from './common';

/**
 * Piso de crescimento da família: pavimentos do galpão para não perder área e altura mínima
 * da chaminé para não "encolher" na troca de nível.
 */
function hallFloors(ctx: Ctx, w: number, d: number, otherArea: number): number {
  const g = ctx.grow;
  return g ? Math.max(1, Math.ceil((g.minArea - otherArea) / (w * d) - 1e-6)) : 1;
}
const stackHeight = (ctx: Ctx, h: number): number => (ctx.grow ? Math.max(h, ctx.grow.minHeight + 0.5) : h);
/** Altura mínima de um elemento que precisa alcançar o piso de crescimento. */
const minH = (ctx: Ctx): number => (ctx.grow ? ctx.grow.minHeight + 0.5 : 0);

/** Guarita com cancela listrada na entrada do pátio (em x, perto da frente z). */
function gatehouse(ctx: Ctx, x: number, z: number): void {
  const { b } = ctx;
  if (!inLot(ctx, x, z, 2.4, 2.2, 0.3)) return;
  block(ctx, x, z, 2.4, 2.2);
  box(b, x, 0, z, 2.2, 2.6, 2.0, 0xe8e4da);
  box(b, x, 2.6, z, 2.6, 0.25, 2.4, 0x3a3f44);
  if (b.lod < 2) {
    b.quad([x - 0.9, 1.1, z + 1.01], [x + 0.9, 1.1, z + 1.01], [x + 0.9, 2.2, z + 1.01], [x - 0.9, 2.2, z + 1.01], 0x6f8fa0, 'glass');
    // cancela (para dentro do lote)
    const dir = x > 0 ? -1 : 1;
    const len = Math.min(3.5, ctx.W / 2 - 0.4 + dir * -x);
    if (len > 1) {
      box(b, x + dir * 1.3, 0, z + 0.6, 0.3, 1.0, 0.3, 0x3a3f44);
      if (b.lod === 0) for (let i = 0; i < 3; i++) {
        const a = x + dir * (1.3 + (i * len) / 3), c = x + dir * (1.3 + ((i + 1) * len) / 3);
        beam(b, [a, 1.0, z + 0.6], [c, 1.0, z + 0.6], 0.1, i % 2 ? 0xd7322f : 0xf2f2ee);
      }
    }
  }
}

/** Mastros de bandeira (empresa e país) na frente. */
function flagpoles(ctx: Ctx, x: number, z: number, n: number): void {
  const { b } = ctx;
  const r = ctx.rng.fork('flags');
  for (let i = 0; i < n; i++) {
    const px = x + i * 1.2;
    if (!inLot(ctx, px, z, 0.4, 0.4, 0.3)) continue;
    cylinder(b, px, 0, z, 0.06, 7, 4, 0xd0d4d6, { top: false });
    if (b.lod === 0) {
      const c = r.pick([0x2e6da4, 0xd7322f, 0x3f7a4f, 0xf2c230, CYAN]);
      b.quad([px, 5.9, z], [px + 1.3, 5.9, z], [px + 1.3, 6.8, z], [px, 6.8, z], c);
      b.quad([px + 1.3, 5.9, z], [px, 5.9, z], [px, 6.8, z], [px + 1.3, 6.8, z], c);
      b.anchor({ kind: 'flag', pos: [px, 6.35, z], axis: [0, 1, 0], radius: 0.65, color: c });
    }
  }
}

/** Brises verticais (aletas) diante de uma fachada +Z em `z`, de x0 a x1. */
function fins(ctx: Ctx, x0: number, x1: number, z: number, y0: number, h: number, color: number): void {
  const { b } = ctx;
  if (b.lod >= 2 || x1 - x0 < 2) return;
  const n = Math.max(2, Math.min(b.lod === 0 ? 16 : 8, Math.floor((x1 - x0) / 1.4)));
  for (let i = 0; i <= n; i++) box(b, x0 + ((x1 - x0) * i) / n, y0, z + 0.3, 0.12, h, 0.6, color, { back: false });
}

/** Estacionamento com cobertura de painéis solares (carport) e carros embaixo. */
function solarCarport(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  const { b, pal } = ctx;
  if (w < 5 || d < 5) return;
  parking(ctx, cx, cz, w, d, 0.7);
  block(ctx, cx, cz, w, d);
  const n = Math.max(1, Math.floor(w / 6));
  const dd = Math.min(5, d - 0.6);
  const zc = cz - d / 2 + dd / 2 + 0.3;
  if (b.lod < 2) for (let i = 0; i <= n; i++) box(b, cx - w / 2 + 0.3 + ((w - 0.6) * i) / n, 0, zc, 0.2, 2.6, 0.2, pal.steel, { top: false });
  b.push().translate(cx, 2.9, zc).rotateX(-0.12);
  box(b, 0, -0.1, 0, w - 0.2, 0.12, dd, pal.solar, { group: 'glass', bottom: true });
  b.pop();
}

/** Torre de resfriamento baixa (frustum) com âncora de vapor. */
function coolingTower(ctx: Ctx, x: number, z: number, rad: number, h: number): void {
  const { b } = ctx;
  if (!inLot(ctx, x, z, rad * 2, rad * 2, 0.3)) return;
  block(ctx, x, z, rad * 2, rad * 2);
  cylinder(b, x, 0, z, rad, h * 0.6, 8, 0xd9dcd8, { rTop: rad * 0.75, top: false });
  cylinder(b, x, h * 0.6, z, rad * 0.75, h * 0.4, 8, 0xe6e8e6, { rTop: rad * 0.85, topColor: 0x5a5f62 });
  if (b.lod === 0) for (let i = 0; i < 4; i++) box(b, x + Math.cos(i * 1.57) * rad * 0.9, 0, z + Math.sin(i * 1.57) * rad * 0.9, 0.3, 1.2, 0.3, 0x3a3f44);
  b.anchor({ kind: 'steam', pos: [x, h + 0.3, z], axis: [0, 1, 0], radius: rad * 0.8, scale: 0.4 });
}

/** Bicicletário (campus limpo): `n` bicicletas lado a lado num lugar livre do gramado. */
function bikeRack(ctx: Ctx, area: Rect | null, n: number): void {
  if (!area) return;
  const r = ctx.rng.fork('bikes');
  const w = n * 0.7 + 0.4;
  const s = freeSpot(ctx, r, area, w, 2.0, 0.3);
  if (!s) return;
  if (ctx.b.lod === 0) box(ctx.b, s.x, 0, s.z - 0.2, w, 0.7, 0.06, 0x8a8f92, { back: false });
  for (let i = 0; i < n; i++) bike(ctx.b, r.fork(i), s.x - w / 2 + 0.55 + i * 0.7, s.z);
}

/** Totem com o logotipo da empresa (faixa luminosa). */
function totem(ctx: Ctx, x: number, z: number, color: number): void {
  if (!inLot(ctx, x, z, 1.4, 0.6, 0.3)) return;
  block(ctx, x, z, 1.4, 0.6);
  box(ctx.b, x, 0, z, 1.2, 3.2, 0.4, 0x3a3f44);
  box(ctx.b, x, 2.2, z + 0.2, 1.0, 0.7, 0.04, color, { group: 'neon', back: false });
}

/* ------------------------------------------------------------ N3: marcas de "polui menos" */

/**
 * Chaminé do N3 acima da cobertura do galpão principal, como fração da do N1 da mesma família
 * (tijolo: 6–12 m; oficina: 2,5 m; galpão de madeira: 3 m). O N3 polui menos: ≤ 0,75 × N1.
 */
const N3_STACK = { modern: 3, lab: 1.8, glass: 2.2 } as const;

/** Lote pequeno (até 2×2 células): o N3 ganha painéis, vaga com árvore e AGV (`n3Extras`). */
const smallLot = (ctx: Ctx): boolean => ctx.p.footprint.w <= 2 && ctx.p.footprint.d <= 2;

/**
 * Turbina eólica na cobertura do N3 (energia limpa). Quando a família precisa crescer (piso de
 * altura do nível anterior), é ela que alcança o piso, no lugar de uma chaminé mais alta. A pá
 * de cima fica na vertical (fase π/2): o topo é ≈ y0 + 1,46·h.
 */
function roofTurbine(ctx: Ctx, x: number, z: number, y0: number, hMin = 4): void {
  const h = Math.max(hMin, (minH(ctx) - y0) / 1.45);
  windTurbine(ctx.b, x, y0, z, h, Math.PI / 2);
}

/** Vaga de carro elétrico com carregador (poste com luz ciano); `along` = carro ao longo de X. */
function evSpot(ctx: Ctx, r: Rng, x: number, z: number, along: boolean): void {
  const { b } = ctx;
  car(b, r.fork('car'), x, z, along ? Math.PI / 2 : 0, r.pick([0xe8e4da, 0x2e6da4, 0x3f7a4f, 0x9aa3a8]));
  const px = along ? x + 2.5 : x + 1.25, pz = along ? z - 0.9 : z - 1.9;
  box(b, px, 0, pz, 0.3, 1.3, 0.25, 0xe8ecec);
  if (b.lod === 0) box(b, px, 0.9, pz + 0.14, 0.2, 0.25, 0.02, CYAN, { group: 'neon', back: false });
}

/**
 * Marcas do N3 (fábrica moderna, laboratório, vidro): no lote pequeno (≤ 2×2), painéis solares na
 * cobertura, uma vaga de carro elétrico com árvore, um AGV e canteiros; nos maiores, uma fileira
 * de vagas com carregador, um AGV e a sebe de arbustos na divisa da frente. Canal próprio
 * (`n3-small`): não desloca outros sorteios. Nada aqui é "vida" (`life.ts`), então não pesa no
 * orçamento de vida do lote.
 */
function n3Extras(ctx: Ctx, roofTop: { cx: number; cz: number; w: number; d: number; y: number; solar?: boolean } | null, area: Rect | null): void {
  const { b, pal } = ctx;
  const r = ctx.rng.fork('n3-small');
  const small = smallLot(ctx);
  if (small && roofTop && roofTop.w > 2 && roofTop.d > 0.8) {
    // painéis na cobertura e floreiras (telhado verde) nas pontas
    if (roofTop.solar ?? true) solarArray(b, pal, roofTop.cx, roofTop.y, roofTop.cz, roofTop.w * 0.6, Math.max(1.4, roofTop.d * 0.6));
    if (b.lod === 0) {
      for (const sx of [-1, 1]) {
        const x = roofTop.cx + sx * (roofTop.w / 2 - 0.5);
        box(b, x, roofTop.y, roofTop.cz, 0.7, 0.35, Math.min(2.4, roofTop.d * 0.8), 0x8a8f92);
        bush(b, pal, x, roofTop.cz - 0.4, 0.4, roofTop.y + 0.3);
        bush(b, pal, x, roofTop.cz + 0.4, 0.35, roofTop.y + 0.3);
      }
      // condensadora da bomba de calor (sem caldeira)
      acUnit(b, pal, roofTop.cx + roofTop.w * 0.15, roofTop.y, roofTop.cz - Math.min(0.8, roofTop.d * 0.3), 0.8);
      acUnit(b, pal, roofTop.cx - roofTop.w * 0.15, roofTop.y, roofTop.cz - Math.min(0.8, roofTop.d * 0.3), 0.8);
    }
  }
  if (!area) return;
  const along = area.w >= 7.4;
  const cw = along ? 4.6 : 2.2, cd = along ? 2.2 : 4.6;
  if (small) {
    // vaga com árvore ao lado (ou só a árvore, se a vaga não couber)
    const v = freeSpot(ctx, r.fork('vaga'), area, cw + 1.8, cd, 0.3);
    if (v) {
      evSpot(ctx, r.fork('ev'), v.x - 0.9, v.z, along);
      tree(b, pal, v.x + cw / 2 + 0.2, v.z + cd / 2 - 0.9, 3.4, 'round');
    } else {
      const t = freeSpot(ctx, r.fork('arvore'), area, 1.6, 1.6, 0.3);
      if (t) tree(b, pal, t.x, t.z, Math.min(3.4, area.d * 2), 'round');
    }
  }
  // fileira de vagas com carregador (no lote pequeno, além da vaga com árvore)
  const k = Math.min(4, Math.floor(area.w / 6)) - (small ? 1 : 0);
  for (let i = 0; i < Math.max(small ? 0 : 1, k); i++) {
    const v = freeSpot(ctx, r.fork(`ev${i}`), area, cw + 0.6, cd, 0.3);
    if (v) evSpot(ctx, r.fork(`evs${i}`), v.x - 0.3, v.z, along);
  }
  for (let i = 0; i < 2; i++) {
    const a = freeSpot(ctx, r.fork(i ? `agv${i}` : 'agv'), area, 1.6, 1.0, 0.3);
    if (a) agv(b, a.x, a.z, 0);
  }
  // sebe de arbustos ao longo da divisa da frente
  const n = Math.max(2, Math.min(small ? 5 : 12, Math.floor(area.w / 1.8)));
  for (let i = 0; i < n; i++) {
    const x = area.cx - area.w / 2 + 0.6 + (i * (area.w - 1.2)) / Math.max(1, n - 1);
    bush(b, pal, x, area.cz + area.d / 2 - 0.35, r.fork(`bush${i}`).range(0.35, 0.5));
  }
}

/** Nível 1: fábrica de tijolos, dente-de-serra, chaminés fumegantes. */
function brickFactory(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('brick');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.78, 36), hd = Math.min(y.d * 0.6, 28);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const wall = vary(pal.brick, r, 0.03);
  const hh = r.range(5, 7);
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: hh, kind: hw > 10 && r.chance(0.7) ? 'sawtooth' : 'gable', wall, ridge: 'x', docks: true });
  // escritório de tijolo na frente
  const aw = Math.min(8, hw * 0.4), ad = Math.min(6, y.z1 - hz - hd / 2 - 1);
  if (ad > 3) adminBlock(ctx, hx - hw / 2 + aw / 2, hz + hd / 2 + ad / 2, aw, ad, 2, false);
  // chaminés (com emissor; com filtro, mais baixas e com lavador de gases)
  const n = W >= 24 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const sx = Math.min(y.x1 - 1.5, hx + hw / 2 + 2) - i * 3.5, sz = y.z0 + 2 + i * 2;
    chimney(ctx, r.fork(i), sx, sz, r.range(0.8, 1.2), top + r.range(6, 12), { brick: true, amount: smokeLevel(ctx, 0.95) });
  }
  // pátio
  const front = hz + hd / 2;
  pave(ctx, 0, (front + y.z1) / 2, W - 1, y.z1 - front, 0x9d978a);
  crates(b, r, y.x1 - 3, y.z1 - 3, 5);
  barrels(b, r, y.x1 - 3, front + 2, 6, 0x5a4a3a);
  block(ctx, y.x1 - 3, y.z1 - 3, 4, 4);
  block(ctx, y.x1 - 2.25, front + 2.4, 2.2, 1.6);
  truckAt(ctx, r, hx + hw * 0.2, front, y.z1);
  fenceRect(b, 0, y.cz, y.w + 1, y.d + 1, 0x5a5f62, 1.8, 4);
  const area = rectOf(y.x0, y.x1, front + 0.3, y.z1);
  apply40(ctx, { cx: hx, z: front, w: hw, y: Math.min(hh - 1.2, 3.8) }, ad > 3 ? { cx: hx - hw / 2 + aw / 2, cz: front + ad / 2, w: aw, d: ad, y: 6.4 } : null, area);
  yardLife(ctx, area, { lights: 2, workers: 3, amount: 0.35 });
}

/** Nível 1: oficina mecânica com portões de enrolar, carros na fila, pneus e tambores de óleo. */
function workshop(ctx: Ctx): void {
  const { b, W } = ctx;
  const r = ctx.rng.fork('workshop');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.85, 22), hd = Math.min(y.d * 0.55, 14);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const wall = vary(r.pick([0xd8d2c2, 0xc9b79a, 0x9aa6ad, 0xe0dccf]), r, 0.03);
  const hh = r.range(4.6, 5.6);
  const kind = r.chance(0.5) ? 'gable' : 'shed';
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: hh, kind, wall, ridge: 'x', roofColor: r.pick([0x6b6b5f, 0x7a3a2c, 0x5a6066]) });
  const front = hz + hd / 2;
  // portões de enrolar e letreiro
  const doors = Math.max(1, Math.min(4, Math.floor(hw / 4.6)));
  for (let i = 0; i < doors; i++) rollDoor(b, hx - hw / 2 + (i + 0.5) * (hw / doors), front + 0.03, Math.min(3.4, hw / doors - 0.8), 3.3, i === 0 && doors > 1 ? 0x2f3336 : 0x5a6066);
  const sign = r.pick([0xd7322f, 0x2e6da4, 0xf2c230, 0x3f7a4f]);
  box(b, hx, 3.6, front, Math.min(hw * 0.8, 10), 0.8, 0.15, sign, { back: false });
  if (b.lod === 0) box(b, hx, 3.75, front + 0.15, Math.min(hw * 0.6, 7), 0.5, 0.02, 0xf2f2ee, { back: false, group: 'lit' });
  // elevador automotivo com carro erguido no portão aberto (o primeiro)
  if (doors > 1 && hd >= 6 && b.lod === 0) {
    const dx = hx - hw / 2 + 0.5 * (hw / doors);
    box(b, dx - 1.1, 0, front - 2, 0.2, 1.8, 0.2, 0xd7322f);
    box(b, dx + 1.1, 0, front - 2, 0.2, 1.8, 0.2, 0xd7322f);
    car(b, r.fork('lift'), dx, front - 2.2, 0);
  }
  // exaustor da cabine de pintura (com filtro: lavador e vapor)
  chimney(ctx, r.fork('paint'), hx + hw / 2 - 0.8, hz - hd / 2 + 0.8, 0.3, top + 2.5, { amount: 0 });
  // pátio: carros esperando, pneus, tambores, macaco
  const area = rectOf(y.x0, y.x1, front + 0.4, y.z1);
  pave(ctx, 0, (front + y.z1) / 2, W - 1, y.z1 - front, 0x8f8a80);
  if (area) {
    for (let i = 0; i < 3; i++) {
      const ri = r.fork(`car${i}`);
      const rot = ri.chance(0.5) ? 0 : Math.PI / 2;
      const s = freeSpot(ctx, ri, area, rot ? 4.2 : 2.0, rot ? 2.0 : 4.2, 0.4);
      if (s) car(b, ri, s.x, s.z, rot);
    }
    const t = freeSpot(ctx, r.fork('tires'), area, 1.6, 1.6, 0.3);
    if (t && b.lod < 2) for (let i = 0; i < 4; i++) {
      const h = (i % 2) * 0.3;
      cylinder(b, t.x - 0.4 + Math.floor(i / 2) * 0.8, h, t.z, 0.38, 0.28, b.lod === 0 ? 7 : 4, 0x232323, { topColor: 0x3a3a3a });
    }
    const d = freeSpot(ctx, r.fork('drums'), area, 2.2, 1.0, 0.3);
    if (d) barrels(b, r.fork('drums'), d.x - 0.75, d.z, 3, r.pick([0x2f6f9f, 0xc0392b, 0x3f7a4f]));
  }
  fenceRect(b, 0, y.cz, y.w + 1, y.d + 1, 0x5a5f62, 1.6, 4);
  apply40(ctx, { cx: hx, z: front, w: hw, y: Math.min(top - 0.6, 4.5) }, null, area);
  yardLife(ctx, area, { lights: 1, workers: 2, amount: 0.3 });
}

/** Nível 1–2: galpão de madeira (marcenaria/madeireira), com alpendre de tábuas e toras. No N2 ganha estufa de secagem. */
function timberShed(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('timber');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.7, 26), hd = Math.min(y.d * 0.5, 16);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const wood = vary(r.pick([0x8a6a48, 0x9c7a52, 0x7a5a3c, 0xa8432f]), r, 0.04);
  const hf = hallFloors(ctx, hw, hd, 0);
  const hh = Math.max(r.range(5.5, 7), hf * 3.6, minH(ctx) - hd * 0.15);
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: hh, floors: hf, kind: 'gable', wall: wood, ridge: 'x', roofColor: r.pick([0x5a5f62, 0x6b6b5f]), docks: false });
  const front = hz + hd / 2;
  // portão de correr de tábuas
  rollDoor(b, hx + hw * 0.15, front + 0.03, Math.min(4, hw * 0.35), 4, shade(wood, -0.15));
  // alpendre lateral com tábuas empilhadas (só se couber ao lado)
  const lw = Math.min(6, y.x1 - (hx + hw / 2) - 0.3);
  if (lw >= 3) {
    const lx = hx + hw / 2 + lw / 2;
    block(ctx, lx, hz, lw, hd);
    for (const sz of [-1, 1]) box(b, lx + lw / 2 - 0.2, 0, hz + sz * (hd / 2 - 0.2), 0.25, 3.6, 0.25, shade(wood, -0.1));
    box(b, lx, 3.6, hz, lw + 0.2, 0.2, hd, 0x6b6b5f, { bottom: true });
    if (b.lod < 2) for (let i = 0; i < Math.floor(hd / 3); i++) box(b, lx, 0, hz - hd / 2 + 1.5 + i * 3, lw * 0.7, 0.6 + (i % 3) * 0.4, 2.2, 0xd9b57f);
  }
  // pátio de toras e cavaco
  const area = rectOf(y.x0, y.x1, front + 0.4, y.z1);
  pave(ctx, 0, (front + y.z1) / 2, W - 1, y.z1 - front, shade(pal.soil, 0.08));
  if (area) {
    const pl = Math.min(6, area.w - 1, area.d - 0.6);
    const s = pl > 2 ? freeSpot(ctx, r.fork('logs'), area, 2.6, pl, 0.3) : null;
    if (s) logPile(b, pal, s.x, s.z, 2.6, pl, 2);
    const k = freeSpot(ctx, r.fork('boards'), area, 2.4, 2.4, 0.3);
    if (k && b.lod < 2) for (let i = 0; i < 3; i++) box(b, k.x, i * 0.35, k.z, 2.2 - i * 0.2, 0.3, 2.2, i % 2 ? 0xd9b57f : 0xc9a46b);
    const f = freeSpot(ctx, r.fork('forklift'), area, 1.4, 3.4, 0.3);
    if (f) forklift(b, r.fork('fl'), f.x, f.z);
  }
  // caldeira a cavaco (fumaça; com filtro, lavador e vapor)
  chimney(ctx, r.fork('boiler'), hx - hw / 2 + 0.9, hz - hd / 2 + 0.9, 0.4, top + 3, { amount: smokeLevel(ctx, 0.25), minH: minH(ctx) });
  // N2: estufa de secagem (caixa metálica com exaustor que solta vapor)
  if (ctx.L >= 2) {
    const kw = Math.min(6, y.w * 0.3), kd = Math.min(5, hd * 0.6);
    const kx = hx + hw / 2 - kw / 2, kz = hz - hd / 2 + kd / 2;
    if (lw < 3 && kw >= 3) {
      box(b, kx, top, kz, kw, 2.2, kd, 0xb7b0a0);
      chimney(ctx, r.fork('kiln'), kx, kz, 0.4, top + 4.5, { amount: 0.3, steam: true, minH: minH(ctx), y0: 0, filter: false });
    } else if (lw >= 3) {
      chimney(ctx, r.fork('kiln'), hx + hw / 2 - 1, hz - hd / 2 + 1, 0.45, top + 3.5, { amount: 0.3, steam: true, minH: minH(ctx), filter: false });
    }
  }
  fenceRect(b, 0, y.cz, y.w + 1, y.d + 1, 0x7a5a3c, 1.4, 4);
  apply40(ctx, { cx: hx, z: front, w: hw, y: Math.min(hh - 1, 4.6) }, null, area);
  yardLife(ctx, area, { lights: 1, workers: 3, amount: 0.3 });
}

/** Nível 2: armazém metálico com docas, silos e tubulações. */
function warehouse(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('warehouse');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.85, 40), hd = Math.min(y.d * 0.55, 30);
  const hx = 0, hz = y.z0 + hd / 2;
  const wall = vary(r.pick([0x9aa6ad, 0xb7b0a0, 0x7f8f9a, 0xc9c2b2]), r, 0.02);
  const hf = hallFloors(ctx, hw, hd, 0);
  const wh = Math.max(r.range(7, 9), hf * 3.6);
  const flat = !r.chance(0.6);
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: wh, floors: hf, kind: flat ? 'flat' : 'gable', wall, roofColor: shade(wall, -0.15), ridge: 'x', docks: true });
  const front = hz + hd / 2;
  // faixa de cor da empresa (ciano com Indústria 4.0)
  box(b, hx, 6, front, hw, 0.6, 0.12, i40(ctx) ? CYAN : pal.accent, { back: false, group: i40(ctx) ? 'neon' : 'base' });
  // silos/tanques laterais
  const nt = W >= 24 ? 3 : W >= 16 ? 2 : 1;
  for (let i = 0; i < nt; i++) {
    const sh = r.range(7, 10);
    if (front + 3 + 1.4 <= ctx.D / 2) {
      silo(b, 0xd8dbd8, y.x1 - 2 - i * 3.2, front + 3, 1.3, sh);
      block(ctx, y.x1 - 2 - i * 3.2, front + 3, 2.8, 2.8);
    }
  }
  if (nt > 1) pipeRun(b, pal.rust, pal.steel, [hx + hw / 2 - 2, front - 1], [y.x1 - 2, front - 1], 5);
  chimney(ctx, r, hx - hw / 2 + 2, hz - hd / 2 + 2, 0.7, stackHeight(ctx, top + 6), { amount: smokeLevel(ctx, 0.55), minH: minH(ctx), roof: flat ? top : wh + 0.5 });
  // docas com caminhões
  const zone = y.z1 - front;
  pave(ctx, 0, front + zone / 2, W - 1, zone, pal.asphalt);
  let trucks = 0;
  for (let i = 0; i < Math.min(3, Math.floor(hw / 9)); i++) if (truckAt(ctx, r, hx - hw / 2 + 4.5 + i * 9, front, y.z1)) trucks++;
  if (!trucks) {
    crates(b, r, 0, front + zone / 2, 4);
    block(ctx, 0, front + zone / 2, 4, Math.min(4, zone));
  }
  if (i40(ctx)) antenna(b, pal.steel, hx, top, hz, 6);
  const area = rectOf(y.x0, y.x1, front + 0.4, y.z1);
  apply40(ctx, null, flat ? { cx: hx, cz: hz, w: hw * 0.8, d: hd * 0.7, y: top } : null, area);
  yardLife(ctx, area, { lights: 2, workers: 2, amount: 0.4 });
}

/** Nível 2: centro logístico — galpão longo com fileira de docas, caminhões e pilhas de contêineres coloridos. */
function logistics(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('logistics');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.92, 44), hd = Math.min(y.d * 0.5, 26);
  const hz = y.z0 + hd / 2;
  const wall = vary(r.pick([0xdfe3e4, 0xc9d1d6, 0xe8e2d6, 0x9fb0bb]), r, 0.02);
  const hf = hallFloors(ctx, hw, hd, 0);
  const hh = Math.max(r.range(9, 11), hf * 3.8, minH(ctx));
  const top = hall(ctx, { cx: 0, cz: hz, w: hw, d: hd, h: hh, floors: hf, kind: 'flat', wall, roofColor: 0x8d989c, docks: true });
  const front = hz + hd / 2;
  // faixa da marca e letreiro
  const brand = r.pick([0xe07b39, 0x2e6da4, 0xd7322f, 0x3f7a4f]);
  box(b, 0, top - 1.6, front, hw, 1.0, 0.12, i40(ctx) ? CYAN : brand, { back: false, group: i40(ctx) ? 'neon' : 'base' });
  // marquise sobre as docas
  if (b.lod < 2) box(b, 0, 4.4, front + 0.9, hw * 0.9, 0.2, 1.8, shade(wall, -0.2), { bottom: true });
  const area = rectOf(y.x0, y.x1, front + 0.4, y.z1);
  pave(ctx, 0, (front + y.z1) / 2, W - 1, y.z1 - front, pal.asphalt);
  // caminhões nas docas
  const slots = Math.max(1, Math.min(4, Math.floor(hw / 8)));
  const rt = r.fork('trucks');
  for (let i = 0; i < slots; i++) if (rt.fork(i).chance(0.7)) truckAt(ctx, rt.fork(i), -hw / 2 + (i + 0.5) * (hw / slots), front, y.z1, rt.fork(i).pick([0xe9e9e4, brand, 0xd9d6cc]));
  // pilhas de contêineres coloridos
  if (area) {
    const rc = r.fork('boxes');
    for (let i = 0; i < 3; i++) {
      const ri = rc.fork(i);
      const long = area.w >= 13.5 && ri.chance(0.5);
      const len = long ? 12.19 : 6.06;
      if (area.w < len + 0.6) continue;
      const s = freeSpot(ctx, ri, area, len, 2.5, 0.4);
      if (!s) continue;
      const tiers = 1 + ri.int(0, 2);
      for (let k = 0; k < tiers; k++) container(b, ri.fork(k), s.x, s.z, { length: long ? 12 : 6, y0: k * 2.59 });
    }
    const f = freeSpot(ctx, r.fork('fork'), area, 1.4, 3.4, 0.3);
    if (f) forklift(b, r.fork('fk'), f.x, f.z, { rotY: Math.PI });
  }
  // gerador a diesel na cobertura (fumaça; com filtro, lavador e vapor)
  chimney(ctx, r.fork('genset'), -hw / 2 + 1.2, hz - hd / 2 + 1.2, 0.35, 3, { amount: 0, y0: top });
  // guarita
  gatehouse(ctx, y.x1 - 1.4, y.z1 - 1.3);
  fenceRect(b, 0, y.cz, y.w + 1, y.d + 1, 0x5a5f62, 2, 6);
  apply40(ctx, null, { cx: 0, cz: hz, w: hw * 0.8, d: hd * 0.7, y: top }, area);
  if (!i40(ctx) && b.lod < 2) for (let i = 0; i < Math.min(4, Math.floor(hw / 9)); i++) acUnit(b, pal, -hw / 2 + 4 + i * 8, top, hz - hd / 4, 1.2);
  yardLife(ctx, area, { lights: 3, workers: 3, amount: 0.3 });
}

/** Nível 3: fábrica moderna limpa, painéis claros, fachada de vidro, solar. */
function modernPlant(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('modern');
  const y = yard(ctx, 1.2);
  const hw = Math.min(y.w * 0.85, 40), hd = Math.min(y.d * 0.5, 28);
  const hz = y.z0 + hd / 2;
  const wall = vary(r.pick([0xeef0ee, 0xdfe5e8, 0xe8e2d6]), r, 0.01);
  const fd = Math.min(8, y.z1 - hz - hd / 2 - 3);
  const adminW = Math.min(hw * 0.5, 18);
  const hf = hallFloors(ctx, hw, hd, fd > 3 ? adminW * fd * 2 : 0);
  const top = hall(ctx, { cx: 0, cz: hz, w: hw, d: hd, h: Math.max(r.range(8, 10), hf * 3.6), floors: hf, kind: 'flat', wall, roofColor: 0x8d989c, docks: false });
  // cobertura solar
  if (hw > 8) {
    const rows = Math.max(1, Math.floor(hd / 5));
    for (let i = 0; i < rows; i++) box(b, 0, top - 0.5, hz - hd / 2 + 2.5 + i * 5, hw * 0.8, 0.3, 3, pal.solar, { group: 'glass' });
  }
  // casa de máquinas, condensadores e lanternim no telhado
  if (b.lod < 2 && hw > 6) {
    const n = Math.max(1, Math.min(5, Math.floor(hw / 7)));
    for (let i = 0; i < n; i++) acUnit(b, pal, -hw / 2 + 2.5 + i * ((hw - 5) / Math.max(1, n - 1 || 1)), top, hz + hd / 2 - 1.6, 1.1);
    box(b, hw / 2 - 2.5, top, hz - hd / 2 + 2, 3, 2, 2.4, shade(wall, -0.08));
  }
  // faixa de vidro contínua (janela em fita) na fachada frontal do galpão
  box(b, 0, 3.2, hz + hd / 2, hw * 0.9, 1.4, 0.1, 0x6f8fa0, { back: false, group: 'glass' });
  if (b.lod === 0) {
    // montantes da janela em fita
    const nm = Math.max(2, Math.floor((hw * 0.9) / 1.2));
    for (let i = 0; i <= nm; i++) box(b, -hw * 0.45 + (i * hw * 0.9) / nm, 3.2, hz + hd / 2 + 0.1, 0.08, 1.4, 0.06, shade(wall, -0.2), { back: false, bottom: false });
  }
  // bloco frontal de vidro
  if (fd > 3) {
    adminBlock(ctx, -hw * 0.2, hz + hd / 2 + fd / 2, adminW, fd, 2, true);
    fins(ctx, -hw * 0.2 - adminW / 2, -hw * 0.2 + adminW / 2, hz + hd / 2 + fd, 0.4, 6, shade(wall, -0.05));
  }
  chimney(ctx, r, hw / 2 - 2, hz - hd / 2 + 2, 0.6, top + N3_STACK.modern, { amount: smokeLevel(ctx, 0.2), roof: top });
  // turbina na cobertura: marca de energia limpa e piso de crescimento (no lugar da chaminé)
  roofTurbine(ctx, hw * 0.15, hz - hd * 0.15, top);
  // tanques de processo ao lado (água/nitrogênio)
  const tx = hw / 2 + 1.6;
  if (tx + 1.2 <= ctx.W / 2 - 0.4) for (let i = 0; i < 2; i++) {
    const tz = hz - hd / 4 + i * 3;
    storageTank(b, 0xe9ece9, tx, tz, 1.1, 4 + i);
    block(ctx, tx, tz, 2.4, 2.4);
  }
  // faixa de destaque + robôs (Indústria 4.0)
  box(b, 0, 1.2, hz + hd / 2, hw, 0.5, 0.1, i40(ctx) ? CYAN : pal.accent, { back: false, group: i40(ctx) ? 'neon' : 'base' });
  if (i40(ctx) && b.lod < 2) {
    // até 3 robôs, quantos couberem na cobertura
    const robots = Math.max(0, Math.min(3, Math.floor((hw - 4.4) / 3) + 1));
    for (let i = 0; i < robots; i++) {
      const x = -hw / 2 + 3 + i * 3;
      cylinder(b, x, top - 0.6, hz, 0.4, 0.6, 6, 0xf2a33a);
      beam(b, [x, top, hz], [x + 1.2, top + 1.6, hz + 0.5], 0.25, 0xf2a33a);
    }
    antenna(b, pal.steel, hw * 0.3, top - 0.6, hz - hd * 0.3, 8);
  }
  const front = hz + hd / 2 + Math.max(0, fd);
  const pw = Math.min(W * 0.45, 20), pd = y.z1 - front - 1;
  if (pw >= 5 && pd >= 5) solarCarport(ctx, hw * 0.25, (front + y.z1) / 2 + 0.5, pw, pd);
  else fins(ctx, -hw / 2, hw / 2, hz + hd / 2, 0.3, Math.min(4.5, top - 1), 0xc9cfd2);
  if (b.lod === 0 && hw > 6) frame(b, 0, top, hz, hw - 0.4, hd - 0.4, 0.9, 0.15, shade(wall, -0.1));
  coolingTower(ctx, -hw / 2 + 1.8, hz - hd / 2 - 0.2 + Math.min(1.8, hd / 2), 1.6, 5);
  scatterTrees(ctx, 0, y.z1 - 0.5, W - 2, 1, Math.round(W / 6), ['poplar', 'round']);
  flagpoles(ctx, -hw / 2 + 0.5, y.z1 - 0.2, W >= 24 ? 3 : 1);
  gatehouse(ctx, -W / 2 + 2, y.z1 - 1.2);
  const area = rectOf(-ctx.W / 2 + 0.4, ctx.W / 2 - 0.4, hz + hd / 2 + 0.4, y.z1);
  const side = rectOf(-ctx.W / 2 + 0.4, ctx.W / 2 - 0.4, -ctx.D / 2 + 0.4, hz + hd / 2);
  apply40(ctx, null, null, side ?? area);
  n3Extras(ctx, { cx: 0, cz: hz, w: hw, d: hd, y: top, solar: hw <= 8 }, area);
  // vida no orçamento (≤ max(15 %, 120 triângulos)): 1 holofote, 1 trabalhador e 1 bicicleta
  yardLife(ctx, area ?? side, { lights: 1, workers: 1, amount: 0 });
  totem(ctx, W / 2 - 1.2, y.z1 - 0.6, i40(ctx) ? CYAN : pal.accent);
  bikeRack(ctx, area ?? side, 1);
}

/** Nível 3: laboratório limpo (sala limpa) — volume branco com fachada de vidro, exaustores e tanques criogênicos. */
function cleanLab(ctx: Ctx): void {
  const { b, W } = ctx;
  const r = ctx.rng.fork('lab');
  const y = yard(ctx, 1);
  const lw = Math.min(y.w * 0.8, 36), ld = Math.min(y.d * 0.5, 24);
  const lx = y.x0 + lw / 2, lz = y.z0 + ld / 2;
  const wall = vary(r.pick([0xf2f3f1, 0xe8edf0, 0xeeeae2]), r, 0.01);
  const floors = Math.max(2, Math.ceil(((ctx.grow?.minArea ?? 0) - 0) / (lw * ld) - 1e-6));
  const fh = 4.2;
  const top = buildVolume(ctx, { cx: lx, cz: lz, w: lw, d: ld, floors, fh, wall, windows: 'curtain', ground: 'door', bands: true, cornice: false, lit: 0.7 });
  roof(ctx, { cx: lx, cz: lz, w: lw, d: ld, y: top, kind: 'flat', clutter: 0.2 });
  // casas de máquinas (HVAC) em fileira e dutos de exaustão
  if (b.lod < 2) {
    const n = Math.max(1, Math.min(6, Math.floor(lw / 5)));
    for (let i = 0; i < n; i++) {
      const x = lx - lw / 2 + 2.5 + i * ((lw - 5) / Math.max(1, n - 1));
      box(b, x, top, lz - ld * 0.2, Math.min(2.4, lw * 0.4), 1.6, Math.min(3.2, ld * 0.5), 0xd9dcdc);
      if (b.lod === 0) cylinderOnRoof(ctx, x, top + 1.6, lz - ld * 0.2, 0.5);
    }
  }
  // torre de exaustão (vapor) que alcança o piso de crescimento
  chimney(ctx, r.fork('exhaust'), lx + lw / 2 - 1.5, lz - ld / 2 + 1.5, 0.45, top + N3_STACK.lab, { amount: 0.25, steam: true, roof: top });
  // piso de crescimento: turbina na cobertura só quando o laboratório não alcança o nível anterior
  if (minH(ctx) > top) roofTurbine(ctx, lx - lw * 0.25, lz + ld * 0.15, top, 3);
  // átrio de entrada de vidro
  const az = lz + ld / 2 + 1.5;
  if (az + 1.5 < y.z1 - 1) {
    const atr = Math.min(8, lw * 0.4);
    box(b, lx - lw * 0.2, 0, az, atr, 4.5, 3, 0x8fb3c4, { group: 'glass' });
    box(b, lx - lw * 0.2, 4.5, az, atr + 0.3, 0.3, 3.3, wall);
    block(ctx, lx - lw * 0.2, az, atr, 3);
  }
  // tanques criogênicos (nitrogênio) com cerca
  const tx = Math.min(y.x1 - 1.4, lx + lw / 2 + 2);
  if (tx - 1.2 > lx + lw / 2 + 0.3) {
    for (let i = 0; i < 2; i++) {
      const tz = lz - ld / 4 + i * 3.2;
      cylinder(b, tx, 0, tz, 1.1, 6 + i, b.lod === 0 ? 8 : 6, 0xf4f6f6, { topColor: 0xdfe5e8 });
      block(ctx, tx, tz, 2.3, 2.3);
    }
  }
  const area = rectOf(-ctx.W / 2 + 0.4, ctx.W / 2 - 0.4, lz + ld / 2 + 0.4, y.z1);
  // estacionamento verde e árvores
  if (area && area.d > 6) {
    const pw = Math.min(area.w * 0.5, 18);
    solarCarport(ctx, area.cx + area.w / 2 - pw / 2 - 0.3, area.cz, pw, area.d - 1);
  }
  // brises na fachada de vidro
  fins(ctx, lx - lw / 2, lx + lw / 2, lz + ld / 2, 0.5, top - 1, shade(wall, -0.04));
  scatterTrees(ctx, 0, y.z1 - 0.5, W - 2, 1, Math.round(W / 4), ['round', 'poplar'], 'lab');
  // telas de fechamento das máquinas na cobertura
  if (b.lod === 0 && lw > 6 && ld > 6) frame(b, lx, top, lz - ld * 0.2, lw - 2, 4, 2, 0.1, 0xc9cfd2);
  // gramado com bancos, bicicletas e gente (campus)
  const side = rectOf(-ctx.W / 2 + 0.4, ctx.W / 2 - 0.4, -ctx.D / 2 + 0.4, lz + ld / 2);
  totem(ctx, y.x0 + 3.5, y.z1 - 0.6, CYAN);
  bikeRack(ctx, area ?? side, 1);
  flagpoles(ctx, y.x0 + 0.5, y.z1 - 0.2, W >= 16 ? 2 : 1);
  gatehouse(ctx, y.x1 - 1.4, y.z1 - 1.3);
  apply40(ctx, { cx: lx, z: lz + ld / 2, w: lw, y: top - 1 }, null, side ?? area);
  n3Extras(ctx, { cx: lx, cz: lz + ld * 0.25, w: lw, d: ld * 0.45, y: top }, area);
  // vida no orçamento (≤ max(15 %, 120 triângulos)): 1 bicicleta (acima), 1 holofote e 1 trabalhador
  yardLife(ctx, side ?? area, { lights: 1, workers: 1, amount: 0 });
}

function cylinderOnRoof(ctx: Ctx, x: number, y: number, z: number, r: number): void {
  cylinder(ctx.b, x, y, z, r, 0.6, 6, 0xb9bcb8);
}

/** Nível 3: fábrica de vidro e eletrônicos — forno com chaminé, silos de areia, linha float e cavaletes de vidro. */
function glassFactory(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('glass');
  const y = yard(ctx, 1);
  const hw = Math.min(y.w * 0.75, 40), hd = Math.min(y.d * 0.45, 24);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const wall = vary(r.pick([0xe6e9ea, 0xd7dde0, 0xc9d6dc]), r, 0.01);
  const hf = hallFloors(ctx, hw, hd, 0);
  const hh = Math.max(r.range(9, 11), hf * 3.8);
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: hh, floors: hf, kind: hw > 12 ? 'sawtooth' : 'flat', wall, roofColor: 0x9fb3bd, ridge: 'x', docks: true });
  const front = hz + hd / 2;
  // faixa de vidro azul-esverdeado na fachada
  box(b, hx, hh * 0.55, front, hw * 0.92, 1.6, 0.1, 0x7fb5b0, { back: false, group: 'glass' });
  // forno de fusão com chaminé (com filtro: lavador e vapor)
  const sx = Math.min(y.x1 - 1.6, hx + hw / 2 + 2.2), sz = y.z0 + 2;
  chimney(ctx, r.fork('furnace'), sx, sz, 0.9, top + N3_STACK.glass, { amount: smokeLevel(ctx, 0.6) });
  if (minH(ctx) > top) roofTurbine(ctx, hx - hw * 0.25, hz, top, 3);
  // silos de areia/barrilha e esteira até o forno
  const n = W >= 24 ? 3 : W >= 16 ? 2 : 1;
  const sr = 1.2;
  for (let i = 0; i < n; i++) {
    const x = Math.min(y.x1 - sr - 0.3, hx + hw / 2 + sr + 0.6), z = sz + 3.6 + i * 2.8;
    if (z + sr > front + 6 || x - sr < hx + hw / 2 + 0.1) continue;
    silo(b, i % 2 ? 0xd9dcd8 : 0xe8d9b0, x, z, sr, 9 + i);
    block(ctx, x, z, sr * 2, sr * 2);
    if (i === 0) {
      const a: [number, number, number] = [x - sr, 7.5, z], c: [number, number, number] = [hx + hw / 2, top - 1.5, z];
      if (c[0] < a[0]) {
        beam(b, a, c, 0.6, pal.steel);
        b.anchor({ kind: 'conveyor', pos: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 0.2, z], axis: [-1, 0, 0], radius: 0.3, scale: a[0] - c[0] });
      }
    }
  }
  // cavaletes "A" com chapas de vidro no pátio e caminhões de doca
  const area = rectOf(y.x0, y.x1, front + 0.4, y.z1);
  pave(ctx, 0, (front + y.z1) / 2, W - 1, y.z1 - front, pal.asphalt);
  const rt = r.fork('trucks');
  for (let i = 0; i < Math.min(2, Math.floor(hw / 12)); i++) truckAt(ctx, rt.fork(i), hx - hw / 2 + 5 + i * 10, front, y.z1, 0xeef2f2);
  if (area) for (let i = 0; i < 3; i++) {
    const s = freeSpot(ctx, r.fork(`rack${i}`), area, 3.2, 1.8, 0.3);
    if (!s || b.lod >= 2) continue;
    beam(b, [s.x - 1.5, 0, s.z], [s.x - 1.5, 2.2, s.z], 0.15, pal.steel);
    beam(b, [s.x + 1.5, 0, s.z], [s.x + 1.5, 2.2, s.z], 0.15, pal.steel);
    for (const k of [-1, 1]) {
      const zz = s.z + k * 0.35;
      b.quad([s.x - 1.4, 0.1, zz + k * 0.25], [s.x + 1.4, 0.1, zz + k * 0.25], [s.x + 1.4, 2.1, zz], [s.x - 1.4, 2.1, zz], 0x8fc9c2, 'glass');
      b.quad([s.x + 1.4, 0.1, zz + k * 0.25], [s.x - 1.4, 0.1, zz + k * 0.25], [s.x - 1.4, 2.1, zz], [s.x + 1.4, 2.1, zz], 0x8fc9c2, 'glass');
    }
  }
  // sala limpa de eletrônicos anexa (volume baixo branco)
  if (y.x1 - (hx + hw / 2) < 3 && hd > 8) {
    acUnit(b, pal, hx - hw / 4, top, hz, 1.3);
    acUnit(b, pal, hx + hw / 4, top, hz, 1.3);
  }
  fenceRect(b, 0, y.cz, y.w + 1.4, y.d + 1.4, 0x5a5f62, 2, 6);
  apply40(ctx, { cx: hx, z: front, w: hw, y: 5.2 }, null, area);
  gatehouse(ctx, y.x0 + 1.4, y.z1 - 1.3);
  n3Extras(ctx, { cx: hx, cz: hz, w: hw, d: hd * 0.5, y: top }, area);
  yardLife(ctx, area, { lights: 3, workers: 3, amount: 0.35 });
  const back = rectOf(-ctx.W / 2 + 0.4, ctx.W / 2 - 0.4, -ctx.D / 2 + 0.4, front);
  yardLife(ctx, back, { lights: 1, workers: 1, amount: 0 });
}

/** Planta química (nível 1–3): tanques, tubulações e galpão. */
function chemicalPlant(ctx: Ctx): void {
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('chem');
  const y = yard(ctx);
  const hw = Math.min(y.w * 0.45, 20), hd = Math.min(y.d * 0.45, 18);
  const hx = y.x0 + hw / 2, hz = y.z0 + hd / 2;
  const top = hall(ctx, { cx: hx, cz: hz, w: hw, d: hd, h: 7, kind: 'flat', wall: vary(0xc2c7c4, r, 0.02), docks: false });
  const tx0 = hx + hw / 2 + 3;
  const cols = Math.max(1, Math.floor((y.x1 - tx0) / 5));
  const rows = Math.max(1, Math.floor(y.d / 6));
  // a planta ganha uma fileira de tanques por nível (N1: 1, N2: 2, N3: 3)
  for (let i = 0; i < cols; i++) for (let j = 0; j < Math.min(rows, ctx.L); j++) {
    const x = tx0 + 2 + i * 5, z = y.z0 + 3 + j * 6;
    if (x > y.x1 - 1.5) continue;
    const rt = r.fork(`tank${i}:${j}`);
    storageTank(b, rt.chance(0.5) ? 0xe9e9e4 : 0xd9d0b0, x, z, 2, rt.range(3, 6));
    block(ctx, x, z, 4, 4);
  }
  pipeRun(b, pal.rust, pal.steel, [hx + hw / 2, hz], [y.x1 - 1, hz], 4.5, 0.3);
  pipeRun(b, 0x2f6f9f, pal.steel, [hx + hw / 2, hz - 2], [y.x1 - 1, hz - 2], 5.5, 0.25);
  chimney(ctx, r.fork('stack'), hx, hz - hd / 2 + 1.5, 0.8, top + 9, { amount: smokeLevel(ctx, 0.8) });
  addArea(ctx, cols * 25, 1, 1);
  noteFloors(ctx, 2);
  const front = hz + hd / 2;
  pave(ctx, 0, (front + y.z1) / 2, W - 1, y.z1 - front, pal.asphalt);
  barrels(b, r.fork('barrels'), -W / 4, y.z1 - 3, 9, 0xe2b13c);
  block(ctx, -W / 4 + 0.75, y.z1 - 3 + 0.75, 2.4, 2.4);
  const area = rectOf(y.x0, y.x1, front + 0.4, y.z1);
  apply40(ctx, { cx: hx, z: front, w: hw, y: 5 }, { cx: hx, cz: hz, w: hw, d: hd, y: top }, area);
  yardLife(ctx, area, { lights: 2, workers: 2, amount: 0.3 });
}

export const INDUSTRY_GENERIC: Archetype[] = [
  // família clássica: tijolo → armazém → fábrica moderna
  { id: 'ind.brick', name: 'Fábrica de tijolos', family: 'ind.generic', rank: 0, zone: 'industrial', specs: ['generic'], levels: [1, 1], weight: 3, styles: ['retroIndustrial', 'european'], ground: 'gravel', build: brickFactory },
  { id: 'ind.chem', name: 'Planta química', zone: 'industrial', specs: ['generic'], levels: [1, 3], minW: 2, minD: 2, weight: 1, ground: 'gravel', build: chemicalPlant },
  { id: 'ind.warehouse', name: 'Armazém e manufatura', family: 'ind.generic', rank: 1, zone: 'industrial', specs: ['generic'], levels: [2, 2], weight: 3, ground: 'gravel', build: warehouse },
  { id: 'ind.modern', name: 'Fábrica moderna', family: 'ind.generic', rank: 2, zone: 'industrial', specs: ['generic'], levels: [3, 3], weight: 3, ground: 'lawn', build: modernPlant },
  // família de serviços: oficina → centro logístico → laboratório limpo
  { id: 'ind.workshop', name: 'Oficina mecânica', family: 'ind.service', rank: 0, zone: 'industrial', specs: ['generic'], levels: [1, 1], weight: 2, ground: 'gravel', build: workshop },
  { id: 'ind.logistics', name: 'Centro logístico', family: 'ind.service', rank: 1, zone: 'industrial', specs: ['generic'], levels: [2, 2], weight: 2, ground: 'paved', build: logistics },
  { id: 'ind.lab', name: 'Laboratório limpo', family: 'ind.service', rank: 2, zone: 'industrial', specs: ['generic'], levels: [3, 3], weight: 2, ground: 'lawn', build: cleanLab },
  // família de manufatura leve: galpão de madeira (N1–N2) → fábrica de vidro e eletrônicos
  { id: 'ind.timber', name: 'Galpão de madeira', family: 'ind.craft', rank: 0, zone: 'industrial', specs: ['generic'], levels: [1, 2], weight: 2, styles: ['countryside', 'european'], ground: 'dirt', build: timberShed },
  { id: 'ind.glass', name: 'Fábrica de vidro e eletrônicos', family: 'ind.craft', rank: 1, zone: 'industrial', specs: ['generic'], levels: [3, 3], weight: 2, ground: 'gravel', build: glassFactory },
];
