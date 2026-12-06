import { box, boxCentered, cylinder } from '../geom/primitives';
import type { MatGroup, MeshBuilder, V3 } from '../geom/MeshBuilder';
import type { Rng } from '../rng';
import { shade } from '../styles';
import type { Ctx, Rect } from './context';

/*
 * Camada de vida em escala humana (pessoas, mobiliário urbano, objetos de quintal e de pátio).
 *
 * Modelos low poly de 12 a 60 triângulos, em escala 1:1 (metros). As assinaturas são o
 * contrato do P0; o pacote C (rodada 3) trocou as caixas provisórias pelos modelos reais.
 *
 * Convenções comuns a todos os adereços:
 * - `x`, `z`: centro da base no espaço local corrente do `MeshBuilder` (frente do lote em +Z);
 * - `o.rotY`: rotação em torno de Y (rad); a "frente" do objeto aponta para +Z antes da rotação;
 * - `o.y0`: altura da base (padrão 0, o chão); use para pôr objetos em lajes e varandas;
 * - `rng`: fluxo próprio do chamador (`ctx.rng.fork('<canal>')`), usado para cores/variações.
 *   Cada adereço faz sempre os mesmos sorteios, em qualquer LOD em que apareça;
 * - LOD: tudo some no LOD2; no LOD1 só ficam os adereços maiores que 2 m (`LIFE_SIZE`), alguns
 *   com menos peças (contêiner, playground, empilhadeira).
 * - Luzes: a luminária do poste e o refletor do holofote ficam no grupo `neon` (brilho constante);
 *   o poste aceita `light: 'night'` (grupo `lit` com limiar 0: só acende à noite).
 */

/** Opções comuns de posicionamento. */
export interface LifeOpts {
  /** Rotação em torno de Y (rad). Padrão 0 (frente para +Z). */
  rotY?: number;
  /** Altura da base (m). Padrão 0. */
  y0?: number;
}

/** Cores de roupa (camisa). */
const CLOTHES = [0xc0392b, 0x2e6da4, 0xe8e4da, 0x3a3f44, 0xd9a43a, 0x3f7a4f, 0x7a3f6e, 0xe07b39];
/** Calças e saias, mais escuras. */
const PANTS = [0x2b3a4f, 0x3a3f44, 0x4a3a30, 0x5d6266, 0x2f2f2f, 0x6b5a45];
/** Tons de pele. */
const SKIN = [0xf1c8a5, 0xd9a47c, 0xb07a52, 0x8a5a3a, 0x5e3b26];
const CONTAINER_COLORS = [0xb03a2e, 0x2e6da4, 0x3f7a4f, 0xd9a43a, 0x7a7f84, 0xe07b39];
const METAL = 0x5d6266;
const DARK = 0x2f3336;
const WOOD = 0x8a6a48;
const LAMP_LIGHT = 0xffe7a8;

/** Maior dimensão (m) de cada tipo, usada pelo corte de LOD1 (só > 2 m) e pelo `sprinkle`. */
export const LIFE_SIZE = {
  person: 0.5, bike: 1.75, bench: 1.8, lamp: 4.5, trashBin: 0.55, mailbox: 0.45, sandwichSign: 0.6,
  clothesline: 4, dish: 0.9, playground: 4.5, trampoline: 3.6, container: 12.2, forklift: 3.2,
  beacon: 0.3, floodlight: 12,
} as const;
export type LifeItem = keyof typeof LIFE_SIZE;
/** Todos os tipos de adereço de vida (ordem do catálogo). */
export const LIFE_ITEMS = Object.keys(LIFE_SIZE) as LifeItem[];

/** O adereço deve ser desenhado neste LOD? (LOD2 nunca; LOD1 só os maiores que 2 m.) */
export function lifeVisible(b: MeshBuilder, size: number): boolean {
  return b.lod === 0 || (b.lod === 1 && size > 2);
}

/* ------------------------------------------------------------------ utilitários */

/** Abre a transformação do adereço: base em (x, y0, z), girado por `rotY`. Feche com `b.pop()`. */
function place(b: MeshBuilder, x: number, z: number, o: LifeOpts): void {
  b.push().translate(x, o.y0 ?? 0, z).rotateY(o.rotY ?? 0);
}

/** Quad visível dos dois lados (4 triângulos): peças finas como roupas, rodas e placas. */
function dquad(b: MeshBuilder, a: V3, c: V3, d: V3, e: V3, color: number, group: MatGroup = 'base'): void {
  b.quad(a, c, d, e, color, group);
  b.quad(a, e, d, c, color, group);
}

