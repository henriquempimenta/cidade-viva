import type { Archetype } from '../catalog';
import { box, frame } from '../geom/primitives';
import { buildable, capFloors, growFloors, type Ctx } from '../grammar/context';
import { buildVolume } from '../grammar/facade';
import { bench, bike, dish, person, playground } from '../grammar/life';
import { roof } from '../grammar/roofs';
import { pave, parking, scatterTrees } from '../grammar/site';
import { slenderFloors } from '../grammar/slender';
import type { RoofKind } from '../styles';
import { shade } from '../styles';
import { doorOffset, heritagePlaque, LIFE_TRIS, lifeBudget, pediment, rowBlock, sprinkleCapped, type LifeBudget } from '../grammar/rowblock';
import { decoCrownStable, dressBalconies, highRoof, highWindows, numberedFace, roofTank, styleFacade, topBeacons, towerOnPodium, type TowerBody } from '../grammar/tower';

/* ---------------------------------------------------------------- vida de entrada */

/**
 * Entrada de prédio: bicicletário (2 bicicletas) ao lado da porta e um morador saindo,
 * na faixa entre a fachada (`frontZ`) e a calçada. Canal próprio. Só LOD0. Com `lb`, o
 * morador e cada bicicleta só entram se couberem no orçamento de vida (nessa ordem).
 */
function entranceLife(ctx: Ctx, x: number, frontZ: number, tag: string, lb?: LifeBudget): void {
  const { b } = ctx;
  const zEnd = ctx.D / 2 - 0.3;
  if (b.lod !== 0 || zEnd - frontZ < 1.2) return;
  const r = ctx.rng.fork(`entrance|${tag}`);
  const z = Math.min(zEnd - 0.3, frontZ + 1.0);
  const fits = (cost: number) => !lb || lb.take(cost);
  if (fits(LIFE_TRIS.person)) person(b, r, x - 1.2, z, { pose: 'walk', rotY: r.range(-0.5, 0.5) });
  const n = 2;
  const bx = x + 2.2;
  if (bx + n * 0.7 < ctx.W / 2 - 0.5) for (let i = 0; i < n && fits(LIFE_TRIS.bike); i++) bike(b, r.fork(i), bx + i * 0.7, Math.min(zEnd - 0.9, frontZ + 1.0), {});
}

/**
 * Parabólicas na laje (`y`) de um volume, junto à platibanda dos fundos. Só LOD0. `max` limita
 * a quantidade; com `lb`, cada parabólica só entra se couber no orçamento de vida.
 */
function roofDishes(ctx: Ctx, cx: number, cz: number, w: number, d: number, y: number, tag: string, max = 2, lb?: LifeBudget): void {
  if (ctx.b.lod !== 0 || w < 4 || d < 3) return;
  const r = ctx.rng.fork(`dishes|${tag}`);
  const n = Math.min(max, r.int(1, Math.min(2, Math.floor(w / 4))));
  for (let i = 0; i < n && (!lb || lb.take(LIFE_TRIS.dish)); i++) dish(ctx.b, r.fork(i), cx - w / 2 + (i + 0.5) * (w / n), cz - d / 2 + 0.9, { y0: y + 0.25 });
}

/* ---------------------------------------------------------------- alta densidade */

/**
 * Prédio sem elevador. Cresce um andar por nível; N2 ganha varandas e cornija.
 * Os sorteios de cada bloco vêm antes de qualquer decisão por nível.
 */
