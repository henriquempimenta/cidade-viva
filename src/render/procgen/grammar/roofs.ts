import type { MatGroup } from '../geom/MeshBuilder';
import {
  box, cylinder, frame, gableRoof, gambrelRoof, hanokRoof, hipRoof, mansardRoof, sawtoothRoof, shedRoof, vaultRoof,
  woodenWaterTank,
} from '../geom/primitives';
import { LIT_EARLY_MAX, LIT_EARLY_MIN } from '../materials';
import type { Rng } from '../rng';
import type { RoofKind } from '../styles';
import { shade } from '../styles';
import type { Zone } from '../types';
import type { Ctx } from './context';
import { faceRoom } from './facade';
import { acUnit, antenna, bush, solarArray, windTurbine } from './props';

export interface RoofOpts {
  cx: number;
  cz: number;
  w: number;
  d: number;
  y: number;
  kind: RoofKind;
  color?: number;
  wall?: number;
  trim?: number;
  /** Altura relativa do telhado (fração do menor vão). */
  pitch?: number;
  ridge?: 'x' | 'z';
  overhang?: number;
  parapet?: boolean;
  /** 0..1 — quantidade de equipamentos na cobertura plana. */
  clutter?: number;
  solar?: boolean;
  green?: boolean;
  /** Caixa d'água sobre pernas (prédios antigos). */
  waterTank?: boolean;
  chimney?: boolean;
}