/** Faixa fina (tubo achatado) no plano YZ, em x, entre dois pontos [z, y]; dos dois lados. */
function strip(b: MeshBuilder, x: number, p: [number, number], q: [number, number], t: number, color: number): void {
  const dz = q[0] - p[0], dy = q[1] - p[1];
  const len = Math.hypot(dz, dy) || 1;
  const nz = (-dy / len) * t / 2, ny = (dz / len) * t / 2;
  dquad(b, [x, p[1] - ny, p[0] - nz], [x, q[1] - ny, q[0] - nz], [x, q[1] + ny, q[0] + nz], [x, p[1] + ny, p[0] + nz], color);
}

/** Octaedro (8 triângulos): cabeças. */
function octa(b: MeshBuilder, cx: number, cy: number, cz: number, r: number, color: number): void {
  const t: V3 = [cx, cy + r, cz], bt: V3 = [cx, cy - r, cz];
  const ring: V3[] = [[cx + r, cy, cz], [cx, cy, cz + r], [cx - r, cy, cz], [cx, cy, cz - r]];
  const inside: V3 = [cx, cy, cz];
  for (let i = 0; i < 4; i++) {
    const a = ring[i], c = ring[(i + 1) % 4];
    b.tri(t, a, c, color, 'base', inside);
    b.tri(bt, a, c, color, 'base', inside);
  }
}

/** Disco plano de `n` lados no plano YZ (roda), dos dois lados. */
function wheel(b: MeshBuilder, x: number, cy: number, cz: number, r: number, color: number, n = 6): void {
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([x, cy + Math.sin(a) * r, cz + Math.cos(a) * r]);
  }
  for (let i = 1; i < n - 1; i++) {
    b.tri(pts[0], pts[i], pts[i + 1], color);
    b.tri(pts[0], pts[i + 1], pts[i], color);
  }
}

/* ------------------------------------------------------------------ pessoas */

/** Pose de uma pessoa. */
export type PersonPose = 'stand' | 'sit' | 'walk';

/**
 * Pessoa (1,75 m em pé; ~1,30 m sentada, com o assento a 0,45 m). Três caixas + cabeça
 * octaédrica (≤ 38 triângulos). Sentada, o quadril fica em (x, z) e os joelhos apontam para +Z:
 * ponha-a no centro do assento de um `bench` com a mesma rotação.
 * @param b builder de destino
 * @param rng fluxo para as cores (roupa, calça, pele)
 * @param x centro da base (m)
 * @param z centro da base (m)
 * @param o `pose`: 'stand' (padrão), 'sit' ou 'walk'; `height` em pé (padrão 1,75); `color` força a camisa
 */
export function person(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { pose?: PersonPose; height?: number; color?: number } = {}): void {
  const shirt = rng.pick(CLOTHES), pants = rng.pick(PANTS), skin = rng.pick(SKIN);
  if (b.skipPeople || !lifeVisible(b, LIFE_SIZE.person)) return;
  const c = o.color ?? shirt;
  const k = (o.height ?? 1.75) / 1.75;
  place(b, x, z, o);
  if (o.pose === 'sit') {
    const seat = 0.45;
    box(b, 0, seat, 0.2 * k, 0.34 * k, 0.15 * k, 0.44 * k, pants); // coxas
    box(b, 0, 0, 0.36 * k, 0.3 * k, seat, 0.12 * k, pants, { top: false }); // canelas
    box(b, 0, seat, -0.04 * k, 0.44 * k, 0.62 * k, 0.26 * k, c); // tronco
    octa(b, 0, seat + 0.62 * k + 0.17 * k, -0.04 * k, 0.15 * k, skin);
  } else {
    if (o.pose === 'walk') {
      // passada: uma perna à frente e outra atrás
      box(b, -0.09 * k, 0, 0.1 * k, 0.15 * k, 0.82 * k, 0.17 * k, pants);
      box(b, 0.09 * k, 0, -0.1 * k, 0.15 * k, 0.82 * k, 0.17 * k, pants);
      box(b, 0, 0.82 * k, 0, 0.5 * k, 0.6 * k, 0.26 * k, c);
    } else {
      box(b, 0, 0, 0, 0.34 * k, 0.82 * k, 0.2 * k, pants);
      box(b, 0, 0.82 * k, 0, 0.44 * k, 0.6 * k, 0.26 * k, c);
      // braços: caixa mais larga e mais rasa que o tronco
      box(b, 0, 0.9 * k, 0, 0.58 * k, 0.5 * k, 0.16 * k, shade(c, -0.06), { top: false });
    }
    octa(b, 0, 1.6 * k, 0, 0.15 * k, skin);
  }
  b.pop();
}

