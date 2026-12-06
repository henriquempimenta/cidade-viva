import type { Archetype } from '../catalog';
import { box, frame } from '../geom/primitives';
import { capFloors, type Ctx } from '../grammar/context';
import { buildVolume } from '../grammar/facade';
import { antenna } from '../grammar/props';
import { roof } from '../grammar/roofs';
import { IT_SLENDERNESS, slenderFloors } from '../grammar/slender';
import type { WindowKind } from '../styles';
import { shade, vary } from '../styles';
import { backyard, layout, pair, stack } from './narrow';
import { neonRing, topBeacons } from '../grammar/tower';
import { officeNight } from './office';

/* ------------------------------------------------------------ escritórios */

/** Edifício de escritórios estreito: tijolo (N1), faixas (N2), vidro com coroamento (N3). */
function narrowOffice(ctx: Ctx): void {
  const { style, pal, L, b } = ctx;
  officeNight(ctx);
  const r = ctx.rng.fork('noff');
  const lay = layout(ctx, r, { front: 0.8, back: ctx.D > 12 ? 3 : 0.5, maxD: 6 + 3.5 * ctx.p.footprint.d });
  const windows: WindowKind = L === 1 ? (style.lowWindows === 'ribbon' ? 'ribbon' : 'punched') : L === 2 ? (style.highWindows === 'vertical' ? 'vertical' : 'ribbon') : style.highWindows === 'punched' ? 'ribbon' : style.highWindows;
  for (const u of lay.units) {
    const rr = u.r;
    const floors = capFloors(ctx, L === 1 ? rr.int(3, 4) : L === 2 ? rr.int(5, 7) : rr.int(9, 11));
    const wall = L === 1 && rr.chance(0.5) ? pal.brick : lay.units.length > 1 ? vary(rr.pick(style.walls), rr, style.hueJitter) : pal.wall;
    const res = stack(ctx, u, lay, {
      floors, fh: 3.5, groundFh: 4.2, ground: 'lobby', groundWall: L >= 3 ? pal.wall2 : undefined, windows, wall,
      cornice: style.cornice || L === 1, pilasters: style.pilasters, blindBack: !lay.deep,
    });
    const top = roof(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind: L === 1 && style.id === 'european' ? 'mansard' : 'flat', clutter: 0.6, solar: ctx.eco });
    if (L >= 3) {
      // coroamento técnico: moldura vazada sobre a cobertura (silhueta: fica em todos os LODs)
      frame(b, u.cx, res.roofY + 0.25, res.roofCz, res.roofW - 0.3, res.roofD - 0.3, 2.6, 0.25, shade(pal.trim, -0.08));
      const mast = u.first || lay.deep;
      if (mast) antenna(b, pal.steel, u.cx + res.roofW / 4, top - 0.6, res.roofCz - res.roofD / 4, 5);
      // (F) coroa iluminada à noite e balizamento acima de 36 m
      neonRing(ctx, u.cx, res.roofY + 0.3, res.roofCz, res.roofW, res.roofD, 0xe8f4ff);
      topBeacons(ctx, { cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD }, res.roofY, Math.max(top, res.roofY + 2.85, mast ? top - 0.6 + 5 : 0), `noff${u.cx.toFixed(1)}`);
    }
  }
  backyard(ctx, r, lay, true);
}