function walkup(ctx: Ctx): void {
  const { b, style, L, W, D } = ctx;
  const r = ctx.rng.fork('walkup');
  const rect = buildable(ctx, Math.max(0.8, D * 0.06), Math.max(2, D * 0.22), W >= 16 ? 1.5 : 0.6);
  const parts = rect.w > 20 ? 2 : 1;
  const gap = parts > 1 ? 2.5 : 0;
  const pw = (rect.w - gap * (parts - 1)) / parts;
  const bonus = Math.min(ctx.p.footprint.w, ctx.p.footprint.d) >= 3 ? 1 : 0;
  let maxD = 0;
  // vida só do LOD0 (entrada e parabólicas): desenhada no fim, quando o corpo já está pronto e
  // dá para medir o orçamento do lote (max(15 % do corpo, 120))
  const later: ((lb: LifeBudget) => void)[] = [];
  for (let i = 0; i < parts; i++) {
    const rr = r.fork(i);
    const u = { floors: rr.chance(0.5) ? 1 : 0, d: rr.range(0.75, 0.95), shop: rr.chance(0.3), tank: rr.chance(0.6) };
    const d = Math.min(rect.d * u.d, 16);
    maxD = Math.max(maxD, d);
    const floors = growFloors(ctx, 2 + L + u.floors + bonus, { fh: style.floorHeight, area: pw * d * parts });
    const cx = rect.cx - rect.w / 2 + pw / 2 + i * (pw + gap);
    const cz = rect.cz + rect.d / 2 - d / 2;
    const wall = i === 0 ? ctx.pal.wall : ctx.pal.wall2;
    const nf = Math.min(floors, slenderFloors(Math.min(pw, d), style.floorHeight));
    const balconies = ctx.eco || L >= 2 ? 'single' : 'none';
    const numbered = numberedFace(ctx);
    const y = buildVolume(ctx, {
      cx, cz, w: pw, d, floors: nf, wall, rng: rr.fork('vol'),
      windows: highWindows(ctx, rr.fork('win'), false), ground: u.shop ? 'shop' : 'door',
      balconies, cornice: L >= 2 || ctx.p.policies.historic ? true : undefined,
      blind: numbered && i === parts - 1 ? { [numbered]: true } : undefined,
    });
    const body: TowerBody = { cx, cz, w: pw, d, y0: 0, floors: nf, fh: style.floorHeight, balconies };
    dressBalconies(ctx, body, { clothes: true, tag: `walkup${i}` });
    // escada de incêndio (Internacional/Retrô) e número de empena (Coreano) no último bloco
    if (i === parts - 1) styleFacade(ctx, body, `walkup${i}`);
    const kind = style.id === 'european' ? 'mansard' : highRoof(ctx, rr.fork('roof'));
    roof(ctx, { cx, cz, w: pw, d, y, kind, ridge: 'x', waterTank: !ctx.eco && (style.id === 'international' || style.id === 'retroIndustrial') && u.tank, clutter: 0.5 });
    // parabólicas: no máximo 1 a cada 2 andares
    if (kind === 'flat' && nf >= 2) later.push((lb) => roofDishes(ctx, cx, cz, pw, d, y, `walkup${i}`, Math.floor(nf / 2), lb));
    const frontZ = cz + d / 2;
    if (!u.shop) {
      const doorX = cx + doorOffset(pw, style.bay);
      if (ctx.p.policies.historic && i === 0) {
        pediment(ctx, doorX, Math.min(2.6, style.floorHeight * 0.85) + 0.15, frontZ, 1.9, ctx.pal.trim);
        heritagePlaque(ctx, doorX + 1.35, 1.7, frontZ);
      }
      if (i === 0) later.unshift((lb) => entranceLife(ctx, doorX, frontZ, `walkup${i}`, lb));
    }
  }
  const backD = rect.cz - rect.d / 2 + D / 2 + (rect.d - maxD);
  let yardLife = 0;
  if (b.lod < 2 && backD > 4) {
    // quintal dos fundos: varal e vida antes das árvores (as árvores não ocupam lugar)
    const t0 = b.triangleCount();
    sprinkleCapped(ctx, { cx: 0, cz: -D / 2 + backD / 2, w: W - 1, d: backD - 1 }, 'residential', 0.3, 1);
    yardLife = b.triangleCount() - t0;
    scatterTrees(ctx, 0, -D / 2 + backD / 2, W - 2, backD - 1, Math.round(W / 8), ['round'], 'walkup');
  }
  if (b.lod === 0) {
    const lb = lifeBudget(b.triangleCount() - yardLife);
    lb.take(yardLife);
    for (const f of later) f(lb);
  }
}

