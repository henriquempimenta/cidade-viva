import type { Archetype } from '../catalog';
import { box, cylinder, frame, gableRoof } from '../geom/primitives';
import { buildable, capFloors, type Ctx, type Rect } from '../grammar/context';
import { buildVolume } from '../grammar/facade';
import { bike, clothesline, dish, mailbox, person, trampoline } from '../grammar/life';
import { car, fence, fenceRect, hedge, pool, tree, treeCrown } from '../grammar/props';
import { doorOffset, heritagePlaque, LIFE_TRIS, lifeBudget, pediment } from '../grammar/rowblock';
import { roof } from '../grammar/roofs';
import { pave, scatterTrees } from '../grammar/site';
import type { Rng } from '../rng';
import type { RoofKind, WindowKind } from '../styles';
import { shade, vary } from '../styles';

/* ---------------------------------------------------------------- utilitários */

export function lowRoof(ctx: Ctx, r: Rng): RoofKind {
  if (ctx.eco) return r.weighted([['flat', 3], ['shed', 3], ['gable', 1]]);
  return r.weighted(ctx.style.lowRoofs);
}

/* ---------------------------------------------------------------- baixa densidade */

/** Varanda/alpendre com colunas e cobertura de uma água. */
function porch(ctx: Ctx, cx: number, frontZ: number, w: number, depth: number, h: number): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  box(b, cx, 0, frontZ + depth / 2, w, 0.3, depth, shade(pal.concrete, 0.05));
  for (const sx of [-1, 1]) cylinder(b, cx + sx * (w / 2 - 0.2), 0.3, frontZ + depth - 0.2, 0.12, h - 0.3, 5, pal.trim);
  b.push().translate(cx, h, frontZ + depth / 2).rotateX(0.12);
  box(b, 0, 0, 0, w + 0.3, 0.15, depth + 0.2, pal.roof, { bottom: true });
  b.pop();
}

/* ---------------------------------------------------------------- utilitários do lote */

/**
 * Procura um lugar livre (sem colidir com `ctx.occupied`, com folga `gap`) para um retângulo
 * `w`×`d` dentro de `region` e do lote. Registra o lugar encontrado em `ctx.occupied`.
 * Determinístico pelo `r` dado (o mesmo em todos os LODs).
 */
function findSpot(ctx: Ctx, r: Rng, region: Rect, w: number, d: number, gap = 0.4, tries = 24, obstacles: Rect[] = ctx.occupied): { x: number; z: number } | null {
  const x0 = Math.max(region.cx - region.w / 2, -ctx.W / 2 + 0.3) + w / 2, x1 = Math.min(region.cx + region.w / 2, ctx.W / 2 - 0.3) - w / 2;
  const z0 = Math.max(region.cz - region.d / 2, -ctx.D / 2 + 0.3) + d / 2, z1 = Math.min(region.cz + region.d / 2, ctx.D / 2 - 0.3) - d / 2;
  if (x1 < x0 || z1 < z0) return null;
  for (let i = 0; i < tries; i++) {
    const x = i === 0 ? (x0 + x1) / 2 : r.range(x0, x1), z = i === 0 ? (z0 + z1) / 2 : r.range(z0, z1);
    const me = { cx: x, cz: z, w, d };
    if (obstacles.some((o) => Math.abs(o.cx - x) * 2 < o.w + w + 2 * gap && Math.abs(o.cz - z) * 2 < o.d + d + 2 * gap)) continue;
    obstacles.push(me);
    if (obstacles !== ctx.occupied) ctx.occupied.push(me);
    return { x, z };
  }
  return null;
}

/**
 * Árvores fora de `obstacles` (passe o porte final do edifício, o do N5, para que as árvores
 * fiquem no mesmo lugar em todos os níveis e a altura do lote nunca diminua). As árvores
 * entram em `ctx.occupied`: piscina, fonte e adereços desviam delas.
 */
function placeTrees(ctx: Ctx, r: Rng, region: Rect, n: number, kinds: ('round' | 'pine' | 'poplar')[], obstacles: Rect[]): void {
  if (ctx.b.lod >= 2) return;
  const obs = [...obstacles];
  for (let i = 0; i < n; i++) {
    const rr = r.fork(i);
    const kind = rr.pick(kinds), h = rr.range(3.2, 5.5);
    const cr = treeCrown(h, kind);
    const at = findSpot(ctx, rr, region, cr * 2, cr * 2, 0.2, 10, obs);
    if (at) tree(ctx.b, ctx.pal, at.x, at.z, h, kind);
  }
}

/**
 * Fonte de jardim (bacia octogonal, pedestal e taça) com a âncora `fountain` no bico.
 * Raio `rad` da bacia. ~60 triângulos no LOD0; LOD2 não desenha (só a âncora).
 */
function fountain(ctx: Ctx, x: number, z: number, rad: number): void {
  const { b, pal } = ctx;
  const stone = shade(pal.concrete, 0.12);
  if (b.lod < 2) {
    cylinder(b, x, 0, z, rad, 0.45, 8, stone, { topColor: stone });
    cylinder(b, x, 0.46, z, rad - 0.15, 0.01, 8, pal.water, { group: 'glass' });
    if (b.lod === 0) {
      cylinder(b, x, 0.45, z, 0.14, 0.75, 5, stone);
      cylinder(b, x, 1.2, z, 0.12, 0.2, 6, stone, { rTop: rad * 0.4 });
    }
  }
  b.anchor({ kind: 'fountain', pos: [x, 1.45, z], axis: [0, 1, 0], radius: rad * 0.4, scale: rad / 0.9 });
}

