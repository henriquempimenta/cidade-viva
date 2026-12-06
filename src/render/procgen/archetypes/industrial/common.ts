import type { MeshBuilder } from '../../geom/MeshBuilder';
import { beam, box, cone, cylinder } from '../../geom/primitives';
import type { Ctx, Rect } from '../../grammar/context';
import { beacon, container, floodlight, forklift, lifeFootprint, person, sprinkle, trashBin } from '../../grammar/life';
import { conveyor, dockTruck, smokestack, solarArray } from '../../grammar/props';
import type { Rng } from '../../rng';
import { buildVolume } from '../../grammar/facade';
import { roof } from '../../grammar/roofs';
import type { RoofKind } from '../../styles';
import { shade } from '../../styles';

/** Usa a área útil do lote (sem calçada), com margem. */
export function yard(ctx: Ctx, margin = 0.8) {
  const z0 = -ctx.D / 2 + margin;
  const z1 = ctx.D / 2 - ctx.sidewalk - margin;
  return { x0: -ctx.W / 2 + margin, x1: ctx.W / 2 - margin, z0, z1, w: ctx.W - 2 * margin, d: z1 - z0, cz: (z0 + z1) / 2 };
}

export interface HallOpts {
  cx: number;
  cz: number;
  w: number;
  d: number;
  h: number;
  kind: RoofKind;
  wall?: number;
  roofColor?: number;
  docks?: boolean;
  office?: boolean;
  ridge?: 'x' | 'z';
  floors?: number;
}

/** Galpão industrial: volume alto com janelas altas, docas e cobertura. Retorna o topo. */
export function hall(ctx: Ctx, o: HallOpts): number {
  const floors = o.floors ?? 1;
  const y = buildVolume(ctx, {
    cx: o.cx, cz: o.cz, w: o.w, d: o.d, floors, fh: o.h / floors, wall: o.wall, windows: 'high',
    ground: o.docks ? 'dock' : 'none', bands: false, cornice: false, sills: false, lit: 0.6,
  });
  return roof(ctx, { cx: o.cx, cz: o.cz, w: o.w, d: o.d, y, kind: o.kind, color: o.roofColor, wall: o.wall, ridge: o.ridge, pitch: 0.3, clutter: 0.4, overhang: 0.2 });
}

/** Pequeno bloco administrativo de 1–2 andares, encostado na frente do galpão. */
export function adminBlock(ctx: Ctx, cx: number, cz: number, w: number, d: number, floors: number, modern: boolean): void {
  const y = buildVolume(ctx, { cx, cz, w, d, floors, fh: 3.2, ground: 'door', windows: modern ? 'curtain' : 'ribbon', wall: modern ? ctx.pal.white : shade(ctx.pal.wall, 0.04) });
  roof(ctx, { cx, cz, w, d, y, kind: 'flat', clutter: 0.4, solar: modern });
}

/** Anel de terreno (para cavas): retângulo externo menos o interno, entre y0 e y1. */
export function ring(ctx: Ctx, cx: number, cz: number, ow: number, od: number, iw: number, id: number, y0: number, y1: number, color: number): void {
  const { b } = ctx;
  const tz = (od - id) / 2, tx = (ow - iw) / 2;
  const h = y1 - y0;
  if (tz > 0) {
    box(b, cx, y0, cz + od / 2 - tz / 2, ow, h, tz, color);
    box(b, cx, y0, cz - od / 2 + tz / 2, ow, h, tz, color);
  }
  if (tx > 0) {
    box(b, cx - ow / 2 + tx / 2, y0, cz, tx, h, id, color);
    box(b, cx + ow / 2 - tx / 2, y0, cz, tx, h, id, color);
  }
}

/** Quantidade de fumaça conforme nível/políticas. */
export function smokeLevel(ctx: Ctx, base: number): number {
  let s = base;
  if (ctx.p.policies.filterIndustrialWaste) s *= 0.35;
  if (ctx.p.policies.industry40) s *= 0.7;
  return s;
}

/* ================================================================== rodada 3 (pacote G) */

