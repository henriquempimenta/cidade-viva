import type { Archetype } from '../catalog';
import { beam, box, boxCentered, cylinder, frame, gableRoof, hipRoof, pilotis } from '../geom/primitives';
import type { MeshBuilder } from '../geom/MeshBuilder';
import { buildable, capFloors, growFloors, type Ctx, type Rect } from '../grammar/context';
import { buildVolume } from '../grammar/facade';
import { bike, dish, person } from '../grammar/life';
import { antenna, bush, solarArray, tree } from '../grammar/props';
import { roof } from '../grammar/roofs';
import { sprinkleCapped } from '../grammar/rowblock';
import { parking, pave, scatterTrees } from '../grammar/site';
import { IT_SLENDERNESS, slenderFloors } from '../grammar/slender';
import type { Rng } from '../rng';
import { shade, vary } from '../styles';
import type { StyleId } from '../types';
import { rowBlock } from '../grammar/rowblock';
import { decoCrownStable, helipad, neonRing, numberedFace, styleFacade, topBeacons, towerOnPodium, type TowerBody } from '../grammar/tower';

const sizeFactor = (ctx: Ctx) => Math.sqrt(Math.min(ctx.p.footprint.w, ctx.p.footprint.d) / 2);

/* ------------------------------------------------------------ noite e vida (pacote F) */

/**
 * Noite dos escritórios: a luz fria (branco-azulada, do pacote B pela zona) é bem mais clara que
 * o âmbar das casas, e a pele de vidro acende o andar inteiro de uma vez. Com a fração padrão
 * (0,55) o quarteirão à noite ficava "estourado" de branco. `b.litGain` não serve aqui: a
 * fachada (`windowPane`) regrava o ganho em cada janela. O ajuste é a fração de janelas acesas
 * do lote (`ctx.litChance`), que só muda o limiar sorteado (o mesmo número de sorteios).
 */
export const OFFICE_LIT = 0.3;

export function officeNight(ctx: Ctx): void {
  ctx.litChance = Math.min(ctx.litChance, OFFICE_LIT);
}

const overlaps = (a: Rect, c: Rect, gap: number) =>
  Math.abs(a.cx - c.cx) * 2 < a.w + c.w + 2 * gap && Math.abs(a.cz - c.cz) * 2 < a.d + c.d + 2 * gap;

/**
 * Reserva o primeiro retângulo `w`×`d` (centros em `cands`) que cabe no lote e não colide com
 * `ctx.occupied`; registra-o. A reserva é a mesma em todos os LODs (o arranjo do `sprinkle`
 * não muda com a distância). `null` se nenhum couber.
 */
function reserve(ctx: Ctx, w: number, d: number, cands: [number, number][]): Rect | null {
  for (const [cx, cz] of cands) {
    const me: Rect = { cx, cz, w, d };
    if (Math.abs(cx) + w / 2 > ctx.W / 2 - 0.1 || Math.abs(cz) + d / 2 > ctx.D / 2 - 0.1) continue;
    if (ctx.occupied.some((o) => overlaps(me, o, 0.25))) continue;
    ctx.occupied.push(me);
    return me;
  }
  return null;
}

/** Bicicletário: barra de aço e `n` bicicletas lado a lado (frente para +Z). Só LOD0 (< 2 m). */
function bikeRack(ctx: Ctx, r: Rng, cands: [number, number][], n: number): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  const spot = reserve(ctx, n * 0.7 + 0.2, 1.9, cands);
  if (!spot || b.lod !== 0) return;
  box(b, spot.cx, 0, spot.cz, n * 0.7, 0.75, 0.05, pal.steel, { top: false });
  for (let i = 0; i < n; i++) if (r.chance(0.75)) bike(b, r.fork(i), spot.cx - (n - 1) * 0.35 + i * 0.7, spot.cz, {});
}

/** Fumantes/conversa na porta: duas pessoas em pé (LOD0). */
function doorPeople(ctx: Ctx, r: Rng, x: number, z: number, n: 1 | 2 = 2): void {
  if (ctx.b.lod !== 0) return;
  if (!reserve(ctx, 1.4, 0.8, [[x, z]])) return;
  person(ctx.b, r.fork('a'), x - 0.35, z, { rotY: Math.PI / 2 + r.range(-0.3, 0.3) });
  if (n === 2) person(ctx.b, r.fork('b'), x + 0.35, z, { rotY: -Math.PI / 2 + r.range(-0.3, 0.3) });
}

/** Calçada da frente do lote (faixa onde a vida de escritório circula). */
const frontStrip = (ctx: Ctx, extra = 0): Rect => {
  const d = ctx.sidewalk + extra;
  return { cx: 0, cz: ctx.D / 2 - d / 2, w: ctx.W - 0.6, d: d - 0.1 };
};

/* ------------------------------------------------------------ genérico */

function smallOffice(ctx: Ctx): void {
  officeNight(ctx);
  const { W, D, style } = ctx;
  const r = ctx.rng.fork('offsmall');
  const rect = buildable(ctx, D * 0.12, D * 0.3, W >= 16 ? 1.5 : 0.6);
  const floors = capFloors(ctx, r.int(2, 4));
  const w = rect.w * r.range(0.75, 1), d = Math.min(rect.d * 0.8, 16);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const y = buildVolume(ctx, { cx: 0, cz, w, d, floors, fh: 3.4, ground: 'lobby', windows: style.highWindows === 'curtain' ? 'ribbon' : style.highWindows === 'vertical' ? 'vertical' : 'punched' });
  roof(ctx, { cx: 0, cz, w, d, y, kind: style.id === 'european' ? 'mansard' : 'flat', clutter: 0.6, solar: r.chance(0.3) });
  const backD = cz - d / 2 + D / 2;
  if (backD > 5) parking(ctx, 0, -D / 2 + backD / 2, W - 1, backD - 1, 0.6);
  scatterTrees(ctx, -W / 2 + 1.5, cz + d / 2 + 1.5, 2, 2, 1);
  // vida: fumantes na porta, bicicletário e praça de acesso
  const lr = ctx.rng.fork('off-life');
  const fz = cz + d / 2 + 0.7;
  if (W >= 16 || lr.fork('door?').chance(0.5)) doorPeople(ctx, lr.fork('door'), w * 0.3, fz, W >= 24 ? 2 : 1);
  // orçamento (≤ +15 %): até 2 células de testada só um fumante na porta (às vezes); dupla e praça a partir de 3 (o bicicletário fica nos médios e nas torres)
  if (W >= 24) {
    sprinkleCapped(ctx, { cx: 0, cz: (fz + D / 2) / 2, w: W - 1, d: Math.max(0.5, D / 2 - fz) }, 'office', 0.3, 1);
  }
}

