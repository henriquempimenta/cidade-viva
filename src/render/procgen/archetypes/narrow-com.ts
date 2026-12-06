import type { Archetype } from '../catalog';
import { beam, box } from '../geom/primitives';
import { capFloors, type Ctx } from '../grammar/context';
import { bike, person, sprinkle } from '../grammar/life';
import { crates, umbrellaTable } from '../grammar/props';
import { roof } from '../grammar/roofs';
import { pave } from '../grammar/site';
import type { RoofKind, WindowKind } from '../styles';
import { shade, vary } from '../styles';
import { blade, cafeSet, crateStand, flags, frontLife, life, shopRoof, stripedAwning, styleFront, tag } from './commercial';
import { backyard, bladeSign, layout, NEON, pair, ridgeOf, roofSign, sacadas, stack, type Layout, type Unit } from './narrow';

/** Vitrine na face lateral do térreo (loja de esquina em lote estreito): vidro + faixa neon. */
function sideShowcase(ctx: Ctx, u: Unit, lay: Layout, side: -1 | 1, gh: number, color: number): void {
  const { b, pal } = ctx;
  const x = u.cx + side * (u.w / 2 + 0.03);
  const z1 = lay.frontZ - 0.3, z0 = lay.frontZ - Math.min(lay.d * 0.7, 9);
  const inside: [number, number, number] = [u.cx, 1, (z0 + z1) / 2];
  b.quad([x, 0.4, z0], [x, 0.4, z1], [x, gh - 1.0, z1], [x, gh - 1.0, z0], pal.glass, 'glass', inside);
  if (b.lod < 2) b.quad([x, gh - 0.9, z0], [x, gh - 0.9, z1], [x, gh - 0.4, z1], [x, gh - 0.4, z0], color, 'neon', inside);
  tag(ctx, 'esquina');
}

/* ------------------------------------------------------------ comercial */

/** Loja estreita com sobreloja (baixa densidade); moradia em cima a partir do N2. */
function narrowShop(ctx: Ctx): void {
  const { style, pal, L } = ctx;
  const r = ctx.rng.fork('nshop');
  const lay = layout(ctx, r, { front: 0.3, back: ctx.D > 12 ? 3 : 0.5, maxD: 6 + 2.5 * ctx.p.footprint.d, unitW: [6.5, 9] });
  for (const u of lay.units) {
    const rr = u.r;
    const v = { up: rr.int(0, 1), wall: vary(rr.pick(style.walls), rr, style.hueJitter * 1.5), sign: rr.pick(style.accents), awning: rr.chance(0.7) ? rr.pick(style.accents) : null, gable: rr.weighted([[true, 2], [false, 1]]) };
    const floors = capFloors(ctx, 2 + (L >= 2 ? 1 : 0) + (L >= 3 ? v.up : 0));
    const wall = lay.units.length > 1 ? v.wall : pal.wall;
    const res = stack(ctx, u, lay, {
      floors, fh: style.floorHeight, groundFh: 4.0, mezzanine: true, ground: 'shop', windows: style.lowWindows === 'ribbon' ? 'ribbon' : 'punched',
      wall, sign: v.sign, awning: v.awning, shutters: style.shutters, blindBack: !lay.deep,
    });
    const re = ctx.rng.fork(`nshop-e${u.i}`);
    const kind = shopRoof(ctx, re, (style.id === 'countryside' || style.id === 'european') && v.gable ? 'gable' : 'flat');
    roof(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind, ridge: ridgeOf(lay), overhang: 0.15, clutter: 0.4, solar: ctx.eco });
    if (lay.deep && lay.backZ + ctx.D / 2 > 4.5) crates(ctx.b, rr.fork('crates'), u.cx + 1, lay.backZ - 2.2, 2);
    styleFront(ctx, re, u.cx, u.w, lay.frontZ, 4.0, res.top, v.sign);
    // esquina: vitrine também na lateral da rua (vitrine em L)
    const side = ctx.corner === 'left' ? -1 : ctx.corner === 'right' ? 1 : 0;
    if (side && ((side < 0 && u.first) || (side > 0 && u.last))) sideShowcase(ctx, u, lay, side, 4.0, v.sign);
    else if (style.id !== 'artDeco' && L >= 2 && (u.last || lay.deep)) blade(ctx, re.fork('blade'), u.cx + u.w / 2 - 0.5, lay.frontZ, 4.4, Math.min(3, res.top - 5), re.pick(NEON), { out: 0.9 });
  }
  frontLife(ctx, 0, ctx.W - 1, lay.frontZ + 0.15, 0.45);
  backyard(ctx, r, lay, true);
}

