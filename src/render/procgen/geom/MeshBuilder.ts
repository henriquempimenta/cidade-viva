import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Uint8BufferAttribute } from 'three';
import type { Anchor } from '../types';

export type V3 = [number, number, number];

/** Grupos de material: cada um vira um grupo da geometria (e um BatchedMesh no chunk). */
export type MatGroup = 'base' | 'glass' | 'lit' | 'neon';
export const MAT_GROUPS: readonly MatGroup[] = ['base', 'glass', 'lit', 'neon'];
/** Grupos que carregam o atributo `aLit` (limiar de acendimento por vértice). */
export const LIT_GROUPS: readonly MatGroup[] = ['glass', 'lit'];

export interface GroupArrays {
  position: Float32Array;
  color: Float32Array;
  /**
   * Trechos de efeito (fumaça) dentro de `position`, como pares [início, fim) em índices de float.
   * Ausente quando o grupo não tem efeitos. Serve para medir, esconder ou animar a fumaça à parte.
   */
  fx?: number[];
  /**
   * Atributo `aLit` (0..1), um valor por vértice, só nos grupos de `LIT_GROUPS` (`glass`/`lit`).
   * A janela acende quando a "noite" passa do limiar: 0 = acende logo ao anoitecer,
   * 1 = nunca acende. Lido pelos materiais `glass`/`lit` (uniform `uNight`, ver materials.ts).
   */
  lit?: Float32Array;
  /**
   * Cor da luz (RGB linear, 0..255, 3 bytes por vértice) que a janela emite quando acesa,
   * só nos grupos de `LIT_GROUPS`. Vira o atributo `aGlow` (Uint8 normalizado).
   */
  glow?: Uint8Array;
}

/** Cor padrão da luz das janelas (âmbar quente, a mesma do emissivo antigo do material `lit`). */
export const DEFAULT_GLOW = 0xffc46b;

/** Meias-dimensões do lote (origem no centro), usadas para conter efeitos como a fumaça. */
export interface LotBounds {
  hw: number;
  hd: number;
}

const linearCache = new Map<number, [number, number, number]>();
const tmpColor = new Color();

function linear(hex: number): [number, number, number] {
  let c = linearCache.get(hex);
  if (!c) {
    tmpColor.setHex(hex); // converte sRGB -> linear (ColorManagement)
    c = [tmpColor.r, tmpColor.g, tmpColor.b];
    linearCache.set(hex, c);
  }
  return c;
}

/**
 * Acumula triângulos (não indexados, para flat shading) com cor por vértice,
 * separados por grupo de material. Mantém uma pilha de transformações.
 */
export class MeshBuilder {
  readonly lod: number;
  private pos: Record<MatGroup, number[]> = { base: [], glass: [], lit: [], neon: [] };
  private col: Record<MatGroup, number[]> = { base: [], glass: [], lit: [], neon: [] };
  private m = new Matrix4();
  private stack: Matrix4[] = [];
  private tmp = new Matrix4();
  private fxDepth = 0;
  private fxStart: Record<MatGroup, number> = { base: 0, glass: 0, lit: 0, neon: 0 };
  private fxRanges: Record<MatGroup, number[]> = { base: [], glass: [], lit: [], neon: [] };
  private litv: Record<MatGroup, number[]> = { base: [], glass: [], lit: [], neon: [] };
  private glowv: Record<MatGroup, number[]> = { base: [], glass: [], lit: [], neon: [] };
  private anchorList: Anchor[] = [];
  /** Limites do lote (definidos por `lotGround`). Efeitos derivam só até um pouco além deles. */
  lot: LotBounds | null = null;
  /** Quando true, `person()` em `grammar/life.ts` consome o mesmo RNG mas não emite bonecos estáticos. */
  skipPeople = false;
  /**
   * Limiar de acendimento (0..1) gravado em `aLit` nos triângulos seguintes dos grupos
   * `glass`/`lit`. É estado, como a pilha de transformações: defina antes de emitir a janela.
   * `null` (padrão) mantém o comportamento atual: `lit` = 0 (sempre acesa à noite),
   * `glass` = 1 (nunca acende).
   */
  litThreshold: number | null = null;
  /**
   * Cor da luz (hex sRGB) gravada em `aGlow` nos triângulos seguintes dos grupos `glass`/`lit`.
   * Estado, como `litThreshold`. `null` = `DEFAULT_GLOW`. Um fator `litGain` (0..1) escala a cor
   * (ex.: faixas do LOD2, onde só parte da faixa é vidro).
   */
  litColor: number | null = null;
  litGain = 1;

  constructor(lod = 0) {
    this.lod = lod;
  }

  push(): this {
    this.stack.push(this.m.clone());
    return this;
  }

  pop(): this {
    const m = this.stack.pop();
    if (!m) throw new Error('MeshBuilder.pop sem push');
    this.m = m;
    return this;
  }

  translate(x: number, y: number, z: number): this {
    this.m.multiply(this.tmp.makeTranslation(x, y, z));
    return this;
  }