/** Coroa do estilo (`Style.tower.crown`) sobre um volume de escritório. Retorna o topo. */
function styledCrown(ctx: Ctx, cx: number, cz: number, w: number, d: number, y: number, clutter: number): { top: number; mansard: boolean } {
  const crown = ctx.style.tower?.crown;
  if (crown === 'mansard') return { top: roof(ctx, { cx, cz, w, d, y, kind: 'mansard', ridge: 'x' }), mansard: true };
  let top = roof(ctx, { cx, cz, w, d, y, kind: 'flat', clutter, green: crown === 'garden' ? true : undefined });
  if (crown === 'fan') top = Math.max(top, decoCrownStable(ctx, cx, y + 0.25, cz, w, d));
  return { top, mansard: false };
}

function midOffice(ctx: Ctx): void {
  officeNight(ctx);
  const { D, style } = ctx;
  const r = ctx.rng.fork('offmid');
  const rect = buildable(ctx, D * 0.1, D * 0.15, 1);
  const u = { floors: r.int(5, 10), w: r.range(0.8, 1) };
  const w = rect.w * u.w, d = Math.min(rect.d * 0.8, 22);
  // sucessor do escritório pequeno: nunca abaixo do porte que o lote já tinha
  const floors = growFloors(ctx, u.floors * sizeFactor(ctx), { fh: 3.6, area: w * d });
  const cz = rect.cz + rect.d / 2 - d / 2;
  const windows = style.highWindows === 'punched' ? 'ribbon' : style.highWindows;
  const numbered = numberedFace(ctx);
  const n = Math.min(floors, slenderFloors(Math.min(w, d), 3.6));
  const y = buildVolume(ctx, {
    cx: 0, cz, w, d, floors: n, fh: 3.6, ground: 'lobby', groundFaces: ['front', 'left', 'right'], windows, cornice: style.cornice,
    blind: numbered && n >= 4 ? { [numbered]: true } : undefined,
  });
  // identidade do estilo (escada de incêndio nas médias, brise, numeração) e coroa
  const body: TowerBody = { cx: 0, cz, w, d, y0: 0, floors: n, fh: 3.6, balconies: 'none' };
  styleFacade(ctx, body, 'offmid');
  const { top, mansard } = styledCrown(ctx, 0, cz, w, d, y, 0.8);
  let peak = top;
  if (r.chance(0.3) && !mansard) {
    antenna(ctx.b, ctx.pal.steel, w * 0.3, top - 0.6, cz - d * 0.2, 6);
    peak = top - 0.6 + 6;
  }
  // N3+ (quando a torre não cabe no lote): coroamento iluminado e marquise de entrada
  if (ctx.L >= 3 && ctx.b.lod < 2) {
    const { b, pal } = ctx;
    for (const s of [-1, 1]) {
      box(b, 0, y + 0.3, cz + s * (d / 2 + 0.01), w + 0.12, 0.35, 0.1, pal.accent, { group: 'neon' });
      box(b, s * (w / 2 + 0.01), y + 0.3, cz, 0.1, 0.35, d, pal.accent, { group: 'neon' });
    }
    box(b, 0, 3.4, cz + d / 2 + 0.7, Math.min(w * 0.4, 8), 0.3, 1.4, pal.trim, { bottom: true });
  }
  topBeacons(ctx, { cx: 0, cz, w, d }, y, peak, 'offmid', mansard);
  scatterTrees(ctx, 0, cz + d / 2 + 1.5, w, 1.5, Math.round(w / 6), ['poplar']);
  const lr = ctx.rng.fork('off-life');
  bikeRack(ctx, lr.fork('rack'), [[-w / 2 + 2, cz + d / 2 + 1.2], [w / 2 - 2, cz + d / 2 + 1.2]], 3);
  sprinkleCapped(ctx, frontStrip(ctx, D * 0.1), 'office', 0.4, 2);
}

/** Cores frias das coroas iluminadas dos escritórios. */
const CROWN_LIGHT = [0x9fd8ff, 0xe8f4ff, 0x6fe0ff];

function glassTower(ctx: Ctx): void {
  officeNight(ctx);
  const r = ctx.rng.fork('offtower');
  const floors = capFloors(ctx, r.int(14, 26) * sizeFactor(ctx));
  const light = ctx.rng.fork('crown-light').pick(CROWN_LIGHT);
  // Style.tower (coroa, brise, numeração, escada quando couber), pele de vidro mantida,
  // balizamento acima de 36 m, coroa em neon e heliponto com "H" nas torres > 20 andares
  towerOnPodium(ctx, {
    floors, podiumFloors: r.int(1, 3), ground: 'lobby', windows: ctx.style.highWindows === 'punched' ? 'ribbon' : ctx.style.highWindows === 'vertical' ? 'vertical' : 'curtain',
    balconies: 'none', coverage: r.range(0.55, 0.7), fh: 3.7,
    styleTower: true, beacon: true, litCrown: true, litCrownColor: light, helipad: true,
  });
  const lr = ctx.rng.fork('off-life');
  sprinkleCapped(ctx, frontStrip(ctx), 'office', 0.7, 6);
  bikeRack(ctx, lr.fork('rack'), [[ctx.W / 2 - 2.4, ctx.D / 2 - 1.0], [-ctx.W / 2 + 2.4, ctx.D / 2 - 1.0]], 4);
}

/** Campus corporativo baixo em "L" com paisagismo. */
function campus(ctx: Ctx): void {
  officeNight(ctx);
  const { W, D } = ctx;
  const r = ctx.rng.fork('campus');
  const rect = buildable(ctx, D * 0.15, 1.5, 1.5);
  const floors = capFloors(ctx, 2 + ctx.L);
  const t = Math.min(12, rect.w * 0.35);
  const left = r.chance(0.5) ? -1 : 1;
  let y = buildVolume(ctx, { cx: rect.cx, cz: rect.cz - rect.d / 2 + t / 2, w: rect.w, d: t, floors, fh: 3.6, windows: 'ribbon', ground: 'lobby', groundFaces: ['front'] });
  roof(ctx, { cx: rect.cx, cz: rect.cz - rect.d / 2 + t / 2, w: rect.w, d: t, y, kind: 'flat', clutter: 0.6, green: r.chance(0.4) });
  const lx = rect.cx + left * (rect.w / 2 - t / 2), ld = rect.d - t;
  y = buildVolume(ctx, { cx: lx, cz: rect.cz + t / 2, w: t, d: ld, floors: Math.max(1, floors - 1), fh: 3.6, windows: 'ribbon', blind: { back: true } });
  roof(ctx, { cx: lx, cz: rect.cz + t / 2, w: t, d: ld, y, kind: 'flat', clutter: 0.4, solar: true });
  const px = rect.cx - left * t / 2;
  parking(ctx, px, rect.cz + t / 2 + 1, rect.w - t - 2, ld - 3, 0.6);
  scatterTrees(ctx, 0, D / 2 - ctx.sidewalk - 1.2, W - 2, 1.5, Math.round(W / 5), ['round', 'poplar']);
  sprinkleCapped(ctx, frontStrip(ctx), 'office', 0.6, 5);
}

/* ------------------------------------------------------------ polo de TI */

/** Cores de LED do topo das torres de TI. */
const IT_LED = [0x35e0ff, 0x7dff5a, 0xb36bff, 0xff4fd8];

