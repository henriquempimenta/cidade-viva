import type { MatGroup, V3 } from '../geom/MeshBuilder';
import { box, onFace } from '../geom/primitives';
import type { Rng } from '../rng';
import type { RoofKind, WindowKind } from '../styles';
import { shade, vary } from '../styles';
import { buildable, capFloors, type Ctx } from './context';
import { buildVolume, type Face } from './facade';
import { bike, dish, person, sprinkle, type SprinkleKind } from './life';
import { roof } from './roofs';
import { pave } from './site';
import { slenderFloors } from './slender';

/* ------------------------------------------------------------------ marcas reutilizáveis */

/**
 * Placa de patrimônio histórico (azul, com moldura) na fachada, centrada em (x, y) e voltada
 * para +Z no plano `z` da parede. Só LOD0/1. ~12 triângulos.
 */
export function heritagePlaque(ctx: Ctx, x: number, y: number, z: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  box(b, x, y - 0.3, z + 0.03, 0.62, 0.6, 0.06, 0xd8c690, { back: false, bottom: false });
  if (b.lod === 0) b.quad([x - 0.25, y - 0.24, z + 0.065], [x + 0.25, y - 0.24, z + 0.065], [x + 0.25, y + 0.24, z + 0.065], [x - 0.25, y + 0.24, z + 0.065], 0x1f4e8c);
}

/**
 * Ornamento preservado sobre uma porta (frontão triangular com cimalha), voltado para +Z no
 * plano `z`. Base em `y`, largura `w`. Projeta 0,25 m. ~10 triângulos.
 */
export function pediment(ctx: Ctx, x: number, y: number, z: number, w: number, color: number): void {
  const { b } = ctx;
  if (b.lod >= 2) return;
  box(b, x, y, z + 0.12, w, 0.18, 0.25, color, { back: false, bottom: true });
  const h = w * 0.28, zf = z + 0.2;
  b.tri([x - w / 2, y + 0.18, zf], [x + w / 2, y + 0.18, zf], [x, y + 0.18 + h, zf], shade(color, 0.05));
  b.quad([x - w / 2, y + 0.18, zf], [x, y + 0.18 + h, zf], [x, y + 0.18 + h, z], [x - w / 2, y + 0.18, z], color, 'base', [x, y, z - 1]);
  b.quad([x, y + 0.18 + h, zf], [x + w / 2, y + 0.18, zf], [x + w / 2, y + 0.18, z], [x, y + 0.18 + h, z], color, 'base', [x, y, z - 1]);
}

/**
 * `sprinkle` com teto de itens: a densidade `amount` cai em retângulos grandes para que não
 * passem de `maxItems` adereços (orçamento de triângulos da camada de vida).
 */
export function sprinkleCapped(ctx: Ctx, rect: { cx: number; cz: number; w: number; d: number }, kind: SprinkleKind, amount: number, maxItems: number): number {
  const area = Math.max(1e-6, rect.w * rect.d);
  return sprinkle(ctx, rect, kind, Math.min(amount, (maxItems * 25) / area));
}

/* ------------------------------------------------------------------ orçamento de vida */

/** Piso do orçamento de vida por lote (triângulos): vale para prédios pequenos. */
export const LIFE_FLOOR_TRIS = 120;
/** Fração do corpo do edifício permitida para a vida (3ª revisão: max(15 %, 120) por lote). */
export const LIFE_SHARE = 0.15;
/**
 * Triângulos (LOD0) dos adereços de `life.ts` usados nos orçamentos; `person` é o pior caso
 * entre as poses. Conferidos contra `life.ts` em `test/r3fix-zones.test.ts`.
 */
export const LIFE_TRIS = { person: 38, bike: 52, bench: 38, clothesline: 38, dish: 44, mailbox: 24, trampoline: 48 } as const;

/** Orçamento de vida de um lote (ver `lifeBudget`). */
export interface LifeBudget {
  /** Teto (triângulos). */
  readonly cap: number;
  /** Quanto ainda cabe. */
  left(): number;
  /** Reserva `cost` triângulos se couberem; retorna se coube. */
  take(cost: number): boolean;
}