/* ------------------------------------------------------------------ mobiliário */

/**
 * Bicicleta (1,75 m de comprimento, 1,05 m de altura no guidão), ao longo do eixo Z local
 * (roda dianteira em +Z). Rodas hexagonais e tubos achatados, 52 triângulos.
 * @param o `color` do quadro (padrão sorteada)
 */
export function bike(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { color?: number } = {}): void {
  const frame = rng.pick(CLOTHES);
  if (!lifeVisible(b, LIFE_SIZE.bike)) return;
  const c = o.color ?? frame;
  place(b, x, z, o);
  const r = 0.33, rear: [number, number] = [-0.54, r], front: [number, number] = [0.54, r];
  wheel(b, 0, r, rear[0], r, DARK);
  wheel(b, 0, r, front[0], r, DARK);
  const seat: [number, number] = [-0.22, 0.86], head: [number, number] = [0.4, 0.9], bb: [number, number] = [0, 0.32];
  strip(b, 0.02, seat, head, 0.05, c); // quadro: tubo superior
  strip(b, 0.02, head, bb, 0.05, c); // tubo inferior
  strip(b, 0.02, bb, seat, 0.05, c); // tubo do selim
  strip(b, 0.02, bb, rear, 0.04, c); // pedivela até o eixo traseiro
  strip(b, 0.02, seat, rear, 0.04, c);
  strip(b, 0.02, front, [head[0], 1.0], 0.05, c); // garfo e mesa
  box(b, 0, 1.0, head[0], 0.5, 0.04, 0.04, DARK, { left: false, right: false }); // guidão
  box(b, 0, seat[1], seat[0], 0.1, 0.05, 0.24, DARK, { left: false, right: false }); // selim
  b.pop();
}

/**
 * Banco de praça (1,8 m × 0,6 m, assento a 0,45 m, encosto até 0,85 m), voltado para +Z.
 * 36 triângulos.
 * @param o `length` (padrão 1,8 m)
 */
export function bench(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { length?: number } = {}): void {
  const L = o.length ?? LIFE_SIZE.bench;
  if (!lifeVisible(b, L)) return;
  place(b, x, z, o);
  box(b, 0, 0.39, 0, L, 0.06, 0.4, WOOD, { bottom: true }); // assento (topo a 0,45 m)
  box(b, 0, 0.55, -0.25, L, 0.3, 0.05, WOOD); // encosto (até 0,85 m)
  for (const s of [-1, 1]) box(b, s * (L / 2 - 0.12), 0, -0.05, 0.06, 0.39, 0.45, METAL, { top: false }); // pés
  b.pop();
}

/**
 * Poste de iluminação (padrão 4,5 m), com braço e luminária voltados para +Z (0,85 m à frente
 * do mastro). A luminária fica no grupo `neon` (padrão) ou, com `light: 'night'`, no grupo
 * `lit` com limiar 0 (só acende à noite). 30 triângulos.
 * @param o `h` altura total (m); `light`; `beacon` registra uma âncora `beacon` na luminária
 */
export function lamp(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { h?: number; light?: 'neon' | 'night'; beacon?: boolean } = {}): void {
  const h = o.h ?? LIFE_SIZE.lamp;
  if (!lifeVisible(b, h)) return;
  place(b, x, z, o);
  cylinder(b, 0, 0, 0, 0.08, h - 0.08, 4, 0x3a3f44, { top: false });
  box(b, 0, h - 0.12, 0.35, 0.08, 0.08, 0.7, 0x3a3f44, { back: false });
  if (o.light === 'night') {
    const t = b.litThreshold, col = b.litColor;
    b.litThreshold = 0;
    b.litColor = LAMP_LIGHT;
    box(b, 0, h - 0.26, 0.7, 0.36, 0.16, 0.3, LAMP_LIGHT, { group: 'lit', bottom: true });
    b.litThreshold = t;
    b.litColor = col;
  } else box(b, 0, h - 0.26, 0.7, 0.36, 0.16, 0.3, LAMP_LIGHT, { group: 'neon', bottom: true });
  if (o.beacon) b.anchor({ kind: 'beacon', pos: [0, h - 0.3, 0.7], color: LAMP_LIGHT, phase: 0, radius: h * 0.8 });
  b.pop();
}