/** Edifício comercial estreito (alta densidade): loja + sobreloja + escritórios/salas. */
function narrowCommercial(ctx: Ctx): void {
  const { style, pal, L } = ctx;
  const r = ctx.rng.fork('ncom');
  const lay = layout(ctx, r, { front: 0.3, back: ctx.D > 12 ? 2.5 : 0.5, maxD: 6 + 3.5 * ctx.p.footprint.d });
  const windows: WindowKind = L >= 3 && style.highWindows === 'curtain' ? 'curtain' : style.highWindows === 'punched' ? 'ribbon' : style.highWindows === 'curtain' ? 'ribbon' : style.highWindows;
  for (const u of lay.units) {
    const rr = u.r;
    const floors = capFloors(ctx, (L === 1 ? rr.int(3, 4) : L === 2 ? rr.int(5, 6) : rr.int(7, 8)));
    const wall = lay.units.length > 1 ? vary(rr.pick(style.walls), rr, style.hueJitter * 1.5) : pal.wall;
    const neon = rr.pick(NEON);
    const res = stack(ctx, u, lay, {
      floors, fh: 3.4, groundFh: 4.4, mezzanine: true, ground: 'shop', groundWall: pal.wall2, windows, wall,
      sign: neon, awning: rr.chance(0.4) ? rr.pick(style.accents) : null, cornice: style.cornice, pilasters: style.pilasters && L >= 2, blindBack: !lay.deep,
    });
    const top = roof(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind: 'flat', clutter: 0.5, solar: ctx.eco });
    // letreiro "bandeira" na quina da fachada, do 2º andar para cima
    if (u.last || lay.deep) bladeSign(ctx, u.cx + u.w / 2 - 0.4, lay.frontZ, 7.4, Math.min(res.top - 8.5, 3 + L * 2), rr.pick(NEON));
    if (L >= 2 && rr.chance(0.6)) roofSign(ctx, u.cx, top - 0.6, res.roofCz - res.roofD / 4, Math.min(u.w * 0.8, 6), neon);
    styleFront(ctx, ctx.rng.fork(`ncom-e${u.i}`), u.cx, u.w, lay.frontZ, 4.4, res.top, neon);
  }
  frontLife(ctx, 0, ctx.W - 1, lay.frontZ + 0.15, 0.5);
  backyard(ctx, r, lay, true);
}

/* ------------------------------------------------------------ turismo */