/** Bloco laminar: +2 andares por nível; N3 varandas contínuas; N4 cobertura verde com pérgola. */
function slab(ctx: Ctx): void {
  const { b, pal, style, L, W, D } = ctx;
  const r = ctx.rng.fork('slab');
  const u = { floors: r.int(3, 5), w: r.range(0.85, 1), z: r.next(), balc: r.chance(0.5) };
  const rect = buildable(ctx, D * 0.12, D * 0.12, Math.max(1, W * 0.06));
  const w = rect.w * u.w;
  let d = Math.min(rect.d * 0.55, 14);
  const floors = growFloors(ctx, u.floors + L * 2, { fh: style.floorHeight, area: w * d });
  // gabarito limitado (proibição de arranha-céus): engrossa a lâmina em vez de encolher
  if (ctx.grow && floors * w * d < ctx.grow.minArea) d = Math.min(rect.d * 0.9, ctx.grow.minArea / (w * floors) + 0.01);
  const cz = rect.cz + rect.d / 2 - d / 2 - u.z * rect.d * 0.1;
  const nf = Math.min(floors, slenderFloors(Math.min(w, d), style.floorHeight));
  const balconies = L >= 3 || u.balc || ctx.eco ? 'continuous' : 'single';
  const numbered = numberedFace(ctx);
  const y = buildVolume(ctx, {
    cx: rect.cx, cz, w, d, floors: nf, windows: highWindows(ctx, r.fork('win'), false), ground: 'lobby', rng: r.fork('vol'),
    balconies, blind: numbered ? { [numbered]: true } : undefined,
  });
  const body: TowerBody = { cx: rect.cx, cz, w, d, y0: 0, floors: nf, fh: style.floorHeight, balconies };
  dressBalconies(ctx, body, { clothes: true, green: ctx.eco && L >= 3, tag: 'slab' });
  styleFacade(ctx, body, 'slab');
  let peak = roof(ctx, { cx: rect.cx, cz, w, d, y, kind: 'flat', clutter: 0.6, solar: ctx.eco, green: ctx.eco || L >= 4 });
  // caixa d'água na ponta da lâmina (a pérgola fica no meio)
  const tankS = Math.min(1, (d - 1.6) / 3);
  if (tankS > 0.45) peak = Math.max(peak, roofTank(ctx, rect.cx + (w / 2 - 1.7 * tankS - 0.4) * (u.z > 0.5 ? 1 : -1), y + 0.25, cz, tankS));
  roofDishes(ctx, rect.cx, cz, w * 0.5, d, y, 'slab');
  // pérgola no terraço: marca do N4+ e, com gabarito limitado, o que mantém a silhueta crescendo
  if (L >= 4 || (ctx.grow && ctx.grow.minHeight > y + 0.25)) {
    const ph = Math.max(2.6, (ctx.grow?.minHeight ?? 0) - y - 0.45);
    const gw = Math.min(w * 0.5, 14), gd = Math.max(1, d * 0.5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, rect.cx + sx * gw / 2, y + 0.25, cz + sz * gd / 2, 0.2, ph, 0.2, pal.trim);
    frame(b, rect.cx, y + 0.25 + ph, cz, gw, gd, 0.25, 0.2, pal.trim);
    peak = Math.max(peak, y + 0.5 + ph);
  }
  topBeacons(ctx, { cx: rect.cx, cz, w, d }, y, peak, 'slab');
  entranceLife(ctx, rect.cx, cz + d / 2, 'slab');
  const backZ0 = -D / 2 + 0.5, backZ1 = cz - d / 2 - 0.5;
  if (backZ1 - backZ0 > 11 && W >= 16) {
    // pátio dos fundos: playground ao lado do estacionamento
    const pz = backZ1 - 2;
    if (b.lod < 2) pave(ctx, -W / 2 + 4, pz, 6, 4, 0xc8b58f);
    playground(b, ctx.rng.fork('slab-play'), -W / 2 + 4, pz);
    parking(ctx, 0, (backZ0 + backZ1 - 4.5) / 2, W - 2, backZ1 - backZ0 - 4.5, 0.7);
  } else if (backZ1 - backZ0 > 6) parking(ctx, 0, (backZ0 + backZ1) / 2, W - 2, backZ1 - backZ0, 0.7);
  else scatterTrees(ctx, 0, (backZ0 + backZ1) / 2, W - 2, Math.max(1, backZ1 - backZ0), 2, ['round'], 'slab-back');
  scatterTrees(ctx, -W / 2 + 2, cz + d / 2 + 2, 3, 3, 1, ['round'], 'slab-front');
}