/** Desenha o telhado sobre um volume retangular e retorna a cota mais alta. */
export function roof(ctx: Ctx, o: RoofOpts): number {
  const { b, pal, style } = ctx;
  const color = o.color ?? pal.roof;
  const wall = o.wall ?? pal.wall;
  const pitch = o.pitch ?? style.roofPitch;
  const short = Math.min(o.w, o.d);
  const solar = o.solar ?? ctx.eco;
  let kind = o.kind;
  // terraço verde: política autossuficiente ou estilo com `roofGarden` (canal próprio por posição)
  const green = o.green ?? (kind === 'flat' && (ctx.eco
    || (!!style.roofGarden && short > 4 && ctx.rng.fork(`garden${o.cx.toFixed(1)}:${o.cz.toFixed(1)}`).chance(style.roofGarden))));
  // beiral: nunca passa da divisa do lote (o mesmo valor nas quatro águas)
  const room = faceRoom(ctx, o.cx, o.cz, o.w, o.d);
  const eaveRoom = Math.max(0, Math.min(room.front, room.back, room.left, room.right));
  const eave = (want: number) => Math.min(want, eaveRoom);
  // LOD2 troca telhados detalhados por duas/quatro águas com a MESMA altura (silhueta estável)
  let lodH: number | undefined;
  if (b.lod >= 2 && (kind === 'sawtooth' || kind === 'gambrel' || kind === 'mansard')) {
    const span = (o.ridge ?? (o.w >= o.d ? 'x' : 'z')) === 'x' ? o.d : o.w;
    lodH = kind === 'mansard' ? Math.min(3.2, Math.max(1.8, short * 0.25))
      : kind === 'gambrel' ? Math.max(1.5, span * 0.45)
      : 0.15 + Math.min(2.6, (o.w / Math.max(2, Math.round(o.w / 6))) * 0.45);
    kind = kind === 'mansard' ? 'hip' : 'gable';
  }

  switch (kind) {
    case 'flat': {
      box(b, o.cx, o.y, o.cz, o.w, 0.25, o.d, shade(color, -0.05), { topColor: green ? pal.grass : shade(pal.concrete, -0.08) });
      let top = o.y + 0.25;
      if (o.parapet !== false && b.lod < 2 && short > 3) {
        frame(b, o.cx, top, o.cz, o.w, o.d, 0.6, 0.25, o.trim ?? shade(wall, -0.04), ctx.wallToWall ? { left: false, right: false } : {});
      }
      if (green && b.lod === 0 && !ctx.eco && o.green === undefined) {
        // terraço verde do estilo: canteiros rentes à laje (não mudam a altura do edifício,
        // que pode trocar de terraço a cada nível)
        const r = ctx.rng.fork(`garden-beds${o.cx.toFixed(1)}:${o.cz.toFixed(1)}`);
        const n = Math.min(4, Math.max(1, Math.floor((o.w * o.d) / 30)));
        for (let i = 0; i < n; i++) {
          const bw = r.range(1.2, Math.max(1.3, o.w * 0.35)), bd = r.range(1, Math.max(1.1, o.d * 0.3));
          const bx = o.cx + r.range(-1, 1) * Math.max(0, o.w / 2 - bw / 2 - 0.5);
          const bz = o.cz + r.range(-1, 1) * Math.max(0, o.d / 2 - bd / 2 - 0.5);
          b.quad([bx - bw / 2, top + 0.03, bz + bd / 2], [bx + bw / 2, top + 0.03, bz + bd / 2], [bx + bw / 2, top + 0.03, bz - bd / 2], [bx - bw / 2, top + 0.03, bz - bd / 2], pal.leafDark);
        }
      } else if (green && b.lod === 0) {
        const r = ctx.rng.fork(`green${o.y}`);
        const n = Math.min(10, Math.floor((o.w * o.d) / 18));
        for (let i = 0; i < n; i++) bush(b, pal, o.cx + r.range(-o.w / 2 + 1, o.w / 2 - 1), o.cz + r.range(-o.d / 2 + 1, o.d / 2 - 1), r.range(0.5, 0.9), top);
      }
      if (solar && short > 4) {
        const sw = o.w * 0.7, sd = o.d * (green ? 0.35 : 0.6);
        solarArray(b, pal, o.cx, top, o.cz - (green ? o.d * 0.2 : 0), sw, sd);
      }
      top = Math.max(top, roofClutter(ctx, o, top));
      return top + 0.6;
    }
    case 'gable': {
      const ridge = o.ridge ?? (o.w >= o.d ? 'x' : 'z');
      const span = ridge === 'x' ? o.d : o.w;
      const h = lodH ?? Math.max(0.8, span * pitch * 0.6);
      gableRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, { ridge, gableColor: wall, overhang: eave(o.overhang ?? (ctx.wallToWall ? 0 : 0.35)) });
      if (solar) slopedSolar(ctx, o, ridge, h);
      if (o.chimney) chimney(ctx, o.cx + o.w * 0.25, o.cz - o.d * 0.1, o.y, h);
      if (style.dormers && b.lod === 0 && ridge === 'x') slopeDormers(ctx, o, h, o.d / 2);
      return o.y + h;
    }
    case 'hip':
    case 'pyramid': {
      const h = lodH ?? Math.max(0.8, short * pitch * (kind === 'pyramid' ? 0.75 : 0.55));
      hipRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, { overhang: eave(o.overhang ?? 0.35), ridgeRatio: kind === 'pyramid' ? 0 : 1 });
      if (solar) slopedSolar(ctx, o, o.w >= o.d ? 'x' : 'z', h * 0.9);
      if (o.chimney) chimney(ctx, o.cx - o.w * 0.2, o.cz, o.y, h);
      // lucarnas só na água da frente de um telhado mais largo que fundo (tacaniças nas pontas)
      if (style.dormers && b.lod === 0 && kind === 'hip' && o.w > o.d) slopeDormers(ctx, o, h, o.d / 2, o.d / 2);
      return o.y + h;
    }
    case 'hanok': {
      // telhado coreano: águas côncavas, cantos levantados e cumeeira saliente; sem chaminé nem
      // painéis (o hanok usa aquecimento por piso). O LOD2 vira quatro águas com a mesma altura.
      const h = Math.max(1.2, short * Math.max(pitch, 0.5) * 0.6);
      return hanokRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, {
        ridge: o.ridge, overhang: eave(o.overhang ?? (ctx.wallToWall ? 0 : 0.9)),
        ridgeColor: shade(pal.white, -0.04), soffitColor: shade(pal.wood, -0.05),
      });
    }
    case 'shed': {
      const h = Math.max(0.6, short * Math.min(pitch, 0.35) * 0.6);
      shedRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, { dir: '-z', wallColor: wall, overhang: eave(0.25) });
      if (solar && b.lod < 2) {
        // painéis sobre a água única (inclinação para o fundo; face voltada para a frente-alto)
        const ang = Math.atan2(h, o.d);
        b.push().translate(o.cx, o.y + h / 2 + 0.12, o.cz).rotateX(-ang);
        box(b, 0, 0, 0, o.w * 0.7, 0.1, o.d * 0.6, pal.solar, { group: 'glass' });
        b.pop();
      }
      return o.y + h;
    }
    case 'mansard': {
      const h = Math.min(3.2, Math.max(1.8, short * 0.25));
      mansardRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, shade(color, -0.1));
      if (b.lod === 0) dormers(ctx, o, h);
      return o.y + h;
    }
    case 'gambrel': {
      const ridge = o.ridge ?? (o.w >= o.d ? 'x' : 'z');
      const span = ridge === 'x' ? o.d : o.w;
      const h = Math.max(1.5, span * 0.45);
      gambrelRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, { ridge, gableColor: wall, overhang: eave(0.25) });
      return o.y + h;
    }
    case 'vault': {
      const ridge = o.ridge ?? (o.w >= o.d ? 'x' : 'z');
      const span = ridge === 'x' ? o.d : o.w;
      const h = span * 0.3;
      vaultRoof(b, o.cx, o.y, o.cz, o.w, o.d, h, color, { ridge, seg: b.lod === 0 ? 8 : 4, capColor: wall });
      return o.y + h;
    }
    case 'sawtooth': {
      const n = Math.max(2, Math.round(o.w / 6));
      const h = Math.min(2.6, (o.w / n) * 0.45);
      box(b, o.cx, o.y, o.cz, o.w, 0.15, o.d, color);
      sawtoothRoof(b, o.cx, o.y + 0.15, o.cz, o.w, o.d, h, n, color, pal.glass);
      return o.y + h;
    }
  }
}

