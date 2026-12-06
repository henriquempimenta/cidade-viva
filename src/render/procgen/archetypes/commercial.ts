import type { Archetype } from '../catalog';
import type { MeshBuilder, V3 } from '../geom/MeshBuilder';
import { box, cylinder, frame, sphere, vaultRoof } from '../geom/primitives';
import { buildable, capFloors, growFloors, type Ctx, type Rect } from '../grammar/context';
import { buildVolume } from '../grammar/facade';
import { person, sandwichSign, sprinkle, trashBin, bike } from '../grammar/life';
import { car, crates, poleSign, streetLamp, tree, umbrellaTable } from '../grammar/props';
import { roof } from '../grammar/roofs';
import { parking, pave, scatterTrees } from '../grammar/site';
import type { Rng } from '../rng';
import type { RoofKind } from '../styles';
import { shade, vary } from '../styles';
import { slenderFloors } from '../grammar/slender';
import { LIFE_TRIS, lifeBudget, rowBlock, rowUnits } from '../grammar/rowblock';
import { highWindows, towerOnPodium } from '../grammar/tower';

export const NEON = [0xff3d7f, 0x35e0ff, 0xffd23d, 0x7dff5a, 0xb36bff, 0xff7a2e];

/** Letreiro de cobertura (caixa neon sobre estrutura). */
function roofSign(ctx: Ctx, cx: number, y: number, z: number, w: number, color: number): void {
  const { b, pal } = ctx;
  // LOD2: só a caixa do letreiro (mantém a altura); os pés ficam para LOD0/1
  if (b.lod < 2) for (const s of [-1, 1]) box(b, cx + s * w * 0.35, y, z, 0.15, 1.2, 0.15, pal.steel);
  box(b, cx, y + 1.2, z, w, Math.min(1.8, w * 0.22), 0.3, color, { group: 'neon' });
}

/* ------------------------------------------------------------ ícones e vida (pacote E, rodada 3) */

/*
 * Ícones de telhado e de fachada (donut, casquinha, telão, outdoor, letreiro vertical, holofote,
 * bandeiras) e cenas de vida (fila, mesas com gente sentada, ônibus, carrinhos, caixotes).
 *
 * - Ícones que mudam a silhueta (donut, casquinha, outdoor) aparecem em todos os LODs, com
 *   menos segmentos no LOD1/LOD2, para a altura não variar entre LODs.
 * - Vida (pessoas, cadeiras, carrinhos) só no LOD0; o ônibus fica no LOD1 como um bloco.
 * - Todo sorteio novo usa um `fork` próprio; os sorteios acontecem antes de qualquer retorno
 *   por LOD (o arranjo é o mesmo em todos os LODs).
 */

/** Triângulos de vida emitidos (para o teste de orçamento: vida ≤ +15 % no LOD0). */
export const lifeTally = { tris: 0 };

/** Executa `fn` contando os triângulos emitidos como "vida". */
function life<T>(ctx: Ctx, fn: () => T): T {
  const t0 = ctx.b.triangleCount();
  const v = fn();
  lifeTally.tris += ctx.b.triangleCount() - t0;
  return v;
}

/** Marca uma característica do lote em `meta.tags` (sem repetir). */
function tag(ctx: Ctx, t: string): void {
  if (!ctx.stats.tags.includes(t)) ctx.stats.tags.push(t);
}

/** Cores de cartaz (outdoor, telão). */
const AD = [0xf2c230, 0xd7322f, 0x2e6da4, 0x3f9e5a, 0xf29e7d, 0xf4f1ea, 0x7a3f6e];
/** Bandeiras tricolores (faixas verticais). */
const FLAGS: [number, number, number][] = [
  [0x009c3b, 0xffdf00, 0x002776], [0x0055a4, 0xffffff, 0xef4135], [0x009246, 0xffffff, 0xce2b37],
  [0x000000, 0xdd0000, 0xffce00], [0xc60c30, 0xffffff, 0x003478], [0x006847, 0xffffff, 0xce1126],
  [0xff9933, 0xffffff, 0x138808], [0xaa151b, 0xf1bf00, 0xaa151b], [0x74acdf, 0xffffff, 0x74acdf],
];
/** Cores de frutas e verduras. */
const PRODUCE = [0xd7322f, 0xf2a01c, 0x7dbb42, 0x9b59b6, 0xe8d36a, 0x3f7a2f, 0xe86a2e];

/** O ponto (x, z) com meia-largura (hw, hd) cabe no lote com folga `m`? */
function inLot(ctx: Ctx, x: number, z: number, hw: number, hd: number, m = 0): boolean {
  return Math.abs(x) + hw <= ctx.W / 2 - m && Math.abs(z) + hd <= ctx.D / 2 - m;
}

/**
 * Donut gigante em pé, de frente para a rua: toro de 6×4 segmentos (48 triângulos) com cobertura
 * rosa na face da frente, sobre um pino curto. Base em y. Retorna o topo.
 */
function giantDonut(b: MeshBuilder, x: number, y: number, z: number, R: number, icing: number): number {
  const r = R * 0.45;
  const nu = 6, nv = b.lod >= 2 ? 3 : 4;
  const cy = y + 0.6 + R + r;
  box(b, x, y, z, 0.25, 0.6 + 0.2, 0.25, 0x5a5f62);
  const P = (i: number, j: number): V3 => {
    const u = (i / nu) * Math.PI * 2 + Math.PI / 2, v = (j / nv) * Math.PI * 2 + Math.PI / 4;
    const k = R + r * Math.cos(v);
    return [x + k * Math.cos(u), cy + k * Math.sin(u), z + r * Math.sin(v)];
  };
  for (let i = 0; i < nu; i++) {
    const um = ((i + 0.5) / nu) * Math.PI * 2 + Math.PI / 2;
    const c: V3 = [x + R * Math.cos(um), cy + R * Math.sin(um), z];
    for (let j = 0; j < nv; j++) {
      const a = P(i, j), bb = P(i + 1, j), cc = P(i + 1, j + 1), d = P(i, j + 1);
      const front = (a[2] + bb[2] + cc[2] + d[2]) / 4 - z > 0.05;
      b.quad(a, bb, cc, d, front ? icing : 0xc98a4b, front ? 'neon' : 'base', c);
    }
  }
  return cy + R + r;
}

/** Casquinha de sorvete gigante (cone invertido + bola + cereja). Base em y. Retorna o topo. */
function giantCone(b: MeshBuilder, x: number, y: number, z: number, s: number, scoop: number): number {
  const seg = b.lod >= 1 ? 5 : 6;
  cylinder(b, x, y, z, 0.08 * s, 1.7 * s, seg, 0xd9a05b, { rTop: 0.62 * s, top: false });
  sphere(b, x, y + 1.7 * s + 0.35 * s, z, 0.7 * s, scoop, seg, b.lod >= 1 ? 3 : 4, 'neon');
  if (b.lod === 0) sphere(b, x, y + 1.7 * s + 1.12 * s, z, 0.16 * s, 0xd7322f, 4, 2);
  return y + 1.7 * s + 1.28 * s;
}

/**
 * Telão de LED na fachada +Z (quad neon de cor por seed), com moldura escura e duas "cenas"
 * em outras cores. Só LOD0/1 (não muda a silhueta).
 */
function bigScreen(ctx: Ctx, r: Rng, x: number, y0: number, z: number, w: number, h: number): void {
  const { b } = ctx;
  const c = r.pick(NEON), c2 = r.pick(NEON), c3 = r.pick(AD);
  if (b.lod >= 2 || w < 1.5 || h < 1.2) return;
  box(b, x, y0 - 0.15, z + 0.12, w + 0.3, h + 0.3, 0.24, 0x1d1f22, { bottom: true });
  const zf = z + 0.25;
  b.quad([x - w / 2, y0, zf], [x + w / 2, y0, zf], [x + w / 2, y0 + h, zf], [x - w / 2, y0 + h, zf], c, 'neon');
  if (b.lod === 0) {
    b.quad([x - w * 0.4, y0 + h * 0.15, zf + 0.02], [x + w * 0.05, y0 + h * 0.15, zf + 0.02], [x + w * 0.05, y0 + h * 0.8, zf + 0.02], [x - w * 0.4, y0 + h * 0.8, zf + 0.02], c2, 'neon');
    b.quad([x + w * 0.12, y0 + h * 0.2, zf + 0.02], [x + w * 0.42, y0 + h * 0.2, zf + 0.02], [x + w * 0.42, y0 + h * 0.45, zf + 0.02], [x + w * 0.12, y0 + h * 0.45, zf + 0.02], c3, 'neon');
  }
  b.anchor({ kind: 'sign', pos: [x, y0 + h / 2, zf], axis: [0, 0, 1], radius: w / 2, phase: r.next(), color: c });
}

/**
 * Outdoor de cobertura: painel w×h sobre dois pés, de frente para a rua, com faixa iluminada.
 * No LOD2 fica só o painel (mesma altura). Retorna o topo.
 */
function billboard(ctx: Ctx, r: Rng, cx: number, y: number, cz: number, w: number, h: number): number {
  const { b, pal } = ctx;
  const bg = r.pick(AD), stripe = r.pick(NEON), legs = 1.6;
  const py = y + legs;
  if (b.lod < 2) for (const s of [-1, 1]) box(b, cx + s * w * 0.3, y, cz, 0.22, legs, 0.22, pal.steel);
  box(b, cx, py, cz, w, h, 0.25, shade(pal.steel, -0.1), { front: false });
  b.quad([cx - w / 2, py, cz + 0.13], [cx + w / 2, py, cz + 0.13], [cx + w / 2, py + h, cz + 0.13], [cx - w / 2, py + h, cz + 0.13], bg);
  if (b.lod < 2) {
    b.quad([cx - w / 2 + 0.3, py + h * 0.55, cz + 0.15], [cx + w / 2 - 0.3, py + h * 0.55, cz + 0.15], [cx + w / 2 - 0.3, py + h * 0.8, cz + 0.15], [cx - w / 2 + 0.3, py + h * 0.8, cz + 0.15], stripe, 'neon');
    if (b.lod === 0) box(b, cx, py - 0.1, cz + 0.45, w, 0.08, 0.6, pal.steel, { bottom: true }); // passarela
  }
  return py + h;
}

/** Letreiro vertical (blade) preso à fachada +Z em z, de y0 a y0+h, avançando `out` m. */
function blade(ctx: Ctx, r: Rng, x: number, z: number, y0: number, h: number, color: number, o: { out?: number; deco?: boolean } = {}): void {
  const { b, pal } = ctx;
  const phase = r.next();
  const out = Math.min(o.out ?? 1.0, ctx.D / 2 - z - 0.05);
  if (b.lod >= 2 || h < 1 || out < 0.4) return;
  box(b, x, y0 + h * 0.5, z + 0.1, 0.12, 0.12, 0.2, pal.steel);
  box(b, x, y0, z + 0.05 + out / 2, 0.28, h, out - 0.1, color, { group: 'neon', bottom: true });
  if (o.deco && b.lod === 0) {
    // coroa escalonada do Art Déco
    box(b, x, y0 + h, z + 0.05 + out / 2, 0.32, 0.35, out * 0.8, shade(pal.trim, 0.1));
    box(b, x, y0 + h + 0.35, z + 0.05 + out / 2, 0.32, 0.3, out * 0.45, shade(pal.trim, 0.1));
  }
  b.anchor({ kind: 'sign', pos: [x, y0 + h / 2, z + out / 2], axis: [1, 0, 0], radius: h / 2, phase, color });
}

/** Cor do feixe do holofote (fria e escura: o feixe ainda é opaco, ver `searchlight`). */
const BEAM = 0x9fb0d0;

/**
 * Holofote para o céu sobre a cobertura: tambor, lente neon e feixe (cone fino de 6 lados, grupo
 * neon, marcado como efeito: fora da altura do edifício). Inclinação (lx, lz) em m de deslocamento
 * do topo do feixe. Âncora `sign` com o eixo do feixe (o jogo pode varrer o céu).
 */