/**
 * Cobertura "tech" das torres de TI (espaço local corrente): painéis solares no fundo, pratos de
 * satélite na frente (LOD0) e contorno de LED colorido (neon, aceso à noite). `y` é a laje.
 */
function techRoof(ctx: Ctx, r: Rng, cx: number, y: number, cz: number, w: number, d: number, led: number): void {
  const { b, pal } = ctx;
  if (w < 4 || d < 4) return;
  const top = y + 0.25;
  solarArray(b, pal, cx, top, cz - d * 0.22, w * 0.7, d * 0.35);
  if (b.lod === 0) {
    const k = w > 9 ? 3 : 2;
    for (let i = 0; i < k; i++) dish(b, r.fork(`dish${i}`), cx - w * 0.3 + (i * w * 0.6) / (k - 1), cz + d * 0.28, { y0: top, r: 1.6, rotY: r.range(-0.5, 0.5) });
  }
  neonRing(ctx, cx, y + 0.3, cz, w, d, led);
}

/** Vida na base do Polo de TI: bicicletário, pessoas e mesas na calçada da frente. */
function itLife(ctx: Ctx, tag: string): void {
  const lr = ctx.rng.fork(`it-life|${tag}`);
  bikeRack(ctx, lr.fork('rack'), [[-ctx.W / 2 + 2.6, ctx.D / 2 - 1.0], [ctx.W / 2 - 2.6, ctx.D / 2 - 1.0]], 6);
  sprinkleCapped(ctx, frontStrip(ctx, 1.5), 'office', 0.8, 4);
}

function itTwist(ctx: Ctx): void {
  officeNight(ctx);
  const { b, pal } = ctx;
  const r = ctx.rng.fork('ittwist');
  const rect = buildable(ctx, 2, 2, 2);
  const floors0 = capFloors(ctx, r.int(30, 50) * sizeFactor(ctx));
  const fh = 3.8, lobby = 5;
  const seg = 3;
  const twist = r.range(0.04, 0.09) * (r.chance(0.5) ? 1 : -1);
  // base larga: a planta (s × 0,85 s) ocupa o retângulo útil; sem pódio, a torre nasce no chão
  // e a esbeltez do Polo de TI (8×) é medida nessa base
  const s0 = Math.min(rect.w, rect.d / 0.85);
  const floors = 1 + Math.min(floors0 - 1, slenderFloors(s0 * 0.85, fh, lobby, 1, IT_SLENDERNESS));
  let y = buildVolume(ctx, { cx: 0, cz: rect.cz, w: s0, d: s0 * 0.85, floors: 1, fh: lobby, windows: 'curtain', ground: 'lobby', groundFaces: ['front', 'left', 'right', 'back'], wall: pal.wall2, bands: false, rng: r.fork('lobby') });
  const n = Math.ceil((floors - 1) / seg);
  let a = 0, s = s0;
  for (let i = 0; i < n; i++) {
    const k = Math.min(seg, floors - 1 - i * seg);
    if (k <= 0) break;
    // cada gomo gira um pouco e afina até 30% no topo; girado, ainda cabe no retângulo útil
    a = i * twist;
    const c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
    const fit = Math.min(rect.w / (c + 0.85 * sn), rect.d / (0.85 * c + sn));
    s = Math.min(s0 * (1 - (0.3 * i) / Math.max(1, n)), fit);
    b.push().translate(0, 0, rect.cz).rotateY(a);
    y = buildVolume(ctx, { cx: 0, cz: 0, w: s, d: s * 0.85, y0: y, floors: k, fh, windows: 'curtain', bands: true, cornice: false, rng: r.fork(i) });
    b.pop();
  }
  const led = ctx.rng.fork('it-led').pick(IT_LED);
  b.push().translate(0, 0, rect.cz).rotateY(a);
  const top = roof(ctx, { cx: 0, cz: 0, w: s, d: s * 0.85, y, kind: 'flat', clutter: 0 });
  const mast = 10 + floors * 0.15;
  antenna(b, pal.steel, 0, top - 0.6, 0, mast);
  techRoof(ctx, ctx.rng.fork('it-roof'), 0, y, 0, s, s * 0.85, led);
  topBeacons(ctx, { cx: 0, cz: 0, w: s, d: s * 0.85 }, y, top - 0.6 + mast, 'ittwist');
  b.pop();
  itLife(ctx, 'twist');
}

function itTaper(ctx: Ctx): void {
  officeNight(ctx);
  const { b, pal } = ctx;
  const r = ctx.rng.fork('ittaper');
  // recuos menores em lotes pequenos; a torre nunca passa do retângulo útil
  const rect = buildable(ctx, Math.min(2, ctx.D * 0.1), Math.min(2, ctx.D * 0.1), Math.min(2, ctx.W * 0.1));
  const floors0 = capFloors(ctx, r.int(32, 52) * sizeFactor(ctx));
  const fh = 3.8;
  // base ocupando o retângulo útil; cada camada recua 14% (escalonamento)
  let w = rect.w, d = rect.d;
  const tiers = r.int(4, 6);
  // esbeltez do Polo de TI medida na base escalonada (as lajes de 0,35 m entre camadas entram na conta)
  const floors = Math.min(floors0, slenderFloors(Math.min(w, d), fh, 0.35 * (tiers - 1), 1, IT_SLENDERNESS));
  const gr = ctx.rng.fork('it-terrace');
  let y = 0;
  let left = floors;
  for (let i = 0; i < tiers && left > 0; i++) {
    const k = i === tiers - 1 ? left : Math.max(2, Math.round(floors / tiers));
    left -= k;
    y = buildVolume(ctx, { cx: 0, cz: rect.cz, w, d, y0: y, floors: k, fh, windows: 'curtain', ground: i === 0 ? 'lobby' : 'none', bands: true, rng: r.fork(i), glass: shade(pal.glass, i * 0.02) });
    if (i < tiers - 1 && left > 0) {
      // recuo vira terraço verde (gramado e arbustos na borda que sobra)
      box(b, 0, y, rect.cz, w, 0.35, d, shade(pal.concrete, -0.05), { topColor: pal.grass });
      if (b.lod === 0) {
        const m = Math.min(5, Math.floor(w / 4));
        for (let j = 0; j < m; j++) bush(b, pal, -w / 2 + (j + 0.5) * (w / m) + gr.range(-0.4, 0.4), rect.cz + d / 2 - 0.55, 0.45, y + 0.35);
      }
      w *= 0.86;
      d *= 0.86;
      y += 0.35;
    }
  }
  const led = ctx.rng.fork('it-led').pick(IT_LED);
  const top = roof(ctx, { cx: 0, cz: rect.cz, w, d, y, kind: 'flat', clutter: 0 });
  techRoof(ctx, ctx.rng.fork('it-roof'), 0, y, rect.cz, w, d, led);
  // agulha (no meio do vão dos painéis e pratos)
  const needle = floors * 0.35;
  cylinder(b, 0, top - 0.6, rect.cz, Math.min(w, d) * 0.12, needle, 6, pal.trim, { rTop: 0.1 });
  topBeacons(ctx, { cx: 0, cz: rect.cz, w, d }, y, top - 0.6 + needle, 'ittaper');
  itLife(ctx, 'taper');
}