/** Pousada estreita (baixa) ou hotel estreito (alta), com letreiro e sacadas floridas. */
function narrowInn(ctx: Ctx): void {
  const { style, pal, b } = ctx;
  const high = ctx.p.density === 'high';
  const r = ctx.rng.fork(high ? 'nhotel' : 'ninn');
  const depth = high ? 0.9 : 0.7;
  const lay = layout(ctx, r, { front: depth + 0.4, back: ctx.D > 12 ? 3 : 0.5, maxD: 5 + 3.5 * ctx.p.footprint.d });
  const fh = Math.max(3.0, style.floorHeight);
  for (const u of lay.units) {
    const rr = u.r;
    const floors = capFloors(ctx, high ? rr.int(7, 9) : rr.int(3, 4));
    const wall = vary(rr.pick(high ? [0xf2eee4, 0xe9d8b8, 0xd8e6ea, 0xe8c9b0] : [0xf2e3c6, 0xe9c6a8, 0xd9e2c8, 0xf0e6d8]), rr, 0.02);
    const res = stack(ctx, u, lay, {
      floors, fh, ground: high ? 'lobby' : 'door', groundFh: high ? 4.2 : undefined, windows: high ? 'punched' : style.lowWindows === 'ribbon' ? 'punched' : style.lowWindows,
      wall, shutters: !high || style.shutters, cornice: true, blindBack: !lay.deep,
    });
    sacadas(ctx, u, lay.frontZ, res.bodyY0, res.bodyFloors, fh, { depth, alt: !high, from: res.bodyY0 > 0 ? 0 : 1, flowers: true });
    const kind: RoofKind = high ? 'flat' : rr.weighted<RoofKind>(style.id === 'modern' || style.id === 'korean' ? [['flat', 2], ['shed', 1]] : [['gable', 3], ['hip', 1], ['mansard', style.id === 'european' ? 2 : 0]]);
    const top = roof(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind, ridge: ridgeOf(lay), overhang: 0.15, clutter: 0.3, chimney: kind === 'gable' && rr.chance(0.5) });
    if (b.lod < 2) {
      // marquise de entrada (só sobre o recuo frontal)
      box(b, u.cx, high ? 3.8 : 2.6, lay.frontZ + depth / 2 + 0.2, Math.min(3.2, u.w - 1.4), 0.2, depth + 0.4, pal.trim, { bottom: true });
      if (u.first || lay.deep) {
        if (high) {
          bladeSign(ctx, u.cx - u.w / 2 + 0.45, lay.frontZ, 4.8, Math.min(res.top - 6, 9), rr.pick(NEON));
          roofSign(ctx, u.cx, top - 0.6, res.roofCz, Math.min(u.w * 0.8, 6), rr.pick(NEON));
          // bandeiras de países sobre a marquise
          const mw = Math.min(3.2, u.w - 1.4);
          flags(ctx, ctx.rng.fork(`ninn-flags${u.i}`), u.cx - mw / 2 + 0.2, u.cx + mw / 2 - 1.2, 4.0, lay.frontZ + depth + 0.2, mw >= 3 ? 2 : 1);
        } else {
          // placa pendurada em mão-francesa
          beam(b, [u.cx - u.w / 2 + 0.6, 3.4, lay.frontZ], [u.cx - u.w / 2 + 0.6, 3.4, lay.frontZ + depth + 0.2], 0.08, pal.dark);
          box(b, u.cx - u.w / 2 + 0.6, 2.6, lay.frontZ + depth / 2 + 0.2, 0.12, 0.7, depth, rr.pick(style.accents), { group: 'neon', bottom: true });
        }
      }
    }
  }
  // jardim/pátio com mesas nos fundos
  const yd = lay.backZ + ctx.D / 2;
  if (lay.deep && yd > 5 && b.lod < 2) {
    pave(ctx, 0, lay.backZ - yd / 2, ctx.W - 0.8, yd - 0.6, 0xc4a77d);
    umbrellaTable(b, pal.accent, -ctx.W / 4, lay.backZ - 2);
    umbrellaTable(b, pal.accent2, ctx.W / 4, lay.backZ - 2);
  }
  frontLife(ctx, 0, ctx.W - 1, lay.frontZ + depth + 0.5, 0.4);
  backyard(ctx, r.fork('y'), { ...lay, backZ: lay.backZ - 3.5 }, false);
}

/**
 * Albergue estreito (turismo alto): fachada colorida com faixas de "mural", térreo de café com
 * mesas, bicicletas de aluguel e terraço na cobertura com guarda-sóis, varal de luzes e hóspedes.
 */