/** Lixeira hexagonal (0,5 m de diâmetro, 0,9 m de altura), com tampa. 30 triângulos. */
export function trashBin(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { color?: number } = {}): void {
  if (!lifeVisible(b, LIFE_SIZE.trashBin)) return;
  const c = o.color ?? 0x3f6f4a;
  place(b, x, z, o);
  cylinder(b, 0, 0, 0, 0.25, 0.82, 6, c, { top: false, rTop: 0.27 });
  cylinder(b, 0, 0.82, 0, 0.29, 0.08, 6, shade(c, -0.1));
  b.pop();
}

/** Caixa de correio em pedestal (0,45 × 0,35 m, 1,2 m de altura), com bandeirinha. 24 triângulos. */
export function mailbox(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { color?: number } = {}): void {
  if (!lifeVisible(b, LIFE_SIZE.mailbox)) return;
  const c = o.color ?? 0x2e6da4;
  place(b, x, z, o);
  box(b, 0, 0, 0, 0.08, 0.85, 0.08, METAL, { top: false });
  box(b, 0, 0.85, 0, 0.45, 0.35, 0.35, c, { bottom: true });
  dquad(b, [0.23, 1.0, -0.05], [0.23, 1.0, 0.1], [0.23, 1.15, 0.1], [0.23, 1.15, -0.05], 0xc0392b);
  b.pop();
}

/** Placa cavalete de calçada (0,6 m de largura, 1,0 m de altura, 0,5 m aberta). 24 triângulos. */
export function sandwichSign(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { color?: number } = {}): void {
  if (!lifeVisible(b, LIFE_SIZE.sandwichSign)) return;
  const c = o.color ?? 0x2b2b2b;
  const tilt = Math.atan2(0.25, 1), len = Math.hypot(0.25, 1);
  place(b, x, z, o);
  for (const s of [1, -1]) {
    b.push().translate(0, 0.004, s * 0.25).rotateX(-s * tilt);
    box(b, 0, 0, 0, 0.6, len, 0.03, WOOD);
    // quadro-negro na face de fora
    const zf = s * 0.02;
    b.quad([-0.25, 0.12, zf], [0.25, 0.12, zf], [0.25, len - 0.1, zf], [-0.25, len - 0.1, zf], c, 'base', [0, len / 2, -s]);
    b.pop();
  }
  b.pop();
}

/* ------------------------------------------------------------------ casa */

/**
 * Varal de quintal: dois postes de 1,8 m e o fio ao longo do eixo X local, com 3 peças de roupa
 * coloridas. 38 triângulos.
 * @param o `length` entre postes (padrão 4 m)
 */
export function clothesline(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { length?: number } = {}): void {
  const len = o.length ?? LIFE_SIZE.clothesline;
  const pieces = [0, 1, 2].map((i) => ({
    c: rng.pick(CLOTHES), w: rng.range(0.35, 0.7), h: rng.range(0.45, 0.8), dx: (i - 1) * len * 0.28 + rng.range(-0.2, 0.2),
  }));
  if (!lifeVisible(b, len)) return;
  place(b, x, z, o);
  for (const s of [-1, 1]) box(b, s * len / 2, 0, 0, 0.08, 1.8, 0.08, METAL);
  box(b, 0, 1.72, 0, len, 0.02, 0.02, 0xd8d4cc, { left: false, right: false });
  for (const p of pieces) {
    const x0 = p.dx - p.w / 2, x1 = p.dx + p.w / 2, y1 = 1.72, y0 = y1 - p.h;
    dquad(b, [x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], p.c);
  }
  b.pop();
}

/**
 * Antena parabólica (prato de 0,9 m) num suporte curto, voltada para +Z e inclinada 30° para
 * cima; para parede, varanda ou telhado (use `o.y0`). ~1 m de altura. 44 triângulos.
 * @param o `r` diâmetro do prato (padrão 0,9 m)
 */
export function dish(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { r?: number } = {}): void {
  const s = o.r ?? LIFE_SIZE.dish;
  if (!lifeVisible(b, s)) return;
  place(b, x, z, o);
  box(b, 0, 0, 0, 0.06, 0.5, 0.06, METAL, { top: false });
  b.push().translate(0, 0.55, 0).rotateX(Math.PI / 3);
  cylinder(b, 0, -0.04, 0, s * 0.09, s * 0.2, 6, 0xe2e2de, { rTop: s / 2, topColor: 0xcfcfca });
  box(b, 0, s * 0.16, 0, 0.03, s * 0.32, 0.03, METAL, { top: false });
  box(b, 0, s * 0.48, 0, 0.08, 0.08, 0.1, DARK);
  b.pop();
  b.pop();
}

/**
 * Playground (4,5 × 3 m, 2,5 m de altura): casinha com telhado e escorregador à esquerda,
 * balanço de dois assentos à direita. 58 triângulos (LOD1: 26).
 */