function itSplit(ctx: Ctx): void {
  officeNight(ctx);
  const { b, pal, W } = ctx;
  const r = ctx.rng.fork('itsplit');
  const rect = buildable(ctx, 2, 2, 1.5);
  const floors = capFloors(ctx, r.int(28, 44) * sizeFactor(ctx));
  const fh = 3.8;
  // duas lâminas na profundidade toda do retângulo útil (base mais larga = torres mais altas)
  const tw = Math.max(5, rect.w * 0.38), td = Math.min(rect.d, Math.max(7, rect.d * 0.9));
  const xs = [-(rect.w / 2 - tw / 2), rect.w / 2 - tw / 2];
  const hMax = Math.min(floors, slenderFloors(Math.min(tw, td), fh, 0, 1, IT_SLENDERNESS));
  const heights = [hMax, Math.round(hMax * r.range(0.7, 0.9))];
  const tops: number[] = [];
  const slabs: number[] = [];
  xs.forEach((x, i) => {
    const y = buildVolume(ctx, { cx: x, cz: rect.cz, w: tw, d: td, floors: heights[i], fh, windows: 'curtain', ground: 'lobby', rng: r.fork(i) });
    slabs.push(y);
    tops.push(roof(ctx, { cx: x, cz: rect.cz, w: tw, d: td, y, kind: 'flat', clutter: i === 0 ? 0.4 : 0 }));
  });
  // passarelas
  const gap = xs[1] - xs[0] - tw;
  if (gap > 0.5) for (const f of [Math.round(heights[1] * 0.45), Math.round(heights[1] * 0.85)]) {
    const y = f * fh;
    box(b, 0, y, rect.cz, gap + 0.2, fh * 1.5, td * 0.4, pal.glass, { group: 'glass' });
    box(b, 0, y - 0.3, rect.cz, gap + 0.2, 0.3, td * 0.42, pal.concrete, { bottom: true });
  }
  // átrio verde entre as lâminas: cobertura de vidro a 2 andares e árvores no jardim interno
  if (gap > 3) {
    const ad = td * 0.7;
    box(b, 0, fh * 2, rect.cz, gap + 0.2, 0.2, ad, pal.glass, { group: 'glass', bottom: true });
    if (b.lod < 2) for (const sz of [-1, 1]) box(b, 0, fh * 2 - 0.5, rect.cz + sz * (ad / 2 - 0.1), gap + 0.2, 0.5, 0.2, pal.steel);
    const ar = ctx.rng.fork('it-atrium');
    const nt = Math.max(1, Math.min(4, Math.floor(ad / 4)));
    for (let i = 0; i < nt; i++) tree(b, pal, ar.range(-gap * 0.2, gap * 0.2), rect.cz - ad / 2 + (i + 0.5) * (ad / nt), Math.min(6.5, fh * 2 - 0.6), 'round');
    ctx.occupied.push({ cx: 0, cz: rect.cz, w: gap, d: ad });
  }
  const led = ctx.rng.fork('it-led').pick(IT_LED);
  antenna(b, pal.steel, xs[0], tops[0] - 0.6, rect.cz, 12);
  techRoof(ctx, ctx.rng.fork('it-roof'), xs[1], slabs[1], rect.cz, tw, td, led);
  neonRing(ctx, xs[0], slabs[0] + 0.3, rect.cz, tw, td, led);
  xs.forEach((x, i) => topBeacons(ctx, { cx: x, cz: rect.cz, w: tw, d: td }, slabs[i], i === 0 ? tops[0] - 0.6 + 12 : tops[1], `itsplit${i}`));
  itLife(ctx, 'split');
  void W;
}

/* ------------------------------------------------------------ financeiro (modular) */

/** Base do financeiro: templo clássico, Art Déco escalonada ou vidro moderno sobre pilotis. */
export type FinBase = 'temple' | 'deco' | 'glass';
export const FIN_BASES: readonly FinBase[] = ['temple', 'deco', 'glass'];

/** Peso de cada base por estilo (coerência: Art Déco → déco, Moderno/Mid-Century → vidro). */
const FIN_BASE_WEIGHTS: Record<StyleId, [FinBase, number][]> = {
  international: [['temple', 3], ['deco', 1.5], ['glass', 1]],
  european: [['temple', 4], ['deco', 1], ['glass', 0.5]],
  artDeco: [['deco', 5], ['temple', 1], ['glass', 0.5]],
  midCentury: [['glass', 4], ['deco', 1], ['temple', 0.5]],
  korean: [['glass', 3], ['temple', 1], ['deco', 1]],
  countryside: [['temple', 3], ['deco', 0.5], ['glass', 0.5]],
  retroIndustrial: [['temple', 2], ['deco', 2], ['glass', 0.5]],
  modern: [['glass', 5], ['deco', 0.5], ['temple', 0.5]],
};

const BRONZE = 0x8a6a3c;

/**
 * "Touro" de bronze sobre pedestal de granito, investindo para +Z local. 52 triângulos.
 * Pegada 1,1 × 2,5 m; 1,6 m de altura. LOD0 e LOD1 (maior que 2 m); some no LOD2.
 */
function bull(b: MeshBuilder, x: number, z: number, rotY: number): void {
  if (b.lod >= 2) return;
  b.push().translate(x, 0, z).rotateY(rotY);
  box(b, 0, 0, 0, 1.1, 0.45, 2.5, 0x4a4d52);
  const y0 = 0.45;
  box(b, 0, y0, 0.7, 0.55, 0.45, 0.2, BRONZE, { top: false });
  box(b, 0, y0, -0.75, 0.55, 0.45, 0.2, BRONZE, { top: false });
  b.push().translate(0, y0 + 0.75, 0).rotateX(0.12);
  boxCentered(b, 0, 0, 0, 0.7, 0.62, 1.85, BRONZE, { bottom: false });
  b.pop();
  box(b, 0, y0 + 0.3, 1.05, 0.42, 0.45, 0.45, shade(BRONZE, -0.08));
  for (const s of [-1, 1]) cylinder(b, s * 0.24, y0 + 0.72, 1.12, 0.06, 0.38, 3, 0xd8c49a, { rTop: 0, top: false });
  b.quad([-0.04, y0 + 1.0, -0.93], [0.04, y0 + 1.0, -0.93], [0.04, y0 + 0.4, -1.1], [-0.04, y0 + 0.4, -1.1], BRONZE);
  b.pop();
}

/**
 * Ticker de LED: faixa escura com 3 trechos em neon (verde, âmbar, vermelho), no plano `z`
 * voltado para +Z, centrada em `x`, base em `y`. LOD0/LOD1. ≤ 16 triângulos.
 */