  rotateY(a: number): this {
    this.m.multiply(this.tmp.makeRotationY(a));
    return this;
  }

  rotateX(a: number): this {
    this.m.multiply(this.tmp.makeRotationX(a));
    return this;
  }

  rotateZ(a: number): this {
    this.m.multiply(this.tmp.makeRotationZ(a));
    return this;
  }

  /** Escala positiva apenas (escala negativa inverteria a orientação dos triângulos). */
  scale(x: number, y: number, z: number): this {
    this.m.multiply(this.tmp.makeScale(Math.abs(x), Math.abs(y), Math.abs(z)));
    return this;
  }

  multiply(m: Matrix4): this {
    this.m.multiply(m);
    return this;
  }

  /**
   * Espaço livre (m) a partir do ponto local (x, z), no plano do chão, andando na direção local (dx, dz)
   * até a divisa do lote. Infinito se o lote não foi registrado. Considera a transformação atual.
   */
  room(x: number, z: number, dx: number, dz: number): number {
    const lot = this.lot;
    if (!lot) return Infinity;
    const e = this.m.elements;
    const wx = e[0] * x + e[8] * z + e[12], wz = e[2] * x + e[10] * z + e[14];
    let vx = e[0] * dx + e[8] * dz, vz = e[2] * dx + e[10] * dz;
    const len = Math.hypot(vx, vz);
    if (len < 1e-9) return Infinity;
    vx /= len;
    vz /= len;
    let t = Infinity;
    if (vx > 1e-9) t = Math.min(t, (lot.hw - wx) / vx);
    else if (vx < -1e-9) t = Math.min(t, (-lot.hw - wx) / vx);
    if (vz > 1e-9) t = Math.min(t, (lot.hd - wz) / vz);
    else if (vz < -1e-9) t = Math.min(t, (-lot.hd - wz) / vz);
    return t;
  }

  /** Ponto local (x, y, z) transformado para o espaço do lote pela transformação corrente. */
  toLot(x: number, y: number, z: number): V3 {
    const e = this.m.elements;
    return [
      e[0] * x + e[4] * y + e[8] * z + e[12],
      e[1] * x + e[5] * y + e[9] * z + e[13],
      e[2] * x + e[6] * y + e[10] * z + e[14],
    ];
  }

  /**
   * Registra uma âncora de animação/efeito (fumaça, rotor, baliza...). A posição e o eixo
   * são dados no espaço local corrente; a transformação atual é aplicada (posição como ponto,
   * eixo como direção normalizada) e a âncora é acumulada para `BuildingMeta.anchors`.
   * O raio e a escala não são afetados (o builder só usa escala uniforme em adereços).
   */
  anchor(a: Anchor): this {
    const out: Anchor = { ...a, pos: this.toLot(a.pos[0], a.pos[1], a.pos[2]) };
    if (a.axis) {
      const e = this.m.elements, [x, y, z] = a.axis;
      const v: V3 = [e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z];
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      out.axis = [v[0] / len, v[1] / len, v[2] / len];
    }
    this.anchorList.push(out);
    return this;
  }

  /** Âncoras registradas até agora (no espaço do lote). */
  anchors(): Anchor[] {
    return this.anchorList.map((a) => ({ ...a }));
  }

  /** Início de geometria de efeito (fumaça). Feche com `endFx()`. */
  beginFx(): this {
    if (this.fxDepth++ === 0) for (const g of MAT_GROUPS) this.fxStart[g] = this.pos[g].length;
    return this;
  }

  endFx(): this {
    if (this.fxDepth === 0) throw new Error('MeshBuilder.endFx sem beginFx');
    if (--this.fxDepth === 0) {
      for (const g of MAT_GROUPS) {
        const a = this.fxStart[g], e = this.pos[g].length;
        if (e > a) this.fxRanges[g].push(a, e);
      }
    }
    return this;
  }

  /**
   * Triângulo. Se `inside` for dado, o triângulo é orientado para longe desse ponto
   * (útil para sólidos convexos). Caso contrário, usa a ordem a→b→c como anti-horária.
   */
  tri(a: V3, b: V3, c: V3, color: number, group: MatGroup = 'base', inside?: V3): void {
    if (inside) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const cx = (a[0] + b[0] + c[0]) / 3 - inside[0];
      const cy = (a[1] + b[1] + c[1]) / 3 - inside[1];
      const cz = (a[2] + b[2] + c[2]) / 3 - inside[2];
      if (nx * cx + ny * cy + nz * cz < 0) {
        const t = b;
        b = c;
        c = t;
      }
    }
    const e = this.m.elements;
    const p = this.pos[group];
    for (const v of [a, b, c]) {
      const x = v[0], y = v[1], z = v[2];
      p.push(
        e[0] * x + e[4] * y + e[8] * z + e[12],
        e[1] * x + e[5] * y + e[9] * z + e[13],
        e[2] * x + e[6] * y + e[10] * z + e[14],
      );
    }
    const [r, g, bb] = linear(color);
    this.col[group].push(r, g, bb, r, g, bb, r, g, bb);
    if (group === 'lit' || group === 'glass') {
      const t = this.litThreshold ?? (group === 'lit' ? 0 : 1);
      this.litv[group].push(t, t, t);
      const [lr, lg, lb] = linear(this.litColor ?? DEFAULT_GLOW);
      const k = 255 * Math.min(1, Math.max(0, this.litGain));
      const qr = Math.round(lr * k), qg = Math.round(lg * k), qb = Math.round(lb * k);
      this.glowv[group].push(qr, qg, qb, qr, qg, qb, qr, qg, qb);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: number, group: MatGroup = 'base', inside?: V3): void {
    this.tri(a, b, c, color, group, inside);
    this.tri(a, c, d, color, group, inside);
  }