/**
 * Orçamento de vida por lote: teto `max(15 % × body, 120)` triângulos. Passe em `body` uma
 * estimativa por baixo do corpo (por exemplo, `b.triangleCount()` depois de construir os
 * volumes): o teto só pode ficar menor que o real, nunca maior. Com `body = 0`, o teto é o
 * piso fixo (decisão igual em todos os LODs).
 */
export function lifeBudget(body = 0): LifeBudget {
  const cap = Math.max(LIFE_FLOOR_TRIS, LIFE_SHARE * body);
  let spent = 0;
  return {
    cap,
    left: () => cap - spent,
    take(cost: number) {
      if (spent + cost > cap) return false;
      spent += cost;
      return true;
    },
  };
}

/** Posição (X local, a partir do centro da face) da porta que `buildVolume` desenha com `ground: 'door'`. */
export function doorOffset(span: number, bay: number): number {
  const n = Math.max(1, Math.round((span - 0.6) / bay));
  const pitch = (span - 0.4) / n;
  return -span / 2 + 0.2 + (Math.floor(n / 2) + 0.5) * pitch;
}

/** Cores dos murais de empena (grafite): saturadas, para destacar na empena cega. */
const MURAL = [0xe94f37, 0xf2c14e, 0x2e86ab, 0x3bb273, 0x7768ae, 0xff8fab, 0x1b998b, 0xf46036];

/**
 * Mural de 3 quads coloridos numa empena cega (face `face` do retângulo), do térreo até
 * perto do topo: um painel de fundo e duas formas sobrepostas. 6 triângulos.
 */
export function gableMural(ctx: Ctx, r: Rng, rect: { cx: number; cz: number; w: number; d: number }, face: Face, H: number): void {
  const { b } = ctx;
  if (b.lod >= 2 || H < 4) return;
  const c = [r.pick(MURAL), r.pick(MURAL), r.pick(MURAL)];
  if (c[1] === c[0]) c[1] = MURAL[(MURAL.indexOf(c[0]) + 3) % MURAL.length];
  const u = r.range(-0.15, 0.15), hTop = Math.min(H - 0.8, r.range(0.6, 0.85) * H);
  onFace(b, rect, face, 0, (span) => {
    const q = (x0: number, x1: number, y0: number, y1: number, z: number, col: number) =>
      b.quad([x0 * span, y0, z], [x1 * span, y0, z], [x1 * span, y1, z], [x0 * span, y1, z], col);
    q(-0.42, 0.42, 0.4, hTop, 0.04, c[0]);
    q(-0.3 + u, 0.05 + u, hTop * 0.25, hTop * 0.85, 0.06, c[1]);
    q(-0.05 + u, 0.3 + u, hTop * 0.1, hTop * 0.55, 0.08, c[2]);
  });
}

/* ------------------------------------------------------------------ esquina com chanfro */

/**
 * Unidade de esquina com chanfro de 45° na frente (lado `side`: -1 esquerda, +1 direita):
 * dois volumes (o corpo recuado e a faixa da frente) mais a face diagonal com vitrine no
 * térreo, janelas nos andares e letreiro. A lateral da esquina também ganha loja no térreo.
 * Retorna a cota do topo.
 */