/** Portão com dois pilares (marca do N5): folhas de grade levemente abertas. Centro em x, z. */
function gate(ctx: Ctx, x: number, z: number, open: number, leaves = true): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  const half = open / 2 + 0.25;
  for (const s of [-1, 1]) {
    box(b, x + s * half, 0, z, 0.45, 1.6, 0.45, shade(pal.concrete, 0.06));
    box(b, x + s * half, 1.6, z, 0.6, 0.15, 0.6, pal.trim);
    if (b.lod === 0 && leaves) {
      // folha de grade: moldura e 3 barras, entreaberta para dentro
      b.push().translate(x + s * (half - 0.22), 0, z).rotateY(s * 0.5);
      const lw = open / 2 - 0.05;
      box(b, -s * lw / 2, 0.15, 0, lw, 0.08, 0.06, pal.dark);
      box(b, -s * lw / 2, 1.2, 0, lw, 0.08, 0.06, pal.dark);
      for (let i = 1; i <= 3; i++) box(b, -s * (lw * i) / 4, 0.15, 0, 0.05, 1.05, 0.05, pal.dark, { top: false });
      b.pop();
    }
  }
}

/** Varanda corrida: deck, colunas e cobertura de uma água ao longo da fachada (`frontZ`). */
function veranda(ctx: Ctx, cx: number, frontZ: number, w: number, depth: number, h: number, avoidX: number, flat: boolean): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  box(b, cx, 0, frontZ + depth / 2, w, 0.3, depth, shade(pal.wood, 0.05));
  const n = Math.max(2, Math.round(w / 2.6) + 1);
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + 0.2 + (i * (w - 0.4)) / (n - 1);
    if (Math.abs(x - avoidX) < 0.9 && i > 0 && i < n - 1) continue;
    cylinder(b, x, 0.3, frontZ + depth - 0.2, 0.11, h - 0.3, 5, pal.trim);
  }
  if (b.lod === 0) box(b, cx, 0.3, frontZ + depth - 0.2, w - 0.2, 0.9, 0.05, pal.trim, { top: false }); // guarda-corpo
  if (flat) box(b, cx, h, frontZ + depth / 2, w + 0.2, 0.18, depth + 0.2, pal.white, { bottom: true });
  else {
    b.push().translate(cx, h, frontZ + depth / 2).rotateX(0.14);
    box(b, 0, 0, 0, w + 0.3, 0.15, depth + 0.2, pal.roof, { bottom: true });
    b.pop();
  }
}

/* ---------------------------------------------------------------- casa (res.house) */

/**
 * Casa com uma marca grande por nível; o corpo principal cresce de N1 a N5:
 * - N1: térrea simples, cerca de ripas, caixa de correio e carro velho na entrada;
 * - N2: sobrado (2 andares) ou térrea com a primeira ala (planta em L, T ou U por seed);
 * - N3: garagem dupla (simples em lote estreito) e varanda corrida na fachada;
 * - N4: ala(s) de 2 andares e piscina com deck no quintal;
 * - N5: 3º pavimento (ou lucarnas no telhado), jardim formal com fonte (âncora `fountain`) e portão.
 * Todos os sorteios vêm antes de qualquer decisão por nível: o lote é a mesma casa crescendo.
 */