/** Cores comuns da indústria. */
export const CYAN = 0x1fc8d0;
export const AGV_YELLOW = 0xf2c230;
export const ROBOT_ORANGE = 0xf2a33a;
export const SCRUBBER_WHITE = 0xeef1ef;
const HELMETS = [0xf2c230, 0xf2f2ee, 0xe07b39, 0x2e6da4, 0xd7322f];
const VESTS = [0xf2a33a, 0xd8e83a, 0xe07b39];

/** Indústria 4.0 ligada? */
export const i40 = (ctx: Ctx): boolean => !!ctx.p.policies.industry40;
/** Filtro de resíduos ligado? */
export const filtered = (ctx: Ctx): boolean => !!ctx.p.policies.filterIndustrialWaste;

/** O retângulo (espaço do lote) cabe no lote com folga `m`? */
export function inLot(ctx: Ctx, cx: number, cz: number, w: number, d: number, m = 0.2): boolean {
  return Math.abs(cx) + w / 2 <= ctx.W / 2 - m && Math.abs(cz) + d / 2 <= ctx.D / 2 - m;
}

const hit = (a: Rect, c: Rect, gap: number) =>
  Math.abs(a.cx - c.cx) * 2 < a.w + c.w + 2 * gap && Math.abs(a.cz - c.cz) * 2 < a.d + c.d + 2 * gap;

/**
 * Procura um lugar livre (sem colidir com `ctx.occupied`) para uma pegada w×d dentro de `rect`
 * e do lote; registra a pegada e devolve o centro. Sorteios fixos (independem do LOD).
 */
export function freeSpot(ctx: Ctx, r: Rng, rect: Rect, w: number, d: number, gap = 0.3, tries = 10): { x: number; z: number } | null {
  const x0 = Math.max(rect.cx - rect.w / 2, -ctx.W / 2 + 0.3), x1 = Math.min(rect.cx + rect.w / 2, ctx.W / 2 - 0.3);
  const z0 = Math.max(rect.cz - rect.d / 2, -ctx.D / 2 + 0.3), z1 = Math.min(rect.cz + rect.d / 2, ctx.D / 2 - 0.3);
  const ok = x1 - x0 >= w && z1 - z0 >= d;
  let found: { x: number; z: number } | null = null;
  for (let i = 0; i < tries; i++) {
    const x = r.range(x0 + w / 2, x1 - w / 2), z = r.range(z0 + d / 2, z1 - d / 2);
    if (!ok || found) continue;
    const me: Rect = { cx: x, cz: z, w, d };
    if (ctx.occupied.some((o) => hit(me, o, gap))) continue;
    found = { x, z };
    ctx.occupied.push(me);
  }
  return found;
}

/** Registra um retângulo (espaço do lote) como ocupado. */
export function block(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  ctx.occupied.push({ cx, cz, w, d });
}

/**
 * Chaminé com emissor animável. Sem filtro: âncora `smoke`. Com o filtro de resíduos: chaminé
 * 25 % mais baixa, lavador de gases branco ao lado (ou em volta da base, se não couber), topo
 * com filtro e âncora `steam` (vapor branco). Acima de 30 m ganha balizamento (`beacon`).
 * A geometria estática da fumaça continua (LOD0). Retorna a cota do topo.
 * @param o `amount` quantidade de fumaça (0..1); `minH` altura mínima (piso de crescimento)
 */