export function playground(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts = {}): void {
  const roofC = rng.pick([0xc0392b, 0x2e6da4, 0x3f7a4f]);
  if (!lifeVisible(b, LIFE_SIZE.playground)) return;
  place(b, x, z, o);
  const frame = 0x2e6da4;
  // casinha de 1,2 m com telhado piramidal até 2,5 m
  box(b, -1.4, 0, 0, 1.2, 1.4, 1.2, WOOD, { top: false });
  cylinder(b, -1.4, 1.4, 0, 0.85, 1.1, 4, roofC, { rTop: 0 });
  // escorregador descendo para +X
  b.push().rotateY(Math.PI / 2);
  // no espaço girado, +Z local vira +X do playground: da casinha (x = -0,8) até x = 0,5
  dquad(b, [-0.25, 1.4, -0.8], [0.25, 1.4, -0.8], [0.25, 0.08, 0.5], [-0.25, 0.08, 0.5], 0xd9a43a);
  b.pop();
  // balanço: dois postes, travessa, cordas e assentos
  for (const px of [0.75, 2.15]) box(b, px, 0, 0, 0.08, 2.2, 0.08, frame, { top: false });
  box(b, 1.45, 2.2, 0, 1.5, 0.08, 0.08, frame, { left: false, right: false });
  if (b.lod === 0) {
    for (const sx of [1.1, 1.8]) {
      for (const dx of [-0.2, 0.2]) dquad(b, [sx + dx - 0.01, 0.45, 0], [sx + dx + 0.01, 0.45, 0], [sx + dx + 0.01, 2.2, 0], [sx + dx - 0.01, 2.2, 0], DARK);
      b.quad([sx - 0.22, 0.45, 0.1], [sx + 0.22, 0.45, 0.1], [sx + 0.22, 0.45, -0.1], [sx - 0.22, 0.45, -0.1], DARK);
    }
  }
  b.pop();
}

/** Cama elástica redonda (3,6 m de diâmetro, lona a 0,9 m) em três pés. 48 triângulos. */
export function trampoline(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts = {}): void {
  const rim = rng.pick([0x2e6da4, 0x3f7a4f, 0xc0392b]);
  if (!lifeVisible(b, LIFE_SIZE.trampoline)) return;
  place(b, x, z, o);
  cylinder(b, 0, 0.82, 0, 1.8, 0.08, 8, rim, { topColor: 0x2b3a44 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    box(b, Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6, 0.08, 0.82, 0.08, METAL, { top: false });
  }
  b.pop();
}

/* ------------------------------------------------------------------ indústria */

/**
 * Contêiner ISO ao longo do eixo X local: 6,06 m (20 pés) ou 12,19 m (40 pés),
 * 2,44 m de largura e 2,59 m de altura. Empilhe com `o.y0 = n * 2.59`.
 * Corpo, frisos inferior e superior e portas na ponta +X: 32 triângulos (LOD1: 10).
 * @param o `length` 6 ou 12 (padrão 12); `color` (padrão sorteada)
 */
export function container(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { length?: 6 | 12; color?: number } = {}): void {
  const len = (o.length ?? 12) === 6 ? 6.06 : 12.19;
  const pickC = rng.pick(CONTAINER_COLORS);
  if (!lifeVisible(b, len)) return;
  const c = o.color ?? pickC;
  place(b, x, z, o);
  if (b.lod >= 1) {
    box(b, 0, 0, 0, len, 2.59, 2.44, c);
    b.pop();
    return;
  }
  const edge = shade(c, -0.12);
  box(b, 0, 0.15, 0, len - 0.04, 2.3, 2.4, c, { top: false });
  box(b, 0, 0, 0, len, 0.15, 2.44, edge, { top: false });
  box(b, 0, 2.45, 0, len, 0.14, 2.44, edge);
  const xe = len / 2 - 0.015; // à frente do corpo (len/2 - 0,02), dentro dos frisos
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? 0.03 : -1.17, z1 = s > 0 ? 1.17 : -0.03;
    b.quad([xe, 0.2, z1], [xe, 0.2, z0], [xe, 2.4, z0], [xe, 2.4, z1], shade(c, -0.05));
  }
  b.pop();
}

/**
 * Empilhadeira (1,2 m de largura, 2,2 m de altura, 3,2 m com os garfos, garfos para +Z),
 * centrada na pegada. 58 triângulos (LOD1: 30).
 */