function house(ctx: Ctx): void {
  const { b, pal, style, L, W, D } = ctx;
  const r = ctx.rng.fork('house');
  const u = {
    w: r.range(0.86, 1), d: r.range(0.86, 1), side: r.chance(0.5) ? 1 : -1, x: r.next(),
    wood: r.chance(0.5), sobrado: r.chance(0.65), third: r.chance(0.4), chimney: r.chance(0.45),
    plan: r.weighted<'L' | 'T' | 'U'>([['L', 4], ['T', 3], ['U', 3]]), wingSide: r.chance(0.5) ? 1 : -1,
    oldCar: r.chance(0.7), hedge: r.chance(0.4), person: r.chance(0.5), tramp: r.chance(0.45), dish: r.chance(0.5), bike: r.chance(0.5),
  };
  const kind = lowRoof(ctx, r.fork('roof'));
  const fh = style.floorHeight;
  const zStreet = D / 2 - ctx.sidewalk;
  const shallow = D <= 8;
  const sideM = W >= 24 ? 1.2 : 0.8;
  const fy = shallow ? 1.0 : Math.max(2.6, Math.min(4.5, D * 0.2)); // jardim da frente
  const zFront = zStreet - fy;
  const zBack = -D / 2 + (shallow ? 0.6 : 0.8);
  const xL = -W / 2 + sideM, xR = W / 2 - sideM, rw = xR - xL;
  const garageW = rw >= 14 ? 6.2 : rw >= 10.5 ? 3.4 : 0;
  const mwMax = Math.min(rw - garageW, 14);
  const depthAll = zFront - zBack;
  const mdMax = Math.min(depthAll * (depthAll > 9 ? 0.64 : 1), 10);
  // o corpo principal cresce em todos os níveis (de 78 % a 100 % do porte final)
  const grow = (k: number) => 0.78 + 0.055 * (k - 1);
  const mwOf = (k: number) => mwMax * u.w * grow(k);
  const mdOf = (k: number) => mdMax * u.d * grow(k);
  const mw = mwOf(L), md = mdOf(L), mw5 = mwOf(5), md5 = mdOf(5);
  // costura fixa entre a casa e a garagem: a garagem não se move; a casa cresce para o outro lado
  const side = u.side;
  const start = xL + u.x * Math.max(0, rw - mw5 - garageW);
  const seam = side === 1 ? start + mw5 : start + garageW;
  const mx = seam - side * mw / 2;
  const gx = seam + side * garageW / 2;
  const mz = zFront - md / 2;
  const windows: WindowKind = ctx.eco ? 'ribbon' : style.lowWindows;
  const wall = ctx.eco && u.wood ? vary(pal.wood, r.fork('wood'), 0.04) : pal.wall;
  const fine = L >= 4; // acabamento melhor: cornija e peitoris
  const historic = !!ctx.p.policies.historic;
  const dormerable = !ctx.eco && (kind === 'mansard' || kind === 'gable' || (kind === 'hip' && mw5 > md5));
  const third = u.third || !dormerable;
  const floors = capFloors(ctx, L === 1 ? 1 : L === 2 ? (u.sobrado ? 2 : 1) : L <= 4 ? 2 : third ? 3 : 2);
  const wingFloors = capFloors(ctx, L >= 4 ? 2 : L === 3 || (L === 2 && !u.sobrado) ? 1 : 0);
  // vida do lote por prioridade, dentro do orçamento fixo de 120 triângulos (o corpo de uma casa
  // raramente passa de 800, então 15 % dele fica abaixo do piso). Varal só do N2 em diante, com
  // 50 % de chance (canal próprio). A decisão é a mesma em todos os LODs.
  const isPitched = kind !== 'flat' && kind !== 'shed';
  const lb = lifeBudget();
  const has = {
    person: u.person && lb.take(LIFE_TRIS.person),
    line: L >= 2 && r.fork('line|n2').chance(0.5) && lb.take(LIFE_TRIS.clothesline),
    mailbox: ctx.sidewalk >= 0.8 && lb.take(LIFE_TRIS.mailbox),
    dish: u.dish && ((L >= 3 && garageW > 0 && !isPitched) || (!shallow && (isPitched || garageW === 0 || L < 3))) && lb.take(LIFE_TRIS.dish),
    bike: L >= 3 && u.bike && fy >= 2.4 && lb.take(LIFE_TRIS.bike),
    tramp: L >= 2 && u.tramp && W >= 20 && lb.take(LIFE_TRIS.trampoline),
  };

  /** Alas no nível k (retângulos no lote); vazio quando o nível ainda não tem ala. */
  const wd = Math.min(depthAll - md5 - 0.3, md5 * 0.8);
  const awayRoom = side === 1 ? seam - mw5 - xL : xR - seam - mw5; // espaço livre do lado oposto à garagem
  const wingsAt = (k: number): Rect[] => {
    if (!(k >= 3 || (k === 2 && !u.sobrado))) return [];
    const kw = mwOf(k), kd = mdOf(k), kx = seam - side * kw / 2, kz = zFront - kd / 2;
    if (wd >= 2.6) {
      const ww = Math.min(mwOf(1) * (u.plan === 'U' ? 0.36 : 0.45), 6);
      const xs = u.plan === 'T' ? [kx] : u.plan === 'U' ? [kx - kw / 2 + ww / 2, kx + kw / 2 - ww / 2] : [kx + u.wingSide * (kw / 2 - ww / 2)];
      return xs.map((cx) => ({ cx, cz: kz - kd / 2 - wd / 2 + 0.05, w: ww, d: wd }));
    }
    if (awayRoom >= 3.2) {
      const ww = Math.min(awayRoom - 0.4, mwOf(1) * 0.5, 6);
      return [{ cx: kx - side * (kw / 2 + ww / 2 - 0.05), cz: kz - kd * 0.12, w: ww, d: mdOf(1) * 0.75 }];
    }
    return [];
  };
  // quintal reservado pelo porte final (N5), igual em todos os níveis: piscina (N4+) e árvores
  const future: Rect[] = [{ cx: seam - side * mw5 / 2, cz: zFront - md5 / 2, w: mw5, d: md5 }, ...wingsAt(5)];
  const gd = Math.min(6.2, mdMax * 0.9);
  const gz = zFront - gd / 2;
  if (garageW > 0) future.push({ cx: gx, cz: gz, w: garageW, d: gd });
  const yard: Rect = { cx: 0, cz: (zBack - 0.3 + zFront) / 2, w: W - 0.6, d: zFront - zBack + 0.3 };
  const pr = r.fork('pool');
  let poolAt: { x: number; z: number; w: number; d: number } | null = null;
  for (const [pw, pd] of [[Math.min(7, Math.max(3.4, W * 0.3)), Math.min(3.6, Math.max(2.2, D * 0.16))], [4, 2.4], [2.8, 1.8]]) {
    const at = findSpot(ctx, pr, yard, pw + 1.6, pd + 1.6, 0.3, 40, [...future]);
    if (at) { poolAt = { ...at, w: pw, d: pd }; break; }
  }
  if (poolAt) future.push({ cx: poolAt.x, cz: poolAt.z, w: poolAt.w + 1.6, d: poolAt.d + 1.6 });
  const nTrees = Math.round((W * D) / 260) + (L >= 3 ? 1 : 0);
  placeTrees(ctx, r.fork('trees'), yard, nTrees, ['round', 'round', 'pine'], future);

  // corpo principal
  let y = buildVolume(ctx, {
    cx: mx, cz: mz, w: mw, d: md, floors, windows, ground: 'door', wall, balconies: 'none',
    cornice: fine || historic ? true : undefined, sills: fine ? true : undefined, rng: r.fork('main'),
  });
  const roofCtx: Ctx = L >= 5 && !third ? { ...ctx, style: { ...style, dormers: true } } : ctx;
  const pitched = kind !== 'flat' && kind !== 'shed';
  roof(roofCtx, { cx: mx, cz: mz, w: mw, d: md, y, kind, ridge: 'x', wall, chimney: pitched && kind !== 'hanok' && (u.chimney || L >= 4), clutter: 0.1 });

  // alas (planta em L, T ou U): atrás do corpo se couber; senão uma ala lateral
  const wingRoof = (q: Rect, yy: number) =>
    roof(ctx, { cx: q.cx, cz: q.cz, w: q.w, d: q.d, y: yy, kind: kind === 'mansard' ? 'hip' : kind, ridge: 'z', wall, clutter: 0 });
  for (const [i, q] of wingsAt(L).entries()) {
    const back = q.cz < mz - md / 2;
    const yy = buildVolume(ctx, {
      cx: q.cx, cz: q.cz, w: q.w, d: q.d, floors: wingFloors, windows, wall, sills: fine ? true : undefined, rng: r.fork(`wing${i}`),
      blind: back ? { front: true } : side === 1 ? { right: true } : { left: true },
    });
    wingRoof(q, yy);
  }

  // garagem (N3+): dupla em lote largo; antes disso, entrada de carro com o carro velho
  if (garageW > 0) {
    if (L >= 3) {
      y = buildVolume(ctx, { cx: gx, cz: gz, w: garageW, d: gd, floors: 1, fh: 2.8, windows: 'none', wall: shade(wall, -0.04), noArea: true });
      const doors = garageW > 5 ? [-1.45, 1.45] : [0];
      for (const dx of doors) b.quad([gx + dx - 1.25, 0, zFront + 0.04], [gx + dx + 1.25, 0, zFront + 0.04], [gx + dx + 1.25, 2.3, zFront + 0.04], [gx + dx - 1.25, 2.3, zFront + 0.04], shade(pal.white, -0.08));
      roof(ctx, { cx: gx, cz: gz, w: garageW, d: gd, y, kind: pitched && kind !== 'hanok' ? 'gable' : 'flat', ridge: 'z', wall, parapet: false, clutter: 0 });
      if (b.lod === 0 && !pitched && has.dish) dish(b, r.fork('dish'), gx, gz - gd / 2 + 0.8, { y0: y + 0.25 });
    } else {
      ctx.occupied.push({ cx: gx, cz: gz, w: garageW, d: gd });
      if (u.oldCar) car(b, r.fork('car'), gx, gz, 0, L === 1 ? 0x8a7b62 : undefined);
    }
    pave(ctx, gx, (zFront + zStreet) / 2, Math.min(garageW, 5.6), zStreet - zFront);
    if (L >= 3 && fy >= 5.2) car(b, r.fork('car'), gx, zFront + 2.6, 0);
  }

  // N3+: varanda corrida na fachada do corpo principal
  const doorX = mx + doorOffset(mw, style.bay);
  const vDepth = Math.min(1.8, fy - 0.9);
  const hasVeranda = L >= 3 && vDepth >= 1.1;
  if (hasVeranda) {
    veranda(ctx, mx, zFront, mw, vDepth, Math.min(2.7, fh), doorX, !pitched || style.id === 'modern');
    ctx.occupied.push({ cx: mx, cz: zFront + vDepth / 2, w: mw, d: vDepth });
  }
  // caminho até a porta
  pave(ctx, doorX, (zFront + zStreet) / 2, 1.1, zStreet - zFront);
  ctx.occupied.push({ cx: doorX, cz: (zFront + zStreet) / 2, w: 1.1, d: zStreet - zFront });
  if (historic) {
    pediment(ctx, doorX, Math.min(2.5, fh * 0.82) + 0.12, zFront, 1.8, pal.trim);
    heritagePlaque(ctx, doorX + 1.3, 1.6, zFront);
  }
  if (b.lod === 0 && !shallow && has.dish && (pitched || garageW === 0 || L < 3)) {
    // parabólica na parede dos fundos, perto do beiral
    dish(b, r.fork('dish-wall'), mx + mw * 0.3, mz - md / 2 - 0.3, { y0: Math.max(1.4, floors * fh - 1.3), rotY: Math.PI });
  }

  // cerca da frente (N1+), com aberturas para o caminho e a entrada de carro; portão no N5
  const zf = zStreet - 0.3;
  if (b.lod < 2 && W >= 8) {
    const gaps: [number, number][] = [[doorX - 0.8, doorX + 0.8]];
    if (garageW > 0) gaps.push([gx - Math.min(garageW, 5.6) / 2 - 0.1, gx + Math.min(garageW, 5.6) / 2 + 0.1]);
    gaps.sort((a, c) => a[0] - c[0]);
    let x = -W / 2 + 0.3;
    const segs: [number, number][] = [];
    for (const [a, c] of gaps) {
      if (a - x > 0.6) segs.push([x, a]);
      x = Math.max(x, c);
    }
    if (W / 2 - 0.3 - x > 0.6) segs.push([x, W / 2 - 0.3]);
    for (const [a, c] of segs) {
      if (u.hedge && L >= 2 && style.id !== 'countryside') hedge(b, pal, (a + c) / 2, zf, c - a, 0.6, 0.8);
      else fence(b, [a, zf], [c, zf], style.id === 'countryside' ? pal.wood : pal.white, 0.9);
    }
    if (L >= 5) {
      gate(ctx, doorX, zf, 1.6);
      if (garageW > 0) gate(ctx, gx, zf, Math.min(garageW, 5.6), false);
    }
  }
  ctx.occupied.push({ cx: 0, cz: zf, w: W, d: 0.8 });

  // vida na frente: caixa de correio na calçada, morador na porta, bicicleta
  if (b.lod === 0) {
    const lr = r.fork('life');
    if (has.mailbox) mailbox(b, lr, doorX + 1.2 > W / 2 - 0.5 ? doorX - 1.2 : doorX + 1.2, zStreet + 0.35, {});
    if (has.person) person(b, lr, doorX + 0.75, zFront + 0.55, { y0: hasVeranda ? 0.3 : 0, rotY: lr.range(-0.5, 0.5) });
    if (has.bike) bike(b, lr, doorX - 1.1, zFront + Math.min(1.2, fy - 1), { rotY: Math.PI / 2, y0: hasVeranda && vDepth > 1.3 ? 0.3 : 0 });
  }

  // N5: jardim formal (canteiros simétricos de buxo) e fonte; na frente se couber, senão nos fundos
  const fr = r.fork('formal');
  if (L >= 5) {
    const gz0 = zFront + (hasVeranda ? vDepth : 0) + 0.3, gz1 = zf - 0.5;
    if (b.lod < 2 && gz1 - gz0 >= 0.8) {
      for (const s of [-1, 1]) {
        const hx = doorX + s * 1.6, hw = Math.min(3.2, W / 2 - 1 - Math.abs(hx - doorX) + 1.6);
        const hcx = doorX + s * (0.8 + hw / 2);
        if (Math.abs(hcx) + hw / 2 > W / 2 - 0.4) continue;
        if (garageW > 0 && Math.abs(hcx - gx) < hw / 2 + Math.min(garageW, 5.6) / 2) continue;
        hedge(b, pal, hcx, (gz0 + gz1) / 2, hw, Math.min(0.6, gz1 - gz0), 0.5);
      }
    }
    const fz = { cx: 0, cz: (zFront + zf) / 2, w: W, d: zf - zFront - 0.4 };
    const at = findSpot(ctx, fr, fz, 2.0, 2.0, 0.3) ?? findSpot(ctx, fr, { cx: 0, cz: (zBack + zFront) / 2, w: W, d: zFront - zBack }, 2.0, 2.0, 0.3);
    if (at) fountain(ctx, at.x, at.z, 0.9);
  }

  // quintal: piscina com deck (N4+), varal, cama elástica, vida e árvores
  const back: Rect = { cx: 0, cz: (zBack - 0.3 + mz - md / 2) / 2, w: W - 0.6, d: Math.max(0.1, mz - md / 2 - zBack + 0.3) };
  if (L >= 4 && poolAt) {
    pave(ctx, poolAt.x, poolAt.z, poolAt.w + 1.6, poolAt.d + 1.6, 0xb08a5e);
    pool(b, pal, poolAt.x, poolAt.z, poolAt.w, poolAt.d);
    if (b.lod === 0 && poolAt.w >= 4) for (const s of [-1, 1]) box(b, poolAt.x + s * (poolAt.w / 2 - 0.6), 0.12, poolAt.z + poolAt.d / 2 + 0.55, 0.6, 0.22, 1.0, pal.white);
  } else if (L >= 4 && b.lod < 2 && back.d > 2.6) {
    // sem espaço para piscina: deck com pergolado nos fundos
    const dw = Math.min(mw * 0.6, 5), dd = Math.min(back.d - 1, 2.6), dz = mz - md / 2 - dd / 2;
    box(b, mx, 0, dz, dw, 0.25, dd, 0xb08a5e);
    for (const sx of [-1, 1]) box(b, mx + sx * (dw / 2 - 0.1), 0.25, dz - dd / 2 + 0.15, 0.15, 2.3, 0.15, pal.wood);
    frame(b, mx, 2.55, dz, dw, dd, 0.15, 0.15, pal.wood, { back: false });
  }
  const lr = r.fork('yard');
  const cl = has.line ? findSpot(ctx, lr, yard, 4.2, 0.6, 0.4, 16) : null;
  if (cl) clothesline(b, lr.fork('line'), cl.x, cl.z, {});
  if (has.tramp) {
    const tp = findSpot(ctx, lr, yard, 3.7, 3.7, 0.4, 16);
    if (tp) trampoline(b, lr.fork('tramp'), tp.x, tp.z, {});
  }
}