function searchlight(ctx: Ctx, r: Rng, x: number, y: number, z: number, lx: number, lz: number): void {
  const { b } = ctx;
  const phase = r.next();
  const H = 22;
  const len = Math.hypot(lx, H, lz);
  b.anchor({ kind: 'sign', pos: [x, y + 0.9, z], axis: [lx / len, H / len, lz / len], radius: len, phase, color: 0xeef3ff });
  if (b.lod >= 2) return;
  box(b, x, y, z, 0.7, 0.4, 0.7, 0x2f3336);
  cylinder(b, x, y + 0.4, z, 0.4, 0.5, 6, 0x5d6266, { topColor: 0xfff6d8 });
  if (b.lod === 0) {
    // lente acesa
    cylinder(b, x, y + 0.88, z, 0.33, 0.04, 6, 0xfff6d8, { group: 'neon' });
  }
  // feixe
  const top: V3 = [x + lx, y + 0.9 + H, z + lz];
  // feixe fino e de cor fria escura: enquanto não há material translúcido, o feixe opaco
  // pesa menos no céu (3ª revisão, item 10)
  const r0 = 0.3, r1 = 0.7, n = 6;
  b.beginFx();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0: V3 = [x + Math.cos(a0) * r0, y + 0.92, z + Math.sin(a0) * r0];
    const p1: V3 = [x + Math.cos(a1) * r0, y + 0.92, z + Math.sin(a1) * r0];
    const q0: V3 = [top[0] + Math.cos(a0) * r1, top[1], top[2] + Math.sin(a0) * r1];
    const q1: V3 = [top[0] + Math.cos(a1) * r1, top[1], top[2] + Math.sin(a1) * r1];
    b.quad(p0, p1, q1, q0, BEAM, 'neon', [(x + top[0]) / 2, (y + top[1]) / 2, (z + top[2]) / 2]);
  }
  b.endFx();
}

/**
 * Bandeiras de países sobre uma marquise: `n` mastros de x0 a x1 em z, base em y.
 * Tricolores (12 triângulos cada) e âncora `flag` por bandeira (LOD0).
 */
function flags(ctx: Ctx, r: Rng, x0: number, x1: number, y: number, z: number, n: number): void {
  const { b } = ctx;
  const picks = Array.from({ length: n }, () => r.pick(FLAGS));
  const phase = r.next();
  if (b.lod >= 2 || n < 1) return;
  const fw = 1.1, fh = 0.72, ph = 2.3;
  for (let i = 0; i < n; i++) {
    const px = n === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (n - 1);
    if (!inLot(ctx, px + fw / 2, z, fw / 2 + 0.05, 0.1)) continue;
    box(b, px, y, z, 0.07, ph, 0.07, 0xd0d4d6, { top: b.lod === 0 });
    if (b.lod > 0) continue;
    const c = picks[i];
    for (let k = 0; k < 3; k++) {
      const a: V3 = [px + (k * fw) / 3, y + ph - fh, z], e: V3 = [px + ((k + 1) * fw) / 3, y + ph - fh, z];
      const t1: V3 = [e[0], y + ph, z], t0: V3 = [a[0], y + ph, z];
      b.quad(a, e, t1, t0, c[k]);
      b.quad(e, a, t0, t1, c[k]);
    }
    b.anchor({ kind: 'flag', pos: [px, y + ph - fh / 2, z], axis: [0, 1, 0], radius: fw / 2, phase: (phase + i * 0.17) % 1, color: c[0] });
  }
}

/** Cadeira simples (assento + encosto), de frente para +Z local após `rotY`. */
function chair(b: MeshBuilder, x: number, z: number, rotY: number, color: number): void {
  b.push().translate(x, 0, z).rotateY(rotY);
  box(b, 0, 0, 0.02, 0.42, 0.44, 0.42, color);
  box(b, 0, 0.44, -0.2, 0.42, 0.45, 0.06, color, { bottom: false });
  b.pop();
}

/**
 * Mesa de calçada com duas cadeiras (uma de cada lado, ao longo de X) e até duas pessoas
 * sentadas (no máximo `maxSeated`). Retorna quantas pessoas sentaram (o mesmo em todos os LODs). Com `umbrella`, a mesa tem guarda-sol (visível no LOD1). Pegada ≈ 2,6 × 1,2 m
 * (guarda-sol: raio 1,3 m).
 */
function cafeSet(ctx: Ctx, r: Rng, x: number, z: number, o: { umbrella?: number | null; seated?: number; chair?: number; maxSeated?: number } = {}): number {
  const { b } = ctx;
  const p = o.seated ?? 0.6;
  const sit = [r.chance(p), r.chance(p)];
  // teto de pessoas sentadas (orçamento de vida): mantém as primeiras sorteadas
  let room = o.maxSeated ?? 2;
  for (let i = 0; i < 2; i++) if (sit[i]) sit[i] = room-- > 0;
  const seated = (sit[0] ? 1 : 0) + (sit[1] ? 1 : 0);
  const who = [r.fork('a'), r.fork('b')];
  const chairColor = o.chair ?? r.pick([0x2f3336, 0xe8e4da, 0x8a6a48, 0x3f7a4f]);
  if (o.umbrella != null) umbrellaTable(b, o.umbrella, x, z);
  if (b.lod > 0) return seated;
  life(ctx, () => {
    if (o.umbrella == null) {
      cylinder(b, x, 0, z, 0.06, 0.72, 4, 0x3a3f44, { top: false });
      cylinder(b, x, 0.72, z, 0.42, 0.04, 6, 0xe8e4da);
    }
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      const cx = x + s * 0.85;
      const rot = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      chair(b, cx - s * 0.04, z, rot, chairColor);
      if (sit[i]) person(b, who[i], cx, z, { pose: 'sit', rotY: rot });
    }
  });
  return seated;
}

/**
 * Fila em escala real ao longo de X: pessoas a 0,62 m, olhando para a porta (em x0), segurança
 * de preto ao lado da porta e cordão com pedestais. `dir` = +1 (fila para +X) ou -1.
 */
function queueLine(ctx: Ctx, r: Rng, x0: number, z: number, dir: 1 | -1, n: number, ropeZ: number): void {
  const { b } = ctx;
  const rs = Array.from({ length: n }, (_, i) => ({ r: r.fork(i), dz: r.range(-0.12, 0.12), rot: r.range(-0.4, 0.4), walk: r.chance(0.15) }));
  if (b.lod > 0 || n < 1) return;
  life(ctx, () => {
    person(b, r.fork('bouncer'), x0 - dir * 0.9, z - 0.25, { color: 0x1b1c1f, height: 1.9 });
    for (let i = 0; i < n; i++) {
      const q = rs[i];
      person(b, q.r, x0 + dir * (0.35 + i * 0.62), z + q.dz, { rotY: -dir * Math.PI / 2 + q.rot, pose: q.walk ? 'walk' : 'stand' });
    }
    // pedestais e cordão vermelho
    const xa = x0 + dir * 0.1, xb = x0 + dir * (0.35 + n * 0.62);
    const posts = Math.max(2, Math.round(Math.abs(xb - xa) / 2) + 1);
    for (let i = 0; i < posts; i++) cylinder(b, xa + ((xb - xa) * i) / (posts - 1), 0, ropeZ, 0.05, 0.95, 4, 0xc9a14e, { top: false });
    box(b, (xa + xb) / 2, 0.82, ropeZ, Math.abs(xb - xa), 0.06, 0.06, 0xb0182a, { bottom: true });
  });
}

/** Ônibus de turismo (12 × 2,5 × 3,4 m) ao longo de X. LOD1: um bloco; LOD2: nada. */
function tourBus(ctx: Ctx, r: Rng, x: number, z: number): void {
  const { b } = ctx;
  const body = r.pick([0xf4f1ea, 0xe8e4da, 0x2e6da4, 0xd7322f]);
  const stripe = r.pick(NEON);
  if (b.lod >= 2) return;
  life(ctx, () => {
    const L = 12, Wd = 2.5;
    if (b.lod === 1) {
      box(b, x, 0.35, z, L, 3.05, Wd, body);
      return;
    }
    box(b, x, 0.35, z, L, 3.05, Wd, body);
    for (const s of [-1, 1]) {
      // eixos (rodas) e faixa de janelas nos dois lados
      box(b, x + s * L * 0.3, 0, z, 1.0, 0.7, Wd + 0.04, 0x1d1f22, { top: false });
      const zz = z + s * (Wd / 2 + 0.01);
      const q = (y0: number, y1: number, c: number, g: 'base' | 'glass') =>
        s > 0
          ? b.quad([x - L / 2 + 0.3, y0, zz], [x + L / 2 - 1.2, y0, zz], [x + L / 2 - 1.2, y1, zz], [x - L / 2 + 0.3, y1, zz], c, g)
          : b.quad([x + L / 2 - 1.2, y0, zz], [x - L / 2 + 0.3, y0, zz], [x - L / 2 + 0.3, y1, zz], [x + L / 2 - 1.2, y1, zz], c, g);
      q(1.85, 3.0, 0x2b3a44, 'glass');
      q(1.0, 1.35, stripe, 'base');
    }
    // para-brisa
    b.quad([x + L / 2 + 0.01, 1.3, z + Wd / 2 - 0.15], [x + L / 2 + 0.01, 1.3, z - Wd / 2 + 0.15], [x + L / 2 + 0.01, 3.1, z - Wd / 2 + 0.15], [x + L / 2 + 0.01, 3.1, z + Wd / 2 - 0.15], 0x2b3a44, 'glass');
  });
}

/** Fileira de carrinhos de compras encaixados (LOD0), ao longo de X, com baia. */
function cartRow(ctx: Ctx, x: number, z: number, n: number): void {
  const { b } = ctx;
  if (b.lod > 0 || n < 1) return;
  life(ctx, () => {
    const len = 0.9 + (n - 1) * 0.32;
    box(b, x, 0.95, z - 0.45, len + 0.4, 0.06, 0.06, 0x5d6266);
    box(b, x, 0.95, z + 0.45, len + 0.4, 0.06, 0.06, 0x5d6266);
    for (const s of [-1, 1]) box(b, x + s * (len / 2 + 0.2), 0, z, 0.08, 1.0, 0.98, 0x5d6266, { top: false });
    for (let i = 0; i < n; i++) {
      const cx = x - len / 2 + 0.45 + i * 0.32;
      box(b, cx, 0.4, z, 0.85, 0.5, 0.55, 0xb8bec4, { bottom: true });
      if (i === n - 1) box(b, cx + 0.45, 0.9, z, 0.06, 0.08, 0.55, 0xd7322f);
    }
  });
}

/** Banca de caixotes escalonada (2 degraus) com frutas e verduras, de frente para +Z. */
function crateStand(ctx: Ctx, r: Rng, x: number, z: number, w: number): void {
  const { b, pal } = ctx;
  const n = Math.max(2, Math.min(6, Math.floor(w / 0.55)));
  const cols = Array.from({ length: 2 * n }, () => r.pick(PRODUCE));
  if (b.lod >= 2) return;
  box(b, x, 0, z + 0.25, w, 0.55, 0.5, pal.wood);
  box(b, x, 0, z - 0.25, w, 0.85, 0.5, shade(pal.wood, -0.08));
  if (b.lod > 0) return;
  const cw = w / n;
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + cw * (i + 0.5);
    for (const [k, y, zz] of [[0, 0.56, z + 0.25], [1, 0.86, z - 0.25]] as const) {
      b.quad([cx - cw * 0.45, y, zz + 0.22], [cx + cw * 0.45, y, zz + 0.22], [cx + cw * 0.45, y + 0.12, zz - 0.2], [cx - cw * 0.45, y + 0.12, zz - 0.2], cols[i * 2 + k]);
    }
  }
}

