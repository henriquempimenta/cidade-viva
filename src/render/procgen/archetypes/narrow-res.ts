import type { Archetype } from '../catalog';
import { box } from '../geom/primitives';
import { capFloors, type Ctx } from '../grammar/context';
import { type GroundFloor } from '../grammar/facade';
import { roof } from '../grammar/roofs';
import type { Rng } from '../rng';
import type { RoofKind } from '../styles';
import { vary } from '../styles';
import { highWindows } from '../grammar/tower';
import { bench, bike, clothesline, person } from '../grammar/life';
import { bush, tree } from '../grammar/props';
import { doorOffset, LIFE_TRIS, lifeBudget } from '../grammar/rowblock';
import { layout, pair, ridgeOf, sacadas, stack, type Layout, type Unit } from './narrow';

/* ------------------------------------------------------------ vida (pacote D no pencil) */

/** Roupas penduradas no guarda-corpo das sacadas (mesma paleta das varandas das torres). */
const LAUNDRY = [0xc0392b, 0x2e6da4, 0xf2c14e, 0xe8e4da, 0x3f7a4f, 0xe88fb4, 0x7a3f6e, 0xe07b39];

/**
 * Roupa no guarda-corpo das sacadas de `sacadas` (mesmos andares e largura; só LOD0; ao menos
 * uma sacada com roupa). É o
 * `dressBalconies({ clothes: true })` das torres adaptado às sacadas rasas do pencil, que ficam
 * só na frente, centradas e em andares alternados (as varandas que `dressBalconies` percorre
 * são as de `buildVolume`, em outra posição). Canal próprio; 2 triângulos por peça, ≤ 24 peças.
 */
function sacadaClothes(
  ctx: Ctx, u: Unit, frontZ: number, y0: number, floors: number, fh: number, o: { depth: number; alt?: boolean; from?: number },
): void {
  const { b } = ctx;
  const r = ctx.rng.fork(`sacada-clothes|${u.i}`);
  const bw = Math.min(u.w - 1.4, 4.6);
  if (b.lod !== 0 || o.depth <= 0 || bw < 1.2) return;
  const z = frontZ + o.depth + 0.01;
  const from = o.from ?? 1;
  // ao menos uma sacada com roupa (a mais baixa sorteada), as outras com 50 % de chance
  let sure = r.int(from, Math.max(from, floors - 1));
  if (o.alt && sure % 2 === 0) sure = sure > from ? sure - 1 : sure + 1;
  let pieces = 0;
  for (let f = from; f < floors && pieces < 24; f++) {
    if (o.alt && f % 2 === 0) continue;
    if (!r.chance(0.5) && f !== sure) continue;
    const y = y0 + f * fh + 1.0;
    const k = r.int(1, bw > 3 ? 3 : 2);
    for (let i = 0; i < k; i++, pieces++) {
      const w = r.range(0.35, 0.7), h = r.range(0.4, 0.7);
      const x = u.cx + r.range(-bw / 2 + w / 2 + 0.1, bw / 2 - w / 2 - 0.1);
      b.quad([x - w / 2, y - h, z], [x + w / 2, y - h, z], [x + w / 2, y, z], [x - w / 2, y, z], r.pick(LAUNDRY));
    }
  }
}

/**
 * Quintal dos fundos do pencil (lote fundo): banco encostado no muro do fundo, varal perto do
 * prédio e árvores nos cantos livres, sem sobreposição. Substitui o `backyard` genérico (que só
 * tinha árvores). Retorna os triângulos de vida (`life.ts`) desenhados neste LOD.
 */