function tower(ctx: Ctx): void {
  const { L } = ctx;
  const r = ctx.rng.fork('towerFloors');
  const size = Math.sqrt(Math.min(ctx.p.footprint.w, ctx.p.footprint.d) / 2);
  const u = r.next();
  const base = L <= 3 ? 9 + 4 * u : L === 4 ? 13 + 7 * u : 19 + 11 * u;
  const floors = capFloors(ctx, base * size);
  const t = ctx.style.tower;
  // torre residencial: nunca pele de vidro; sempre varandas (do estilo, ou sorteadas)
  const podiumFloors = r.int(1, 2), ground = r.chance(0.3) ? 'shop' as const : 'lobby' as const;
  const windows = highWindows(ctx, r, false);
  const balconies = ctx.eco ? 'continuous' : t && t.balcony !== 'none' ? t.balcony : r.chance(0.5) ? 'continuous' : 'single';
  const top = towerOnPodium(ctx, {
    floors, podiumFloors, ground, windows, balconies, litCrown: L >= 5,
    podiumWindows: ctx.style.highWindows === 'curtain' ? 'ribbon' : 'punched',
    styleTower: true, clothes: true, greenBalconies: ctx.eco && L >= 3, waterTank: true, beacon: true,
  });
  const fz = buildable(ctx, 1, 1, 1);
  entranceLife(ctx, fz.cx, fz.cz + fz.d / 2, 'tower');
  void top;
}