/** Toldo listrado inclinado sobre a fachada +Z (faixas alternadas), dentro do lote. */
function stripedAwning(ctx: Ctx, cx: number, z: number, y: number, w: number, depth: number, c1: number, c2: number): void {
  const { b } = ctx;
  const d = Math.min(depth, ctx.D / 2 - z - 0.05);
  if (b.lod >= 2 || d < 0.5) return;
  const n = b.lod === 0 ? Math.max(3, Math.round(w / 0.7)) : 1;
  for (let i = 0; i < n; i++) {
    const x0 = cx - w / 2 + (i * w) / n, x1 = cx - w / 2 + ((i + 1) * w) / n;
    const c = n === 1 ? c1 : i % 2 ? c2 : c1;
    b.quad([x0, y - 0.6, z + d], [x1, y - 0.6, z + d], [x1, y, z + 0.02], [x0, y, z + 0.02], c);
    b.quad([x1, y - 0.6, z + d], [x0, y - 0.6, z + d], [x0, y, z + 0.02], [x1, y, z + 0.02], shade(c, -0.15));
  }
  // sanefa da frente
  box(b, cx, y - 0.85, z + d - 0.02, w, 0.25, 0.04, c1, { bottom: true, top: false });
}

/** Marquise ondulada (Mid-Century): chapa dobrada em `n` vincos sobre a fachada +Z. */
function waveCanopy(ctx: Ctx, cx: number, y: number, z: number, w: number, depth: number, color: number): void {
  const { b } = ctx;
  const d = Math.min(depth, ctx.D / 2 - z - 0.05);
  if (b.lod >= 2 || d < 0.6) return;
  const n = b.lod === 0 ? Math.max(3, Math.round(w / 1.6)) * 2 : 2;
  for (let i = 0; i < n; i++) {
    const x0 = cx - w / 2 + (i * w) / n, x1 = cx - w / 2 + ((i + 1) * w) / n;
    const y0 = y + (i % 2 ? 0.35 : 0), y1 = y + (i % 2 ? 0 : 0.35);
    b.quad([x0, y0, z + d], [x1, y1, z + d], [x1, y1, z], [x0, y0, z], color);
    b.quad([x1, y1, z + d], [x0, y0, z + d], [x0, y0, z], [x1, y1, z], shade(color, -0.2));
  }
}

/** Letreiro "em pé" sobre a marquise (Mid-Century): placa neon com dois pés. */
function standingSign(ctx: Ctx, cx: number, y: number, z: number, w: number, color: number): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  for (const s of [-1, 1]) box(b, cx + s * w * 0.35, y, z, 0.08, 0.45, 0.08, pal.steel);
  box(b, cx, y + 0.45, z, w, 0.8, 0.14, color, { group: 'neon' });
}

/**
 * Identidade de estilo na frente de uma loja (fachada +Z em z, térreo até `gy`, topo em `top`):
 * Art Déco ganha letreiro vertical alto com coroa escalonada; Mid-Century, marquise ondulada com
 * letreiro em pé. Os outros estilos não recebem nada aqui.
 */
function styleFront(ctx: Ctx, r: Rng, cx: number, w: number, z: number, gy: number, top: number, color: number): void {
  const id = ctx.style.id;
  if (id === 'artDeco') {
    // térreo só: o letreiro desce até 0,9 m; com andares, começa acima da loja
    const y0 = top - gy > 3 ? gy + 0.2 : 0.9;
    const h = Math.min(top - 0.3 - y0, 14);
    if (h >= 1.5) blade(ctx, r.fork('deco'), cx + w / 2 - 0.6, z, y0, h, color, { out: 1.1, deco: true });
  } else if (id === 'midCentury') {
    const cw = Math.min(w - 0.6, 10);
    waveCanopy(ctx, cx, gy - 0.5, z, cw, 1.4, ctx.pal.trim);
    standingSign(ctx, cx, gy - 0.15, z + 0.5, Math.min(cw * 0.55, 4.5), color);
  }
}

/** Telhado do comércio baixo pelo estilo (`Style.shopRoofs`, ex.: hanok no Coreano). */
function shopRoof(ctx: Ctx, r: Rng, fallback: RoofKind): RoofKind {
  const w = ctx.style.shopRoofs;
  const kind = w ? r.fork('roof').weighted(w) : fallback;
  if (kind === 'hanok') tag(ctx, 'hanok');
  return kind;
}

/** Vida na faixa da frente (recuo + calçada): sprinkle 'commercial' sem cobrir a porta. */
function frontLife(ctx: Ctx, x: number, w: number, zFront: number, amount: number): void {
  const d = ctx.D / 2 - zFront;
  if (d < 0.8) return;
  life(ctx, () => sprinkle(ctx, { cx: x, cz: zFront + d / 2, w, d } as Rect, 'commercial', amount));
}

/* ------------------------------------------------------------ baixa densidade */

type ShopKind = 'loja' | 'cafe' | 'sorveteria' | 'farmacia';

/**
 * Térreo de esquina: vitrine em L (frente + lado da rua lateral) e entrada chanfrada. O térreo
 * vira dois volumes (fundo inteiro + faixa da frente sem o canto), o canto fica livre sob a laje
 * com um pilar, e a porta de vidro em diagonal fecha o chanfro. Retorna a cota do térreo.
 */
function cornerGround(ctx: Ctx, r: Rng, cx: number, cz: number, w: number, d: number, side: -1 | 1, o: { sign: number; awning: number | null; wall: number; fh: number }): number {
  const { b, pal } = ctx;
  const c = Math.min(2.4, w * 0.25, d * 0.3);
  const sideFace = side < 0 ? 'left' : 'right';
  const zf = cz + d / 2;
  buildVolume(ctx, { cx, cz: cz - c / 2, w, d: d - c, floors: 1, fh: o.fh, ground: 'shop', groundFaces: ['front', sideFace], wall: o.wall, sign: null, awning: null, bands: false, cornice: false, windows: 'punched', rng: r.fork('ga') });
  buildVolume(ctx, { cx: cx - (side * c) / 2, cz: zf - c / 2, w: w - c, d: c, floors: 1, fh: o.fh, ground: 'shop', groundFaces: ['front', sideFace], wall: o.wall, sign: o.sign, awning: o.awning, bands: false, cornice: false, windows: 'punched', rng: r.fork('gb') });
  const xe = cx + side * w / 2;
  // laje sobre o chanfro, pilar de canto e porta de vidro na diagonal
  box(b, xe - side * c / 2, o.fh - 0.25, zf - c / 2, c, 0.25, c, shade(pal.trim, -0.05), { bottom: true });
  box(b, xe - side * 0.15, 0, zf - 0.15, 0.3, o.fh - 0.25, 0.3, pal.trim);
  const p0: V3 = [xe, 0, zf - c], p1: V3 = [xe - side * c, 0, zf];
  const inside: V3 = [xe - side * c, 1, zf - c];
  b.quad(p0, p1, [p1[0], o.fh - 0.9, p1[2]], [p0[0], o.fh - 0.9, p0[2]], pal.glass, 'glass', inside);
  if (b.lod < 2) b.quad([p0[0], o.fh - 0.85, p0[2]], [p1[0], o.fh - 0.85, p1[2]], [p1[0], o.fh - 0.3, p1[2]], [p0[0], o.fh - 0.3, p0[2]], o.sign, 'neon', inside);
  tag(ctx, 'esquina');
  return o.fh;
}

function shop(ctx: Ctx): void {
  const { L, W, D, style } = ctx;
  const r = ctx.rng.fork('shop');
  const rect = buildable(ctx, Math.max(0.5, D * 0.05), Math.max(2, D * 0.25), W >= 16 ? 1.2 : 0.5);
  const parts = rect.w > 18 ? 2 : 1;
  const pw = (rect.w - (parts - 1) * 1.5) / parts;
  const cornerSide: -1 | 1 | 0 = ctx.corner === 'left' ? -1 : ctx.corner === 'right' ? 1 : 0;
  for (let i = 0; i < parts; i++) {
    const rr = r.fork(i);
    const u = { up: rr.chance(0.5) ? 1 : 0, d: rr.range(0.6, 0.9), sign: rr.pick(style.accents), awning: rr.chance(0.6) ? rr.pick(style.accents) : null, gable: rr.chance(0.5), neon: rr.pick(NEON) };
    const re = ctx.rng.fork(`shop-e${i}`);
    const kind = re.weighted<ShopKind>([['loja', 4], ['cafe', 2], ['sorveteria', 1], ['farmacia', 1]]);
    tag(ctx, `var:${kind}`);
    // N1 térrea · N2 sobreloja (às vezes) e toldo · N3 2–3 andares com letreiro de cobertura
    const floors = capFloors(ctx, L === 1 ? 1 : L === 2 ? 1 + u.up : 2 + u.up);
    const d = Math.min(rect.d * u.d, 14);
    const cx = rect.cx - rect.w / 2 + pw / 2 + i * (pw + 1.5);
    const cz = rect.cz + rect.d / 2 - d / 2;
    const wall = i ? ctx.pal.wall2 : ctx.pal.wall;
    const awning = L >= 2 ? u.awning ?? ctx.pal.accent2 : u.awning;
    const fh = style.floorHeight;
    const atCorner = cornerSide !== 0 && (parts === 1 || (cornerSide < 0 ? i === 0 : i === parts - 1)) && pw >= 5 && d >= 4;
    let y: number;
    if (atCorner) {
      y = cornerGround(ctx, rr.fork('corner'), cx, cz, pw, d, cornerSide as -1 | 1, { sign: u.sign, awning, wall, fh });
      if (floors > 1) {
        y = buildVolume(ctx, { cx, cz, w: pw, d, y0: y, floors: floors - 1, ground: 'none', rng: rr.fork('vol'), wall, cornice: L >= 3 ? true : undefined, windows: style.lowWindows === 'ribbon' ? 'ribbon' : 'punched' });
      }
    } else {
      y = buildVolume(ctx, {
        cx, cz, w: pw, d, floors, ground: 'shop', rng: rr.fork('vol'), wall,
        sign: u.sign, awning, cornice: L >= 3 ? true : undefined,
        windows: style.lowWindows === 'ribbon' ? 'ribbon' : 'punched',
      });
    }
    const roofKind = shopRoof(ctx, re, style.id === 'countryside' || (style.id === 'european' && u.gable) ? 'gable' : 'flat');
    const top = roof(ctx, { cx, cz, w: pw, d, y, kind: roofKind, ridge: 'x', clutter: 0.5, solar: ctx.eco });
    const zf = cz + d / 2;
    if (L >= 2 && ctx.b.lod < 2 && style.id !== 'artDeco') {
      // N2+: letreiro "bandeira" na quina e floreiras na frente da vitrine
      const ex = cx + (cornerSide > 0 && atCorner ? -1 : 1) * (pw / 2 - 0.5);
      ctx.b.push().translate(ex, 0, zf);
      box(ctx.b, 0, 2.9, 0.55, 0.12, 0.12, 1.1, ctx.pal.steel);
      box(ctx.b, 0, 2.2, 0.9, 0.2, 1.2, 0.8, u.neon, { group: 'neon', bottom: true });
      ctx.b.pop();
    }
    if (L >= 2 && ctx.b.lod < 2) {
      for (const s of [-1, 1]) {
        if (kind === 'cafe' && s > 0) continue;
        box(ctx.b, cx + s * pw * 0.3, 0, zf + 0.45, 0.9, 0.45, 0.5, shade(ctx.pal.concrete, 0.05));
        box(ctx.b, cx + s * pw * 0.3, 0.45, zf + 0.45, 0.7, 0.3, 0.35, ctx.pal.leaf);
      }
    }
    styleFront(ctx, re, cx, pw, zf, fh, y, u.neon);
    if (L >= 3 && roofKind === 'flat') roofSign(ctx, cx, top - 0.6, cz + d / 2 - 0.6, Math.min(pw * 0.6, 8), u.neon);
    // tipo de loja: café com mesas, sorveteria com casquinha gigante, farmácia com cruz verde
    const front = D / 2 - zf;
    if (kind === 'cafe' && front >= 2.0) {
      const n = Math.max(1, Math.min(2, Math.floor((pw * 0.5) / 2.8)));
      for (let k = 0; k < n; k++) cafeSet(ctx, re.fork(`t${k}`), cx + pw * 0.1 + k * 2.8, Math.min(zf + 1.1, D / 2 - 0.7), {});
    } else if (kind === 'sorveteria') {
      const s = Math.min(1.2, pw / 6);
      if (roofKind === 'flat') giantCone(ctx.b, cx - pw / 2 + 1.2 * s + 0.4, top, cz + d / 2 - 1.2 * s - 0.3, s, re.pick([0xf7b6d2, 0xfff1c9, 0x9fe3c8, 0x7a4a2e]));
      else poleSign(ctx.b, cx - pw / 2 + 0.6, Math.min(zf + 0.6, D / 2 - 0.5), 3.2, 1.1, re.pick(NEON));
    } else if (kind === 'farmacia' && ctx.b.lod < 2) {
      const gx = cx - pw / 2 + 1.0, gy = fh + 0.4 + (floors > 1 ? 0.2 : 0);
      if (gy + 0.9 < y) {
        box(ctx.b, gx, gy, zf + 0.12, 0.9, 0.3, 0.18, 0x2fd36a, { group: 'neon' });
        box(ctx.b, gx, gy - 0.3, zf + 0.12, 0.3, 0.9, 0.18, 0x2fd36a, { group: 'neon' });
      }
    }
    if (kind !== 'cafe') life(ctx, () => sandwichSign(ctx.b, re.fork('a-frame'), cx + pw * 0.2, Math.min(zf + 0.8, D / 2 - 0.4), { rotY: 0.2 }));
    frontLife(ctx, cx, pw, zf + 0.6, 0.45);
  }
  const backD = rect.cz - rect.d / 2 + D / 2 + rect.d * 0.1;
  if (backD > 4) parking(ctx, 0, -D / 2 + backD / 2, W - 1, backD - 1, 0.4);
}