function chamferUnit(
  ctx: Ctx, rr: Rng, o: { cx: number; cz: number; w: number; d: number; floors: number; wall: number; windows: WindowKind; side: -1 | 1; otherBlind: boolean; sign: number; awning: number | null },
): number {
  const { b, pal, style } = ctx;
  const fh = style.floorHeight;
  const { cx, cz, w, d, side } = o;
  const c = Math.min(3, w * 0.35, d * 0.3);
  const x0 = cx - w / 2, x1 = cx + w / 2, z1 = cz + d / 2, z0 = cz - d / 2;
  const sideFace: Face = side < 0 ? 'left' : 'right';
  const other: Face = side < 0 ? 'right' : 'left';
  // corpo recuado (A): lateral de esquina com loja no térreo
  const aBlind: Partial<Record<Face, boolean>> = { front: true, [other]: o.otherBlind };
  let y = buildVolume(ctx, {
    cx, cz: (z0 + z1 - c) / 2, w, d: d - c, floors: o.floors, wall: o.wall, windows: o.windows, blind: aBlind,
    ground: 'shop', groundFaces: [sideFace], sign: o.sign, awning: null, cornice: true, rng: rr.fork('chamfer-a'),
  });
  // faixa da frente (B)
  const bx0 = side < 0 ? x0 + c : x0, bx1 = side < 0 ? x1 : x1 - c;
  buildVolume(ctx, {
    cx: (bx0 + bx1) / 2, cz: z1 - c / 2, w: bx1 - bx0, d: c, floors: o.floors, wall: o.wall, windows: o.windows,
    blind: { back: true, [sideFace]: true, [other]: o.otherBlind }, ground: 'shop', sign: o.sign, awning: o.awning, cornice: true, rng: rr.fork('chamfer-b'),
  });
  const H = o.floors * fh;
  y = Math.max(y, H);
  // face diagonal: X local ao longo do chanfro (esquerda → direita de quem olha), Z para fora
  const span = c * Math.SQRT2;
  const mx = side < 0 ? x0 + c / 2 : x1 - c / 2, mz = z1 - c / 2;
  b.push().translate(mx, 0, mz).rotateY(side < 0 ? -Math.PI / 4 : Math.PI / 4);
  b.quad([-span / 2, 0, 0], [span / 2, 0, 0], [span / 2, H, 0], [-span / 2, H, 0], o.wall);
  if (b.lod < 2) {
    const lit = (g: MatGroup, t: number, fn: () => void) => {
      const prev = [b.litThreshold, b.litColor] as const;
      b.litThreshold = t;
      b.litColor = 0xffb04f;
      fn();
      [b.litThreshold, b.litColor] = prev;
      void g;
    };
    const gw = span - 0.4, gh = fh * 0.72;
    lit('lit', rr.range(0.05, 0.3), () => b.quad([-gw / 2, 0.15, 0.03], [gw / 2, 0.15, 0.03], [gw / 2, 0.15 + gh, 0.03], [-gw / 2, 0.15 + gh, 0.03], pal.glass, 'lit'));
    b.quad([-0.6, 0, 0.04], [0.6, 0, 0.04], [0.6, 2.3, 0.04], [-0.6, 2.3, 0.04], shade(pal.glass, -0.15));
    box(b, 0, gh + 0.25, 0, span * 0.8, Math.min(0.8, fh - gh - 0.3), 0.18, o.sign, { group: 'neon', back: false });
    const ww = Math.min(1.4, span * 0.5), wh = fh * style.windowHeight;
    for (let f = 1; f < o.floors; f++) {
      const t = rr.next();
      const isLit = t < ctx.litChance;
      lit(isLit ? 'lit' : 'glass', isLit ? 0.1 + t : 0.7 + t * 0.29, () =>
        b.quad([-ww / 2, f * fh + fh * 0.3, 0.03], [ww / 2, f * fh + fh * 0.3, 0.03], [ww / 2, f * fh + fh * 0.3 + wh, 0.03], [-ww / 2, f * fh + fh * 0.3 + wh, 0.03], pal.glass, isLit ? 'lit' : 'glass'));
    }
  }
  b.pop();
  // tampa triangular sobre o chanfro + coberturas planas dos dois volumes
  const tri: V3[] = side < 0 ? [[x0, H, z1 - c], [x0 + c, H, z1 - c], [x0 + c, H, z1]] : [[x1, H, z1 - c], [x1 - c, H, z1 - c], [x1 - c, H, z1]];
  b.tri(tri[0], tri[1], tri[2], shade(pal.concrete, -0.08), 'base', [tri[1][0], H - 1, tri[1][2]]);
  roof(ctx, { cx, cz: (z0 + z1 - c) / 2, w, d: d - c, y: H, kind: 'flat', parapet: false, clutter: 0.2 });
  roof(ctx, { cx: (bx0 + bx1) / 2, cz: z1 - c / 2, w: bx1 - bx0, d: c, y: H, kind: 'flat', parapet: false, clutter: 0 });
  return y + 0.25;
}

/* ------------------------------------------------------------------ bloco contínuo */