/**
 * Casa estreita geminada (lotes 1×N, inclusive 1×1), colada numa divisa lateral:
 * N1 térrea com cerca · N2 sobrado · N3 sacada corrida no 1º andar e floreiras ·
 * N4 3º pavimento · N5 lucarnas (ou 4º andar), portão e fonte quando há quintal.
 * O corpo cresce em largura e profundidade a cada nível.
 */
function townhouse(ctx: Ctx): void {
  const { b, pal, style, L, W, D } = ctx;
  const r = ctx.rng.fork('townhouse');
  const u = { side: r.chance(0.5) ? 1 : -1, cornice: r.chance(0.5), chimney: r.chance(0.5), person: r.chance(0.5), dish: r.chance(0.5) };
  const kind = ctx.eco ? 'flat' : r.fork('roof').weighted<RoofKind>([['mansard', style.id === 'european' ? 3 : 1], ['gable', 2], ['flat', 1]]);
  const fh = style.floorHeight;
  const shallow = D <= 8;
  const zStreet = D / 2 - ctx.sidewalk;
  const fy = shallow ? 1.2 : Math.max(1.6, D * 0.1);
  const zFront = zStreet - fy;
  const zBack = -D / 2 + (shallow ? 0.6 : Math.max(2, D * 0.25));
  const rw = W - 1.0;
  const grow = (k: number) => 0.72 + 0.07 * (k - 1);
  const w = rw * (0.8 + 0.05 * (L - 1));
  const d = Math.min(zFront - zBack, 13) * grow(L);
  const cx = u.side * (rw - w) / 2; // colada na divisa do lado `side`
  const cz = zFront - d / 2;
  const dormers = L >= 5 && !ctx.eco && (kind === 'mansard' || kind === 'gable');
  const floors = capFloors(ctx, L === 1 ? 1 : L <= 3 ? 2 : L === 4 || dormers ? 3 : 4);
  const historic = !!ctx.p.policies.historic;
  // árvores do quintal pelo porte final (N5): as mesmas em todos os níveis
  const d5 = Math.min(zFront - zBack, 13);
  const yard5: Rect = { cx: 0, cz: (-D / 2 + zFront - d5) / 2, w: W - 0.6, d: Math.max(0.1, zFront - d5 + D / 2 - 0.3) };
  placeTrees(ctx, r.fork('trees'), yard5, Math.max(1, Math.round(D / 10)), ['round'], [{ cx: 0, cz: zFront - d5 / 2, w: rw, d: d5 }]);
  const y = buildVolume(ctx, {
    cx, cz, w, d, floors, ground: 'door', windows: style.lowWindows === 'ribbon' ? 'punched' : 'vertical',
    cornice: style.cornice || u.cornice || L >= 2 || historic, bay: Math.min(2.6, w / 2), sills: L >= 4 ? true : undefined,
    blind: u.side === 1 ? { right: true } : { left: true }, rng: r.fork('vol'),
  });
  const roofCtx: Ctx = dormers ? { ...ctx, style: { ...style, dormers: true } } : ctx;
  roof(roofCtx, { cx, cz, w, d, y, kind, ridge: 'x', chimney: u.chimney && kind === 'gable', clutter: 0.1 });
  const doorX = cx + doorOffset(w, Math.min(2.6, w / 2));
  if (b.lod < 2) {
    // escadinha (stoop)
    for (let i = 0; i < 3; i++) box(b, doorX, 0, zFront + 0.2 + i * 0.3, 1.5, 0.54 - i * 0.18, 0.32, pal.concrete);
    // N3+: sacada corrida no 1º andar com floreiras
    if (L >= 3 && floors >= 2 && fy >= 0.9) {
      const sd = Math.min(0.9, fy - 0.2);
      box(b, cx, fh - 0.15, zFront + sd / 2, w - 0.4, 0.18, sd, pal.concrete, { bottom: true, back: false });
      if (b.lod === 0) {
        box(b, cx, fh + 0.03, zFront + sd - 0.06, w - 0.4, 0.85, 0.05, shade(pal.trim, -0.12), { top: false });
        for (const s of [-1, 1]) box(b, cx + s * (w / 2 - 0.9), fh + 0.95, zFront + sd - 0.12, 1.0, 0.25, 0.25, pal.leaf);
      }
    }
    // N4+: jardineiras e gradil na frente
    if (L >= 4) for (const s of [-1, 1]) {
      const x = doorX + s * 1.5;
      if (Math.abs(x) > W / 2 - 0.6) continue;
      box(b, x, 0, zFront + 0.55, 0.9, 0.5, 0.6, shade(pal.concrete, 0.05));
      box(b, x, 0.5, zFront + 0.55, 0.7, 0.35, 0.45, pal.leaf);
    }
  }
  ctx.occupied.push({ cx: doorX, cz: zFront + 0.6, w: 1.6, d: 1.2 });
  if (historic) {
    pediment(ctx, doorX, Math.min(2.5, fh * 0.82) + 0.12, zFront, 1.7, pal.trim);
    heritagePlaque(ctx, doorX + (doorX > cx ? -1.2 : 1.2), 1.6, zFront);
  }
  // cerca da frente (N1+) com abertura no caminho; portão no N5
  const zf = zStreet - 0.25;
  if (b.lod < 2) {
    if (doorX - 0.8 > -W / 2 + 0.9) fence(b, [-W / 2 + 0.3, zf], [doorX - 0.8, zf], style.id === 'countryside' ? pal.wood : pal.white, 0.8);
    if (doorX + 0.8 < W / 2 - 0.9) fence(b, [doorX + 0.8, zf], [W / 2 - 0.3, zf], style.id === 'countryside' ? pal.wood : pal.white, 0.8);
    if (L >= 5) gate(ctx, doorX, zf, 1.3);
  }
  pave(ctx, doorX, (zFront + zStreet) / 2, 1.1, zStreet - zFront);
  // vida: correio na calçada, morador, parabólica nos fundos, varal e quintal, por prioridade e
  // dentro do orçamento de 120 triângulos; varal só do N2 em diante, com 50 % de chance
  const lr = r.fork('life');
  const lb = lifeBudget();
  const has = {
    person: u.person && L >= 2 && lb.take(LIFE_TRIS.person),
    line: L >= 2 && r.fork('line|n2').chance(0.5) && lb.take(LIFE_TRIS.clothesline),
    mailbox: ctx.sidewalk >= 0.8 && lb.take(LIFE_TRIS.mailbox),
    dish: u.dish && lb.take(LIFE_TRIS.dish),
  };
  if (b.lod === 0) {
    if (has.mailbox) mailbox(b, lr, doorX + (doorX > 0 ? -1.1 : 1.1), zStreet + 0.35, {});
    if (has.person) person(b, lr, doorX + (doorX > cx ? -1.1 : 1.1), zFront + 0.6, { rotY: lr.range(-0.6, 0.6) });
    if (has.dish) dish(b, lr.fork('dish'), cx - u.side * w * 0.25, cz - d / 2 - 0.3, { y0: floors * fh - 1.3, rotY: Math.PI });
  }
  const yard: Rect = { cx: 0, cz: (-D / 2 + cz - d / 2) / 2, w: W - 0.6, d: Math.max(0.1, cz - d / 2 + D / 2 - 0.3) };
  if (L >= 5) {
    const at = findSpot(ctx, r.fork('fountain'), yard, 1.7, 1.7, 0.3);
    if (at) fountain(ctx, at.x, at.z, 0.75);
  }
  const cl = has.line ? findSpot(ctx, lr, yard, 4.2, 0.6, 0.3, 12) : null;
  if (cl) clothesline(b, lr.fork('line'), cl.x, cl.z, {});
}