function ticker(b: MeshBuilder, x: number, y: number, z: number, w: number, h = 0.55): void {
  if (b.lod >= 2 || w < 1) return;
  box(b, x, y, z + 0.06, w, h, 0.12, 0x1a1d22, { back: false, bottom: true });
  const cols = [0x4dff7a, 0xffb020, 0xff4a3a];
  const seg = (w - 0.2) / 3;
  for (let i = 0; i < 3; i++) b.quad([x - w / 2 + 0.1 + i * seg, y + 0.12, z + 0.13], [x - w / 2 + 0.1 + (i + 1) * seg - 0.08, y + 0.12, z + 0.13], [x - w / 2 + 0.1 + (i + 1) * seg - 0.08, y + h - 0.12, z + 0.13], [x - w / 2 + 0.1 + i * seg, y + h - 0.12, z + 0.13], cols[i], 'neon');
}

/** Mastros com bandeiras (âncora `flag`), em fila ao longo de X a partir de `x`. */
function flags(ctx: Ctx, r: Rng, x: number, z: number, n: number, h: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  for (let i = 0; i < n; i++) {
    const px = x + i * 1.1;
    cylinder(b, px, 0, z, 0.06, h, 4, 0xd0d4d6, { top: false });
    const c = r.pick([0x2e6da4, 0xd7322f, 0x3f7a4f, 0xf2c230, 0xe8e4da]);
    if (b.lod === 0) {
      b.quad([px, h - 1.0, z], [px + 1.2, h - 1.0, z], [px + 1.2, h - 0.15, z], [px, h - 0.15, z], c);
      b.quad([px + 1.2, h - 1.0, z], [px, h - 1.0, z], [px, h - 0.15, z], [px + 1.2, h - 0.15, z], c);
    }
    b.anchor({ kind: 'flag', pos: [px, h - 0.6, z], axis: [0, 1, 0], radius: 0.6, color: c });
  }
}

/** Leque (sunburst) Art Déco no plano `z` voltado para +Z: semicírculo de `n` raios. */
function fan(b: MeshBuilder, x: number, y: number, z: number, rad: number, n: number, c1: number, c2: number): void {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
    b.tri([x, y, z], [x + Math.cos(a0) * rad, y + Math.sin(a0) * rad, z], [x + Math.cos(a1) * rad, y + Math.sin(a1) * rad, z], i % 2 ? c2 : c1);
  }
}

interface FinBaseOut {
  /** Topo da base (laje onde o primeiro módulo apoia). */
  y: number;
  /** Altura onde o ticker é desenhado e o plano da fachada (z). */
  tickerY: number;
  tickerZ: number;
  tickerW: number;
}

/**
 * Base clássica de banco: 3 andares de pedra e pórtico com escadaria, colunas, entablamento e
 * frontão. As colunas acompanham o tamanho do lote: num 1×1 têm um andar (≈ 3,2 m) e 4 vãos.
 */
function templeBase(ctx: Ctx, r: Rng, cz: number, baseW: number, baseD: number, fh: number, stone: number): FinBaseOut {
  const { b, D } = ctx;
  const y = buildVolume(ctx, { cx: 0, cz, w: baseW, d: baseD, floors: 3, fh, wall: stone, windows: 'vertical', cornice: true, pilasters: true, trim: shade(stone, 0.05), rng: r.fork('base') });
  const face = cz + baseD / 2;
  const room = D / 2 - face;
  const ps = Math.min(1, Math.max(0.45, baseW / 16));
  const pw = baseW * 0.7;
  const pdp = Math.min(3.6 * ps + 0.4, room - 0.1);
  const colH = (ps < 0.7 ? fh : fh * 2) - 0.6;
  const entH = 0.35 + 0.5 * ps;
  const out = { y, tickerY: colH + 0.6 + 0.05, tickerZ: face + Math.max(0, pdp - 0.2), tickerW: pw * 0.7 };
  if (pdp < 1) {
    out.tickerZ = face;
    out.tickerY = fh + 0.2;
    return out;
  }
  const pcz = face - 0.2 + pdp / 2;
  ctx.occupied.push({ cx: 0, cz: pcz, w: pw + 0.6, d: pdp });
  if (b.lod >= 2) return out;
  // escadaria (dois degraus) e piso do pórtico
  box(b, 0, 0, pcz, pw + 0.6, 0.3, pdp, shade(stone, -0.06));
  box(b, 0, 0.3, pcz - 0.17, pw + 0.3, 0.3, pdp - 0.34, shade(stone, -0.03));
  const cols = Math.min(8, Math.max(4, Math.round(pw / (2.6 * ps)) + 1));
  const cr = 0.42 * ps;
  const colZ = pcz + pdp / 2 - 0.34 - cr - 0.1;
  for (let i = 0; i < cols; i++) cylinder(b, -pw / 2 + cr + (i * (pw - 2 * cr)) / (cols - 1), 0.6, colZ, cr, colH, b.lod === 0 ? 8 : 4, shade(stone, 0.06), { top: false });
  // entablamento + frontão
  const ey = 0.6 + colH;
  box(b, 0, ey, pcz, pw + 0.3, entH, pdp, shade(stone, 0.04), { bottom: true });
  gableRoof(b, 0, ey + entH, pcz, pw + 0.3, pdp, pw * 0.16, shade(stone, -0.02), { ridge: 'z', overhang: 0.05, gableColor: shade(stone, 0.08) });
  out.tickerY = ey + 0.05;
  out.tickerZ = pcz + pdp / 2;
  out.tickerW = Math.min(pw * 0.8, 9);
  return out;
}

/** Base Art Déco escalonada: 2 andares largos + 1 recuado, portal alto com leque dourado. */
function decoBase(ctx: Ctx, r: Rng, cz: number, baseW: number, baseD: number, fh: number, stone: number): FinBaseOut {
  const { b, D } = ctx;
  let y = buildVolume(ctx, { cx: 0, cz, w: baseW, d: baseD, floors: 2, fh, wall: stone, windows: 'vertical', cornice: true, pilasters: true, trim: shade(stone, -0.1), rng: r.fork('base') });
  box(b, 0, y, cz, baseW + 0.3, 0.3, baseD + 0.3, shade(stone, -0.12));
  const w2 = baseW * 0.9, d2 = baseD * 0.92, z2 = cz - (baseD - d2) / 2;
  y = buildVolume(ctx, { cx: 0, cz: z2, w: w2, d: d2, y0: y + 0.3, floors: 1, fh, wall: stone, windows: 'vertical', cornice: false, pilasters: true, trim: shade(stone, -0.1), rng: r.fork('base2') });
  const face = cz + baseD / 2;
  const room = D / 2 - face;
  const gold = 0xc9a14e;
  const out = { y, tickerY: fh * 2 - 0.9, tickerZ: face + 0.1, tickerW: baseW * 0.6 };
  if (b.lod >= 2) return out;
  // portal: moldura escura saliente com leque dourado sobre a porta e frisos verticais
  const pw = Math.min(baseW * 0.4, 7), ph = fh * 1.55;
  const dep = Math.min(0.45, room - 0.1);
  if (dep > 0.1) {
    box(b, 0, 0, face + dep / 2, pw, ph, dep, shade(stone, -0.3), { bottom: false });
    fan(b, 0, ph * 0.55, face + dep + 0.02, Math.min(pw * 0.42, ph * 0.42), b.lod === 0 ? 7 : 4, gold, shade(gold, -0.2));
    for (const s of [-1, 1]) box(b, s * (pw / 2 + 0.25), 0, face + 0.1, 0.3, fh * 2, 0.2, gold);
    out.tickerY = ph + 0.15;
    out.tickerW = Math.min(pw, baseW * 0.6);
  }
  return out;
}