function narrowHostel(ctx: Ctx): void {
  const { style, pal, b } = ctx;
  const r = ctx.rng.fork('nhostel');
  const lay = layout(ctx, r, { front: 1.2, back: ctx.D > 12 ? 3 : 0.5, maxD: 5 + 3 * ctx.p.footprint.d });
  const fh = Math.max(3.0, style.floorHeight);
  for (const u of lay.units) {
    const rr = u.r;
    const floors = capFloors(ctx, rr.int(5, 7));
    const wall = vary(rr.pick([0xf29e7d, 0x8fd1c4, 0xf2c14e, 0xb6a0e0, 0x9fd36a]), rr, 0.03);
    const mural = rr.pick([0xff3d7f, 0x35a0ff, 0xffd23d, 0x7dbb42]);
    const res = stack(ctx, u, lay, {
      floors, fh, groundFh: 4.0, ground: 'shop', windows: 'punched', wall, groundWall: shade(wall, -0.1),
      sign: rr.pick(NEON), awning: rr.pick(style.accents), shutters: false, cornice: false, blindBack: !lay.deep,
    });
    // faixas de mural na fachada (entre as janelas, nas bordas)
    if (b.lod < 2) for (const s of [-1, 1]) box(b, u.cx + s * (u.w / 2 - 0.35), 4.2, lay.frontZ + 0.03, 0.5, res.top - 4.6, 0.06, s < 0 ? mural : shade(mural, 0.25), { bottom: true });
    const top = roof(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind: 'flat', parapet: true, clutter: 0, green: ctx.eco });
    // terraço na cobertura: guarda-sóis, luzes e hóspedes
    const ty = res.roofY + 0.25;
    const tz = res.roofCz + res.roofD * 0.15;
    const guests = [rr.fork('g0'), rr.fork('g1'), rr.fork('g2')];
    const on = guests.map(() => rr.chance(0.7));
    if (b.lod < 2 && res.roofW >= 4) {
      b.push().translate(0, ty, 0);
      umbrellaTable(b, rr.pick(NEON), u.cx - res.roofW / 4, tz);
      if (res.roofW >= 6) umbrellaTable(b, rr.pick(NEON), u.cx + res.roofW / 4, tz);
      // varal de lâmpadas (faixa neon fina em zigue-zague)
      if (b.lod === 0) {
        const xa = u.cx - res.roofW / 2 + 0.4, xb = u.cx + res.roofW / 2 - 0.4, zl = res.roofCz - res.roofD / 2 + 0.6;
        box(b, xa, 0, zl, 0.08, 2.4, 0.08, pal.dark);
        box(b, xb, 0, zl, 0.08, 2.4, 0.08, pal.dark);
        box(b, (xa + xb) / 2, 2.25, zl, xb - xa, 0.06, 0.06, 0xffe7a8, { group: 'neon', bottom: true });
        life(ctx, () => guests.forEach((g, k) => { if (on[k]) person(b, g, u.cx - res.roofW / 2 + 1 + k * (res.roofW - 2) / 2, tz - 1.4, { rotY: k * 1.3 }); }));
      }
      b.pop();
    }
    void top;
    tag(ctx, 'terraco');
    // café no térreo: mesas e bicicletas de aluguel
    const zt = Math.min(lay.frontZ + 0.7, ctx.D / 2 - 0.7);
    if (u.w >= 6.5 && lay.frontZ + 1.2 <= ctx.D / 2) cafeSet(ctx, rr.fork('t'), u.cx - u.w / 2 + 1.5, zt, { seated: 0.7 });
    if (b.lod === 0) life(ctx, () => bike(b, rr.fork('bk'), u.cx + u.w / 2 - 0.8, Math.min(lay.frontZ + 0.5, ctx.D / 2 - 0.5), { rotY: Math.PI / 2 }));
  }
  backyard(ctx, r.fork('y'), lay, true);
}

/**
 * Quitanda (orgânicos 1×N): térreo aberto com toldo listrado verde, bancas escalonadas de
 * caixotes coloridos na calçada, quadro-negro, bicicleta com cesto e moradia em cima (N≥2 do lote).
 */