/** Chalé: N2 alpendre e cerca · N3 2 andares · N4 anexo lateral · N5 anexo de 2 andares. */
function cottage(ctx: Ctx): void {
  const { b, pal, style, L, W, D } = ctx;
  const r = ctx.rng.fork('cottage');
  const u = { x: r.range(-0.3, 0.3), side: r.chance(0.5) ? 1 : -1 };
  const kind = r.fork('roof').weighted<RoofKind>([['gable', 4], ['gambrel', 1]]);
  const rect = buildable(ctx, Math.max(2, D * 0.22), Math.max(1.5, D * 0.2), 1.2);
  // o corpo cresce em todos os níveis; o centro fica fixo (calculado pelo porte do N5)
  const grow = (k: number) => 0.8 + 0.05 * (k - 1);
  const wMax = Math.min(rect.w * 0.75, 11.5), dMax = Math.min(rect.d * 0.6, 8.5);
  const w = wMax * grow(L), d = dMax * grow(L), w5 = wMax;
  const cx = rect.cx + u.x * (rect.w - w5);
  const frontZ = rect.cz + rect.d / 2;
  const cz = frontZ - d / 2 - 1.8;
  const y = buildVolume(ctx, { cx, cz, w, d, floors: L >= 3 ? 2 : 1, ground: 'door', windows: 'punched', shutters: true, rng: r.fork('vol') });
  roof(ctx, { cx, cz, w, d, y, kind, ridge: 'x', pitch: 0.75, chimney: true });
  // anexo lateral (N4+), do lado com mais espaço
  const room = u.side === 1 ? rect.cx + rect.w / 2 - (cx + w5 / 2) : cx - w5 / 2 - (rect.cx - rect.w / 2);
  const ad = dMax * grow(1) * 0.75;
  if (L >= 4 && room > 2.5 && ad >= 2.4) {
    const aw = Math.min(room - 0.3, wMax * grow(1) * 0.45);
    const ax = cx + u.side * (w / 2 + aw / 2 - 0.05), az = cz - d * 0.1;
    const ay = buildVolume(ctx, { cx: ax, cz: az, w: aw, d: ad, floors: L >= 5 ? 2 : 1, windows: 'punched', shutters: true, wall: shade(pal.wall, -0.03), blind: u.side === 1 ? { left: true } : { right: true }, rng: r.fork('annex') });
    roof(ctx, { cx: ax, cz: az, w: aw, d: ad, y: ay, kind: 'gable', ridge: 'z', pitch: 0.75, clutter: 0 });
  }
  if (L >= 2) porch(ctx, cx, cz + d / 2, w * 0.9, 1.8, Math.min(2.7, style.floorHeight));
  if (b.lod < 2) {
    fenceRect(b, 0, (D / 2 - ctx.sidewalk) / 2 - D / 4, W - 0.6, D - ctx.sidewalk - 0.6, pal.white, 0.9, 1.4);
    if (b.lod === 0) {
      const lr = r.fork('life');
      if (ctx.sidewalk >= 0.8) mailbox(b, lr, cx + 1.3, D / 2 - ctx.sidewalk + 0.35, {});
      if (L >= 2) clothesline(b, lr.fork('line'), W / 2 - 3.2, -D / 2 + 4.4, { rotY: Math.PI / 2 });
      if (lr.chance(0.6)) person(b, lr, cx + 1.0, cz + d / 2 + 2.3, { rotY: lr.range(-0.6, 0.6) });
    }
    // horta
    const gz = -D / 2 + 2.2;
    const rows = Math.max(2, Math.floor((W - 3) / 1.2));
    for (let i = 0; i < Math.min(rows, 8); i++) box(b, -W / 2 + 1.5 + i * 1.2, 0, gz, 0.6, 0.35, 2.2, i % 2 ? pal.leaf : pal.leafDark);
    // N4+: canteiros floridos ao longo do caminho · N5: poço e lenha
    if (L >= 4) {
      const pz0 = cz + d / 2 + 2.2, pz1 = D / 2 - ctx.sidewalk - 1;
      const fl = r.fork('flowers');
      for (let z = pz0; z < pz1; z += 1.3) for (const s of [-1, 1]) {
        box(b, cx + s * 1.1, 0, z, 0.6, 0.3, 0.9, pal.leafDark);
        if (b.lod === 0) box(b, cx + s * 1.1, 0.3, z, 0.4, 0.15, 0.6, fl.pick([0xd7322f, 0xf2c14e, 0xe88fb4, 0xf4f1e8]));
      }
    }
    if (L >= 5) {
      const wx = -W / 2 + 2, wz = -D / 2 + 4.6;
      cylinder(b, wx, 0, wz, 0.7, 0.8, 8, 0x9a958a);
      for (const s of [-1, 1]) box(b, wx + s * 0.6, 0.8, wz, 0.1, 1.2, 0.1, pal.wood);
      b.push().translate(wx, 2.0, wz);
      gableRoof(b, 0, 0, 0, 1.6, 1.2, 0.5, pal.roof, { ridge: 'x', overhang: 0.05 });
      b.pop();
      for (let i = 0; i < 3; i++) box(b, W / 2 - 4.2, i * 0.3, -D / 2 + 1, 1.6, 0.3, 0.6, shade(pal.wood, i * 0.04));
    }
    // galpão
    if (W >= 12) {
      const sx = W / 2 - 2.2, sz = -D / 2 + 2.2;
      box(b, sx, 0, sz, 2.4, 2.2, 2.4, pal.wood);
      roof(ctx, { cx: sx, cz: sz, w: 2.4, d: 2.4, y: 2.2, kind: 'gable', ridge: 'z', wall: pal.wood, clutter: 0 });
    }
  }
  pave(ctx, cx, (cz + d / 2 + D / 2 - ctx.sidewalk) / 2, 1.0, Math.max(0.1, D / 2 - ctx.sidewalk - cz - d / 2), 0xc9b48f);
  if (W >= 10) tree(b, pal, -W / 2 + 1.6, D / 2 - ctx.sidewalk - 1.4, 4.5, 'round');
}