/** Edifício de TI estreito: vidro, faixas de LED verticais, terraço-jardim e antena. */
function narrowIt(ctx: Ctx): void {
  const { pal, b } = ctx;
  officeNight(ctx);
  const r = ctx.rng.fork('nit');
  const lay = layout(ctx, r, { front: 0.8, back: ctx.D > 12 ? 3 : 0.5, maxD: 6 + 3.5 * ctx.p.footprint.d, unitW: [9, 12] });
  const fh = 3.8;
  const led = r.pick([0x35e0ff, 0x7dff5a, 0xb36bff]);
  for (const u of lay.units) {
    const rr = u.r;
    const minSide = Math.min(u.w, lay.d);
    // esbeltez própria do Polo de TI (8×): o mais alto dos escritórios no mesmo lote
    const floors = capFloors(ctx, Math.min(rr.int(12, 16), slenderFloors(minSide, fh, 5, 1, IT_SLENDERNESS)));
    const baseF = Math.max(1, Math.round(floors * rr.range(0.6, 0.75)));
    // térreo envidraçado alto
    let y = buildVolume(ctx, {
      cx: u.cx, cz: lay.cz, w: u.w, d: lay.d, floors: 1, fh: 5, windows: 'curtain', ground: 'lobby',
      wall: pal.wall2, bands: false, cornice: false, blind: { left: !lay.deep && !u.first, right: !lay.deep && !u.last, back: !lay.deep }, rng: rr.fork('g'),
    });
    const blind = { left: !lay.deep && !u.first, right: !lay.deep && !u.last, back: !lay.deep };
    y = buildVolume(ctx, { cx: u.cx, cz: lay.cz, w: u.w, d: lay.d, y0: y, floors: baseF, fh, windows: 'curtain', bands: true, cornice: false, blind, rng: rr.fork('a') });
    const baseTop = y;
    // corpo superior recuado no fundo (terraço-jardim na frente)
    const ud = lay.d * 0.7, ucz = lay.cz - lay.d * 0.15;
    roof(ctx, { cx: u.cx, cz: lay.cz, w: u.w, d: lay.d, y, kind: 'flat', green: true, clutter: 0, parapet: true });
    const upper = floors - 1 - baseF;
    if (upper > 0) {
      y = buildVolume(ctx, { cx: u.cx, cz: ucz, w: u.w - 0.8, d: ud, y0: y + 0.25, floors: upper, fh, windows: 'curtain', bands: true, cornice: false, blind: { left: blind.left, right: blind.right, back: blind.back }, rng: rr.fork('u'), glass: shade(pal.glass, 0.04) });
    }
    const top = roof(ctx, { cx: u.cx, cz: ucz, w: u.w - 0.8, d: ud, y, kind: 'flat', clutter: 0.3, solar: true });
    if (b.lod < 2) {
      // faixas de LED nas quinas da fachada
      for (const s of [-1, 1]) {
        if (!lay.deep && ((s < 0 && !u.first) || (s > 0 && !u.last))) continue;
        box(b, u.cx + s * (u.w / 2 - 0.15), 5.2, lay.frontZ + 0.02, 0.22, baseTop - 5.6, 0.18, led, { group: 'neon', back: false });
      }
    }
    // antena: silhueta, em todos os LODs (no LOD1/2 é só um prisma)
    const mast = u.first || lay.deep;
    const mh = mast ? 4 + rr.range(0, 3) : 0;
    if (mast) antenna(b, pal.steel, u.cx + (u.w - 0.8) / 4, top - 0.6, ucz, mh);
    // (F) LED no topo e balizamento acima de 36 m
    neonRing(ctx, u.cx, y + 0.3, ucz, u.w - 0.8, ud, led);
    topBeacons(ctx, { cx: u.cx, cz: ucz, w: u.w - 0.8, d: ud }, y, Math.max(top, mast ? top - 0.6 + mh : 0), `nit${u.cx.toFixed(1)}`);
  }
  backyard(ctx, r, lay, true);
}

export const NARROW_OFF: Archetype[] = [
  ...pair({ id: 'off.narrow', name: 'Edifício de escritórios estreito', rowName: 'Fileira de escritórios estreitos', zone: 'office', specs: ['generic'], weight: 4, family: 'off.generic', rank: 1.5, levels: [3, 3], ground: 'paved', build: narrowOffice }),
  ...pair({ id: 'it.narrow', name: 'Edifício de TI estreito', rowName: 'Fileira de edifícios de TI', zone: 'office', specs: ['itCluster'], weight: 4, ground: 'paved', build: narrowIt }),
];