function twinTowers(ctx: Ctx): void {
  const { L, W, style } = ctx;
  const r = ctx.rng.fork('twin');
  const rect = buildable(ctx, 1, 1, 1);
  const podium = buildVolume(ctx, { cx: rect.cx, cz: rect.cz, w: rect.w, d: rect.d * 0.8, floors: 2, ground: 'shop', windows: 'punched', wall: ctx.pal.wall2, bands: false });
  roof(ctx, { cx: rect.cx, cz: rect.cz, w: rect.w, d: rect.d * 0.8, y: podium, kind: 'flat', green: true, clutter: 0 });
  const tw = Math.min(rect.w * 0.36, 16), td = Math.min(rect.d * 0.5, 16);
  const ua = r.fork(1).next(), ratio = r.fork(-1).range(0.75, 0.95);
  // a torre mais alta (s = 1) define a altura; a outra tem 75–95% dos andares
  const tall = growFloors(ctx, (L <= 4 ? 14 + 7 * ua : 20 + 11 * ua) - 2, {
    fh: style.floorHeight, area: tw * td * (1 + ratio) * 0.98, y0: podium + 0.25, otherArea: rect.w * rect.d * 0.8 * 2,
  });
  for (const s of [-1, 1]) {
    const rr = r.fork(s);
    const n = s === 1 ? tall : Math.max(1, Math.round(tall * ratio));
    const cx = rect.cx + s * (rect.w / 2 - tw / 2 - W * 0.04);
    const nf = Math.min(n, slenderFloors(Math.min(tw, td), ctx.style.floorHeight, podium + 0.25));
    const numbered = numberedFace(ctx);
    const y = buildVolume(ctx, {
      cx, cz: rect.cz - 1, w: tw, d: td, y0: podium + 0.25, floors: nf, windows: highWindows(ctx, rr.fork('win'), false), balconies: 'continuous', rng: rr.fork('vol'),
      blind: numbered ? { [numbered]: true } : undefined,
    });
    const body: TowerBody = { cx, cz: rect.cz - 1, w: tw, d: td, y0: podium + 0.25, floors: nf, fh: style.floorHeight, balconies: 'continuous' };
    dressBalconies(ctx, body, { clothes: true, green: ctx.eco, tag: `twin${s}` });
    styleFacade(ctx, body, `twin${s}`);
    const crown = style.tower?.crown;
    let peak: number;
    if (crown === 'mansard') peak = roof(ctx, { cx, cz: rect.cz - 1, w: tw, d: td, y, kind: 'mansard', ridge: 'x' });
    else {
      peak = roof(ctx, { cx, cz: rect.cz - 1, w: tw, d: td, y, kind: 'flat', clutter: 0.4, solar: ctx.eco, green: crown === 'garden' ? true : undefined, waterTank: style.tower?.waterTank === 'wood' });
      if (crown === 'fan') peak = Math.max(peak, decoCrownStable(ctx, cx, y + 0.25, rect.cz - 1, tw, td));
      else if (style.tower?.waterTank !== 'wood') peak = Math.max(peak, roofTank(ctx, cx - s * (tw / 2 - 2.1), y + 0.25, rect.cz - 1 - td / 2 + 2.1, 1));
    }
    topBeacons(ctx, { cx, cz: rect.cz - 1, w: tw, d: td }, y, peak, `twin${s}`, crown === 'mansard');
  }
  entranceLife(ctx, rect.cx, rect.cz + rect.d * 0.4, 'twin');
}

function courtyard(ctx: Ctx): void {
  const { L, W, D, style } = ctx;
  const r = ctx.rng.fork('courtyard');
  const rect = buildable(ctx, 0.5, 1.0, ctx.wallToWall ? 0 : 0.8);
  const depth = Math.min(10, rect.w * 0.3, rect.d * 0.35);
  // sucessor do prédio sem elevador: alcança a altura e a área do nível anterior (ctx.grow)
  const floors = growFloors(ctx, 3 + L + r.int(0, 1), { fh: style.floorHeight, area: rect.w * depth + 2 * depth * (rect.d - depth) });
  const kind: RoofKind = style.id === 'european' ? r.weighted([['mansard', 2], ['gable', 2]]) : highRoof(ctx, r);
  const frontZ = rect.cz + rect.d / 2;
  const windows = highWindows(ctx, r, false);
  // ala frontal (contínua)
  let y = buildVolume(ctx, { cx: rect.cx, cz: frontZ - depth / 2, w: rect.w, d: depth, floors, windows, ground: 'door', rng: r.fork('f') });
  roof(ctx, { cx: rect.cx, cz: frontZ - depth / 2, w: rect.w, d: depth, y, kind, ridge: 'x', clutter: 0.2 });
  // alas laterais
  const sd = rect.d - depth;
  for (const s of [-1, 1]) {
    const cx = rect.cx + s * (rect.w / 2 - depth / 2);
    const cz = frontZ - depth - sd / 2 + 0.02;
    y = buildVolume(ctx, { cx, cz, w: depth, d: sd, floors, windows, blind: { front: true }, wall: shade(ctx.pal.wall, s * 0.03), rng: r.fork(`s${s}`) });
    roof(ctx, { cx, cz, w: depth, d: sd, y, kind: kind === 'mansard' ? 'mansard' : kind, ridge: 'z', clutter: 0.2 });
  }
  // pátio interno
  const iw = rect.w - depth * 2, id = sd;
  if (iw > 2) {
    const pz = frontZ - depth - id / 2;
    pave(ctx, rect.cx, pz, iw, id, 0xc8c2b0);
    // pátio da quadra: playground e bancos no meio, árvores no fundo, moradores
    if (iw > 6 && id > 6) {
      const pr = r.fork('patio');
      playground(ctx.b, pr, rect.cx, pz + id * 0.15);
      ctx.occupied.push({ cx: rect.cx, cz: pz + id * 0.15, w: 4.6, d: 3.2 });
      for (const sx of [-1, 1]) {
        const bx = rect.cx + sx * Math.min(iw / 2 - 1.2, 3.6);
        bench(ctx.b, pr.fork(sx), bx, pz + id * 0.15, { rotY: -sx * Math.PI / 2 });
        ctx.occupied.push({ cx: bx, cz: pz + id * 0.15, w: 0.8, d: 1.9 });
      }
      sprinkleCapped(ctx, { cx: rect.cx, cz: pz, w: iw - 0.6, d: id - 0.6 }, 'park', 0.4, 3);
      scatterTrees(ctx, rect.cx, pz - id * 0.3, iw, id * 0.35, Math.max(1, Math.round((iw * id) / 120)), ['round']);
    } else scatterTrees(ctx, rect.cx, pz, iw, id, Math.max(1, Math.round((iw * id) / 50)), ['round']);
  }
  // varais nas sacadas da ala frontal e parabólicas na cobertura
  if (kind === 'flat') roofDishes(ctx, rect.cx, frontZ - depth / 2, rect.w * 0.6, depth, y, 'courtyard');
  void W;
  void D;
}

