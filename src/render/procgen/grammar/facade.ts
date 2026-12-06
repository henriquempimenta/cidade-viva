import { Color } from 'three';
import type { MatGroup, V3 } from '../geom/MeshBuilder';
import { box } from '../geom/primitives';
import { LIT_EARLY_MAX, LIT_EARLY_MIN } from '../materials';
import type { Rng } from '../rng';
import type { WindowKind } from '../styles';
import { shade } from '../styles';
import type { Zone } from '../types';
import { addArea, noteFloors, type Ctx } from './context';

export type Face = 'front' | 'right' | 'back' | 'left';
export const FACES: Face[] = ['front', 'right', 'back', 'left'];

export type GroundFloor = 'none' | 'door' | 'shop' | 'lobby' | 'garage' | 'dock';

export interface VolumeOpts {
  cx: number;
  cz: number;
  w: number;
  d: number;
  y0?: number;
  floors: number;
  fh?: number;
  wall?: number;
  trim?: number;
  glass?: number;
  accent?: number;
  windows?: WindowKind | 'none' | 'high';
  winW?: number;
  winH?: number;
  bay?: number;
  /** Faces sem janelas (divisas, fundos colados). */
  blind?: Partial<Record<Face, boolean>>;
  ground?: GroundFloor;
  /** Faces que recebem o tratamento do térreo (padrão: só a frente). */
  groundFaces?: Face[];
  balconies?: 'none' | 'single' | 'continuous';
  bands?: boolean;
  cornice?: boolean;
  pilasters?: boolean;
  sills?: boolean;
  shutters?: boolean;
  /** Letreiro sobre a loja do térreo (cor neon). */
  sign?: number | null;
  awning?: number | null;
  /** Não conta área construída (anexos técnicos). */
  noArea?: boolean;
  /** Fração de janelas acesas (padrão: ctx.litChance). */
  lit?: number;
  rng?: Rng;
}

interface FaceFrame {
  span: number;
  half: number;
}

const FACE_ANGLE: Record<Face, number> = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 };

function frameOf(face: Face, w: number, d: number): FaceFrame {
  return face === 'front' || face === 'back' ? { span: w, half: d / 2 } : { span: d, half: w / 2 };
}

/**
 * Espaço livre entre cada face de um retângulo (cx, cz, w, d) e a divisa do lote.
 * Cornijas, beirais, varandas, marquises e docas usam isso para nunca passar do lote.
 */
export function faceRoom(ctx: Ctx, cx: number, cz: number, w: number, d: number): Record<Face, number> {
  const b = ctx.b;
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  return {
    front: Math.min(b.room(x0, z1, 0, 1), b.room(x1, z1, 0, 1)),
    back: Math.min(b.room(x0, z0, 0, -1), b.room(x1, z0, 0, -1)),
    right: Math.min(b.room(x1, z0, 1, 0), b.room(x1, z1, 1, 0)),
    left: Math.min(b.room(x0, z0, -1, 0), b.room(x0, z1, -1, 0)),
  };
}