function slopedSolar(ctx: Ctx, o: RoofOpts, ridge: 'x' | 'z', h: number): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  if (ridge === 'x') {
    const run = o.d / 2;
    const ang = Math.atan2(h, run);
    b.push().translate(o.cx, o.y + h / 2 + 0.08, o.cz + run / 2).rotateX(ang);
    box(b, 0, 0, 0, o.w * 0.6, 0.08, Math.hypot(run, h) * 0.7, pal.solar, { group: 'glass' });
    b.pop();
  } else {
    const run = o.w / 2;
    const ang = Math.atan2(h, run);
    b.push().translate(o.cx + run / 2, o.y + h / 2 + 0.08, o.cz).rotateZ(-ang);
    box(b, 0, 0, 0, Math.hypot(run, h) * 0.7, 0.08, o.d * 0.6, pal.solar, { group: 'glass' });
    b.pop();
  }
}

function chimney(ctx: Ctx, x: number, z: number, y: number, h: number): void {
  const { b, pal } = ctx;
  if (b.lod >= 2) return;
  box(b, x, y, z, 0.7, h + 0.9, 0.7, pal.brick);
  if (b.lod === 0) box(b, x, y + h + 0.9, z, 0.85, 0.15, 0.85, shade(pal.brick, -0.1));
}

/** Luz das janelas de lucarna por zona (mesma lógica de cor da fachada, versão compacta). */
const DORMER_GLOW: Record<Zone, readonly number[]> = {
  residential: [0xffb04f, 0xffc77a, 0xff9f45],
  commercial: [0xffb04f, 0xf2e6c8],
  office: [0xc4d4f0, 0xd6e0f2],
  industrial: [0xff8a24],
};

/**
 * Vidro de uma lucarna com os estados de luz do pacote B: `lit` (sorteado no canal da
 * lucarna, como antes) escolhe o grupo e a faixa do limiar `aLit`; o limiar e a cor vêm do
 * subcanal `night`. O estado do builder é restaurado depois.
 */