/**
 * Lanchonete: N1 letreiro na fachada · N2 totem e faixa neon · N3 anexo de drive-thru e letreiro no
 * telhado. Ícone por seed no telhado (donut gigante ou casquinha) e mesas com gente na frente.
 */
function diner(ctx: Ctx): void {
  const { b, pal, L, W, D } = ctx;
  const r = ctx.rng.fork('diner');
  const u = { wall: vary(r.pick([0xe8e4da, 0xd7dde0, 0xf0d9a8]), r, 0.02), vault: r.chance(0.5), band: r.pick(NEON), pole: r.pick(NEON) };
  const re = ctx.rng.fork('diner-e');
  const icon = re.weighted<'donut' | 'cone' | 'none'>([['donut', 3], ['cone', 2], ['none', 1]]);
  const icing = re.pick([0xff7ab6, 0xffd23d, 0x7a4a2e, 0x35e0ff]);
  tag(ctx, `var:${icon}`);
  const w = Math.min(W * 0.6, 16), d = Math.min(D * 0.35, 9);
  const cx = -W / 2 + w / 2 + 1, cz = D / 2 - ctx.sidewalk - d / 2 - 2;
  const y = buildVolume(ctx, { cx, cz, w, d, floors: 1, fh: 3.6, wall: u.wall, windows: 'ribbon', winW: 0.95, winH: 0.45, ground: 'shop', sign: pal.accent, awning: null, bands: false, rng: r.fork('vol') });
  if (u.vault) vaultRoof(b, cx, y, cz, w, d, d * 0.25, shade(pal.metal, 0.1), { ridge: 'x', capColor: u.wall });
  else roof(ctx, { cx, cz, w, d, y, kind: 'flat', clutter: 0.4 });
  if (L >= 2) {
    box(b, cx, 2.6, cz + d / 2, w + 0.3, 0.4, 0.3, u.band, { group: 'neon' });
    poleSign(b, W / 2 - 2, D / 2 - ctx.sidewalk - 1.5, 7, 3.2, u.pole);
  }
  if (L >= 3) {
    // anexo do drive-thru nos fundos, com janela de atendimento e letreiro maior no telhado
    const aw = Math.min(w * 0.4, 6), ad = Math.min(4, D * 0.2);
    const ax = cx - w / 2 + aw / 2, az = cz - d / 2 - ad / 2 + 0.05;
    const ay = buildVolume(ctx, { cx: ax, cz: az, w: aw, d: ad, floors: 1, fh: 3.2, wall: shade(u.wall, -0.05), windows: 'ribbon', blind: { front: true }, bands: false, rng: r.fork('annex') });
    roof(ctx, { cx: ax, cz: az, w: aw, d: ad, y: ay, kind: 'flat', clutter: 0 });
    roofSign(ctx, cx, y + (u.vault ? d * 0.25 : 0.25), cz, Math.min(w * 0.6, 8), u.pole);
  }
  // ícone gigante no canto esquerdo da cobertura, à frente do letreiro
  const ry = y + (u.vault ? d * 0.25 * 0.75 : 0.25);
  const s = Math.min(1, w / 8);
  if (icon === 'donut') giantDonut(b, cx - w / 2 + 1.7 * s + 0.3, ry, cz + d * 0.2, 1.25 * s, icing);
  else if (icon === 'cone') giantCone(b, cx - w / 2 + 1.0 * s + 0.4, ry, cz + d * 0.2, 1.1 * s, icing);
  // mesas com gente na faixa da frente (2 m entre a vitrine e a calçada)
  const tz = cz + d / 2 + 1.0;
  const n = Math.max(1, Math.min(3, Math.floor((w - 1) / 3)));
  for (let i = 0; i < n; i++) cafeSet(ctx, re.fork(`t${i}`), cx - w / 2 + 1.6 + i * 3, tz, { chair: u.band });
  parking(ctx, W / 2 - (W - w - 3) / 2 - 0.5, 0, Math.max(3, W - w - 3), D - ctx.sidewalk - 2, 0.6);
  scatterTrees(ctx, cx, -D / 2 + 3, w, 4, 2, ['round'], 'diner');
}

/**
 * Posto: N1 uma ilha de bombas · N2 duas ilhas e totem alto · N3 lava-rápido e loja maior.
 * LOD1 enxuto: marquise em bloco único com dois pilares, ilha + bombas num bloco só.
 */
function gasStation(ctx: Ctx): void {
  const { b, pal, L, W, D } = ctx;
  const r = ctx.rng.fork('gas');
  const brand = r.pick([0xd7322f, 0x1f6fbf, 0x2f9e5a, 0xf2a01c]);
  const re = ctx.rng.fork('gas-e');
  pave(ctx, 0, -ctx.sidewalk / 2, W, D - ctx.sidewalk, pal.asphalt);
  // marquise
  const cw = Math.min(W * 0.7, 18), cd = Math.min(D * 0.4, 10);
  const cz = D / 2 - ctx.sidewalk - cd / 2 - 2;
  if (b.lod === 0) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, sx * cw * 0.35, 0, cz + sz * cd * 0.3, 0.4, 4.6, 0.4, pal.white);
    box(b, 0, 4.6, cz, cw, 0.9, cd, pal.white, { bottom: true });
    box(b, 0, 4.6, cz, cw + 0.05, 0.5, cd + 0.05, brand, { group: 'neon', top: false, bottom: false });
    // luminárias embaixo da marquise
    for (const sx of [-1, 1]) b.quad([sx * cw * 0.2 - 1, 4.58, cz + 1], [sx * cw * 0.2 + 1, 4.58, cz + 1], [sx * cw * 0.2 + 1, 4.58, cz - 1], [sx * cw * 0.2 - 1, 4.58, cz - 1], 0xfff4d0, 'neon');
  } else {
    // LOD1/2: dois pilares centrais e a marquise num bloco (faixa da marca só na frente)
    if (b.lod === 1) for (const sx of [-1, 1]) box(b, sx * cw * 0.35, 0, cz, 0.5, 4.6, 0.5, pal.white, { top: false });
    box(b, 0, 4.6, cz, cw, 0.9, cd, pal.white, { bottom: true, front: false });
    b.quad([-cw / 2, 4.6, cz + cd / 2], [cw / 2, 4.6, cz + cd / 2], [cw / 2, 5.5, cz + cd / 2], [-cw / 2, 5.5, cz + cd / 2], brand, 'neon');
  }
  const islands = L >= 2 ? 2 : 1;
  for (let i = 0; i < islands; i++) {
    const px = islands === 1 ? 0 : (i - 0.5) * cw * 0.4;
    const rc = r.fork(`pump${i}`);
    const hasCar = rc.chance(0.6);
    const ri = re.fork(`i${i}`);
    const attendant = ri.chance(0.7);
    if (b.lod >= 2) continue;
    if (b.lod === 1) {
      box(b, px, 0, cz, 1.0, 1.85, 3.0, shade(pal.white, -0.05));
      if (hasCar) car(b, rc, px + 2.4, cz, 0);
      continue;
    }
    box(b, px, 0, cz, 1.6, 0.25, 3.5, pal.concrete);
    for (const sz of [-1, 1]) {
      box(b, px, 0.25, cz + sz * 1.0, 0.7, 1.6, 0.5, shade(pal.white, -0.05));
      // visor da bomba e mangueira
      b.quad([px + 0.36, 1.2, cz + sz * 1.0 - 0.18], [px + 0.36, 1.2, cz + sz * 1.0 + 0.18], [px + 0.36, 1.6, cz + sz * 1.0 + 0.18], [px + 0.36, 1.6, cz + sz * 1.0 - 0.18], 0x7dff5a, 'neon');
      box(b, px + 0.4, 0.6, cz + sz * 1.0, 0.08, 0.7, 0.08, 0x1d1f22);
    }
    if (hasCar) car(b, rc, px + 2.4, cz, 0);
    if (attendant) life(ctx, () => person(b, ri, px + 1.15, cz - 0.6, { rotY: Math.PI / 2, color: brand }));
  }
  // loja de conveniência (2 andares no N3, com lava-rápido ao lado)
  const sw = Math.min(W * 0.6, 14), sd = Math.min(D * 0.28, 8);
  const sz = -D / 2 + sd / 2 + 1.5;
  const wash = L >= 3 && W - sw >= 8;
  const sx = wash ? -W / 2 + sw / 2 + 1 : 0;
  const y = buildVolume(ctx, { cx: sx, cz: sz, w: sw, d: sd, floors: L >= 3 ? 2 : 1, fh: 3.6, ground: 'shop', sign: brand, awning: null, windows: 'ribbon', rng: r.fork('store') });
  roof(ctx, { cx: sx, cz: sz, w: sw, d: sd, y, kind: 'flat', clutter: b.lod === 0 ? 0.5 : 0 });
  if (wash) {
    const ww = Math.min(5, W - sw - 3), wx = W / 2 - ww / 2 - 1;
    const wy = buildVolume(ctx, { cx: wx, cz: sz, w: ww, d: sd, floors: 1, fh: 4.2, windows: 'none', wall: pal.white, bands: false, rng: r.fork('wash') });
    roof(ctx, { cx: wx, cz: sz, w: ww, d: sd, y: wy, kind: 'flat', clutter: 0 });
    if (b.lod < 2) {
      b.quad([wx - ww * 0.35, 0, sz + sd / 2 + 0.03], [wx + ww * 0.35, 0, sz + sd / 2 + 0.03], [wx + ww * 0.35, 3.2, sz + sd / 2 + 0.03], [wx - ww * 0.35, 3.2, sz + sd / 2 + 0.03], 0x2f3438);
      box(b, wx, 3.4, sz + sd / 2, ww * 0.8, 0.5, 0.15, 0x35e0ff, { group: 'neon', back: false });
    }
  }
  poleSign(b, -W / 2 + 1.5, D / 2 - ctx.sidewalk - 1, L >= 2 ? 10 : 6, 2.4, brand);
  // painel de preços no totem, freezer de gelo, calibrador e gente na porta da loja (LOD0)
  const pz = D / 2 - ctx.sidewalk - 1;
  ctx.occupied.push({ cx: sx + sw / 2 - 1.0, cz: sz + sd / 2 + 0.6, w: 1.4, d: 0.7 }, { cx: sx - sw / 2 + 0.8, cz: sz + sd / 2 + 0.6, w: 0.6, d: 0.6 });
  if (b.lod === 0) {
    const ph = L >= 2 ? 10 : 6;
    for (let k = 0; k < 3; k++) box(b, -W / 2 + 1.5, ph - 0.6 - k * 0.55, pz + 0.18, 2.0, 0.42, 0.06, k === 0 ? 0xffd23d : 0xff5a3d, { group: k === 0 ? 'base' : 'neon' });
    box(b, sx + sw / 2 - 1.0, 0, sz + sd / 2 + 0.6, 1.4, 1.0, 0.7, 0xe8f4ff, { topColor: 0x35a0ff });
    box(b, W / 2 - 1.4, 0, pz - 0.5, 0.35, 1.2, 0.35, 0xd7322f);
    life(ctx, () => trashBin(b, re.fork('bin'), sx - sw / 2 + 0.8, sz + sd / 2 + 0.6));
  }
  // pátio entre a loja e a marquise
  const z0 = sz + sd / 2 + 0.4, z1 = cz - cd / 2 - 0.5;
  if (z1 - z0 > 1.2) life(ctx, () => sprinkle(ctx, { cx: sx, cz: (z0 + z1) / 2, w: sw, d: z1 - z0 }, 'commercial', 0.4));
}