export function forklift(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts = {}): void {
  if (!lifeVisible(b, LIFE_SIZE.forklift)) return;
  const y = 0xe0b020;
  place(b, x, z, o);
  box(b, 0, 0.25, -0.65, 1.1, 1.0, 1.9, y); // corpo e contrapeso
  box(b, 0, 0.1, 0.42, 0.8, 2.1, 0.15, DARK); // torre
  box(b, 0, 2.1, -0.75, 1.1, 0.1, 1.3, DARK, { bottom: true }); // teto de proteção
  if (b.lod === 0) {
    box(b, 0, 0, -0.65, 1.2, 0.5, 1.5, 0x1f2224, { top: false, front: false, back: false }); // pneus
    for (const s of [-1, 1]) box(b, s * 0.5, 1.25, -1.33, 0.07, 0.85, 0.07, DARK, { top: false }); // colunas
    box(b, 0, 0.1, 1.05, 0.7, 0.06, 1.1, METAL, { back: false }); // garfos
  }
  b.pop();
}

/* ------------------------------------------------------------------ luzes */

/**
 * Luz de balizamento (obstáculo aéreo): cubo vermelho de 0,3 m no grupo `neon`, mais uma
 * âncora `beacon` (piscante) no centro. Fica em todos os LODs menores que 2. 12 triângulos.
 * @param y altura do centro da luz (m)
 */
export function beacon(b: MeshBuilder, x: number, y: number, z: number, o: { phase?: number } = {}): void {
  if (b.lod >= 2) return;
  boxCentered(b, x, y, z, 0.3, 0.3, 0.3, 0xff2a1a, { group: 'neon' });
  b.anchor({ kind: 'beacon', pos: [x, y, z], color: 0xff2a1a, phase: o.phase ?? 0 });
}

/**
 * Torre de holofote de pátio: mastro de 0,4 m e painel de 2,4 m com três refletores em neon no
 * topo, voltado para +Z local e inclinado para baixo. Com `cone`, desenha também um cone de luz
 * (6 triângulos, grupo `neon`, marcado como efeito com `beginFx`, fora da altura do edifício)
 * do refletor até o chão, `h × 0,3` à frente: o renderizador pode deixá-lo translúcido.
 * 26 triângulos (32 com o cone). Pegada sem o cone: 2,4 × 2,4 m.
 * @param o `h` altura do mastro (padrão 12 m); `cone` (padrão falso)
 */
export function floodlight(b: MeshBuilder, rng: Rng, x: number, z: number, o: LifeOpts & { h?: number; cone?: boolean } = {}): void {
  const h = o.h ?? LIFE_SIZE.floodlight;
  if (!lifeVisible(b, h)) return;
  place(b, x, z, o);
  cylinder(b, 0, 0, 0, 0.2, h - 0.4, 4, METAL, { top: false });
  b.push().translate(0, h - 0.4, 0).rotateX(0.5);
  boxCentered(b, 0, 0, 0, 2.4, 0.8, 0.25, METAL);
  for (const lx of [-0.8, 0, 0.8]) b.quad([lx - 0.33, -0.3, 0.13], [lx + 0.33, -0.3, 0.13], [lx + 0.33, 0.3, 0.13], [lx - 0.33, 0.3, 0.13], 0xfff4d0, 'neon');
  b.pop();
  if (o.cone && b.lod === 0) {
    const apex: V3 = [0, h - 0.6, 0.3], zc = h * 0.3, R = h * 0.22;
    const ring: V3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ring.push([Math.cos(a) * R, 0.03, zc + Math.sin(a) * R]);
    }
    b.beginFx();
    for (let i = 0; i < 6; i++) b.tri(apex, ring[i], ring[(i + 1) % 6], 0xfff2c0, 'neon', [0, h * 0.3, zc]);
    b.endFx();
  }
  b.pop();
}

/* ------------------------------------------------------------------ catálogo */

/**
 * Desenha um adereço de vida pelo nome, com as opções padrão (catálogo do playground e `sprinkle`).
 * `beacon` fica a 0,3 m do chão.
 */
export function drawLife(b: MeshBuilder, rng: Rng, item: LifeItem, x: number, z: number, o: LifeOpts & Record<string, unknown> = {}): void {
  switch (item) {
    case 'person': return person(b, rng, x, z, o);
    case 'bike': return bike(b, rng, x, z, o);
    case 'bench': return bench(b, rng, x, z, o);
    case 'lamp': return lamp(b, rng, x, z, o);
    case 'trashBin': return trashBin(b, rng, x, z, o);
    case 'mailbox': return mailbox(b, rng, x, z, o);
    case 'sandwichSign': return sandwichSign(b, rng, x, z, o);
    case 'clothesline': return clothesline(b, rng, x, z, o);
    case 'dish': return dish(b, rng, x, z, o);
    case 'playground': return playground(b, rng, x, z, o);
    case 'trampoline': return trampoline(b, rng, x, z, o);
    case 'container': return container(b, rng, x, z, o);
    case 'forklift': return forklift(b, rng, x, z, o);
    case 'beacon': return beacon(b, x, (o.y0 ?? 0) + 0.3, z);
    case 'floodlight': return floodlight(b, rng, x, z, o);
  }
}