function dormerGlass(ctx: Ctx, lit: Rng, night: Rng, emit: (g: MatGroup) => void): void {
  const b = ctx.b;
  const isLit = lit.chance(ctx.litChance);
  const u = night.next();
  const tint = night.pick(DORMER_GLOW[ctx.p.zone] ?? DORMER_GLOW.residential);
  const prev = [b.litThreshold, b.litColor, b.litGain] as const;
  b.litThreshold = isLit ? LIT_EARLY_MIN + (LIT_EARLY_MAX - LIT_EARLY_MIN) * u : LIT_EARLY_MAX + (1 - LIT_EARLY_MAX) * u * 0.999;
  b.litColor = tint;
  b.litGain = 1;
  emit(isLit ? 'lit' : 'glass');
  [b.litThreshold, b.litColor, b.litGain] = prev;
}

function dormers(ctx: Ctx, o: RoofOpts, h: number): void {
  const { b, pal } = ctx;
  const n = Math.max(1, Math.floor(o.w / 4));
  const inset = Math.min(o.w, o.d) * 0.18;
  // canal próprio: os dormers só existem no LOD0 e não podem consumir o fluxo do edifício
  const lit = ctx.rng.fork(`dormers${o.cx.toFixed(1)}:${o.cz.toFixed(1)}`);
  const night = lit.fork('night');
  for (let i = 0; i < n; i++) {
    const x = o.cx - o.w / 2 + (i + 0.5) * (o.w / n);
    const z = o.cz + o.d / 2 - inset * 0.6;
    box(b, x, o.y + h * 0.2, z, 1.1, h * 0.55, 0.9, o.wall ?? pal.wall);
    dormerGlass(ctx, lit, night, (g) => b.quad([x - 0.35, o.y + h * 0.28, z + 0.46], [x + 0.35, o.y + h * 0.28, z + 0.46], [x + 0.35, o.y + h * 0.68, z + 0.46], [x - 0.35, o.y + h * 0.68, z + 0.46], pal.glass, g));
    gableRoof(b, x, o.y + h * 0.75, z, 1.1, 0.9, 0.45, o.color ?? pal.roof, { ridge: 'z', overhang: 0.08 });
  }
}

/**
 * Lucarnas na água da frente (+Z) de um telhado inclinado de altura `h`, cuja água cobre
 * `run` m na horizontal do beiral (z = cz + d/2) à cumeeira. `xSpan` limita a faixa em X
 * (no quatro-águas, as tacaniças comem `d/2` de cada ponta). Só no LOD0; canal próprio.
 */
function slopeDormers(ctx: Ctx, o: RoofOpts, h: number, run: number, xInset = 0): void {
  const { b, pal } = ctx;
  const dh = 1.25; // altura da lucarna
  if (h < dh + 0.9 || run < 2.5) return;
  const span = o.w - 2 * xInset - 1;
  const n = Math.min(4, Math.floor(span / 3.2));
  if (n < 1) return;
  const lit = ctx.rng.fork(`sdormers${o.cx.toFixed(1)}:${o.cz.toFixed(1)}`);
  const night = lit.fork('night');
  const slope = h / run;
  const u0 = run * 0.28; // distância do beiral até a face da lucarna
  const yb = o.y + u0 * slope; // a face nasce sobre a água
  const u1 = (yb + dh - o.y) / slope; // onde o topo da lucarna encontra a água
  const zf = o.cz + o.d / 2 - u0, dep = u1 - u0 + 0.1;
  const wall = o.wall ?? pal.wall, roofC = o.color ?? pal.roof;
  for (let i = 0; i < n; i++) {
    const x = o.cx - span / 2 + (i + 0.5) * (span / n);
    box(b, x, yb - 0.1, zf - dep / 2, 1.2, dh + 0.1, dep, wall, { back: false });
    dormerGlass(ctx, lit, night, (g) => b.quad([x - 0.36, yb + 0.12, zf + 0.02], [x + 0.36, yb + 0.12, zf + 0.02], [x + 0.36, yb + dh - 0.2, zf + 0.02], [x - 0.36, yb + dh - 0.2, zf + 0.02], pal.glass, g));
    gableRoof(b, x, yb + dh, zf - dep / 2, 1.2, dep, 0.5, roofC, { ridge: 'z', overhang: 0.1, gableColor: wall });
  }
}