/* ---------------------------------------------------------------- conjugado */

function rowResidential(ctx: Ctx): void {
  rowBlock(ctx, { ground: 'door', baseFloors: 2 + ctx.L, spread: 1, tag: 'rowres' });
}

/* ---------------------------------------------------------------- catálogo */

const RES_SPECS = ['generic', 'selfSufficient'] as const;

export const RESIDENTIAL_HIGH: Archetype[] = [
  // N3–N5 só quando nenhum sucessor cabe maior no lote (lote raso, 1×N com gabarito): o prédio continua crescendo
  { id: 'res.walkup', name: 'Prédio sem elevador', family: 'res.high', rank: 0, zone: 'residential', specs: [...RES_SPECS], densities: ['high'], levels: [1, 5], weight: 3, ground: 'lawn', build: walkup },
  { id: 'res.slab', name: 'Bloco laminar', family: 'res.high', rank: 1, zone: 'residential', specs: [...RES_SPECS], densities: ['high'], levels: [2, 4], minW: 2, weight: 2, ground: 'lawn', build: slab },
  { id: 'res.tower', name: 'Torre residencial', family: 'res.high', rank: 2, highRise: true, zone: 'residential', specs: [...RES_SPECS], densities: ['high'], levels: [3, 5], minW: 2, minD: 2, weight: 3, ground: 'paved', build: tower },
  { id: 'res.twin', name: 'Torres gêmeas', family: 'res.high', rank: 3, highRise: true, zone: 'residential', specs: [...RES_SPECS], densities: ['high'], levels: [4, 5], minW: 4, minD: 3, weight: 1, ground: 'paved', build: twinTowers },
  { id: 'res.courtyard', name: 'Quadra com pátio', from: 'res.walkup', zone: 'residential', specs: [...RES_SPECS], densities: ['high'], levels: [2, 5], minW: 3, minD: 3, weight: 1, styles: ['european', 'artDeco'], ground: 'paved', build: courtyard },
  { id: 'res.row', name: 'Bloco residencial conjugado', zone: 'residential', specs: ['wallToWall'], weight: 3, ground: 'paved', build: rowResidential },
  { id: 'res.rowCourt', name: 'Quadra conjugada com pátio', from: 'res.row', zone: 'residential', specs: ['wallToWall'], levels: [3, 5], minW: 3, minD: 3, weight: 1, ground: 'paved', build: courtyard },
];