/**
 * Pegada no chão (m) de cada adereço com as opções padrão, sem rotação: `w` ao longo de X,
 * `d` ao longo de Z, centrada em (x, z). Cobre todas as peças (braço do poste, telhado da casinha).
 */
export function lifeFootprint(item: LifeItem): { w: number; d: number } {
  switch (item) {
    case 'person': return { w: 0.6, d: 0.6 };
    case 'bike': return { w: 0.5, d: 1.8 };
    case 'bench': return { w: 1.8, d: 0.6 };
    case 'lamp': return { w: 0.4, d: 1.8 };
    case 'trashBin': return { w: 0.6, d: 0.6 };
    case 'mailbox': return { w: 0.5, d: 0.4 };
    case 'sandwichSign': return { w: 0.6, d: 0.6 };
    case 'clothesline': return { w: 4.1, d: 0.4 };
    case 'dish': return { w: 0.9, d: 1.0 };
    case 'playground': return { w: 4.5, d: 3 };
    case 'trampoline': return { w: 3.6, d: 3.6 };
    case 'container': return { w: 12.19, d: 2.44 };
    case 'forklift': return { w: 1.2, d: 3.2 };
    case 'beacon': return { w: 0.3, d: 0.3 };
    case 'floodlight': return { w: 2.4, d: 2.4 };
  }
}

/* ------------------------------------------------------------------ agregador */

/** Conjunto de adereços por tipo de lugar. */
export type SprinkleKind = 'residential' | 'commercial' | 'office' | 'industrial' | 'park';

/** Itens e pesos de sorteio de cada conjunto. */
const KIT: Record<SprinkleKind, [LifeItem, number][]> = {
  residential: [['person', 3], ['bike', 2], ['bench', 1], ['trashBin', 2], ['mailbox', 1], ['clothesline', 1], ['trampoline', 0.5], ['playground', 0.3]],
  commercial: [['person', 5], ['bench', 2], ['sandwichSign', 2], ['trashBin', 2], ['bike', 2], ['lamp', 1]],
  office: [['person', 4], ['bench', 2], ['trashBin', 1], ['lamp', 1.5], ['bike', 1.5]],
  industrial: [['container', 4], ['forklift', 2], ['person', 2], ['trashBin', 1], ['floodlight', 0.6]],
  park: [['person', 4], ['bench', 3], ['trashBin', 1.5], ['lamp', 1.5], ['bike', 1], ['playground', 0.6]],
};

/** Folga mínima (m) entre adereços e entre adereços e volumes. */
const GAP = 0.3;

const overlaps = (a: Rect, c: Rect, gap: number) =>
  Math.abs(a.cx - c.cx) * 2 < a.w + c.w + 2 * gap && Math.abs(a.cz - c.cz) * 2 < a.d + c.d + 2 * gap;

/** Um adereço sorteado pelo `sprinkle`, com variações que mudam a pegada. */
interface Pick {
  item: LifeItem;
  w: number;
  d: number;
  /** Tamanho para o corte de LOD. */
  size: number;
  opts: LifeOpts & Record<string, unknown>;
  /** Grupo: pessoa no banco, dupla conversando, contêiner empilhado. */
  extra: 'sit' | 'pair' | 'stack' | null;
}

function pickItem(rr: Rng, kind: SprinkleKind): Pick {
  const item = rr.weighted(KIT[kind]);
  const f = lifeFootprint(item);
  const p: Pick = { item, w: f.w, d: f.d, size: LIFE_SIZE[item], opts: {}, extra: null };
  const v = rr.next();
  if (item === 'person') {
    p.opts.pose = v < 0.6 ? 'stand' : 'walk';
    if (v < 0.3) { p.extra = 'pair'; p.w = 1.2; }
  } else if (item === 'bench' && v < 0.4) {
    p.extra = 'sit';
    p.d = 0.9; // joelhos e pés da pessoa sentada à frente do banco
  }
  else if (item === 'container') {
    const short = v < 0.45;
    p.opts.length = short ? 6 : 12;
    p.w = short ? 6.06 : 12.19;
    p.size = p.w;
    if (rr.chance(0.3)) p.extra = 'stack';
  } else if (item === 'floodlight') {
    p.opts.h = 10;
    p.size = 10;
  }
  return p;
}