function pencilYard(ctx: Ctx, r: Rng, lay: Layout): number {
  const { W, D, b, pal } = ctx;
  const z0 = -D / 2 + 0.3, z1 = lay.backZ - 0.3;
  const yd = z1 - z0;
  if (b.lod >= 2 || yd < 3.2) return 0;
  const t0 = b.triangleCount();
  const lr = r.fork('yard-life');
  // banco no fundo, voltado para o prédio, do lado esquerdo
  const bx = -W / 2 + 0.4 + 0.9;
  bench(b, lr.fork('bench'), bx, z0 + 0.4, {});
  if (lr.chance(0.4)) person(b, lr.fork('sit'), bx + lr.range(-0.4, 0.4), z0 + 0.4, { pose: 'sit' });
  // varal ao longo de X, a 1 m dos fundos do prédio, do lado direito
  const len = Math.min(4, W - 2.4);
  if (len >= 2) clothesline(b, lr.fork('line'), W / 2 - 0.4 - len / 2, z1 - 0.9, { length: len });
  const life = b.triangleCount() - t0;
  // árvores: canto do fundo à direita e, em quintal fundo, uma no meio à esquerda
  const h = r.range(2.6, 3.4), rad = h * 0.34 + 0.15;
  const kind = r.pick(['round', 'poplar'] as const);
  if (yd >= 4.6) tree(b, pal, W / 2 - 0.3 - rad, z0 + rad, h, kind);
  else bush(b, pal, W / 2 - 1.0, z0 + 0.7, 0.6);
  if (yd > 7) tree(b, pal, -W / 2 + 0.3 + rad, (z0 + 1.2 + z1 - 1.4) / 2, h * 0.9, 'round');
  if (yd > 5) bush(b, pal, -W / 2 + 0.9, z1 - 0.8, 0.6);
  return life;
}

/**
 * Vida na entrada de cada unidade (só LOD0): morador na porta e bicicleta encostada na
 * fachada, por prioridade e só enquanto couberem no orçamento `lb`.
 */
function pencilEntrance(ctx: Ctx, lay: Layout, grounds: string[], lb: ReturnType<typeof lifeBudget>): void {
  const { b, D, style } = ctx;
  if (b.lod !== 0) return;
  const zp = Math.min(lay.frontZ + 0.6, D / 2 - 0.4);
  const doors = lay.units.map((u) => u.cx + (grounds[u.i] === 'door' ? doorOffset(u.w, style.bay) : 0));
  // primeiro uma pessoa por unidade; depois as bicicletas
  for (const u of lay.units) {
    if (!lb.take(LIFE_TRIS.person)) break;
    const r = ctx.rng.fork(`pencil-entrance|${u.i}`);
    const side = doors[u.i] > u.cx ? -1 : 1;
    person(b, r, doors[u.i] + side * 0.7, zp, { rotY: r.range(-0.6, 0.6) });
  }
  for (const u of lay.units) {
    if (grounds[u.i] === 'garage' || u.w < 4.4) continue;
    if (!lb.take(LIFE_TRIS.bike)) break;
    const r = ctx.rng.fork(`pencil-bike|${u.i}`);
    const side = doors[u.i] > u.cx ? 1 : -1;
    const x = Math.max(u.cx - u.w / 2 + 1.0, Math.min(u.cx + u.w / 2 - 1.0, doors[u.i] + side * 1.5));
    bike(b, r, x, lay.frontZ + 0.4, { rotY: Math.PI / 2 });
  }
}

/* ------------------------------------------------------------ residencial alta */

/**
 * Prédio estreito ("pencil building") / sobrado vertical de 3–8 andares com sacadas, roupa
 * nas sacadas, gente e bicicleta na entrada e quintal com banco, varal e árvores (lote fundo).
 */