/**
 * Casa moderna que vira mansão: N1 volume térreo · N2 volume superior em balanço ·
 * N3 piscina e deck · N4 volume superior com 2 andares · N5 pérgola, paisagismo e 2º carro.
 */
function villa(ctx: Ctx): void {
  const { b, pal, L, W, D } = ctx;
  const r = ctx.rng.fork('villa');
  const u = { ax: r.range(-0.2, 0.2), white: r.chance(0.5), bw: r.range(0.5, 0.7), bd: r.range(0.8, 1.05), bside: r.chance(0.5) ? 1 : -1, pool: r.range(-2, 2) };
  const rect = buildable(ctx, D * 0.2, D * 0.25, W * 0.12);
  const fh = 3.2;
  // volume térreo largo + volume superior deslocado em balanço
  // os volumes crescem em todos os níveis (82 % → 100 %); a posição vem do porte final
  const grow = 0.82 + 0.045 * (L - 1);
  const awMax = Math.min(rect.w * 0.7, 20);
  const aw = awMax * grow, ad = Math.min(rect.d * 0.55, 13) * grow;
  const ax = rect.cx + u.ax * (rect.w - awMax);
  const az = rect.cz + rect.d / 2 - ad / 2;
  const wallA = u.white ? pal.white : pal.wall;
  let y = buildVolume(ctx, { cx: ax, cz: az, w: aw, d: ad, floors: 1, fh, windows: 'curtain', ground: 'lobby', wall: wallA, bands: false, rng: r.fork('a') });
  const yA = y;
  roof(ctx, { cx: ax, cz: az, w: aw, d: ad, y, kind: 'flat', parapet: false, clutter: 0.1 });
  const bw = aw * u.bw, bd = ad * u.bd;
  const bx = ax + u.bside * aw * 0.25;
  const bz = az - ad * 0.15;
  if (L >= 2) {
    y = buildVolume(ctx, { cx: bx, cz: bz, w: bw, d: bd, y0: y + 0.25, floors: L >= 4 ? 2 : 1, fh, windows: 'ribbon', winW: 0.9, wall: ctx.eco ? pal.wood : pal.wall2, bands: false, rng: r.fork('b') });
    roof(ctx, { cx: bx, cz: bz, w: bw, d: bd, y, kind: ctx.style.id === 'midCentury' ? 'shed' : 'flat', parapet: false, clutter: 0.2 });
  }
  // N5: pérgola sobre o terraço do térreo, no lado oposto ao volume superior
  if (L >= 5 && b.lod < 2) {
    const px = ax - u.bside * aw * 0.28, pw = aw * 0.38, pd = ad * 0.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, px + sx * pw / 2, yA + 0.25, az + sz * pd / 2, 0.18, 2.4, 0.18, pal.trim);
    frame(b, px, yA + 2.65, az, pw, pd, 0.2, 0.18, pal.trim);
  }
  // piscina e deck no fundo (N3+)
  const backD = az - ad / 2 + D / 2;
  if (L >= 3 && backD > 5) {
    pave(ctx, ax, az - ad / 2 - 1.5, aw, 3, 0xc4a77d);
    const pz = az - ad / 2 - 3 - Math.min(3, backD * 0.25), pw = Math.min(10, aw * 0.6), pd = Math.min(4, backD * 0.35);
    pool(b, pal, ax + u.pool, pz, pw, pd);
    ctx.occupied.push({ cx: ax + u.pool, cz: pz, w: pw + 1, d: pd + 1 });
    ctx.occupied.push({ cx: ax, cz: az - ad / 2 - 1.5, w: aw, d: 3 });
  }
  // garagem coberta e acesso
  const zEnd = D / 2 - ctx.sidewalk;
  pave(ctx, rect.cx + rect.w / 2 - 2, (az + ad / 2 + zEnd) / 2, 3.4, zEnd - az - ad / 2);
  car(b, r.fork('car1'), rect.cx + rect.w / 2 - 2, zEnd - 3, 0);
  if (L >= 5) car(b, r.fork('car2'), rect.cx + rect.w / 2 - 2, zEnd - 7.5, 0);
  // paisagismo (cercas vivas a partir do N4)
  if (b.lod < 2 && L >= 4) {
    hedge(b, pal, -W / 2 + 0.5, 0, 0.8, D - ctx.sidewalk - 1, 1.4);
    hedge(b, pal, W / 2 - 0.5, 0, 0.8, D - ctx.sidewalk - 1, 1.4);
    hedge(b, pal, 0, -D / 2 + 0.5, W - 1.8, 0.8, 1.4);
  }
  // N5: espelho d'água com fonte e portão na entrada; moradores e bicicletas
  if (L >= 5) {
    const at = findSpot(ctx, r.fork('fountain'), { cx: ax - W * 0.15, cz: (az + ad / 2 + zEnd) / 2, w: W * 0.5, d: zEnd - az - ad / 2 - 0.6 }, 2.2, 2.2, 0.3);
    if (at) fountain(ctx, at.x, at.z, 1.0);
    gate(ctx, rect.cx + rect.w / 2 - 2, zEnd - 0.3, 3.2, false);
  }
  if (b.lod === 0) {
    const lr = r.fork('life');
    person(b, lr, ax - 1.5, az + ad / 2 + 1.0, { rotY: lr.range(-0.6, 0.6) });
    if (ctx.sidewalk >= 0.8) mailbox(b, lr, rect.cx + rect.w / 2 - 4.4, zEnd + 0.35, {});
  }
  scatterTrees(ctx, 0, -D / 2 + 2.5, W - 3, 3, Math.round(W / 6), ['poplar', 'round'], 'villa-back');
  scatterTrees(ctx, -W / 2 + 3, zEnd - 2, 4, 3, 2, ['round'], 'villa-front');
}

/* ---------------------------------------------------------------- catálogo */

const RES_SPECS = ['generic', 'selfSufficient'] as const;

export const RESIDENTIAL_LOW: Archetype[] = [
  { id: 'res.house', name: 'Casa / sobrado', family: 'res.house', zone: 'residential', specs: [...RES_SPECS], densities: ['low'], minCells: 2, weight: 4, ground: 'lawn', build: house },
  { id: 'res.townhouse', name: 'Casa estreita geminável', zone: 'residential', specs: [...RES_SPECS], densities: ['low'], maxW: 1, minD: 1, weight: 3, styles: ['european', 'artDeco', 'retroIndustrial'], ground: 'lawn', build: townhouse },
  { id: 'res.cottage', name: 'Chalé rural', zone: 'residential', specs: [...RES_SPECS], densities: ['low'], levels: [1, 5], minW: 2, weight: 1, styles: ['countryside'], ground: 'lawn', build: cottage },
  { id: 'res.villa', name: 'Casa moderna / mansão', zone: 'residential', specs: [...RES_SPECS], densities: ['low'], levels: [1, 5], minW: 3, minD: 3, weight: 2, styles: ['modern', 'midCentury', 'korean'], ground: 'lawn', build: villa },
];