function greengrocer(ctx: Ctx): void {
  const { style, pal, b } = ctx;
  const r = ctx.rng.fork('grocer');
  const lay = layout(ctx, r, { front: 1.8, back: ctx.D > 12 ? 3 : 0.5, maxD: 6 + 2 * ctx.p.footprint.d, unitW: [6.5, 9] });
  for (const u of lay.units) {
    const rr = u.r;
    const floors = capFloors(ctx, rr.int(1, 2));
    const wall = vary(rr.pick([pal.wood, 0xe9dcc0, 0xd9e2c8, 0xf2e3c6]), rr, 0.03);
    const green = rr.pick([0x2f7a3f, 0x4f7a4a, 0x3f9e5a]);
    const res = stack(ctx, u, lay, {
      floors, fh: style.floorHeight, groundFh: 3.6, ground: 'shop', windows: 'punched', wall,
      sign: 0x7dbb42, awning: null, shutters: style.shutters, blindBack: !lay.deep,
    });
    const kind = shopRoof(ctx, rr, floors > 1 && style.id !== 'modern' ? 'gable' : 'flat');
    roof(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind, ridge: ridgeOf(lay), overhang: 0.15, clutter: 0, green: kind === 'flat', solar: ctx.eco });
    stripedAwning(ctx, u.cx, lay.frontZ, 3.1, u.w - 0.4, 1.5, green, 0xf4f1ea);
    // bancas de caixotes na frente
    const sw = Math.min(u.w - 1.6, 4.2);
    const sz = Math.min(lay.frontZ + 0.75, ctx.D / 2 - 0.6);
    crateStand(ctx, rr.fork('stand'), u.cx - (u.w - sw) / 2 + 0.5, sz, sw);
    ctx.occupied.push({ cx: u.cx - (u.w - sw) / 2 + 0.5, cz: sz, w: sw, d: 1.0 });
    life(ctx, () => {
      if (b.lod > 0) return;
      bike(b, rr.fork('bike'), u.cx + u.w / 2 - 0.9, sz - 0.1, { color: green });
    });
    ctx.occupied.push({ cx: u.cx + u.w / 2 - 0.9, cz: sz - 0.1, w: 0.7, d: 1.8 });
    if (lay.deep && lay.backZ + ctx.D / 2 > 4.5) crates(b, rr.fork('crates'), u.cx, lay.backZ - 2.2, 3, 0xb98a52);
  }
  tag(ctx, 'caixotes');
  life(ctx, () => sprinkle(ctx, { cx: 0, cz: ctx.D / 2 - ctx.sidewalk / 2, w: ctx.W - 1, d: ctx.sidewalk }, 'commercial', 0.5));
  backyard(ctx, r.fork('y'), lay, true);
}

export const NARROW_COM: Archetype[] = [
  ...pair({ id: 'com.narrowShop', name: 'Loja estreita com sobreloja', rowName: 'Fileira de lojas estreitas', zone: 'commercial', specs: ['generic'], densities: ['low'], weight: 3, ground: 'paved', build: narrowShop }),
  ...pair({ id: 'com.narrowHigh', name: 'Edifício comercial estreito', rowName: 'Fileira de edifícios comerciais estreitos', zone: 'commercial', specs: ['generic'], densities: ['high'], weight: 4, ground: 'paved', build: narrowCommercial }),
  ...pair({ id: 'tour.inn', name: 'Pousada estreita', rowName: 'Fileira de pousadas', zone: 'commercial', specs: ['tourism'], densities: ['low'], weight: 3, ground: 'paved', build: narrowInn }),
  ...pair({ id: 'tour.narrowHotel', name: 'Hotel estreito', rowName: 'Fileira de hotéis estreitos', zone: 'commercial', specs: ['tourism'], densities: ['high'], weight: 4, ground: 'paved', build: narrowInn }),
  ...pair({ id: 'tour.hostel', name: 'Albergue estreito', rowName: 'Fileira de albergues', zone: 'commercial', specs: ['tourism'], densities: ['high'], weight: 3, ground: 'paved', build: narrowHostel }),
  ...pair({ id: 'org.grocer', name: 'Quitanda', rowName: 'Fileira de quitandas', zone: 'commercial', specs: ['organic'], weight: 3, ground: 'paved', build: greengrocer }),
];