function pencil(ctx: Ctx): void {
  const { style, pal, L, b } = ctx;
  const r = ctx.rng.fork('pencil');
  // sorteios independentes do nível (evolução: o mesmo prédio cresce)
  const balc = L >= 2 || ctx.eco || r.fork('balc').chance(0.4);
  const depth = balc ? (L >= 4 ? 1.0 : 0.8) : 0;
  const lay = layout(ctx, r, { front: depth + 0.3, back: ctx.D > 12 ? 3 : 0.5, maxD: 4 + 3.5 * ctx.p.footprint.d });
  const fh = style.floorHeight;
  const windows = highWindows(ctx, r.fork('win'), false);
  const roofPick = (rr: Rng): RoofKind => {
    if (ctx.eco) return rr.chance(0.6) ? 'flat' : 'shed';
    switch (style.id) {
      case 'european': return rr.weighted([['mansard', 3], ['gable', 2]]);
      case 'countryside': return 'gable';
      case 'midCentury': case 'modern': return rr.weighted([['flat', 2], ['shed', 1]]);
      case 'international': case 'retroIndustrial': return rr.weighted([['flat', 3], ['gable', 1]]);
      default: return 'flat';
    }
  };
  const grounds: string[] = [];
  for (const u of lay.units) {
    const rr = u.r;
    const v = {
      floors: rr.int(0, 1), garage: rr.chance(0.5), shop: rr.chance(0.25), wood: rr.chance(0.5),
      wall: vary(rr.fork('wall').pick(style.walls), rr.fork('wallv'), style.hueJitter * 1.5), woodC: vary(pal.wood, rr.fork('woodv'), 0.04),
      sign: rr.pick(style.accents), awning: rr.chance(0.6) ? rr.pick(style.accents) : null, pent: rr.chance(0.7), tank: rr.chance(0.5), chimney: rr.chance(0.4),
    };
    const floors = capFloors(ctx, 2 + L + v.floors);
    const ground: GroundFloor = lay.deep && (style.id === 'korean' || style.id === 'modern') && v.garage ? 'garage' : v.shop ? 'shop' : 'door';
    const wall = ctx.eco && v.wood ? v.woodC : lay.units.length > 1 ? v.wall : pal.wall;
    const kind = roofPick(rr.fork('roof'));
    const res = stack(ctx, u, lay, {
      floors, fh, ground, windows, wall, sign: ground === 'shop' ? v.sign : undefined,
      awning: ground === 'shop' ? v.awning : null,
      // cobertura recuada só quando não há caixa d'água (ela iria para o telhado menor e baixaria a silhueta)
      penthouse: L >= 4 && kind === 'flat' && v.pent && !ctx.eco && !((style.id === 'international' || style.id === 'retroIndustrial') && v.tank), shutters: style.shutters, blindBack: !lay.deep,
    });
    grounds[u.i] = ground;
    if (balc) {
      const so = { depth, alt: L < 3, from: res.bodyY0 > 0 ? 0 : 1 };
      sacadas(ctx, u, lay.frontZ, res.bodyY0, res.bodyFloors, fh, { ...so, glassRail: style.id === 'modern' || style.id === 'korean', flowers: style.id === 'european' || style.id === 'countryside' });
      sacadaClothes(ctx, u, lay.frontZ, res.bodyY0, res.bodyFloors, fh, so);
    }
    const top = roof(ctx, {
      cx: u.cx, cz: res.roofCz, w: res.roofW, d: res.roofD, y: res.roofY, kind, ridge: ridgeOf(lay), overhang: 0.15, clutter: 0.25,
      waterTank: kind === 'flat' && (style.id === 'international' || style.id === 'retroIndustrial') && v.tank, chimney: kind === 'gable' && v.chimney,
    });
    // Art Déco: coroamento escalonado na fachada
    if (style.steppedCrown && kind === 'flat' && b.lod < 2) box(b, u.cx, res.roofY, lay.frontZ - 0.6, u.w * 0.4, 1.6, 0.6, pal.trim);
    void top;
  }
  // vida: quintal (banco, varal, árvores) e entrada (morador, bicicleta), dentro do orçamento
  // de vida do lote, max(15 % do corpo, 120): o quintal (76 triângulos) sempre cabe
  const yardLife = pencilYard(ctx, r, lay);
  const lb = lifeBudget(b.triangleCount() - yardLife);
  lb.take(yardLife);
  pencilEntrance(ctx, lay, grounds, lb);
}

const RES = ['generic', 'selfSufficient'] as const;

export const NARROW_RES: Archetype[] = [
  ...pair({ id: 'res.pencil', name: 'Prédio estreito com sacadas', rowName: 'Fileira de prédios estreitos', zone: 'residential', specs: [...RES], densities: ['high'], weight: 4, family: 'res.high', rank: 1.5, levels: [3, 5], ground: 'lawn', build: pencil }),
];