function stripMall(ctx: Ctx): void {
  const { b, style, L, W, D } = ctx;
  const r = ctx.rng.fork('strip');
  const re = ctx.rng.fork('strip-e');
  const wantBoard = re.chance(0.6);
  const d = Math.min(D * 0.38, 14);
  const cz = -D / 2 + d / 2 + 1;
  const units = Math.max(2, Math.round(W / 8));
  const uw = (W - 2) / units;
  let boardY = 0;
  for (let i = 0; i < units; i++) {
    const rr = r.fork(i);
    const u = { wall: vary(ctx.pal.wall, rr, 0.03), sign: rr.pick(NEON), awning: rr.chance(0.5) ? rr.pick(style.accents) : null };
    const cx = -W / 2 + 1 + uw / 2 + i * uw;
    // N3: as unidades pares ganham um andar de escritórios
    const h = L >= 3 && i % 2 === 0 ? 2 : 1;
    const y = buildVolume(ctx, {
      cx, cz, w: uw, d, floors: h, fh: 4.2 + (i % 2) * 0.6, ground: 'shop', rng: rr.fork('vol'), wall: u.wall,
      sign: u.sign, awning: L >= 2 ? u.awning ?? ctx.pal.accent2 : u.awning, blind: { left: i > 0, right: i < units - 1 },
    });
    roof(ctx, { cx, cz, w: uw, d, y, kind: 'flat', clutter: 0.5, parapet: true });
    if (i === 1) boardY = y;
  }
  if (b.lod < 2) box(b, 0, 0, cz + d / 2 + 1.2, W - 2, 0.15, 2.4, ctx.pal.concrete);
  // N2+: outdoor sobre a 2ª loja (sempre térrea)
  if (L >= 2 && wantBoard) billboard(ctx, re.fork('bb'), -W / 2 + 1 + uw * 1.5, boardY + 0.3, cz - d * 0.15, Math.min(uw * 0.85, 9), 2.8);
  const pz0 = cz + d / 2 + 2.4, pz1 = D / 2 - ctx.sidewalk;
  parking(ctx, 0, (pz0 + pz1) / 2, W - 2, pz1 - pz0 - 0.2, 0.7);
  poleSign(b, W / 2 - 1.5, D / 2 - ctx.sidewalk - 1, L >= 2 ? 11 : 8, L >= 2 ? 3.6 : 2.6, r.fork('pole').pick(NEON));
  // calçada coberta: gente, bancos e a baia de carrinhos
  life(ctx, () => sprinkle(ctx, { cx: 0, cz: cz + d / 2 + 1.2, w: W - 3, d: 2.2 }, 'commercial', 0.5));
  cartRow(ctx, -W / 2 + 3.2, (pz0 + pz1) / 2, 4 + re.int(0, 3));
}

/* ------------------------------------------------------------ alta densidade */

/** Loja de departamentos: +1 andar por nível; N2 marquise e telão; N3 letreiro de cobertura. */
function deptStore(ctx: Ctx): void {
  const { b, pal, L, D } = ctx;
  const r = ctx.rng.fork('dept');
  const re = ctx.rng.fork('dept-e');
  const rect = buildable(ctx, 0.5, Math.max(2, D * 0.12), 0.5);
  const floors = capFloors(ctx, 2 + L + r.int(0, 1));
  const w = rect.w, d = Math.min(rect.d * 0.92, 30);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const wall = vary(r.pick([0xe7dfcf, 0xd2c6b4, 0xc9cdd0, 0xb98a6a]), r, 0.02);
  const y = buildVolume(ctx, {
    cx: 0, cz, w, d, floors, wall, fh: 4.2, ground: 'shop', groundFaces: ['front', 'left', 'right'],
    windows: r.chance(0.5) ? 'high' : 'ribbon', sign: pal.accent, awning: null,
  });
  const top = roof(ctx, { cx: 0, cz, w, d, y, kind: 'flat', clutter: 0.8 });
  const neon = r.pick(NEON);
  // faixa vertical com o nome da loja
  if (b.lod < 2) box(b, w * 0.3, 4.5, cz + d / 2, 1.4, (floors - 1) * 4.2 - 1, 0.5, neon, { group: 'neon' });
  // N2+: marquise sobre a entrada (contida na divisa frontal do lote) e telão de LED na fachada · N3: letreiro de cobertura
  if (L >= 2 && b.lod < 2) {
    const frontRoom = Math.max(0, D / 2 - (cz + d / 2));
    const marqD = Math.min(1.6, Math.max(0.45, frontRoom));
    box(b, -w * 0.15, 3.6, cz + d / 2 + marqD / 2, Math.min(w * 0.4, 12), 0.35, marqD, pal.trim, { bottom: true });
  }
  if (L >= 2 && w >= 12) {
    const sw = Math.min(w * 0.3, 9);
    bigScreen(ctx, re.fork('screen'), -w * 0.5 + sw / 2 + 1.2, 4.8, cz + d / 2, sw, Math.min(sw * 0.56, (floors - 1) * 4.2 - 1.6));
  }
  if (L >= 3) roofSign(ctx, -w * 0.15, top - 0.6, cz + d / 2 - 1, Math.min(w * 0.5, 12), neon);
  frontLife(ctx, 0, w, cz + d / 2 + 1.0, 0.5);
}

function mall(ctx: Ctx): void {
  const { b, pal, W, D } = ctx;
  const r = ctx.rng.fork('mall');
  const re = ctx.rng.fork('mall-e');
  const rect = buildable(ctx, D * 0.25, 1, 1);
  // sucessor da loja de departamentos: alcança a área do nível anterior (ctx.grow)
  const floors = growFloors(ctx, 2 + (ctx.L >= 3 ? 1 : 0), { fh: 5, area: rect.w * rect.d });
  // as âncoras (torres de canto) alcançam a altura do nível anterior
  const anchorFloors = Math.max(floors + 1, growFloors(ctx, floors + 1, { fh: 5, area: 0 }));
  const wall = vary(r.pick([0xe9e2d2, 0xd5dadc, 0xe3cfb2]), r, 0.02);
  const y = buildVolume(ctx, { cx: 0, cz: rect.cz, w: rect.w, d: rect.d, floors, fh: 5, wall, windows: 'high', ground: 'lobby', bands: false, cornice: true, trim: pal.accent });
  box(b, 0, y, rect.cz, rect.w, 0.25, rect.d, shade(pal.concrete, -0.08));
  // claraboia em abóbada ao longo do eixo central (N2+)
  if (ctx.L >= 2) vaultRoof(b, 0, y + 0.25, rect.cz, rect.w * 0.7, Math.min(8, rect.d * 0.3), 3, pal.glass, { ridge: 'x', group: 'glass', capColor: wall, capGroup: 'base' });
  // âncoras (blocos mais altos nas pontas)
  const screenSide = re.chance(0.5) ? -1 : 1;
  for (const s of [-1, 1]) {
    const aw = Math.min(10, rect.w * 0.22);
    const ay = buildVolume(ctx, { cx: s * (rect.w / 2 - aw / 2), cz: rect.cz, w: aw, d: rect.d, y0: 0, floors: anchorFloors, fh: 5, wall: shade(wall, -0.05), windows: 'none', noArea: true });
    roof(ctx, { cx: s * (rect.w / 2 - aw / 2), cz: rect.cz, w: aw, d: rect.d, y: ay, kind: 'flat', clutter: 0.6 });
    const neon = r.pick(NEON);
    if (b.lod < 2 && ctx.L >= 2) box(b, s * (rect.w / 2 - aw / 2), ay - 3, rect.cz + rect.d / 2, aw * 0.7, 1.4, 0.3, neon, { group: 'neon' });
    // telão na fachada cega de uma das âncoras
    if (s === screenSide && ay > 9) bigScreen(ctx, re.fork('screen'), s * (rect.w / 2 - aw / 2), 5.2, rect.cz + rect.d / 2, aw * 0.75, Math.min(aw * 0.45, ay - 9.5));
  }
  const pz0 = rect.cz + rect.d / 2, pz1 = D / 2 - ctx.sidewalk;
  parking(ctx, 0, pz0 + (pz1 - pz0) / 2, W - 2, pz1 - pz0 - 0.5, 0.75);
  // praça da entrada e carrinhos no estacionamento
  life(ctx, () => sprinkle(ctx, { cx: 0, cz: pz0 + 1.4, w: Math.min(14, rect.w * 0.4), d: 2.4 }, 'commercial', 0.6));
  cartRow(ctx, -W / 2 + 4, pz0 + (pz1 - pz0) * 0.6, 5 + re.int(0, 3));
  if (W >= 40) cartRow(ctx, W / 2 - 4, pz0 + (pz1 - pz0) * 0.6, 4 + re.int(0, 3));
}

function commercialTower(ctx: Ctx): void {
  const { L } = ctx;
  const r = ctx.rng.fork('ctower');
  const re = ctx.rng.fork('ctower-e');
  const size = Math.sqrt(Math.min(ctx.p.footprint.w, ctx.p.footprint.d) / 2);
  const floors = capFloors(ctx, (L === 2 ? r.int(7, 11) : r.int(13, 24)) * size);
  const podiumFloors = r.int(2, 3);
  const top = towerOnPodium(ctx, { floors, podiumFloors, ground: 'shop', windows: highWindows(ctx, r, true), balconies: 'none', coverage: r.range(0.55, 0.7) });
  if (r.chance(0.5)) roofSign(ctx, 0, top - 2, 0, Math.min(10, ctx.W * 0.4), r.pick(NEON));
  // telão de LED no pódio (cor por seed), no canto da frente
  const rect = buildable(ctx, 1.0, 1.0, 1.0);
  const ph = podiumFloors * ctx.style.floorHeight * 1.25;
  const sw = Math.min(9, rect.w * 0.32);
  const side = re.chance(0.5) ? -1 : 1;
  bigScreen(ctx, re.fork('screen'), side * (rect.w / 2 - sw / 2 - 0.8), ctx.style.floorHeight * 1.25 + 0.6, rect.cz + rect.d / 2, sw, Math.min(sw * 0.56, ph - ctx.style.floorHeight * 1.25 - 1.2));
  frontLife(ctx, 0, rect.w, rect.cz + rect.d / 2 + 0.2, 0.55);
}