  /** Polígono convexo planar (leque). */
  poly(points: V3[], color: number, group: MatGroup = 'base', inside?: V3): void {
    for (let i = 1; i < points.length - 1; i++) this.tri(points[0], points[i], points[i + 1], color, group, inside);
  }

  triangleCount(): number {
    let n = 0;
    for (const g of MAT_GROUPS) n += this.pos[g].length / 9;
    return n;
  }

  toArrays(): Record<MatGroup, GroupArrays> {
    const out = {} as Record<MatGroup, GroupArrays>;
    for (const g of MAT_GROUPS) {
      out[g] = { position: new Float32Array(this.pos[g]), color: new Float32Array(this.col[g]) };
      if (this.fxRanges[g].length) out[g].fx = [...this.fxRanges[g]];
      if (LIT_GROUPS.includes(g)) {
        out[g].lit = new Float32Array(this.litv[g]);
        out[g].glow = new Uint8Array(this.glowv[g]);
      }
    }
    return out;
  }
}

/** Cor float linear (0..1) → Uint8 normalizado (0..255). */
function toUint8(src: Float32Array, dst: Uint8Array, offset = 0): void {
  for (let i = 0; i < src.length; i++) dst[offset + i] = Math.round(Math.min(1, Math.max(0, src[i])) * 255);
}

/*
 * Atributos na GPU (por vértice):
 *   position  Float32 × 3 (12 B)
 *   color     Uint8 normalizado × 3 (3 B)
 *   aLit      Uint8 normalizado × 1 (1 B)   limiar de acendimento
 *   aGlow     Uint8 normalizado × 3 (3 B)   cor da luz
 * Sem `normal`: todos os materiais usam flatShading (normal por derivadas no fragment shader).
 * Antes: position + color + normal em Float32 = 36 B por vértice.
 */

/** Geometria única com um grupo por material (ordem de MAT_GROUPS). Sem normais (flat shading). */
export function arraysToGeometry(arrays: Record<MatGroup, GroupArrays>): BufferGeometry {
  let total = 0;
  for (const g of MAT_GROUPS) total += arrays[g].position.length;
  const position = new Float32Array(total);
  const color = new Uint8Array(total);
  const aLit = new Uint8Array(total / 3).fill(255);
  const aGlow = new Uint8Array(total);
  const geometry = new BufferGeometry();
  let offset = 0;
  MAT_GROUPS.forEach((g, i) => {
    const a = arrays[g];
    position.set(a.position, offset);
    toUint8(a.color, color, offset);
    if (a.lit) toUint8(a.lit, aLit, offset / 3);
    if (a.glow) aGlow.set(a.glow, offset);
    const count = a.position.length / 3;
    if (count > 0) geometry.addGroup(offset / 3, count, i);
    offset += a.position.length;
  });
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new Uint8BufferAttribute(color, 3, true));
  geometry.setAttribute('aLit', new Uint8BufferAttribute(aLit, 1, true));
  geometry.setAttribute('aGlow', new Uint8BufferAttribute(aGlow, 3, true));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Geometria de um único grupo (usada pelo BatchedMesh do chunk). `aLit`/`aGlow` só em glass/lit. */
export function groupToGeometry(a: GroupArrays): BufferGeometry {
  const geometry = new BufferGeometry();
  const n = a.position.length;
  const color = new Uint8Array(n);
  toUint8(a.color, color);
  geometry.setAttribute('position', new Float32BufferAttribute(a.position, 3));
  geometry.setAttribute('color', new Uint8BufferAttribute(color, 3, true));
  if (a.lit && a.glow) {
    const aLit = new Uint8Array(n / 3);
    toUint8(a.lit, aLit);
    geometry.setAttribute('aLit', new Uint8BufferAttribute(aLit, 1, true));
    geometry.setAttribute('aGlow', new Uint8BufferAttribute(a.glow, 3, true));
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Bytes de atributos de uma geometria (estimativa de VRAM do edifício). */
export function geometryBytes(geometry: BufferGeometry): number {
  let n = 0;
  for (const a of Object.values(geometry.attributes)) n += (a as { array: ArrayBufferView }).array.byteLength;
  return n;
}