/** Opções de `rowBlock`. As marcadas "(D)" são novas e opcionais (pacotes E/F podem usar). */
export interface RowBlockOpts {
  ground: 'door' | 'shop' | 'lobby';
  baseFloors: number;
  spread: number;
  windows?: WindowKind;
  tag: string;
  roofKind?: RoofKind;
  /**
   * (D) Trata as pontas do bloco pelos vizinhos e pela esquina (padrão `true`):
   * - ponta sem vizinho (`neighbors.left/right` falso): empena com janelas ou com mural de 3 cores
   *   (sorteio próprio `fork('row-end|<lado>')`);
   * - esquina (`corner`): unidade da ponta com chanfro de 45°, loja no térreo voltada para as duas
   *   ruas e letreiro na diagonal.
   * Com `false`, as duas pontas ficam cegas (comportamento antigo).
   */
  ends?: boolean;
  /**
   * (D) Vida de calçada: degraus de entrada (stoop) nas portas, bicicletas, um morador na porta
   * e parabólicas nas coberturas planas. Padrão: só quando `ground === 'door'`.
   */
  life?: boolean;
  /** (D) Patrimônio: placa e frontão sobre a porta da primeira unidade. Padrão: lote histórico. */
  heritage?: boolean;
}

/**
 * Divisão em unidades que `rowBlock(ctx, { tag })` vai usar: o mesmo `fork(tag)` e o mesmo
 * primeiro sorteio `range(6.5, 9)`. Serve para alinhar letreiros, placas e vida às unidades
 * sem mudar a assinatura de `rowBlock`. Não consome sorteios de `ctx.rng`.
 * @returns `units` (quantidade) e `uw` (largura de cada uma, m); a unidade `i` vai de
 *   `-W/2 + i·uw` a `-W/2 + (i+1)·uw`
 */
export function rowUnits(ctx: Ctx, tag: string): { units: number; uw: number } {
  const units = Math.max(1, Math.round(ctx.W / ctx.rng.fork(tag).range(6.5, 9)));
  return { units, uw: ctx.W / units };
}