function mixedUse(ctx: Ctx): void {
  const { L, D, style } = ctx;
  const r = ctx.rng.fork('mixed');
  const re = ctx.rng.fork('mixed-e');
  const board = re.chance(0.5);
  const rect = buildable(ctx, 0.5, Math.max(2, D * 0.18), 0.6);
  const d = Math.min(rect.d * 0.85, 18);
  const floors = Math.min(capFloors(ctx, 2 + L + r.int(0, 2)), slenderFloors(Math.min(rect.w, d), style.floorHeight));
  const cz = rect.cz + rect.d / 2 - d / 2;
  // esquina: vitrine também na face da rua lateral
  const gf: ('front' | 'left' | 'right')[] = ctx.corner ? ['front', ctx.corner] : ['front', 'left', 'right'];
  if (ctx.corner) tag(ctx, 'esquina');
  const sign = r.pick(NEON);
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors, ground: 'shop', groundFaces: gf, windows: style.highWindows === 'curtain' ? 'ribbon' : style.highWindows, sign, awning: r.chance(0.5) ? ctx.pal.accent2 : null,
    // N2+: varandas nos apartamentos de cima e cornija
    balconies: L >= 2 ? 'single' : 'none', cornice: L >= 2 ? true : undefined,
  });
  const kind: RoofKind = style.id === 'european' ? 'mansard' : 'flat';
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind, clutter: 0.6, waterTank: r.chance(0.3) });
  styleFront(ctx, re, 0, rect.w, cz + d / 2, style.floorHeight, y, sign);
  // N2+: outdoor de cobertura (por seed), no fundo da laje
  if (L >= 2 && board && kind === 'flat' && rect.w >= 9) billboard(ctx, re.fork('bb'), 0, y + 0.3, cz - d * 0.25, Math.min(rect.w * 0.7, 10), 3.2);
  frontLife(ctx, 0, rect.w, cz + d / 2 + 0.3, 0.5);
}

/* ------------------------------------------------------------ lazer */

function bar(ctx: Ctx): void {
  const { W, D } = ctx;
  const r = ctx.rng.fork('bar');
  const re = ctx.rng.fork('bar-e');
  const rect = buildable(ctx, 0.3, D * 0.3, 0.5);
  const d = Math.min(rect.d * 0.8, 12);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const wall = vary(r.pick([0x3b2f2f, 0x5a3a2e, 0x2f3b45, 0x6b2d2d]), r, 0.03);
  const floors = r.int(1, 2);
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors, wall, ground: 'shop', sign: r.pick(NEON), awning: r.chance(0.5) ? 0x2f2f2f : null, lit: 0.7, windows: 'punched' });
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind: 'flat', clutter: 0.4 });
  // letreiro vertical tipo "bandeira"
  const bladeC = r.pick(NEON);
  blade(ctx, re.fork('blade'), rect.w / 2 - 0.6, cz + d / 2, 3.2, Math.min(4, floors * 3 - 0.5), bladeC, { out: 1.0, deco: ctx.style.id === 'artDeco' });
  if (W >= 12) {
    const tz = D / 2 - ctx.sidewalk - 0.6 - (rect.cz + rect.d / 2 > cz + d / 2 + 2 ? 1.5 : 0);
    for (let i = 0; i < 3; i++) cafeSet(ctx, re.fork(`t${i}`), -W / 2 + 2 + i * 3, tz, { umbrella: r.pick(NEON), seated: 0.7 });
  } else frontLife(ctx, 0, rect.w, cz + d / 2 + 0.3, 0.5);
}

/** Casa noturna: fachada escura com faixas neon, fila curta na porta e um holofote para o céu. */
function nightclub(ctx: Ctx): void {
  const { b, D } = ctx;
  const r = ctx.rng.fork('club');
  const re = ctx.rng.fork('club-e');
  const rect = buildable(ctx, 1, D * 0.2, 0.5);
  const d = Math.min(rect.d * 0.85, 18);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const fh = 5;
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors: 2, fh, wall: 0x1f2226, windows: 'none', ground: 'none', bands: false, cornice: false });
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind: 'flat', clutter: 0.5, trim: 0x2a2d31 });
  // faixas neon na fachada
  const n = b.lod === 0 ? 4 : 2;
  for (let i = 0; i < n; i++) {
    box(b, 0, 1.5 + i * ((fh * 2 - 2) / n), cz + d / 2, rect.w * (0.9 - i * 0.12), 0.25, 0.15, NEON[(i + r.int(0, 5)) % NEON.length], { group: 'neon' });
  }
  b.quad([-1.2, 0, cz + d / 2 + 0.2], [1.2, 0, cz + d / 2 + 0.2], [1.2, 2.6, cz + d / 2 + 0.2], [-1.2, 2.6, cz + d / 2 + 0.2], 0x101010);
  const marqD = Math.min(2.4, Math.max(0.6, D / 2 - (cz + d / 2)));
  box(b, 0, 2.6, cz + d / 2 + marqD / 2, 4, 0.3, marqD, r.pick(NEON), { group: 'neon', bottom: true });
  roofSign(ctx, 0, y + 0.3, cz + d / 4, Math.min(rect.w * 0.6, 12), r.pick(NEON));
  // fila em escala real (pessoas de life.ts), segurança e cordão: no máximo 4 pessoas
  // (segurança + 3 na fila), dentro do orçamento de vida do lote (max(15 % do corpo, 120))
  const dir: 1 | -1 = re.chance(0.5) ? 1 : -1;
  const zq = cz + d / 2 + 0.75;
  const room = rect.w / 2 - 1.6;
  const budget = lifeBudget(b.triangleCount());
  budget.take(LIFE_TRIS.person); // segurança
  let people = 0;
  while (people < Math.min(3, Math.floor(room / 0.62) - 1) && budget.take(LIFE_TRIS.person)) people++;
  queueLine(ctx, re.fork('queue'), dir * 1.4, zq, dir, Math.max(1, people), Math.min(zq + 0.6, D / 2 - 0.3));
  tag(ctx, 'fila');
  // um holofote para o céu num canto de trás da cobertura, inclinado para o centro
  const sx = Math.max(1.5, rect.w / 2 - 2.5), sz = cz - d / 2 + 2.5;
  const s = -dir;
  searchlight(ctx, re.fork(`sl${s}`), s * sx, y, sz, -s * Math.min(4, sx), re.range(0.5, 1.5));
}

function bowling(ctx: Ctx): void {
  const { b, pal, W, D } = ctx;
  const r = ctx.rng.fork('bowling');
  const rect = buildable(ctx, D * 0.3, 1, 1);
  const wall = vary(r.pick([0xe6d3a3, 0xb6d6e0, 0xf0b8a8]), r, 0.02);
  const y = buildVolume(ctx, { cx: 0, cz: rect.cz, w: rect.w, d: rect.d, floors: 1, fh: 6, wall, windows: 'high', ground: 'shop', sign: r.pick(NEON), awning: null, bands: false });
  roof(ctx, { cx: 0, cz: rect.cz, w: rect.w, d: rect.d, y, kind: r.chance(0.5) ? 'vault' : 'flat', ridge: 'z', clutter: 0.3 });
  // pino gigante
  const px = rect.w * 0.3, pz = rect.cz + rect.d * 0.3, py = y + 0.3;
  cylinder(b, px, py, pz, 0.9, 1.6, 8, pal.white, { rTop: 1.3 });
  cylinder(b, px, py + 1.6, pz, 1.3, 1.2, 8, pal.white, { rTop: 0.6 });
  cylinder(b, px, py + 2.8, pz, 0.6, 0.5, 8, 0xd7322f, { rTop: 0.6 });
  cylinder(b, px, py + 3.3, pz, 0.6, 1.1, 8, pal.white, { rTop: 0.2 });
  const pz0 = rect.cz + rect.d / 2;
  parking(ctx, 0, (pz0 + D / 2 - ctx.sidewalk) / 2, W - 2, D / 2 - ctx.sidewalk - pz0 - 0.5, 0.6);
  life(ctx, () => sprinkle(ctx, { cx: -rect.w * 0.25, cz: pz0 + 1.2, w: rect.w * 0.4, d: 2 }, 'commercial', 0.6));
}

function arcade(ctx: Ctx): void {
  const { b, D } = ctx;
  const r = ctx.rng.fork('arcade');
  const re = ctx.rng.fork('arcade-e');
  const rect = buildable(ctx, 0.3, D * 0.25, 0.5);
  const d = Math.min(rect.d * 0.85, 14);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors: 2, fh: 3.8, wall: vary(0x4b3a75, r, 0.05), ground: 'shop', sign: r.pick(NEON), windows: 'ribbon', lit: 0.9, awning: null });
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind: 'flat', clutter: 0.3 });
  // blocos coloridos tipo "pixel" na fachada
  if (b.lod < 2) {
    const n = Math.max(3, Math.floor(rect.w / 1.6));
    for (let i = 0; i < n; i++) if (r.chance(0.6)) box(b, -rect.w / 2 + 0.8 + i * (rect.w - 1.6) / (n - 1), 4.5 + r.range(0, 2.2), cz + d / 2, 1.0, 1.0, 0.2, r.pick(NEON), { group: 'neon' });
  }
  // joystick gigante na cobertura (ícone) e gente na porta
  const jx = -rect.w / 2 + 1.5, jz = cz;
  box(b, jx, y, jz, 1.6, 0.6, 1.2, 0x1d1f22);
  if (b.lod < 2) cylinder(b, jx, y + 0.6, jz, 0.1, 1.2, 4, 0x5d6266, { top: false });
  sphere(b, jx, y + 1.9, jz, 0.4, re.pick(NEON), b.lod >= 1 ? 4 : 6, 3, 'neon');
  frontLife(ctx, 0, rect.w, cz + d / 2 + 0.2, 0.5);
}

function restaurant(ctx: Ctx): void {
  const { style, W, D } = ctx;
  const r = ctx.rng.fork('rest');
  const re = ctx.rng.fork('rest-e');
  const rect = buildable(ctx, D * 0.25, D * 0.15, 0.8);
  const w = Math.min(rect.w * 0.85, 18), d = Math.min(rect.d * 0.8, 12);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const y = buildVolume(ctx, { cx: 0, cz, w, d, floors: 1, fh: 3.8, ground: 'shop', sign: r.pick(style.accents), awning: r.pick(style.accents), windows: 'punched', lit: 0.8 });
  const kind = shopRoof(ctx, re, style.id === 'modern' || style.id === 'korean' ? 'flat' : 'gable');
  roof(ctx, { cx: 0, cz, w, d, y, kind, ridge: 'x', clutter: 0.3 });
  // varanda/terraço com mesas, guarda-sóis e gente sentada
  const tz0 = cz + d / 2 + 0.5, tz1 = D / 2 - ctx.sidewalk - 0.3;
  if (tz1 - tz0 > 2) {
    pave(ctx, 0, (tz0 + tz1) / 2, w, tz1 - tz0, 0xc4a77d);
    const n = Math.max(2, Math.floor(w / 3.2));
    const rows = tz1 - tz0 > 5.2 ? 2 : 1;
    let busy = 0;
    for (let k = 0; k < rows; k++) {
      const z = rows === 1 ? (tz0 + tz1) / 2 : tz0 + (tz1 - tz0) * (k ? 0.72 : 0.28);
      // orçamento de vida: 1 pessoa por mesa e no máximo 3 mesas com gente
      for (let i = 0; i < n; i++) busy += cafeSet(ctx, re.fork(`t${k}-${i}`), -w / 2 + 1.6 + i * (w - 3.2) / Math.max(1, n - 1), z, { umbrella: r.pick(style.accents), seated: 0.55, maxSeated: busy < 3 ? 1 : 0 });
    }
  }
  scatterTrees(ctx, 0, -D / 2 + 2.5, W - 2, 3, Math.round(W / 6));
}

/* ------------------------------------------------------------ turismo */

/** Espreguiçadeira (LOD0): encosto inclinado sobre base baixa, ao longo de Z. */
function lounger(b: MeshBuilder, x: number, z: number, color: number): void {
  box(b, x, 0, z + 0.3, 0.65, 0.35, 1.3, 0xe8e4da);
  b.quad([x - 0.32, 0.35, z - 0.35], [x + 0.32, 0.35, z - 0.35], [x + 0.32, 0.95, z - 0.85], [x - 0.32, 0.95, z - 0.85], color);
  b.quad([x + 0.32, 0.35, z - 0.35], [x - 0.32, 0.35, z - 0.35], [x - 0.32, 0.95, z - 0.85], [x + 0.32, 0.95, z - 0.85], shade(color, -0.2));
}