/** Base moderna: térreo livre sobre pilotis com saguão de vidro e 2 andares de pele de vidro. */
function glassBase(ctx: Ctx, r: Rng, cz: number, baseW: number, baseD: number, fh: number): FinBaseOut {
  const { b, pal } = ctx;
  const ph = fh * 1.25;
  pilotis(b, 0, 0, cz, baseW, baseD, ph, { color: pal.trim, round: true, size: Math.min(0.55, baseW * 0.06) });
  buildVolume(ctx, { cx: 0, cz: cz - baseD * 0.1, w: Math.max(3, baseW * 0.5), d: Math.max(3, baseD * 0.5), floors: 1, fh: ph, ground: 'lobby', groundFaces: ['front', 'back', 'left', 'right'], windows: 'curtain', wall: pal.wall2, bands: false, noArea: true, rng: r.fork('lobby') });
  box(b, 0, ph, cz, baseW, 0.3, baseD, shade(pal.concrete, -0.05), { bottom: true });
  const y = buildVolume(ctx, { cx: 0, cz, w: baseW, d: baseD, y0: ph + 0.3, floors: 2, fh, windows: 'curtain', wall: pal.wall2, bands: true, cornice: false, rng: r.fork('base') });
  return { y, tickerY: ph - 0.62, tickerZ: cz + baseD / 2 - 0.1, tickerW: baseW * 0.9 };
}

/**
 * Sede financeira modular: base (templo, Art Déco ou vidro, sorteada por lote e coerente com o
 * estilo) + um módulo empilhado por nível. Cada módulo usa um RNG próprio (`module-i`), então o
 * nível 2 é exatamente o nível 1 com um módulo a mais: o crescimento visual é "empilhar andares".
 * Praça com touro de bronze, bandeiras e ticker de LED na base; heliponto no topo das altas.
 */
function financial(ctx: Ctx): void {
  officeNight(ctx);
  const { b, pal, L, D, W } = ctx;
  const r = ctx.rng.fork('fin');
  // lote raso (1 célula de fundo): recuos menores, senão a esbeltez não deixa a sede crescer
  const shallow = D < 12;
  const rect = buildable(ctx, shallow ? 0.6 : D * 0.15, shallow ? 0.6 : 1.5, 1);
  const baseW = rect.w * 0.95, baseD = Math.min(rect.d * 0.85, 26);
  const cz = rect.cz + rect.d / 2 - baseD / 2;
  const fh = 3.8;
  const stone = vary(r.pick([0xe8e0cc, 0xd6cdb8, 0xc9c4b6]), r, 0.02);
  const kind = ctx.rng.fork('fin-base').weighted(FIN_BASE_WEIGHTS[ctx.style.id] ?? FIN_BASE_WEIGHTS.international);
  ctx.stats.tags.push(`fin-base:${kind}`);
  const baseFloors = 3;
  const base = kind === 'temple' ? templeBase(ctx, r, cz, baseW, baseD, fh, stone)
    : kind === 'deco' ? decoBase(ctx, r, cz, baseW, baseD, fh, stone)
    : glassBase(ctx, r, cz, baseW, baseD, fh);
  let y = base.y;
  ticker(b, 0, base.tickerY, base.tickerZ, base.tickerW);
  // módulos empilhados: 1 por nível; cada módulo tem RNG próprio e não altera os anteriores
  let mw = baseW * 0.82, md = baseD * 0.8;
  let lastW = baseW, lastD = baseD, lastZ = cz;
  let total = baseFloors;
  let added = 0;
  // esbeltez: a pilha inteira (base + módulos) até 6,5 × o menor lado da base
  // (folga das lajes calculada para o nível máximo: o teto não muda entre níveis)
  const maxTotal = slenderFloors(Math.min(baseW, baseD), fh, 0.4 * ctx.p.maxLevel + (kind === 'glass' ? fh * 0.25 + 0.3 : kind === 'deco' ? 0.3 : 0));
  const perModule = Math.max(1, Math.floor((maxTotal - baseFloors) / ctx.p.maxLevel));
  for (let m = 0; m < L; m++) {
    const mr = ctx.rng.fork(`module-${m}`);
    // quando a esbeltez aperta, os andares que sobram se dividem entre os níveis (o teto por
    // módulo depende só do lote e do nível máximo, nunca do nível atual)
    const k = Math.min(mr.int(4, 7), maxTotal - total, perModule);
    if (k < 1 || total + k > ctx.p.maxFloors) break;
    total += k;
    added++;
    const glassy = kind === 'glass' || (kind === 'temple' && m >= 1);
    const mz = cz - (baseD - md) * 0.3;
    y = buildVolume(ctx, {
      cx: 0, cz: mz, w: mw, d: md, y0: y + 0.4, floors: k, fh,
      wall: kind === 'glass' ? pal.wall2 : glassy ? shade(stone, -0.1) : stone, windows: glassy ? 'curtain' : 'vertical', pilasters: !glassy, cornice: true, trim: pal.trim, rng: mr,
    });
    box(b, 0, y, mz, mw + 0.6, 0.4, md + 0.6, kind === 'deco' && b.lod < 2 ? 0xc9a14e : shade(stone, 0.05));
    lastW = mw; lastD = md; lastZ = mz;
    mw *= 0.8;
    md *= 0.8;
  }
  // coroamento: pirâmide (templo), coroa em leque (déco) ou heliponto (vidro; às vezes no templo)
  const slab = y + 0.4;
  let peak: number;
  let peakOnly = false;
  const tall = L >= 3 && total > baseFloors + 8;
  const crownR = ctx.rng.fork('fin-crown');
  // heliponto só quando o módulo deste nível coube (senão o topo ficaria abaixo do nível anterior,
  // que tinha equipamentos na cobertura)
  const heli = tall && added === L && (kind === 'glass' || (kind === 'temple' && crownR.chance(0.35)));
  if (tall && kind === 'temple' && !heli) {
    hipRoof(b, 0, slab, lastZ, lastW, lastD, 5, pal.roof, { overhang: 0, ridgeRatio: 0 });
    cylinder(b, 0, slab + 5, lastZ, 0.2, 6, 4, pal.trim, { rTop: 0.02 }); // agulha: silhueta, em todos os LODs
    peak = slab + 11;
    peakOnly = true;
  } else if (tall && kind === 'deco') {
    roof(ctx, { cx: 0, cz: lastZ, w: lastW, d: lastD, y: slab, kind: 'flat', clutter: 0 });
    peak = decoCrownStable(ctx, 0, slab + 0.25, lastZ, lastW, lastD);
  } else {
    peak = roof(ctx, { cx: 0, cz: lastZ, w: lastW, d: lastD, y: slab, kind: 'flat', clutter: heli ? 0 : 0.5 });
    if (heli) peak = Math.max(peak, helipad(ctx, 0, slab + 0.85, lastZ, Math.min(lastW, lastD, 16) * 0.8));
  }
  // coroa iluminada à noite (contorno neon do último módulo, a partir do N2)
  if (L >= 2) neonRing(ctx, 0, slab + 0.3, lastZ, lastW, lastD, kind === 'deco' ? 0xffd27a : 0xe8f4ff);
  topBeacons(ctx, { cx: 0, cz: lastZ, w: lastW, d: lastD }, slab, peak, 'fin', peakOnly);
  // praça: piso, touro, bandeiras e pessoas (iguais em todos os níveis)
  const plaza = Math.max(0.5, D / 2 - ctx.sidewalk - cz - baseD / 2);
  pave(ctx, 0, cz + baseD / 2 + plaza / 2, baseW, plaza, 0xd8d2c4);
  if (b.lod === 0) frame(b, 0, 0, cz, baseW + 1.6, baseD + 1.6, 0.5, 0.3, shade(stone, -0.08), { front: false });
  const lr = ctx.rng.fork('fin-life');
  const fz = D / 2 - ctx.sidewalk / 2;
  const sx = W / 2 - 1.0;
  const bz = Math.min(fz, cz + baseD / 2 + 1.4);
  const spot = reserve(ctx, 2.5, 1.1, [[-sx + 0.4, bz], [sx - 0.4, bz], [-sx + 0.4, fz], [sx - 0.4, fz]]);
  if (spot) bull(b, spot.cx, spot.cz, spot.cx < 0 ? Math.PI / 2 : -Math.PI / 2);
  const nf = W >= 16 ? 3 : 2;
  const fw = (nf - 1) * 1.1 + 1.3;
  const fspot = reserve(ctx, fw, 0.4, [[sx - fw / 2, fz], [-sx + fw / 2, fz]]);
  if (fspot) flags(ctx, lr.fork('flags'), fspot.cx - fw / 2 + 0.05, fspot.cz, nf, Math.min(8, 4 + W * 0.15));
  sprinkleCapped(ctx, frontStrip(ctx, plaza), 'office', 0.6, 5);
}