/**
 * Espalha adereços de vida num retângulo do lote, sem colidir com os volumes já construídos
 * (`ctx.occupied`) nem entre si, e sem sair do retângulo nem do lote. Os adereços colocados
 * entram em `ctx.occupied`. Usa o canal `ctx.rng.fork('life|<kind>|<cx>:<cz>')` (não desloca
 * outros sorteios).
 *
 * O arranjo (o que vai onde) é o mesmo no LOD0 e no LOD1: no LOD1 só deixam de ser desenhados
 * os adereços de até 2 m, sem que os maiores mudem de lugar. No LOD2 nada é desenhado nem
 * registrado. Grupos: pessoa sentada no banco, duplas de pessoas, contêiner empilhado.
 *
 * Chame sem transformação ativa no builder: `rect` está no espaço do lote.
 * @param ctx contexto do edifício
 * @param rect retângulo alvo (espaço do lote, alinhado aos eixos)
 * @param kind conjunto de adereços (`SprinkleKind`)
 * @param amount densidade relativa 0..1 (1 ≈ um adereço a cada 25 m²)
 * @returns quantos adereços foram desenhados neste LOD
 */
export function sprinkle(ctx: Ctx, rect: Rect, kind: SprinkleKind, amount: number): number {
  const { b } = ctx;
  if (b.lod >= 2 || !(amount > 0) || !(rect.w > 0) || !(rect.d > 0)) return 0;
  // retângulo recortado ao lote
  const x0 = Math.max(rect.cx - rect.w / 2, -ctx.W / 2), x1 = Math.min(rect.cx + rect.w / 2, ctx.W / 2);
  const z0 = Math.max(rect.cz - rect.d / 2, -ctx.D / 2), z1 = Math.min(rect.cz + rect.d / 2, ctx.D / 2);
  if (x1 - x0 < 0.3 || z1 - z0 < 0.3) return 0;
  const r = ctx.rng.fork(`life|${kind}|${rect.cx.toFixed(2)}:${rect.cz.toFixed(2)}`);
  const target = Math.round(Math.min(1, amount) * ((x1 - x0) * (z1 - z0)) / 25);
  let drawn = 0;
  for (let i = 0; i < target; i++) {
    const rr = r.fork(i);
    const p = pickItem(rr, kind);
    const quarter = rr.int(0, 3);
    const w = quarter % 2 ? p.d : p.w, d = quarter % 2 ? p.w : p.d;
    if (w > x1 - x0 || d > z1 - z0) continue;
    for (let tries = 0; tries < 8; tries++) {
      const cx = rr.range(x0 + w / 2, x1 - w / 2);
      const cz = rr.range(z0 + d / 2, z1 - d / 2);
      const me: Rect = { cx, cz, w, d };
      if (ctx.occupied.some((o) => overlaps(me, o, GAP))) continue;
      ctx.occupied.push(me);
      if (lifeVisible(b, p.size)) {
        drawGroup(b, rr.fork('item'), p, cx, cz, quarter * Math.PI / 2);
        drawn++;
      }
      break;
    }
  }
  return drawn;
}

function drawGroup(b: MeshBuilder, rng: Rng, p: Pick, x: number, z: number, rotY: number): void {
  if (p.item === 'person') {
    // pessoa sozinha gira à vontade (a pegada de 0,6 m cobre qualquer giro)
    if (p.extra !== 'pair') {
      person(b, rng, x, z, { ...p.opts, rotY: rng.range(0, Math.PI * 2) });
      return;
    }
    // dupla conversando, uma de frente para a outra ao longo do X local
    b.push().translate(x, 0, z).rotateY(rotY);
    person(b, rng.fork('a'), -0.3, 0, { pose: 'stand', rotY: Math.PI / 2 });
    person(b, rng.fork('b'), 0.3, 0, { pose: 'stand', rotY: -Math.PI / 2 });
    b.pop();
    return;
  }
  drawLife(b, rng, p.item, x, z, { ...p.opts, rotY });
  if (p.extra === 'sit') {
    b.push().translate(x, 0, z).rotateY(rotY);
    person(b, rng.fork('sit'), rng.range(-0.5, 0.5), 0, { pose: 'sit' });
    b.pop();
  } else if (p.extra === 'stack') {
    container(b, rng.fork('stack'), x, z, { ...p.opts, rotY, y0: 2.59 } as LifeOpts & { length: 6 | 12 });
  }
}