function hotel(ctx: Ctx): void {
  const { b, pal, W, D } = ctx;
  const r = ctx.rng.fork('hotel');
  const re = ctx.rng.fork('hotel-e');
  const rect = buildable(ctx, D * 0.15, D * 0.25, 1);
  const high = ctx.p.density === 'high';
  const floors = capFloors(ctx, high ? r.int(6, 9) : r.int(3, 5));
  const d = Math.min(rect.d * 0.7, 14);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors, ground: 'lobby', windows: 'punched', balconies: 'single', wall: vary(r.pick([0xf2eee4, 0xe9d8b8, 0xd8e6ea]), r, 0.02) });
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind: 'flat', clutter: 0.4 });
  roofSign(ctx, 0, y + 0.3, cz + d / 2 - 0.5, Math.min(rect.w * 0.7, 12), r.pick(NEON));
  // marquise de entrada (mais alta quando há ônibus de turismo), bandeiras e ônibus
  const zf = cz + d / 2;
  const gap = D / 2 - ctx.sidewalk - zf;
  const bus = gap >= 3.2 && W >= 15;
  const md = Math.min(4, D / 2 - zf - 0.1);
  const my = bus ? 4.0 : 3.2;
  if (b.lod < 2 && md >= 1) {
    box(b, 0, my, zf + md / 2, 6, 0.3, md, pal.trim, { bottom: true });
    flags(ctx, re.fork('flags'), -2.6, 1.6, my + 0.3, zf + md - 0.25, Math.max(3, Math.min(5, re.int(3, 5))));
  }
  if (bus) {
    tourBus(ctx, re.fork('bus'), Math.min(W / 2 - 6.3, 1.5), zf + gap / 2 + 0.2);
    tag(ctx, 'onibus');
  } else frontLife(ctx, 0, rect.w, zf + 0.3, 0.4);
  const backD = cz - d / 2 + D / 2;
  if (backD > 6) {
    pave(ctx, 0, -D / 2 + backD / 2, W - 2, backD - 1, 0xe6e1d3);
    const pw = Math.min(W * 0.5, 12), pd = Math.min(backD * 0.45, 5);
    const pzc = -D / 2 + backD / 2;
    box(b, 0, 0, pzc, pw, 0.14, pd, pal.water, { group: 'glass' });
    const tables = Math.max(1, Math.min(3, Math.floor((W - 3.8) / 2.5)));
    for (let i = 0; i < tables; i++) umbrellaTable(b, r.pick(NEON), -W / 2 + 2.5 + i * 2.5, -D / 2 + 2);
    // espreguiçadeiras na borda da piscina (com hóspede em algumas)
    const nl = Math.max(0, Math.min(4, Math.floor((W / 2 - pw / 2 - 1.2) / 0.9)));
    const lc = re.pick([0x35a0ff, 0xf2c230, 0xff7ab6, 0xffffff]);
    if (b.lod === 0) life(ctx, () => {
      for (let i = 0; i < nl; i++) lounger(b, pw / 2 + 0.9 + i * 0.9, pzc, lc);
    });
  }
  tree(b, pal, -W / 2 + 1.5, D / 2 - ctx.sidewalk - 1.5, 5, 'poplar');
  tree(b, pal, W / 2 - 1.5, D / 2 - ctx.sidewalk - 1.5, 5, 'poplar');
}

/** Torre hoteleira; em lotes fundos (≥ 3 células) o pódio recua e libera a baia do ônibus. */
function hotelTower(ctx: Ctx): void {
  const { b, pal, W, D } = ctx;
  const r = ctx.rng.fork('htower');
  const re = ctx.rng.fork('htower-e');
  const size = Math.sqrt(Math.min(ctx.p.footprint.w, ctx.p.footprint.d) / 2);
  const floors = capFloors(ctx, r.int(14, 26) * size);
  const rect = buildable(ctx, 1.0, 1.0, 1.0);
  const bay = D >= 24 && W >= 16 ? 4.2 : 0;
  const top = towerOnPodium(ctx, {
    floors, podiumFloors: 2, ground: 'lobby', windows: r.chance(0.5) ? 'curtain' : 'punched', balconies: r.chance(0.5) ? 'single' : 'none', coverage: 0.6, crown: false,
    ...(bay ? { cz: rect.cz - bay / 2, maxD: rect.d - bay } : {}),
  });
  roofSign(ctx, 0, top - 2.2, 0, Math.min(ctx.W * 0.4, 12), r.pick(NEON));
  // marquise com bandeiras de países sobre a entrada do pódio
  const zf = rect.cz + rect.d / 2 - bay;
  const md = Math.min(2.4, D / 2 - zf - 0.1);
  const mw = Math.min(9, rect.w * 0.5);
  if (b.lod < 2 && md >= 1) {
    box(b, 0, 4.2, zf + md / 2, mw, 0.3, md, pal.trim, { bottom: true });
    flags(ctx, re.fork('flags'), -mw / 2 + 0.3, mw / 2 - 1.4, 4.5, zf + md - 0.25, Math.max(3, Math.min(6, Math.floor(mw / 1.5))));
  }
  if (bay) {
    tourBus(ctx, re.fork('bus'), Math.min(W / 2 - 6.3, 0), zf + bay / 2 + 0.2);
    tag(ctx, 'onibus');
    life(ctx, () => sprinkle(ctx, { cx: 0, cz: D / 2 - ctx.sidewalk / 2, w: W - 1, d: ctx.sidewalk }, 'commercial', 0.5));
  } else frontLife(ctx, 0, rect.w, zf + 0.3, 0.5);
}

function cafe(ctx: Ctx): void {
  const { b, style, D, W } = ctx;
  const r = ctx.rng.fork('cafe');
  const re = ctx.rng.fork('cafe-e');
  const rect = buildable(ctx, D * 0.3, D * 0.15, 0.6);
  const w = Math.min(rect.w * 0.8, 12), d = Math.min(rect.d * 0.7, 9);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const floors = r.int(1, 2);
  const sign = r.pick(style.accents);
  const y = buildVolume(ctx, { cx: 0, cz, w, d, floors, ground: 'shop', sign, awning: r.pick(style.accents), windows: 'punched', shutters: true });
  const fallback = r.weighted<RoofKind>([['gable', 2], ['flat', 1], ['hip', 1]]);
  roof(ctx, { cx: 0, cz, w, d, y, kind: shopRoof(ctx, re, fallback), ridge: 'x', clutter: 0.2 });
  styleFront(ctx, re, 0, w, cz + d / 2, style.floorHeight, y, sign);
  const tz = (cz + d / 2 + D / 2 - ctx.sidewalk) / 2;
  // orçamento de vida: 1 pessoa por mesa e no máximo 3 mesas com gente
  let busy = 0;
  for (let i = 0; i < Math.max(2, Math.floor(W / 4)); i++) {
    const x = -W / 2 + 2 + i * 3.5, c = r.pick(style.accents);
    if (x + 1.3 <= W / 2) busy += cafeSet(ctx, re.fork(`t${i}`), x, tz, { umbrella: c, seated: 0.6, maxSeated: busy < 3 ? 1 : 0 }); // guarda-sol dentro do lote
  }
  void b;
}

function souvenir(ctx: Ctx): void {
  const { b, D } = ctx;
  const r = ctx.rng.fork('souv');
  const re = ctx.rng.fork('souv-e');
  const rect = buildable(ctx, 1, D * 0.25, 0.5);
  const d = Math.min(rect.d * 0.8, 10);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors: 1, fh: 3.8, ground: 'shop', sign: r.pick(NEON), awning: r.pick(NEON), wall: vary(r.pick([0xf2c14e, 0x8fd1c4, 0xf29e7d]), r, 0.03) });
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind: 'flat', clutter: 0.2 });
  if (b.lod < 2) {
    // bandeirinhas e mostruário na calçada
    const n = Math.max(3, Math.floor(rect.w / 1.2));
    for (let i = 0; i < n; i++) box(b, -rect.w / 2 + 0.6 + i * (rect.w - 1.2) / (n - 1), y + 0.6, cz + d / 2 - 0.2, 0.5, 0.6, 0.05, NEON[i % NEON.length]);
    crates(b, r, rect.w * 0.3, cz + d / 2 + 1.5, 3, 0xc98a2b);
  }
  // globo gigante na cobertura (ícone do turismo)
  const gx = -rect.w / 2 + 1.4;
  if (b.lod < 2) cylinder(b, gx, y, cz, 0.12, 0.7, 4, 0x5d6266, { top: false });
  sphere(b, gx, y + 1.6, cz, 0.9, re.pick([0x35a0ff, 0x2e6da4]), b.lod >= 1 ? 5 : 7, b.lod >= 1 ? 3 : 4);
  if (b.lod === 0) box(b, gx, y + 1.5, cz, 1.95, 0.2, 0.25, 0x7dbb42);
  frontLife(ctx, -rect.w * 0.2, rect.w * 0.5, cz + d / 2 + 0.3, 0.6);
}

/* ------------------------------------------------------------ orgânicos e locais */

function market(ctx: Ctx): void {
  const { b, pal, W, D, style } = ctx;
  const r = ctx.rng.fork('market');
  const re = ctx.rng.fork('market-e');
  const rect = buildable(ctx, D * 0.1, D * 0.2, 1);
  const w = rect.w, d = Math.min(rect.d * 0.7, 16);
  const cz = rect.cz + rect.d / 2 - d / 2;
  // pavilhão aberto: pilares + telhado
  const h = 4.5;
  const nx = Math.max(2, Math.round(w / 5)), nz = Math.max(2, Math.round(d / 5));
  for (let i = 0; i <= nx; i++) for (const zz of [-1, 1]) box(b, -w / 2 + (i * w) / nx, 0, cz + (zz * d) / 2, 0.35, h, 0.35, pal.wood);
  for (let j = 1; j < nz; j++) for (const xx of [-1, 1]) box(b, (xx * w) / 2, 0, cz - d / 2 + (j * d) / nz, 0.35, h, 0.35, pal.wood);
  ctx.stats.floorArea += w * d;
  ctx.stats.floors = 1;
  roof(ctx, { cx: 0, cz, w, d, y: h, kind: r.chance(0.5) ? 'gable' : 'vault', ridge: 'x', color: vary(r.pick([0x6f8f4e, 0x9a4d3c, 0x5f6f73]), r, 0.03), wall: pal.wood, solar: true });
  // bancas com toldos e feirantes
  const stalls = Math.max(2, Math.floor(w / 3.5));
  const sellers = Array.from({ length: stalls * 2 }, (_, k) => ({ r: re.fork(`v${k}`), on: re.chance(0.6) }));
  if (b.lod < 2) {
    for (let i = 0; i < stalls; i++) {
      const x = -w / 2 + 1.8 + (i * (w - 3.6)) / Math.max(1, stalls - 1);
      for (const s of [-1, 1]) {
        const z = cz + s * d * 0.22;
        box(b, x, 0, z, 2.2, 0.9, 1.2, pal.wood);
        if (b.lod === 0) for (let k = 0; k < 3; k++) box(b, x - 0.7 + k * 0.7, 0.9, z, 0.6, 0.25, 0.9, r.pick([0xd7322f, 0xf2a01c, 0x7dbb42, 0x9b59b6, 0xe8d36a]));
        b.quad([x - 1.2, 2.3, z + s * 1.0], [x + 1.2, 2.3, z + s * 1.0], [x + 1.2, 2.7, z], [x - 1.2, 2.7, z], i % 2 ? 0xffffff : r.pick(style.accents), 'base', [x, 0, z + s * 3]);
        const v = sellers[i * 2 + (s > 0 ? 1 : 0)];
        if (b.lod === 0 && v.on) life(ctx, () => person(b, v.r, x + 0.4, z - s * 1.0, { rotY: s > 0 ? 0 : Math.PI }));
      }
    }
    crates(b, r, w / 2 - 2, cz + d / 2 + 1.5, 4);
  }
  // corredor central com fregueses
  life(ctx, () => sprinkle(ctx, { cx: 0, cz, w: w - 2, d: d * 0.2 }, 'commercial', 0.6));
  // estufa anexa + horta
  const backD = cz - d / 2 + D / 2;
  if (backD > 5) {
    const gw = Math.min(W * 0.5, 12), gd = Math.min(backD - 1.5, 7);
    vaultRoof(b, -W / 2 + gw / 2 + 1, 0, -D / 2 + gd / 2 + 0.8, gw, gd, 3, 0xbfe0d6, { ridge: 'x', group: 'glass', capGroup: 'glass' });
    const rows = Math.floor((W - gw - 3) / 1.3);
    for (let i = 0; i < rows; i++) box(b, -W / 2 + gw + 2 + i * 1.3, 0, -D / 2 + gd / 2 + 0.8, 0.7, 0.4, gd, i % 2 ? pal.leaf : pal.leafDark);
  }
  streetLamp(b, -W / 2 + 1, D / 2 - ctx.sidewalk - 0.5);
  cartRow(ctx, W / 2 - 3, D / 2 - ctx.sidewalk - 0.9, 3 + re.int(0, 2));
}