/* ------------------------------------------------------------ conjugado */

/**
 * Executa `fn` registrando o vértice mais alto (no espaço do lote) dos triângulos emitidos:
 * serve para balizar blocos montados por `rowBlock`, que só devolve a cota do topo.
 */
function trackPeak(b: MeshBuilder, fn: () => void): { x: number; y: number; z: number } {
  const peak = { x: 0, y: -Infinity, z: 0 };
  const tri = b.tri;
  const own = Object.prototype.hasOwnProperty.call(b, 'tri');
  b.tri = function (this: MeshBuilder, ...args: Parameters<MeshBuilder['tri']>) {
    for (const v of args.slice(0, 3) as [number, number, number][]) {
      const q = this.toLot(v[0], v[1], v[2]);
      if (q[1] > peak.y) { peak.x = q[0]; peak.y = q[1]; peak.z = q[2]; }
    }
    return tri.apply(this, args);
  };
  try {
    fn();
  } finally {
    if (own) b.tri = tri;
    else delete (b as { tri?: unknown }).tri;
  }
  return peak;
}

function rowOffice(ctx: Ctx): void {
  officeNight(ctx);
  const peak = trackPeak(ctx.b, () => rowBlock(ctx, { ground: 'lobby', baseFloors: 3 + ctx.L * 2, spread: 1, windows: ctx.style.highWindows === 'punched' ? 'ribbon' : undefined, tag: 'rowoff' }));
  // balizamento no ponto mais alto do bloco (caixa d'água, casa de máquinas) acima de 36 m
  topBeacons(ctx, { cx: peak.x, cz: peak.z, w: 0, d: 0 }, peak.y, peak.y, 'rowoff', true);
  sprinkleCapped(ctx, frontStrip(ctx), 'office', 0.5, 4);
}

/**
 * Bloco conjugado com volume superior recuado (coroamento comum aos lotes vizinhos).
 *
 * Gabarito: o volume superior só usa os andares que sobram até `p.maxFloors` (antes ele
 * somava L andares sobre o bloco e chegava a 10 no Rural/proibição de arranha-céus). Sem
 * sobra, fica só o bloco. O Rural continua com peso 0 neste arquétipo (`styles.ts`): mesmo
 * dentro do teto, um coroamento envidraçado de escritório não combina com a vila de 3–8
 * andares; o Rural fica com `off.row` e `off.rowGallery`.
 */
function skybridgeRow(ctx: Ctx): void {
  officeNight(ctx);
  const { b, pal, W, D, L } = ctx;
  // topo real das unidades (o gabarito ou a esbeltez podem ter cortado andares)
  const blockTop = rowBlock(ctx, { ground: 'lobby', baseFloors: 4 + L, spread: 0, windows: 'ribbon', tag: 'rowsky', roofKind: 'flat' });
  const blockFloors = ctx.stats.floors;
  const fh = ctx.style.floorHeight;
  // o volume superior é estrutural (tem área): existe em todos os LODs
  const upper = Math.min(L, ctx.p.maxFloors - blockFloors);
  if (L >= 2 && upper >= 1) {
    const r = ctx.rng.fork('rowsky-top');
    const y = blockTop + 0.85;
    const d = Math.min(D * 0.35, 10);
    const z = D / 2 - ctx.sidewalk - d / 2 - 3;
    const top = buildVolume(ctx, { cx: 0, cz: z, w: W, d, y0: y, floors: upper, fh, windows: 'curtain', blind: { left: true, right: true }, rng: r });
    const rt = roof(ctx, { cx: 0, cz: z, w: W, d, y: top, kind: 'flat', clutter: 0.4 });
    beam(b, [-W / 2, top + 0.6, z + d / 2], [W / 2, top + 0.6, z + d / 2], 0.15, pal.steel);
    neonRing(ctx, 0, top + 0.3, z, W - 0.2, d, ctx.rng.fork('crown-light').pick(CROWN_LIGHT));
    topBeacons(ctx, { cx: 0, cz: z, w: W, d }, top, rt, 'rowsky');
  }
  sprinkleCapped(ctx, frontStrip(ctx), 'office', 0.5, 4);
}

/**
 * Conjugado corporativo com galeria: térreo recuado atrás de uma colunata, pele de vidro colada
 * nas empenas e um dos três arranjos sorteados por lote (`fork('rowgal-layout')`):
 * - `flat`: bloco único com casa de máquinas;
 * - `setback`: o último terço recua 3 m da frente, com terraço;
 * - `split`: duas metades com alturas diferentes (lotes ≥ 2 células de testada).
 * N1 3–4 andares, N2 6–7, N3 10–11 (limitados pelo gabarito e pela esbeltez).
 */