export function chimney(
  ctx: Ctx, r: Rng, x: number, z: number, rad: number, h: number,
  o: { brick?: boolean; amount: number; minH?: number; y0?: number; filter?: boolean; steam?: boolean; roof?: number },
): number {
  const { b, pal } = ctx;
  const f = o.filter ?? filtered(ctx);
  const y0 = o.y0 ?? 0;
  const H = Math.max(f ? h * 0.75 : h, (o.minH ?? 0) - y0);
  smokestack(b, pal, r, x, z, rad, H, { brick: o.brick, filter: f, smokeAmount: o.amount, y0 });
  const top = y0 + H;
  if (f) {
    // lavador de gases: torre branca ao lado, ligada por um duto à chaminé
    // chaminé que atravessa uma cobertura (`o.roof`): o lavador fica sobre ela
    const base = o.roof ?? y0;
    const sr = Math.max(0.7, rad * 1.3), sh = Math.max(3, (top - base) * 0.45);
    // primeiro lado livre (fora dos volumes já construídos e dentro do lote)
    const gap = rad + sr + 0.5;
    const cand: [number, number][] = [[x > 0 ? -gap : gap, 0], [0, gap], [x > 0 ? gap : -gap, 0], [0, -gap]];
    let sx = x, sz = z, ok = false;
    for (const [dx, dz] of cand) {
      const me: Rect = { cx: x + dx, cz: z + dz, w: sr * 2, d: sr * 2 };
      if (inLot(ctx, me.cx, me.cz, me.w, me.d, 0.3) && (base > 0 || !ctx.occupied.some((q) => hit(me, q, 0.1)))) {
        sx = me.cx; sz = me.cz; ok = true;
        break;
      }
    }
    if (ok) {
      cylinder(b, sx, base, sz, sr, sh, b.lod === 0 ? 8 : 6, SCRUBBER_WHITE, { topColor: shade(SCRUBBER_WHITE, -0.08) });
      if (b.lod < 2) {
        cone(b, sx, base + sh, sz, sr, sr * 0.5, b.lod === 0 ? 8 : 6, shade(SCRUBBER_WHITE, -0.05));
        beam(b, [sx, base + sh * 0.8, sz], [x, base + sh * 0.8, z], Math.min(0.6, rad), 0xc9cdc9);
        if (b.lod === 0) cylinder(b, sx, base + sh * 0.5, sz, sr * 1.03, 0.3, 8, CYAN);
      }
      if (base <= 0) block(ctx, sx, sz, sr * 2, sr * 2);
    } else {
      cylinder(b, x, base, z, rad * 1.7, Math.max(2, (top - base) * 0.22), b.lod === 0 ? 8 : 6, SCRUBBER_WHITE);
    }
  }
  block(ctx, x, z, rad * 2, rad * 2);
  const emit = f ? top + rad * 1.2 + 0.25 : top + 0.3;
  b.anchor({ kind: f || o.steam ? 'steam' : 'smoke', pos: [x, emit, z], axis: [0, 1, 0], radius: rad * 0.8, scale: Math.max(0.1, o.amount), phase: r.fork('phase').range(0, 6.28) });
  if (top > 30) beacon(b, x + rad * 0.75, top - 0.6, z);
  return top;
}

/** Âncora de emissor para fumaças soltas (forno, flare, fornalha). */
export function emitter(ctx: Ctx, kind: 'smoke' | 'steam', x: number, y: number, z: number, amount: number, radius = 0.8): void {
  ctx.b.anchor({ kind, pos: [x, y, z], axis: [0, 1, 0], radius, scale: Math.max(0.1, amount) });
}

/** Âncora de esteira (eixo = direção do transporte). */
export function conveyorAnchor(ctx: Ctx, a: [number, number, number], c: [number, number, number], width = 0.8): void {
  const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  ctx.b.anchor({ kind: 'conveyor', pos: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + 0.2, (a[2] + c[2]) / 2], axis: [dx / len, dy / len, dz / len], radius: width / 2, scale: len });
}

/** Esteira com âncora `conveyor`. */
export function belt(ctx: Ctx, color: number, a: [number, number, number], c: [number, number, number], width = 0.9): void {
  conveyor(ctx.b, color, a, c, width);
  conveyorAnchor(ctx, a, c, width);
}

/* ------------------------------------------------------------ Indústria 4.0 */

/** AGV (veículo guiado automático): caixa amarela baixa com faixa ciano. 1,6 × 1,0 m. ≤ 30 triângulos. */
export function agv(b: MeshBuilder, x: number, z: number, rot: number): void {
  if (b.lod >= 2) return;
  b.push().translate(x, 0, z).rotateY(rot);
  box(b, 0, 0.08, 0, 1.6, 0.32, 1.0, AGV_YELLOW);
  if (b.lod === 0) {
    box(b, 0, 0.4, 0, 1.2, 0.08, 0.8, 0x3a3f44, { front: false, back: false, left: false, right: false });
    box(b, 0.81, 0.18, 0, 0.02, 0.1, 0.7, CYAN, { group: 'neon', top: false, back: false, front: false, left: false });
  }
  b.pop();
}