/** Bloco urbano contínuo: a largura é dividida em "casas" de alturas e cores distintas. */
export function rowBlock(ctx: Ctx, o: RowBlockOpts): number {
  const { pal, style, W, D, b } = ctx;
  let top = 0;
  const r = ctx.rng.fork(o.tag);
  const rect = buildable(ctx, 0, Math.max(2, D * 0.18), 0);
  const { units, uw } = rowUnits(ctx, o.tag);
  r.range(6.5, 9); // mesmo sorteio de `rowUnits`: mantém a sequência de `r`
  const d = Math.min(rect.d * r.range(0.75, 0.95), 18);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const ends = o.ends !== false;
  const life = o.life ?? o.ground === 'door';
  const heritage = o.heritage ?? !!ctx.p.policies.historic;
  const frontZ = cz + d / 2;
  // pontas: canal próprio por lado (não desloca os sorteios das unidades)
  const endOf = (side: 'left' | 'right') => {
    if (!ends) return 'blind' as const;
    if (ctx.corner === side && uw >= 5 && d >= 6) return 'corner' as const;
    if (ctx.p.neighbors[side]) return 'blind' as const;
    return ctx.rng.fork(`row-end|${side}`).chance(0.5) ? ('windows' as const) : ('mural' as const);
  };
  const endL = endOf('left'), endR = endOf('right');
  const lr = ctx.rng.fork('row-life');
  for (let i = 0; i < units; i++) {
    const rr = r.fork(i);
    // sorteios da unidade antes da geometria: a fachada não muda de cor/telhado ao subir de nível
    const u = {
      floors: rr.int(-o.spread, o.spread), wall: vary(rr.pick(style.walls), rr, style.hueJitter * 1.5), cornice: rr.chance(0.4),
      sign: rr.pick(style.accents), awning: rr.chance(0.6) ? rr.pick(style.accents) : null, tank: rr.chance(0.2),
      kind: rr.weighted<RoofKind>(style.id === 'european' ? [['mansard', 3], ['gable', 2]] : [['flat', 4], ['mansard', 1]]),
    };
    // esbeltez: em lote raso (1 célula de fundo) o bloco não passa de 6,5 × a profundidade
    const floors = Math.min(capFloors(ctx, o.baseFloors + u.floors), slenderFloors(Math.min(uw, d), style.floorHeight));
    const cx = -W / 2 + uw / 2 + i * uw;
    const wall = u.wall;
    const first = i === 0, last = i === units - 1;
    const left = first ? endL : 'blind', right = last ? endR : 'blind';
    const windows = o.windows ?? (style.highWindows === 'curtain' ? 'ribbon' : style.highWindows);
    let y: number;
    const corner = left === 'corner' ? -1 : right === 'corner' ? 1 : 0;
    if (corner !== 0) {
      const otherEnd = corner < 0 ? right : left;
      y = chamferUnit(ctx, rr, {
        cx, cz, w: uw, d, floors, wall, windows, side: corner as -1 | 1, otherBlind: otherEnd === 'blind' || otherEnd === 'mural',
        sign: u.sign, awning: u.awning,
      });
      if (otherEnd === 'mural') gableMural(ctx, ctx.rng.fork(`mural|${corner < 0 ? 'right' : 'left'}`), { cx, cz, w: uw, d }, corner < 0 ? 'right' : 'left', floors * style.floorHeight);
    } else {
      y = buildVolume(ctx, {
        cx, cz, w: uw, d, floors, wall, rng: rr.fork('vol'),
        windows,
        ground: o.ground, blind: { left: left !== 'windows', right: right !== 'windows' }, cornice: style.cornice || u.cornice || ctx.L >= 3 || (heritage && first),
        sign: o.ground === 'shop' ? u.sign : undefined, awning: o.ground === 'shop' ? u.awning : null,
        balconies: ctx.eco || ctx.L >= 4 ? 'single' : 'none',
      });
      const kind = ctx.eco ? 'flat' : o.roofKind ?? u.kind;
      roof(ctx, { cx, cz, w: uw, d, y, kind, ridge: 'x', overhang: 0, clutter: 0.25, waterTank: u.tank, parapet: true });
      const H = floors * style.floorHeight;
      if (left === 'mural') gableMural(ctx, ctx.rng.fork('mural|left'), { cx, cz, w: uw, d }, 'left', H);
      if (right === 'mural') gableMural(ctx, ctx.rng.fork('mural|right'), { cx, cz, w: uw, d }, 'right', H);
      if (life && b.lod === 0 && (kind === 'flat') && lr.chance(0.25)) {
        dish(b, lr.fork(`dish${i}`), cx + uw * 0.3, cz - d / 2 + 0.8, { y0: y + 0.25 });
      }
    }
    // paredes corta-fogo salientes entre unidades (marca do conjugado)
    if (b.lod === 0 && !last) box(b, cx + uw / 2, y - 0.2, cz, 0.3, 0.9, d + 0.1, shade(pal.concrete, -0.05));
    const doorX = cx + doorOffset(uw, style.bay);
    if (o.ground === 'door' && corner === 0) {
      // degraus de entrada (stoop) na calçada, quando ela é funda o bastante
      if (life && b.lod < 2 && ctx.sidewalk >= 1.1) {
        for (let k = 0; k < 3; k++) box(b, doorX, 0, frontZ + 0.15 + k * 0.28, 1.5, 0.54 - k * 0.18, 0.3, shade(pal.concrete, 0.04));
      }
      if (heritage && first) {
        pediment(ctx, doorX, Math.min(2.6, style.floorHeight * 0.85) + 0.15, frontZ, 1.9, pal.trim);
        heritagePlaque(ctx, doorX + 1.35, 1.7, frontZ);
      }
    }
    if (life && b.lod === 0 && ctx.sidewalk >= 1.1) {
      // bicicleta presa em frente e, às vezes, um morador na porta
      const v = lr.fork(`u${i}`);
      if (v.chance(0.3) && uw > 4) bike(b, v, cx + (doorX > cx ? -1 : 1) * uw * 0.3, D / 2 - 0.45, { rotY: Math.PI / 2 });
      if (v.chance(0.25) && corner === 0) person(b, v, doorX + 0.9, frontZ + 0.5, { rotY: v.range(-0.6, 0.6) });
    }
    top = Math.max(top, y);
  }
  const backD = cz - d / 2 + D / 2;
  if (backD > 2) pave(ctx, 0, -D / 2 + backD / 2, W, backD, 0xb8b2a4);
  return top;
}