function rowGallery(ctx: Ctx): void {
  officeNight(ctx);
  const { b, pal, W, D, L } = ctx;
  const r = ctx.rng.fork('rowgal');
  const rect = buildable(ctx, 0, Math.max(2, D * 0.18), 0);
  const d = Math.min(rect.d * r.range(0.75, 0.95), 20);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const fh = 3.6, gh = 4.4;
  const bonus = r.int(0, 1);
  const layouts: ('flat' | 'setback' | 'split')[] = W >= 16 ? ['flat', 'setback', 'split'] : ['flat', 'setback'];
  const layout = ctx.rng.fork('rowgal-layout').pick(layouts);
  const glass = shade(pal.glass, r.range(-0.04, 0.06));
  const frameC = r.chance(0.5) ? pal.wall2 : shade(pal.trim, -0.1);
  const halves = layout === 'split' ? [{ cx: -W / 4, w: W / 2, extra: 0 }, { cx: W / 4, w: W / 2, extra: -1 - r.int(0, 1) }] : [{ cx: 0, w: W, extra: 0 }];
  const total0 = [3, 6, 10][Math.min(3, L) - 1] + bonus;
  let peakTop = 0;
  halves.forEach((h, i) => {
    const total = Math.min(capFloors(ctx, total0 + h.extra), slenderFloors(Math.min(h.w, d), fh, gh - fh));
    const upperF = Math.max(1, total - 1);
    // térreo recuado 2 m (galeria) e colunata sob o balanço; em lote raso, sem recuo
    const rec = d >= 9 ? 2 : 0;
    const gd = d - rec;
    buildVolume(ctx, { cx: h.cx, cz: cz - rec / 2, w: h.w, d: gd, floors: 1, fh: gh, ground: 'lobby', groundFaces: ['front'], windows: 'curtain', wall: frameC, bands: false, blind: { left: true, right: true }, rng: r.fork(`g${i}`) });
    if (rec > 0) box(b, h.cx, gh - 0.3, cz + d / 2 - 1, h.w, 0.3, 2, shade(pal.concrete, -0.08), { bottom: true, top: false });
    if (rec > 0 && b.lod < 2) {
      const nc = Math.max(2, Math.round(h.w / 4));
      for (let c = 0; c < nc; c++) box(b, h.cx - h.w / 2 + (c + 0.5) * (h.w / nc), 0, cz + d / 2 - 0.35, 0.4, gh - 0.3, 0.4, frameC, { top: false });
    }
    const back = layout === 'setback' && upperF >= 3 ? Math.max(1, Math.round(upperF / 3)) : 0;
    let y = buildVolume(ctx, { cx: h.cx, cz, w: h.w, d, y0: gh, floors: upperF - back, fh, windows: 'curtain', glass, wall: frameC, bands: true, cornice: false, blind: { left: true, right: true }, rng: r.fork(`u${i}`) });
    let tz = cz, td = d;
    if (back > 0) {
      roof(ctx, { cx: h.cx, cz, w: h.w, d, y, kind: 'flat', clutter: 0, green: true, parapet: true });
      td = d - 3; tz = cz - 1.5;
      y = buildVolume(ctx, { cx: h.cx, cz: tz, w: h.w, d: td, y0: y + 0.25, floors: back, fh, windows: 'curtain', glass, wall: frameC, bands: true, cornice: false, blind: { left: true, right: true }, rng: r.fork(`s${i}`) });
    }
    const top = roof(ctx, { cx: h.cx, cz: tz, w: h.w, d: td, y, kind: 'flat', clutter: 0.5 });
    if (layout === 'flat' && b.lod < 2 && td > 6) box(b, h.cx, y + 0.25, tz - td * 0.2, Math.min(h.w * 0.5, 8), 2.2, Math.min(td * 0.35, 5), shade(frameC, -0.15));
    topBeacons(ctx, { cx: h.cx, cz: tz, w: h.w, d: td }, y, layout === 'flat' && b.lod < 2 ? Math.max(top, y + 2.45) : top, `rowgal${i}`);
    peakTop = Math.max(peakTop, top);
  });
  const backD = cz - d / 2 + D / 2;
  if (backD > 2) pave(ctx, 0, -D / 2 + backD / 2, W, backD, 0xb8b2a4);
  sprinkleCapped(ctx, frontStrip(ctx), 'office', 0.5, 4);
  void peakTop;
}

/* ------------------------------------------------------------ catálogo */

export const OFFICE: Archetype[] = [
  { id: 'off.small', name: 'Escritório pequeno', family: 'off.generic', rank: 0, zone: 'office', specs: ['generic'], levels: [1, 1], weight: 3, ground: 'lawn', build: smallOffice },
  { id: 'off.campus', name: 'Campus corporativo', zone: 'office', specs: ['generic'], levels: [1, 3], minW: 3, minD: 3, weight: 2, ground: 'lawn', build: campus },
  // N3 quando a torre não cabe maior no lote (esbeltez em lotes 2×N): o edifício continua crescendo
  { id: 'off.mid', name: 'Edifício corporativo médio', family: 'off.generic', rank: 1, zone: 'office', specs: ['generic'], levels: [2, 3], weight: 3, ground: 'paved', build: midOffice },
  { id: 'off.tower', name: 'Torre de escritórios', family: 'off.generic', rank: 2, highRise: true, zone: 'office', specs: ['generic'], levels: [3, 3], minW: 2, minD: 2, weight: 3, ground: 'paved', build: glassTower },
  { id: 'it.twist', name: 'Torre de TI torcida', zone: 'office', specs: ['itCluster'], minW: 2, minD: 2, weight: 2, ground: 'paved', build: itTwist },
  { id: 'it.taper', name: 'Torre de TI escalonada', zone: 'office', specs: ['itCluster'], minW: 2, minD: 2, weight: 2, ground: 'paved', build: itTaper },
  { id: 'it.split', name: 'Torres de TI com passarelas', zone: 'office', specs: ['itCluster'], minW: 3, minD: 2, weight: 2, ground: 'paved', build: itSplit },
  { id: 'fin.modular', name: 'Sede financeira modular', zone: 'office', specs: ['financial'], weight: 1, ground: 'paved', build: financial },
  { id: 'off.row', name: 'Escritórios conjugados', zone: 'office', specs: ['wallToWall'], weight: 3, ground: 'paved', build: rowOffice },
  { id: 'off.rowGallery', name: 'Escritórios conjugados com galeria', zone: 'office', specs: ['wallToWall'], weight: 3, ground: 'paved', build: rowGallery },
  { id: 'off.rowSky', name: 'Escritórios conjugados com coroamento', from: 'off.row', zone: 'office', specs: ['wallToWall'], levels: [2, 3], minD: 3, weight: 1, ground: 'paved', build: skybridgeRow },
];