/** Caixa que envolve o volume com saliência por face (cornija, faixas de laje). */
function wrapBox(
  ctx: Ctx, o: VolumeOpts, y: number, h: number, ext: Record<Face, number>, color: number, sides: { left: boolean; right: boolean }, bottom = false,
): void {
  const x0 = o.cx - o.w / 2 - ext.left, x1 = o.cx + o.w / 2 + ext.right;
  const z0 = o.cz - o.d / 2 - ext.back, z1 = o.cz + o.d / 2 + ext.front;
  box(ctx.b, (x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, h, z1 - z0, color, { ...sides, bottom });
}

/** Quad no plano local z (voltado para +Z). */
function pane(ctx: Ctx, u: number, y: number, z: number, w: number, h: number, color: number, group: MatGroup): void {
  const a: V3 = [u - w / 2, y, z], b: V3 = [u + w / 2, y, z], c: V3 = [u + w / 2, y + h, z], d: V3 = [u - w / 2, y + h, z];
  ctx.b.quad(a, b, c, d, color, group);
}

/* ------------------------------------------------------------------ noite */

/**
 * Cor da luz das janelas por zona (hex sRGB): âmbar no residencial, branco-frio nos escritórios,
 * sódio-laranja na indústria e misto no comércio. Sorteada por janela no canal `night`.
 */
const ZONE_GLOW: Record<Zone, readonly number[]> = {
  residential: [0xffb04f, 0xffb04f, 0xffc77a, 0xff9f45],
  office: [0xc4d4f0, 0xd6e0f2, 0xb2c6ea],
  industrial: [0xff8a24, 0xff9a3a],
  commercial: [0xffb04f, 0xf2e6c8, 0xc4d4f0, 0xff8a24],
};
/** Luminária de entrada/varanda: cor de dia (carcaça) e cor da luz. */
const LAMP_BODY = 0xece4cf;
const LAMP_GLOW = 0xffd7a0;

/** Canal de RNG próprio da noite: não desloca o fluxo de geometria do volume. */
interface Night {
  r: Rng;
  tints: readonly number[];
}

function nightOf(ctx: Ctx, rng: Rng): Night {
  return { r: rng.fork('night'), tints: ZONE_GLOW[ctx.p.zone] ?? ZONE_GLOW.residential };
}

/**
 * Emite uma janela: `isLit` (sorteado pelo fluxo do volume, como antes) escolhe o grupo e a
 * faixa do limiar `aLit`; o limiar e a cor da luz vêm do canal `night`. O estado do builder
 * é restaurado depois, para que vidros que não são janelas (guarda-corpos) nunca acendam.
 */
function windowPane(ctx: Ctx, nt: Night, isLit: boolean, emit: (g: MatGroup) => void, gain = 1): void {
  const b = ctx.b;
  const g: MatGroup = isLit ? 'lit' : 'glass';
  const u = nt.r.next();
  const tint = nt.r.pick(nt.tints);
  const prev = [b.litThreshold, b.litColor, b.litGain] as const;
  b.litThreshold = isLit ? LIT_EARLY_MIN + (LIT_EARLY_MAX - LIT_EARLY_MIN) * u : LIT_EARLY_MAX + (1 - LIT_EARLY_MAX) * u * 0.999;
  b.litColor = tint;
  b.litGain = prev[2] * gain; // compõe com o ganho do chamador
  emit(g);
  [b.litThreshold, b.litColor, b.litGain] = prev;
}

/** Luminária pequena ao lado de uma porta (plano local z): só brilha à noite (`aLit` = 0). */
function doorLamp(ctx: Ctx, u: number, y: number, z: number): void {
  const b = ctx.b;
  const prev = [b.litThreshold, b.litColor, b.litGain] as const;
  b.litThreshold = 0;
  b.litColor = LAMP_GLOW;
  b.litGain = 1;
  pane(ctx, u, y, z, 0.2, 0.28, LAMP_BODY, 'lit');
  [b.litThreshold, b.litColor, b.litGain] = prev;
}

const tmpA = new Color(), tmpB = new Color();
/** Mistura duas cores hex em espaço linear (média perceptível a distância). */
function mixHex(a: number, c: number, t: number): number {
  return tmpA.setHex(a).lerp(tmpB.setHex(c), Math.min(1, Math.max(0, t))).getHex();
}

/** Registra em `ctx.occupied` a projeção no chão (AABB no espaço do lote) de um volume local. */
export function occupy(ctx: Ctx, cx: number, cz: number, w: number, d: number): void {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, , z] = ctx.b.toLot(cx + sx * w / 2, 0, cz + sz * d / 2);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
  }
  ctx.occupied.push({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
}

/**
 * Constrói um volume (prisma retangular) com fachadas em módulos: andares × vãos.
 * Retorna a cota do topo.
 */
export function buildVolume(ctx: Ctx, o: VolumeOpts): number {
  const { b, style, pal } = ctx;
  const rng = o.rng ?? ctx.rng.fork(`vol${o.cx.toFixed(2)}:${o.cz.toFixed(2)}:${(o.y0 ?? 0).toFixed(2)}`);
  const fh = o.fh ?? style.floorHeight;
  const y0 = o.y0 ?? 0;
  const floors = Math.max(1, Math.round(o.floors));
  const H = floors * fh;
  const wall = o.wall ?? pal.wall;
  const trim = o.trim ?? pal.trim;
  const glass = o.glass ?? pal.glass;
  const kind = o.windows ?? style.lowWindows;
  const blind = o.blind ?? {};
  const lit = o.lit ?? ctx.litChance;
  const nt = nightOf(ctx, rng);

  if (b.lod >= 2 && kind !== 'none') {
    lod2Volume(ctx, nt, o, kind, y0, floors, fh, wall, glass, lit);
    occupy(ctx, o.cx, o.cz, o.w, o.d);
    if (!o.noArea) addArea(ctx, o.w, o.d, floors);
    noteFloors(ctx, floors + Math.round(y0 / fh));
    return y0 + H;
  }
  box(b, o.cx, y0, o.cz, o.w, H, o.d, wall, { top: true });
  occupy(ctx, o.cx, o.cz, o.w, o.d);
  if (!o.noArea) addArea(ctx, o.w, o.d, floors);
  noteFloors(ctx, floors + Math.round(y0 / fh));

  // faixas de laje e cornija (envolvem o volume; não passam da divisa nem das faces cegas)
  const sides = { left: !blind.left, right: !blind.right };
  const room = faceRoom(ctx, o.cx, o.cz, o.w, o.d);
  const ext = (want: number): Record<Face, number> => {
    const e = {} as Record<Face, number>;
    for (const f of FACES) e[f] = blind[f] ? 0 : Math.max(0, Math.min(want, room[f]));
    return e;
  };
  if ((o.bands ?? style.bands) && b.lod === 0 && floors > 1) {
    const e = ext(0.06);
    for (let i = 1; i < floors; i++) wrapBox(ctx, o, y0 + i * fh - 0.1, 0.2, e, shade(wall, -0.06), sides);
  }
  if ((o.cornice ?? style.cornice) && b.lod < 2) {
    wrapBox(ctx, o, y0 + H - 0.45, 0.45, ext(0.2), trim, sides, true);
  }
  if (b.lod >= 2 || kind === 'none') return y0 + H;

  for (const face of FACES) {
    if (blind[face]) continue;
    const { span, half } = frameOf(face, o.w, o.d);
    if (span < 1.2) continue;
    b.push().translate(o.cx, y0, o.cz).rotateY(FACE_ANGLE[face]);
    const z = half + 0.03;
    const bay = o.bay ?? style.bay;
    const n = Math.max(1, Math.round((span - 0.6) / bay));
    const pitch = (span - 0.4) / n;
    const groundHere = (o.groundFaces ?? ['front']).includes(face) ? o.ground ?? 'none' : 'none';

    for (let f = 0; f < floors; f++) {
      const fy = f * fh;
      if (f === 0 && groundHere !== 'none') {
        groundFloor(ctx, rng, nt, groundHere, span, z, fh, pitch, n, o, glass, lit, room[face] - 0.03);
        continue;
      }
      if (kind === 'high') {
        if (f === floors - 1 || floors === 1) {
          const hh = Math.min(1.2, fh * 0.3);
          windowPane(ctx, nt, rng.chance(lit), (g) => pane(ctx, 0, fy + fh - hh - 0.5, z, span * 0.86, hh, glass, g));
        }
        continue;
      }
      if (b.lod === 1) {
        // LOD1: a faixa do andar em 2+ segmentos, cada um com seu limiar, para o andar não
        // acender inteiro de uma vez. O 1º usa o sorteio da geometria (como antes); os demais, o
        // canal da noite (não desloca a geometria).
        // Proporções de vidro iguais às do LOD0 (`glazing`), para o LOD1 não escurecer nem
        // clarear a fachada.
        const gz = glazing(ctx, o, kind, span, fh);
        const segs = Math.max(2, Math.round(span / 6));
        const sw = (span * Math.min(0.94, gz.rh)) / segs, gap = Math.min(0.12, sw * 0.1);
        const wh = fh * Math.min(0.85, gz.rv), wy = fy + Math.min(fh * 0.28, (fh - wh) / 2);
        for (let s = 0; s < segs; s++) {
          const u = -(sw * segs) / 2 + (s + 0.5) * sw;
          windowPane(ctx, nt, s === 0 ? rng.chance(lit) : nt.r.chance(lit), (g) => pane(ctx, u, wy, z, sw - gap, wh, glass, g));
        }
        continue;
      }
      windowsRow(ctx, rng, nt, kind, span, z, fy, fh, pitch, n, o, glass, lit, face, room[face]);
    }

    // pilastras verticais (art déco, industrial retrô) — só na frente e nos fundos
    if ((o.pilasters ?? style.pilasters) && b.lod === 0 && (face === 'front' || face === 'back') && room[face] >= 0.15) {
      for (let i = 0; i <= n; i++) {
        const u = -span / 2 + 0.2 + i * pitch;
        box(b, u, 0, half, 0.35, H - 0.2, 0.3, trim, { back: false });
      }
    }
    // escada de incêndio/coluna técnica nas laterais de prédios médios
    b.pop();
  }

  // varandas
  if ((o.balconies ?? 'none') !== 'none' && b.lod < 2 && floors > 1) {
    balconies(ctx, rng, o, floors, fh, y0, glass, room);
  }
  return y0 + H;
}

/** Máximo de faixas de janelas por face no LOD2 (cada faixa representa F/B andares). */
const LOD2_MAX_BANDS = 6;

/**
 * Proporção de vidro de uma face, como no LOD0: `rh` = fração horizontal (largura das janelas
 * sobre o vão) e `rv` = fração vertical (altura da janela sobre o andar).
 */
function glazing(ctx: Ctx, o: VolumeOpts, kind: WindowKind | 'high', span: number, fh: number): { rh: number; rv: number } {
  const { style } = ctx;
  const bay = o.bay ?? style.bay;
  const n = Math.max(1, Math.round((span - 0.6) / bay));
  const pitch = (span - 0.4) / n;
  const ww0 = o.winW ?? style.windowWidth, wh0 = o.winH ?? style.windowHeight;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  if (kind === 'high') return { rh: 0.86, rv: clamp(Math.min(1.2, fh * 0.3) / fh) };
  if (kind === 'curtain') return { rh: clamp(((pitch - 0.12) * n) / span), rv: clamp((fh - 0.5) / fh) };
  if (kind === 'ribbon') {
    const segs = Math.max(1, Math.round(n / 2));
    const sp = (span - 0.8) / segs;
    return { rh: clamp(((sp - 0.15) * segs) / span), rv: clamp(wh0) };
  }
  const narrow = kind === 'vertical';
  const ww = Math.max(0, Math.min(pitch - 0.3, pitch * (narrow ? Math.min(ww0, 0.42) : ww0)));
  const rv = narrow ? Math.max(wh0, 0.62) : wh0;
  // arco: triângulo de altura 0,35·ww sobre a janela
  const arch = kind === 'arched' ? (ww * 0.175) / fh : 0;
  return { rh: clamp((ww * n) / span), rv: clamp(rv + arch) };
}

/**
 * LOD2: caixa com a cor média da fachada (parede misturada ao vidro pela proporção de janelas)
 * e uma faixa escura de janelas por andar (até `LOD2_MAX_BANDS` por face). As faixas ficam no
 * grupo `glass` com limiar `aLit` próprio, então o LOD2 também acende à noite, com a luz
 * escalada pela fração de vidro da faixa. Nada aqui consome o fluxo de RNG do volume.
 */
function lod2Volume(
  ctx: Ctx, nt: Night, o: VolumeOpts, kind: WindowKind | 'high', y0: number, floors: number, fh: number, wall: number, glass: number, lit: number,
): void {
  const b = ctx.b;
  const blind = o.blind ?? {};
  const H = floors * fh;
  const high = kind === 'high';
  const bands = high ? 1 : Math.min(floors, LOD2_MAX_BANDS);
  const glazedFloors = high ? 1 : floors;
  // proporções médias das faces com janela
  let rh = 0, rv = 0, nf = 0;
  for (const face of FACES) {
    const { span } = frameOf(face, o.w, o.d);
    if (blind[face] || span < 1.2) continue;
    const g = glazing(ctx, o, kind, span, fh);
    rh += g.rh; rv += g.rv; nf++;
  }
  if (nf === 0) {
    box(b, o.cx, y0, o.cz, o.w, H, o.d, wall, { top: true });
    return;
  }
  rh /= nf; rv /= nf;
  // vidro total da face = rh·rv·(andares com janela)/F; as faixas cobrem B·rv/F da altura
  const cover = (bands * rv) / floors;
  const rest = (rh * rv * (glazedFloors - bands)) / floors;
  const bodyColor = cover < 1 ? mixHex(wall, glass, rest / (1 - cover)) : wall;
  box(b, o.cx, y0, o.cz, o.w, H, o.d, bodyColor, { top: true, topColor: wall });
  const bandColor = mixHex(wall, glass, rh);
  for (const face of FACES) {
    if (blind[face]) continue;
    const { span, half } = frameOf(face, o.w, o.d);
    if (span < 1.2) continue;
    b.push().translate(o.cx, y0, o.cz).rotateY(FACE_ANGLE[face]);
    for (let i = 0; i < bands; i++) {
      const f = high ? floors - 1 : Math.min(floors - 1, Math.floor(((i + 0.5) * floors) / bands));
      const y = f * fh + (high ? fh - Math.min(1.2, fh * 0.3) - 0.5 : fh * (1 - rv) * 0.55);
      windowPane(ctx, nt, nt.r.chance(lit), (g) => pane(ctx, 0, y, half + 0.03, span * 0.96, fh * rv, bandColor, g), 0.6 * rh);
    }
    b.pop();
  }
}

function windowsRow(
  ctx: Ctx, rng: Rng, nt: Night, kind: WindowKind | 'high' | 'none', span: number, z: number, fy: number, fh: number, pitch: number, n: number,
  o: VolumeOpts, glass: number, lit: number, face: Face, room: number,
): void {
  const { b, style } = ctx;
  const ww0 = o.winW ?? style.windowWidth;
  const wh0 = o.winH ?? style.windowHeight;
  const trim = o.trim ?? ctx.pal.trim;
  if (kind === 'curtain') {
    for (let i = 0; i < n; i++) {
      const u = -span / 2 + 0.2 + (i + 0.5) * pitch;
      windowPane(ctx, nt, rng.chance(lit), (g) => pane(ctx, u, fy + 0.25, z, pitch - 0.12, fh - 0.5, glass, g));
    }
    return;
  }
  if (kind === 'ribbon') {
    const segs = Math.max(1, Math.round(n / 2));
    const sp = (span - 0.8) / segs;
    for (let i = 0; i < segs; i++) {
      const u = -span / 2 + 0.4 + (i + 0.5) * sp;
      windowPane(ctx, nt, rng.chance(lit), (g) => pane(ctx, u, fy + fh * 0.3, z, sp - 0.15, fh * wh0, glass, g));
    }
    return;
  }
  const narrow = kind === 'vertical';
  const ww = Math.min(pitch - 0.3, pitch * (narrow ? Math.min(ww0, 0.42) : ww0));
  const wh = fh * (narrow ? Math.max(wh0, 0.62) : wh0);
  const ySill = fy + fh * (narrow ? 0.2 : 0.3);
  const doSills = (o.sills ?? style.sills) && fh < 5 && b.lod === 0 && room >= 0.15;
  const doShutters = (o.shutters ?? style.shutters) && b.lod === 0 && face !== 'back';
  for (let i = 0; i < n; i++) {
    const u = -span / 2 + 0.2 + (i + 0.5) * pitch;
    windowPane(ctx, nt, rng.chance(lit), (g) => {
      pane(ctx, u, ySill, z, ww, wh, glass, g);
      if (kind === 'arched' && b.lod === 0) {
        b.tri([u - ww / 2, ySill + wh, z], [u + ww / 2, ySill + wh, z], [u, ySill + wh + ww * 0.35, z], glass, g);
      }
    });
    if (doSills) box(b, u, ySill - 0.1, z - 0.03 + 0.06, ww + 0.25, 0.1, 0.18, trim, { back: false });
    if (doShutters) {
      const sc = o.accent ?? ctx.pal.accent;
      pane(ctx, u - ww / 2 - ww * 0.28, ySill, z + 0.01, ww * 0.45, wh, sc, 'base');
      pane(ctx, u + ww / 2 + ww * 0.28, ySill, z + 0.01, ww * 0.45, wh, sc, 'base');
    }
  }
}

function groundFloor(
  ctx: Ctx, rng: Rng, nt: Night, kind: GroundFloor, span: number, z: number, fh: number, pitch: number, n: number, o: VolumeOpts,
  glass: number, lit: number, room: number,
): void {
  // room: espaço livre à frente do plano z até a divisa do lote
  const { b, pal } = ctx;
  const doorW = Math.min(1.3, pitch * 0.6);
  if (kind === 'door' || kind === 'garage') {
    const doorBay = Math.floor(n / 2);
    for (let i = 0; i < n; i++) {
      const u = -span / 2 + 0.2 + (i + 0.5) * pitch;
      if (i === doorBay) {
        const dh = Math.min(2.3, fh * 0.8);
        pane(ctx, u, 0, z + 0.01, doorW, dh, pal.door, 'base');
        // luminária de entrada ao lado da porta (só se não encostar na janela vizinha)
        if (b.lod === 0 && pitch >= 1.6 && u + doorW / 2 + 0.38 <= span / 2) doorLamp(ctx, u + doorW / 2 + 0.26, dh - 0.45, z + 0.02);
        const cd = Math.min(0.8, room + 0.05);
        if (b.lod === 0 && cd >= 0.3) box(b, u, Math.min(2.5, fh * 0.85), z - 0.05 + cd / 2, doorW + 0.8, 0.12, cd, o.trim ?? pal.trim, { bottom: true });
      } else if (kind === 'garage' && i === (doorBay + 1) % n && n > 1) {
        pane(ctx, u, 0, z + 0.01, Math.min(2.8, pitch - 0.3), Math.min(2.3, fh * 0.8), shade(pal.concrete, 0.1), 'base');
      } else {
        const ww = pitch * (o.winW ?? ctx.style.windowWidth);
        windowPane(ctx, nt, rng.chance(lit), (g) => pane(ctx, u, fh * 0.3, z, Math.min(ww, pitch - 0.3), fh * (o.winH ?? ctx.style.windowHeight), glass, g));
      }
    }
    return;
  }
  if (kind === 'dock') {
    const docks = Math.max(1, Math.floor(span / 4.5));
    for (let i = 0; i < docks; i++) {
      const u = -span / 2 + (i + 0.5) * (span / docks);
      pane(ctx, u, 0.9, z + 0.01, 3.0, Math.min(3.6, fh * 0.6), shade(pal.metal, -0.05), 'base');
      const dd = Math.min(1.2, room);
      if (b.lod === 0 && dd >= 0.5) box(b, u, 0, z + dd / 2, 3.4, 0.9, dd, pal.concrete, { back: false });
    }
    return;
  }
  // loja / saguão: vidro contínuo + porta
  const gh = fh * (kind === 'lobby' ? 0.85 : 0.72);
  const segs = Math.max(1, n);
  const sp = (span - 0.5) / segs;
  for (let i = 0; i < segs; i++) {
    const u = -span / 2 + 0.25 + (i + 0.5) * sp;
    windowPane(ctx, nt, rng.chance(Math.max(lit, 0.6)), (g) => pane(ctx, u, 0.15, z, sp - 0.15, gh, glass, g));
  }
  const ew = Math.min(1.8, span * 0.3), eh = Math.min(2.4, gh);
  pane(ctx, 0, 0, z + 0.015, ew, eh, shade(glass, -0.15), 'base');
  // saguão: luminárias dos dois lados da entrada
  if (kind === 'lobby' && b.lod === 0 && ew / 2 + 0.4 <= span / 2) {
    doorLamp(ctx, -ew / 2 - 0.22, eh - 0.5, z + 0.025);
    doorLamp(ctx, ew / 2 + 0.22, eh - 0.5, z + 0.025);
  }
  if (kind === 'shop' && b.lod < 2) {
    const sign = o.sign === undefined ? pal.accent : o.sign;
    if (sign !== null) box(b, 0, gh + 0.25, z, span * 0.75, Math.min(0.8, fh - gh - 0.3), 0.18, sign, { group: 'neon', back: false });
    const awn = o.awning === undefined ? pal.accent2 : o.awning;
    const ad = Math.min(1.3, room);
    if (awn !== null && b.lod === 0 && ad >= 0.5) {
      b.quad([-span * 0.45, gh + 0.1, z + ad], [span * 0.45, gh + 0.1, z + ad], [span * 0.45, gh + 0.5, z], [-span * 0.45, gh + 0.5, z], awn, 'base');
      b.quad([span * 0.45, gh + 0.1, z + ad], [-span * 0.45, gh + 0.1, z + ad], [-span * 0.45, gh + 0.5, z], [span * 0.45, gh + 0.5, z], shade(awn, -0.15), 'base');
    }
  }
  const md = Math.min(2.4, room);
  if (kind === 'lobby' && b.lod === 0 && md >= 0.6) {
    box(b, 0, gh, z + md / 2, Math.min(6, span * 0.4), 0.25, md, o.trim ?? pal.trim, { bottom: true });
  }
}

function balconies(ctx: Ctx, rng: Rng, o: VolumeOpts, floors: number, fh: number, y0: number, glass: number, room: Record<Face, number>): void {
  const { b, pal } = ctx;
  const mode = o.balconies;
  const rail = rng.chance(0.5) ? glass : shade(o.trim ?? pal.trim, -0.1);
  const railGroup: MatGroup = rail === glass ? 'glass' : 'base';
  for (const face of ['front', 'back'] as Face[]) {
    if (o.blind?.[face]) continue;
    const { span, half } = frameOf(face, o.w, o.d);
    // varanda só onde cabe dentro do lote
    const depth = Math.min(1.1, room[face] - 0.05);
    if (depth < 0.6) continue;
    b.push().translate(o.cx, y0, o.cz).rotateY(FACE_ANGLE[face]);
    for (let f = 1; f < floors; f++) {
      const y = f * fh;
      if (mode === 'continuous' || b.lod === 1) {
        box(b, 0, y - 0.15, half + depth / 2, span * 0.94, 0.15, depth, pal.concrete, { bottom: true, back: false });
        b.quad([-span * 0.47, y, half + depth], [span * 0.47, y, half + depth], [span * 0.47, y + 1.0, half + depth], [-span * 0.47, y + 1.0, half + depth], rail, railGroup);
      } else {
        const bay = o.bay ?? ctx.style.bay;
        const n = Math.max(1, Math.round((span - 0.6) / bay));
        const pitch = (span - 0.4) / n;
        for (let i = 0; i < n; i++) {
          if ((i + f) % 2 === 1) continue;
          const u = -span / 2 + 0.2 + (i + 0.5) * pitch;
          const bw = pitch * 0.8;
          box(b, u, y - 0.15, half + depth / 2, bw, 0.15, depth, pal.concrete, { bottom: true, back: false });
          b.quad([u - bw / 2, y, half + depth], [u + bw / 2, y, half + depth], [u + bw / 2, y + 1.0, half + depth], [u - bw / 2, y + 1.0, half + depth], rail, railGroup);
        }
      }
    }
    b.pop();
  }
}