/** Braço robótico articulado (base, braço, antebraço). ≤ 40 triângulos. */
export function robotArm(b: MeshBuilder, x: number, y: number, z: number, rot: number, s = 1): void {
  if (b.lod >= 2) return;
  b.push().translate(x, y, z).rotateY(rot);
  cylinder(b, 0, 0, 0, 0.35 * s, 0.5 * s, 6, 0x3a3f44);
  beam(b, [0, 0.5 * s, 0], [0.5 * s, 1.6 * s, 0], 0.26 * s, ROBOT_ORANGE);
  beam(b, [0.5 * s, 1.6 * s, 0], [1.4 * s, 1.1 * s, 0], 0.2 * s, ROBOT_ORANGE);
  if (b.lod === 0) box(b, 1.4 * s, 0.75 * s, 0, 0.25 * s, 0.35 * s, 0.25 * s, 0x3a3f44);
  b.pop();
}

/**
 * Célula robótica sob cobertura: pilares, laje leve com faixa ciano, bancada e dois braços.
 * Registra a pegada. Retorna a altura da cobertura.
 */
export function robotCell(ctx: Ctx, cx: number, cz: number, w: number, d: number): number {
  const { b, pal } = ctx;
  const h = 3.4;
  block(ctx, cx, cz, w, d);
  if (b.lod >= 2) {
    box(b, cx, h - 0.25, cz, w, 0.25, d, 0xd9dcdc);
    return h;
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(b, cx + sx * (w / 2 - 0.15), 0, cz + sz * (d / 2 - 0.15), 0.2, h - 0.25, 0.2, pal.steel, { top: false });
  box(b, cx, h - 0.25, cz, w, 0.25, d, 0xd9dcdc, { bottom: true });
  if (b.lod === 0) box(b, cx, h - 0.25, cz + d / 2, w, 0.25, 0.04, CYAN, { group: 'neon', top: false, back: false });
  box(b, cx, 0, cz, w * 0.6, 0.85, 0.8, 0x5d6266);
  robotArm(b, cx - w * 0.22, 0, cz - 0.9, 0.4);
  robotArm(b, cx + w * 0.22, 0, cz + 0.9, Math.PI + 0.4);
  return h;
}

/**
 * Pacote visual da Indústria 4.0 (só com a política): faixa ciano na fachada, painéis solares
 * na cobertura plana dada, AGVs e célula robótica no pátio. Sorteios no canal `i40`.
 * @param front fachada (centro x, z da face, largura, altura da faixa)
 * @param roof cobertura plana para os painéis (opcional)
 * @param area retângulo do pátio onde AGVs e a célula podem ir
 */
export function apply40(
  ctx: Ctx, front: { cx: number; z: number; w: number; y: number } | null,
  roof: { cx: number; cz: number; w: number; d: number; y: number } | null, area: Rect | null,
): void {
  if (!i40(ctx)) return;
  const { b, pal } = ctx;
  const r = ctx.rng.fork('i40');
  if (front) box(b, front.cx, front.y, front.z + 0.02, front.w, 0.45, 0.08, CYAN, { group: 'neon', back: false });
  if (roof && roof.w > 3 && roof.d > 2.5) solarArray(b, pal, roof.cx, roof.y, roof.cz, roof.w * 0.8, roof.d * 0.7);
  if (!area) return;
  if (!roof || roof.w <= 3 || roof.d <= 2.5) {
    const sw = Math.min(6, area.w - 0.6);
    const s = sw >= 3 ? freeSpot(ctx, r.fork('solar'), area, sw, 2.6, 0.3) : null;
    if (s) {
      ctx.occupied.pop();
      groundSolar(ctx, s.x, s.z, sw, 2.6);
    }
  }
  const cw = Math.min(6, area.w - 0.6), cd = 4;
  if (cw >= 4) {
    const s = freeSpot(ctx, r.fork('cell'), area, cw, cd, 0.4);
    if (s) robotCell(ctx, s.x, s.z, cw, cd);
  }
  for (let i = 0; i < 3; i++) {
    const rot = r.fork(`agv${i}`).chance(0.5) ? 0 : Math.PI / 2;
    const w = rot ? 1.0 : 1.6, d = rot ? 1.6 : 1.0;
    const s = freeSpot(ctx, r.fork(`agvp${i}`), area, w, d, 0.4);
    if (s) agv(b, s.x, s.z, rot);
  }
}

/** Painéis solares no chão (fileiras inclinadas sobre pés). */
export function groundSolar(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  block(ctx, cx, cz, w, d);
  solarArray(ctx.b, ctx.pal, cx, 0.4, cz, w, d);
  if (ctx.b.lod === 0) for (const sx of [-1, 1]) box(ctx.b, cx + sx * (w / 2 - 0.2), 0, cz, 0.12, 0.5, d * 0.6, ctx.pal.steel);
}

/* ------------------------------------------------------------ pátio: luzes e vida */

/** Altura dos holofotes de pátio (presente em todos os LODs como mastro: a altura não muda). */
export const FLOOD_H = 10;

/** Altura mínima do mastro de holofote quando limitada por `maxH` (tanques baixos de 4–5 m). */
export const FLOOD_MIN_H = 5;

/**
 * Holofotes nos cantos livres do pátio, voltados para o centro. No LOD2 fica só o mastro
 * (8 triângulos) para a altura do edifício não depender do LOD. Retorna quantos colocou.
 * @param maxH altura do que há de mais alto no lote (galpão, tanque): o mastro fica com
 *   `clamp(maxH + 1, FLOOD_MIN_H, FLOOD_H)`, para o holofote não definir a altura do lote.
 *   Sem ele, o mastro tem `FLOOD_H`.
 */
export function yardLights(ctx: Ctx, area: Rect, n: number, maxH?: number): number {
  const { b } = ctx;
  const r = ctx.rng.fork('flood');
  const h = maxH !== undefined ? Math.min(FLOOD_H, Math.max(FLOOD_MIN_H, maxH + 1)) : FLOOD_H;
  let placed = 0;
  const corners: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (let i = 0; i < corners.length && placed < n; i++) {
    const [sx, sz] = corners[i];
    const x = area.cx + sx * (area.w / 2 - 1.3), z = area.cz + sz * (area.d / 2 - 1.3);
    const me: Rect = { cx: x, cz: z, w: 2.4, d: 2.4 };
    if (area.w < 2.6 || area.d < 2.6 || !inLot(ctx, x, z, 2.4, 2.4, 0.3) || ctx.occupied.some((o) => hit(me, o, 0.2))) continue;
    ctx.occupied.push(me);
    const rot = Math.atan2(area.cx - x, area.cz - z);
    if (b.lod >= 2) cylinder(b, x, 0, z, 0.2, h, 4, 0x5d6266, { top: false });
    else floodlight(b, r.fork(i), x, z, { h, rotY: rot });
    placed++;
  }
  return placed;
}

/**
 * Trabalhador com capacete (cor do capacete sorteada por lote) e colete. 46 triângulos, só LOD0.
 */
export function worker(ctx: Ctx, r: Rng, x: number, z: number, rot: number): void {
  const helmet = ctx.rng.fork('helmet').pick(HELMETS);
  const vest = r.pick(VESTS);
  person(ctx.b, r, x, z, { color: vest, rotY: rot, pose: r.chance(0.3) ? 'walk' : 'stand' });
  if (ctx.b.lod === 0) box(ctx.b, x, 1.66, z, 0.36, 0.13, 0.36, helmet);
}

/** Espalha `n` trabalhadores em lugares livres do pátio. */
export function workers(ctx: Ctx, area: Rect, n: number): void {
  const r = ctx.rng.fork('workers');
  for (let i = 0; i < n; i++) {
    const ri = r.fork(i);
    const s = freeSpot(ctx, ri, area, 0.6, 0.6, 0.2, 6);
    if (s) worker(ctx, ri, s.x, s.z, ri.range(0, 6.28));
  }
}

/**
 * Vida de pátio industrial: holofotes, trabalhadores e `sprinkle` industrial. Chame depois dos
 * volumes, sem transformação ativa. `maxH` limita o mastro dos holofotes (ver `yardLights`). O `sprinkle` (que pode sortear holofotes de 10 m) só roda
 * quando há um holofote fixo, para a altura não variar entre LODs.
 */
export function yardLife(ctx: Ctx, area: Rect | null, o: { lights?: number; workers?: number; amount?: number; maxH?: number } = {}): void {
  if (!area || area.w < 1.5 || area.d < 1.5) return;
  const lit = yardLights(ctx, area, o.lights ?? 2, o.maxH);
  workers(ctx, area, o.workers ?? 2);
  const amount = o.amount ?? 0.4;
  if (lit <= 0 || !(amount > 0)) return;
  // com o mastro limitado, o `sprinkle` (que pode sortear holofotes de 10 m) voltaria a definir
  // a altura, e só no LOD0/1: no lugar dele, adereços baixos do mesmo conjunto
  if (o.maxH === undefined) sprinkle(ctx, area, 'industrial', amount);
  else yardProps(ctx, area, amount);
}

/** Adereços baixos de pátio (empilhadeira, contêiner, lixeira), ≈ 1 a cada 25 m² × `amount`, até 4. */
function yardProps(ctx: Ctx, area: Rect, amount: number): void {
  const r = ctx.rng.fork('yardprops');
  const n = Math.min(4, Math.round((amount * area.w * area.d) / 25));
  for (let i = 0; i < n; i++) {
    const ri = r.fork(i);
    const kind = ri.weighted([['container', 4], ['forklift', 2], ['trashBin', 1]] as const);
    const rot = ri.chance(0.5) ? 0 : Math.PI / 2;
    const f = kind === 'container' ? { w: 6.06, d: 2.44 } : lifeFootprint(kind);
    const [w, d] = rot ? [f.d, f.w] : [f.w, f.d];
    const s = freeSpot(ctx, ri, area, w, d, 0.3, 6);
    if (!s) continue;
    if (kind === 'container') container(ctx.b, ri, s.x, s.z, { length: 6, rotY: rot });
    else if (kind === 'forklift') forklift(ctx.b, ri, s.x, s.z, { rotY: rot });
    else trashBin(ctx.b, ri, s.x, s.z, { rotY: rot });
  }
}

/** Retângulo a partir de limites. */
export function rectOf(x0: number, x1: number, z0: number, z1: number): Rect | null {
  return x1 - x0 > 0.5 && z1 - z0 > 0.5 ? { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 } : null;
}

/** Caminhão de ré na doca que, se couber, registra a pegada. */
export function truckAt(ctx: Ctx, r: Rng, x: number, dockZ: number, maxZ: number, trailer?: number): boolean {
  const ok = dockTruck(ctx.b, r, x, dockZ, maxZ, trailer);
  if (ok) block(ctx, x, dockZ + 6, 2.6, 11.8);
  return ok;
}

/** Portão de enrolar (porta de oficina/doca) na face +Z em `z`, com frisos no LOD0. */
export function rollDoor(b: MeshBuilder, x: number, z: number, w: number, h: number, color = 0x5a6066): void {
  if (b.lod >= 2) return;
  b.quad([x - w / 2, 0, z], [x + w / 2, 0, z], [x + w / 2, h, z], [x - w / 2, h, z], color);
  if (b.lod === 0) for (let i = 1; i <= 2; i++) b.quad([x - w / 2, (h * i) / 3 - 0.06, z + 0.01], [x + w / 2, (h * i) / 3 - 0.06, z + 0.01], [x + w / 2, (h * i) / 3, z + 0.01], [x - w / 2, (h * i) / 3, z + 0.01], shade(color, 0.15));
}