/** Equipamentos de cobertura plana. Retorna a cota mais alta usada. */
function roofClutter(ctx: Ctx, o: RoofOpts, y: number): number {
  const { b, pal } = ctx;
  // No LOD2 ficam só os volumes que marcam a silhueta (casa de máquinas, caixa d'água e
  // antena, em versões mínimas): a altura do edifício não "pula" com a distância.
  const lod2 = b.lod >= 2;
  const amount = o.clutter ?? 0.5;
  const area = o.w * o.d;
  // Canal por posição em planta (não pela cota): o mesmo telhado mantém os mesmos
  // equipamentos quando o edifício ganha andares. Cada item tem o próprio sub-canal.
  const r = ctx.rng.fork(`clutter${o.cx.toFixed(1)}:${o.cz.toFixed(1)}`);
  let top = y;
  // casa de máquinas / escada
  if (area > 60 && (amount >= 0.6 || o.waterTank)) {
    const rm = r.fork('room');
    const mw = Math.min(5, o.w * 0.3), md = Math.min(4, o.d * 0.3);
    const mx = o.cx + rm.range(-1, 1) * (o.w / 2 - mw / 2 - 0.8);
    const mz = o.cz + rm.range(-1, 1) * (o.d / 2 - md / 2 - 0.8);
    box(b, mx, y, mz, mw, 2.6, md, shade(o.wall ?? pal.wall, -0.05));
    if (lod2) box(b, mx, y + 2.6, mz, mw, 0.2, md, shade(pal.concrete, -0.1), { bottom: false });
    else box(b, mx, y + 2.6, mz, mw + 0.2, 0.2, md + 0.2, shade(pal.concrete, -0.1));
    top = y + 2.8;
    if (o.waterTank) top = woodenWaterTank(b, mx, y + 2.8, mz, 0.9, { wood: pal.wood, steel: pal.steel });
  } else if (o.waterTank) {
    // cobertura pequena (≤ 60 m²): a caixa d'água fica direto na laje, sem casa de máquinas
    // (antes era ignorada). Canal próprio, sem deslocar os demais itens.
    const short = Math.min(o.w, o.d);
    if (short >= 2.6) {
      const rt = r.fork('tank-small');
      const s = Math.min(0.85, (short - 0.6) / 2.6);
      const rad = 1.1 * s + 0.35;
      const mx = o.cx + rt.range(-1, 1) * Math.max(0, o.w / 2 - rad);
      const mz = o.cz - Math.max(0, o.d / 2 - rad) * 0.5;
      top = woodenWaterTank(b, mx, y, mz, s, { wood: pal.wood, steel: pal.steel });
    }
  }
  if (ctx.eco && area > 150 && !ctx.wallToWall) windTurbine(b, o.cx + o.w * 0.3, y, o.cz + o.d * 0.25, 5, r.fork('turbine').range(0, 6));
  if (lod2) {
    const rn = r.fork('antenna');
    if (amount > 0.6 && rn.chance(0.5) && area > 40) antenna(b, pal.steel, o.cx + o.w * 0.35, y, o.cz - o.d * 0.3, rn.range(3, 7));
    return top;
  }
  const units = Math.floor((area / 45) * amount);
  const ra = r.fork('ac');
  for (let i = 0; i < Math.min(units, 8); i++) {
    const x = o.cx + ra.range(-o.w / 2 + 1.2, o.w / 2 - 1.2);
    const z = o.cz + ra.range(-o.d / 2 + 1.2, o.d / 2 - 1.2);
    acUnit(b, pal, x, y, z, ra.range(0.8, 1.3));
  }
  const rn = r.fork('antenna');
  if (amount > 0.6 && rn.chance(0.5) && area > 40) {
    antenna(b, pal.steel, o.cx + o.w * 0.35, y, o.cz - o.d * 0.3, rn.range(3, 7));
  }
  if (ctx.L >= 3 && area > 80 && r.fork('tank').chance(0.25)) {
    cylinder(b, o.cx - o.w * 0.3, y, o.cz + o.d * 0.25, 0.9, 0.6, 8, pal.metal);
  }
  return top;
}