function organicShop(ctx: Ctx): void {
  const { b, pal, D } = ctx;
  const r = ctx.rng.fork('orgshop');
  const re = ctx.rng.fork('orgshop-e');
  const rect = buildable(ctx, 0.5, D * 0.25, 0.6);
  const d = Math.min(rect.d * 0.75, 12);
  const cz = rect.cz + rect.d / 2 - d / 2;
  const floors = r.int(1, 2);
  const y = buildVolume(ctx, { cx: 0, cz, w: rect.w, d, floors, wall: vary(pal.wood, r, 0.04), ground: 'shop', sign: 0x7dbb42, awning: 0x4f7a4a, windows: 'punched' });
  roof(ctx, { cx: 0, cz, w: rect.w, d, y, kind: 'flat', green: true, solar: true, clutter: 0 });
  // jardineiras na calçada
  if (b.lod < 2) for (const s of [-1, 1]) {
    box(b, s * rect.w * 0.35, 0, cz + d / 2 + 0.7, 1.6, 0.5, 0.7, pal.wood);
    box(b, s * rect.w * 0.35, 0.5, cz + d / 2 + 0.7, 1.4, 0.4, 0.5, pal.leaf);
  }
  for (const s of [-1, 1]) ctx.occupied.push({ cx: s * rect.w * 0.35, cz: cz + d / 2 + 0.7, w: 1.6, d: 0.7 });
  // bicicleta com cesto e quadro-negro
  const zb = Math.min(cz + d / 2 + 1.6, D / 2 - 0.5);
  life(ctx, () => {
    bike(b, re.fork('bike'), 0.4, zb, { rotY: Math.PI / 2, color: 0x3f7a4f });
    sandwichSign(b, re.fork('board'), -1.2, zb, { color: 0x2f3336 });
  });
  ctx.occupied.push({ cx: -0.2, cz: zb, w: 3, d: 0.8 });
  const backD = cz - d / 2 + D / 2;
  if (backD > 4) {
    const gw = Math.min(rect.w * 0.8, 12);
    vaultRoof(b, 0, 0, -D / 2 + backD / 2, gw, backD - 1.2, 2.6, 0xbfe0d6, { ridge: 'x', group: 'glass', capGroup: 'glass' });
  }
}

/* ------------------------------------------------------------ conjugado */

function rowCommercial(ctx: Ctx): void {
  rowBlock(ctx, { ground: 'shop', baseFloors: 2 + Math.round(ctx.L * 1.5), spread: 1, tag: 'rowcom' });
  life(ctx, () => sprinkle(ctx, { cx: 0, cz: ctx.D / 2 - ctx.sidewalk / 2, w: ctx.W - 0.6, d: ctx.sidewalk }, 'commercial', 0.5));
}

/** Loja de esquina/galeria conjugada com marquise contínua. */
function arcadeRow(ctx: Ctx): void {
  const { b, pal, W, L } = ctx;
  rowBlock(ctx, { ground: 'shop', baseFloors: 3 + L, spread: 0, windows: 'ribbon', tag: 'rowarc' });
  if (b.lod < 2) {
    // marquise sobre a calçada, sem passar do meio-fio
    const md = Math.min(1.8, ctx.sidewalk);
    const z = ctx.D / 2 - ctx.sidewalk + md / 2;
    box(b, 0, 3.4, z, W, 0.3, md, pal.trim, { bottom: true, left: !ctx.p.neighbors.left, right: !ctx.p.neighbors.right });
    frame(b, 0, 3.4, z, W, md, 0.4, 0.12, shade(pal.trim, -0.1), { back: false, left: false, right: false });
  }
  life(ctx, () => sprinkle(ctx, { cx: 0, cz: ctx.D / 2 - ctx.sidewalk / 2, w: W - 0.6, d: ctx.sidewalk }, 'commercial', 0.5));
}

/**
 * Rua de letreiros: bloco conjugado com um letreiro vertical em neon por unidade do `rowBlock`
 * (a 0,3 × a largura da unidade, a partir da divisa), uma placa horizontal por unidade no
 * 2º andar e outdoor de cobertura (N2+, por seed). Unidades por `rowUnits`: nenhum letreiro cai
 * na divisa nem dois na mesma loja.
 */
function rowSigns(ctx: Ctx): void {
  const { W, D, L, style } = ctx;
  const re = ctx.rng.fork('rowsign-e');
  const base = 2 + L;
  const top = rowBlock(ctx, { ground: 'shop', baseFloors: base, spread: 0, tag: 'rowsign' });
  const { units: n, uw } = rowUnits(ctx, 'rowsign');
  const z = D / 2 - ctx.sidewalk;
  const fh = style.floorHeight;
  // altura útil dos letreiros: até 1 m abaixo da cobertura mais baixa possível
  const minTop = Math.min(top, Math.min(base, 4) * fh);
  // na unidade de esquina (chanfro), o letreiro e a placa vão para o lado oposto à esquina
  const fromRight = (i: number) => i === 0 && ctx.corner === 'left';
  for (let i = 0; i < n; i++) {
    const x0 = -W / 2 + i * uw;
    const x = fromRight(i) ? x0 + uw * 0.7 : x0 + uw * 0.3;
    const h = Math.max(1.5, Math.min(minTop - 4.2, 2.5 + L * 1.8 + re.range(-0.8, 0.8)));
    blade(ctx, re.fork(`b${i}`), x, z, 3.6, h, re.pick(NEON), { out: Math.min(1.0, ctx.sidewalk + 0.3) });
  }
  // placas horizontais coladas na fachada, no 2º andar: uma por unidade, ao lado do letreiro
  const rp = ctx.rng.fork('rowsign-plates');
  const plates = Array.from({ length: n }, () => rp.pick(AD));
  if (ctx.b.lod < 2 && minTop > fh * 2) {
    for (let i = 0; i < n; i++) {
      const x0 = -W / 2 + i * uw;
      const pw = Math.min(3, uw * 0.45);
      const x = fromRight(i) ? x0 + uw * 0.35 : x0 + uw * 0.65;
      box(ctx.b, x, fh + 0.4, z, pw, 0.8, 0.12, plates[i], { group: 'neon', bottom: true });
    }
  }
  if (L >= 2 && re.chance(0.5)) billboard(ctx, re.fork('bb'), 0, top + 0.3, z - Math.min(6, D * 0.25), Math.min(W * 0.6, 10), 3);
  life(ctx, () => sprinkle(ctx, { cx: 0, cz: D / 2 - ctx.sidewalk / 2, w: W - 0.6, d: ctx.sidewalk }, 'commercial', 0.6));
}

/* ------------------------------------------------------------ catálogo */

export const COMMERCIAL: Archetype[] = [
  { id: 'com.shop', name: 'Loja de rua', zone: 'commercial', specs: ['generic'], densities: ['low'], weight: 4, ground: 'paved', build: shop },
  { id: 'com.diner', name: 'Lanchonete', zone: 'commercial', specs: ['generic'], densities: ['low'], levels: [1, 3], minW: 2, minD: 2, weight: 1, styles: ['midCentury', 'international'], ground: 'paved', build: diner },
  { id: 'com.gas', name: 'Posto de combustível', zone: 'commercial', specs: ['generic'], densities: ['low'], levels: [1, 3], minW: 2, minD: 2, weight: 1, ground: 'paved', build: gasStation },
  { id: 'com.strip', name: 'Centro comercial de rua', zone: 'commercial', specs: ['generic'], densities: ['low'], minW: 3, minD: 3, weight: 2, ground: 'paved', build: stripMall },
  // N3 em lotes onde a torre comercial não cabe (1×N, N×1): o prédio continua crescendo
  { id: 'com.mixed', name: 'Prédio de uso misto', family: 'com.high', rank: 0, zone: 'commercial', specs: ['generic'], densities: ['high'], levels: [1, 3], weight: 3, ground: 'paved', build: mixedUse },
  { id: 'com.dept', name: 'Loja de departamentos', zone: 'commercial', specs: ['generic'], densities: ['high'], minW: 2, minD: 2, weight: 2, ground: 'paved', build: deptStore },
  { id: 'com.mall', name: 'Shopping center', from: 'com.dept', zone: 'commercial', specs: ['generic'], densities: ['high'], levels: [2, 3], minW: 4, minD: 3, weight: 1, ground: 'paved', build: mall },
  { id: 'com.tower', name: 'Torre comercial', family: 'com.high', rank: 1, highRise: true, zone: 'commercial', specs: ['generic'], densities: ['high'], levels: [2, 3], minW: 2, minD: 2, weight: 3, ground: 'paved', build: commercialTower },
  { id: 'lei.bar', name: 'Bar', zone: 'commercial', specs: ['leisure'], weight: 2, maxW: 2, ground: 'paved', build: bar },
  { id: 'lei.club', name: 'Casa noturna', zone: 'commercial', specs: ['leisure'], minW: 2, weight: 2, ground: 'paved', build: nightclub },
  { id: 'lei.bowling', name: 'Boliche', zone: 'commercial', specs: ['leisure'], minW: 2, minD: 3, weight: 1, ground: 'paved', build: bowling },
  { id: 'lei.arcade', name: 'Fliperama', zone: 'commercial', specs: ['leisure'], weight: 1, ground: 'paved', build: arcade },
  { id: 'lei.restaurant', name: 'Restaurante', zone: 'commercial', specs: ['leisure'], minW: 2, minD: 2, weight: 2, ground: 'lawn', build: restaurant },
  { id: 'tour.hotel', name: 'Hotel', zone: 'commercial', specs: ['tourism'], minW: 2, minD: 2, weight: 3, ground: 'paved', build: hotel },
  { id: 'tour.tower', name: 'Torre hoteleira', zone: 'commercial', specs: ['tourism'], densities: ['high'], minW: 2, minD: 2, weight: 3, ground: 'paved', build: hotelTower },
  { id: 'tour.cafe', name: 'Café', zone: 'commercial', specs: ['tourism'], densities: ['low'], weight: 2, ground: 'lawn', build: cafe },
  { id: 'tour.souvenir', name: 'Loja de lembranças', zone: 'commercial', specs: ['tourism'], densities: ['low'], maxW: 2, weight: 2, ground: 'paved', build: souvenir },
  { id: 'org.market', name: 'Mercado de produtores', zone: 'commercial', specs: ['organic'], minW: 2, minD: 2, weight: 2, ground: 'paved', build: market },
  { id: 'org.shop', name: 'Empório orgânico', zone: 'commercial', specs: ['organic'], weight: 2, ground: 'lawn', build: organicShop },
  { id: 'com.row', name: 'Fachada comercial contínua', zone: 'commercial', specs: ['wallToWall'], weight: 3, ground: 'paved', build: rowCommercial },
  { id: 'com.rowArcade', name: 'Galeria com marquise contínua', from: 'com.row', zone: 'commercial', specs: ['wallToWall'], levels: [2, 3], weight: 1, ground: 'paved', build: arcadeRow },
  { id: 'com.rowSigns', name: 'Rua de letreiros', zone: 'commercial', specs: ['wallToWall'], weight: 2, ground: 'paved', build: rowSigns },
];

/* Usado por narrow-com.ts (lojas estreitas). */
export { blade, cafeSet, crateStand, flags, frontLife, life, shopRoof, stripedAwning, styleFront, tag };
