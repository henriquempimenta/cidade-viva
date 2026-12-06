import * as THREE from 'three';
import { KINDS } from '../shared/catalog';
import type { BuildingView } from '../shared/protocol';
import { type AssetBuildResult, type AssetDetail } from './meshKit';
import {
  getBuildingData,
  LruCache,
  type Anchor,
  type BuildingData,
  type BuildingMeta,
  type BuildingParams,
  type CellCount,
  type Density,
  type Lod,
  type Specialization,
  type StyleId,
  type Zone,
} from './procgen';
import {
  arraysToGeometry,
  LIT_GROUPS,
  MAT_GROUPS,
  MeshBuilder,
  type GroupArrays,
  type MatGroup,
} from './procgen/geom/MeshBuilder';
import { box } from './procgen/geom/primitives';
import { U } from './uniforms';

/** Zoned market building kinds rendered through the procedural architectural generator (`procgen-buildings`). */
const PROCGEN_KINDS = new Set<string>([
  'res', 'com', 'off',
  'hotel', 'hostel', 'restaurant', 'souvenir', 'mall', 'techPark',
  'farm', 'foodPlant', 'factory', 'steelMill', 'warehouse', 'mine',
]);

/** True if this Cidade Viva building kind should be rendered via `procgen-buildings`. */
export function isProcgenKind(kind: string): boolean {
  return PROCGEN_KINDS.has(kind);
}

/**
 * Convert Cidade Viva's `(angle, side)` road-aligned lot transform into Three.js `rotation.y`
 * so `procgen-buildings`'s `+Z` front facade ALWAYS faces the street.
 *
 * Derivation (`src/sim/siting.ts` + `src/render/geomBuilder.ts`):
 * - Road unit tangent: `(cos(a), sin(a))`
 * - Road -> lot normal: `(-sin(a) * side, cos(a) * side)`
 * - Lot -> road direction: `(sin(a) * side, -cos(a) * side)`
 * - Three.js `rotationY = r` maps local `+Z` `(0,0,1)` to `(sin(r), 0, cos(r))`.
 * - For `side = +1` (or off-road `0`): `r = π - a` -> `(sin(a), 0, -cos(a))`.
 * - For `side = -1`: `r = -a` -> `(-sin(a), 0, cos(a))`.
 */
export function procgenRotationY(angle: number, side?: number): number {
  return side === -1 ? -angle : Math.PI - angle;
}

/** Allowed discrete cell sizes (meters) to keep high BatchedMesh geometry reuse across lots (up to 4×28 = 112 m). */
const CELL_SIZES = [8, 12, 16, 22, 28] as const;

export interface FootprintFit {
  fw: CellCount;
  fd: CellCount;
  cellSize: number;
  W: number;
  D: number;
  sx: number;
  sz: number;
}

/**
 * Choose a discrete `(fw, fd) ∈ {1..4}²` and `cellSize` matching `(w, d)` in meters
 * with minimal distortion, returning exact instance `(sx, sz)` scales guaranteed to keep
 * the building strictly within `w × d` (0.3 m margin for eaves/cornices).
 */
export function chooseFootprintAndScale(w: number, d: number, kind: string): FootprintFit {
  const usableW = Math.max(4, w - 0.25);
  const usableD = Math.max(4, d - 0.25);
  const targetRatio = usableW / usableD;

  // Prefer realistic architectural cell scale per building class so bay/window counts stay well-proportioned
  const idealCell =
    kind === 'farm' || kind === 'mine' || kind === 'mall' || kind === 'steelMill' ? 20
      : kind === 'factory' || kind === 'warehouse' || kind === 'foodPlant' || kind === 'techPark' ? 14
        : kind === 'off' || kind === 'hotel' ? 10
          : 8;

  let bestScore = Infinity;
  let bestFw: CellCount = 2;
  let bestFd: CellCount = 2;
  let bestCell = 8;

  for (const cell of CELL_SIZES) {
    for (let fw = 1 as CellCount; fw <= 4; fw = (fw + 1) as CellCount) {
      for (let fd = 1 as CellCount; fd <= 4; fd = (fd + 1) as CellCount) {
        const W = fw * cell;
        const D = fd * cell;
        const sx = usableW / W;
        const sz = usableD / D;
        // Keep aspect distortion tight and prevent giant scale factors
        if (sx < 0.72 || sx > 1.28 || sz < 0.72 || sz > 1.28) continue;
        const ratioErr = Math.abs(Math.log((W / D) / targetRatio));
        const scaleErr = Math.abs(Math.log(sx)) + Math.abs(Math.log(sz));
        const cellPref = Math.abs(Math.log(cell / idealCell)) * 0.28;
        const score = ratioErr * 2.2 + scaleErr * 1.4 + cellPref;
        if (score < bestScore) {
          bestScore = score;
          bestFw = fw;
          bestFd = fd;
          bestCell = cell;
        }
      }
    }
  }

  const W = bestFw * bestCell;
  const D = bestFd * bestCell;
  const sx = Math.max(0.68, Math.min(1.16, usableW / W));
  const sz = Math.max(0.68, Math.min(1.16, usableD / D));
  return { fw: bestFw, fd: bestFd, cellSize: bestCell, W, D, sx, sz };
}

/** Era- and district-coherent architectural style selection so neighborhoods show historical layers. */
export function chooseStyle(b: BuildingView): StyleId {
  const d = Math.abs(b.district ?? 0);
  const h = ((b.seed >>> 0) + d * 31) % 100;
  if (b.heritage) return h < 55 ? 'european' : h < 85 ? 'countryside' : 'artDeco';
  if (b.kind === 'farm' || b.kind === 'mine') return 'countryside';
  if (KINDS[b.kind]?.cat === 'ind') {
    if (b.era <= 1) return h < 70 ? 'retroIndustrial' : 'countryside';
    return h < 40 ? 'retroIndustrial' : h < 75 ? 'international' : 'modern';
  }
  if (b.era === 0) {
    return d % 2 === 0
      ? (h < 55 ? 'countryside' : 'european')
      : (h < 50 ? 'european' : 'countryside');
  }
  if (b.era === 1) {
    const styles: StyleId[] = ['european', 'artDeco', 'retroIndustrial'];
    const primary = styles[d % styles.length];
    const secondary = styles[(d + 1) % styles.length];
    return h < 68 ? primary : secondary;
  }
  if (b.era === 2) {
    const styles: StyleId[] = b.level >= 3
      ? ['midCentury', 'international', 'korean', 'artDeco']
      : ['midCentury', 'international', 'european', 'artDeco'];
    const primary = styles[d % styles.length];
    const secondary = styles[(d + 1) % styles.length];
    return h < 65 ? primary : secondary;
  }
  // Era >= 3 (contemporary): reserve korean apateu style for high-rises so low-rise homes stay culturally cohesive
  const styles: StyleId[] = b.level >= 3
    ? ['modern', 'international', 'midCentury', 'korean']
    : ['modern', 'international', 'midCentury', 'european'];
  const primary = styles[d % styles.length];
  const secondary = styles[(d + 1) % styles.length];
  return h < 65 ? primary : secondary;
}

/** Variant pool size per canonical bucket for high BatchedMesh VRAM deduplication while preserving rich street variety. */
const POOL_NORMAL = 6;
const POOL_STATE = 3;

export interface MappedBuilding {
  params: BuildingParams;
  fit: FootprintFit;
  rotationY: number;
  stateTag: string;
  cacheKey: string;
}

/** Map a Cidade Viva `BuildingView` to canonical `procgen-buildings` parameters and instance transform. */
export function mapBuildingToProcgen(b: BuildingView, lod: Lod, opts: { pool?: boolean } = {}): MappedBuilding {
  const usePool = opts.pool !== false;
  const fit = chooseFootprintAndScale(b.w, b.d, b.kind);
  const style = chooseStyle(b);
  const rotationY = procgenRotationY(b.angle, b.side);
  const decayStep = Math.round((b.decay ?? 0) * 4) / 4;
  const hasState = b.abandoned || decayStep > 0 || !!b.squatted;
  const poolSize = hasState ? POOL_STATE : POOL_NORMAL;
  const seedId = usePool ? `cv-${(b.seed >>> 0) % poolSize}` : `cv-raw-${b.seed >>> 0}`;

  let zone: Zone = 'residential';
  let specialization: Specialization = 'generic';
  let density: Density = 'low';
  let level = Math.max(1, Math.min(5, b.level));
  let onResource = false;
  let subtype: 'extractor' | 'processor' | undefined;

  switch (b.kind) {
    case 'res':
      zone = 'residential';
      density = b.level <= 2 ? 'low' : 'high';
      level = Math.max(1, Math.min(5, b.level));
      if (b.era >= 3 && b.wealth === 2 && (b.seed % 3 === 0)) specialization = 'selfSufficient';
      else if (b.level >= 3 && b.w <= 18 && (b.seed % 4 === 0)) specialization = 'wallToWall';
      break;
    case 'com':
      zone = 'commercial';
      density = b.level <= 2 ? 'low' : 'high';
      level = Math.max(1, Math.min(3, b.level <= 2 ? b.level : Math.min(3, b.level - 2)));
      if (b.level >= 3 && (b.seed % 4 === 0)) specialization = 'wallToWall';
      break;
    case 'hotel':
      zone = 'commercial';
      specialization = 'tourism';
      density = 'high';
      level = 1;
      break;
    case 'hostel':
    case 'souvenir':
      zone = 'commercial';
      specialization = 'tourism';
      density = 'low';
      level = 1;
      break;
    case 'restaurant':
      zone = 'commercial';
      specialization = (b.seed % 3 === 0) ? 'organic' : 'leisure';
      density = 'low';
      level = 1;
      break;
    case 'mall':
      zone = 'commercial';
      specialization = 'generic';
      density = 'high';
      level = 3;
      break;
    case 'off':
      zone = 'office';
      density = 'single';
      level = Math.max(1, Math.min(3, Math.ceil(b.level * 0.6)));
      if (b.era >= 2 && b.wealth === 2 && b.level >= 3 && (b.seed % 2 === 0)) specialization = 'financial';
      else if (b.level <= 2 && (b.seed % 4 === 0)) specialization = 'wallToWall';
      break;
    case 'techPark':
      zone = 'office';
      specialization = 'itCluster';
      density = 'single';
      level = 1;
      break;
    case 'farm':
      zone = 'industrial';
      specialization = 'farming';
      density = 'single';
      level = 1;
      onResource = true;
      subtype = 'extractor';
      break;
    case 'foodPlant':
      zone = 'industrial';
      specialization = 'farming';
      density = 'single';
      level = 1;
      onResource = false;
      subtype = 'processor';
      break;
    case 'mine':
      zone = 'industrial';
      specialization = 'ore';
      density = 'single';
      level = 1;
      onResource = true;
      subtype = 'extractor';
      break;
    case 'steelMill':
      zone = 'industrial';
      specialization = 'ore';
      density = 'single';
      level = 1;
      onResource = false;
      subtype = 'processor';
      break;
    case 'warehouse':
      zone = 'industrial';
      specialization = 'generic';
      density = 'single';
      level = 2;
      break;
    case 'factory':
    default:
      zone = 'industrial';
      specialization = 'generic';
      density = 'single';
      level = Math.max(1, Math.min(3, b.era <= 0 ? 1 : b.era === 1 ? 2 : 3));
      break;
  }

  const policies: BuildingParams['policies'] = {};
  if (b.heritage) policies.historic = { frozenVisualLevel: Math.min(2, level) };
  if (zone === 'industrial' && b.era >= 2) policies.filterIndustrialWaste = true;
  if (zone === 'industrial' && b.era >= 3 && b.wealth >= 1) policies.industry40 = true;

  const useNeighbors = specialization === 'wallToWall';
  const nbL = useNeighbors && !!b.neighbors?.left;
  const nbR = useNeighbors && !!b.neighbors?.right;
  const params: BuildingParams = {
    zone,
    specialization,
    density,
    level,
    footprint: { w: fit.fw, d: fit.fd },
    cellSize: fit.cellSize,
    style,
    seed: seedId,
    onResource,
    subtype,
    policies,
    neighbors: nbL || nbR ? { left: nbL, right: nbR } : undefined,
    lod,
    ground: false,
    sidewalk: 0,
    skipPeople: true,
  };

  const stateTag = hasState
    ? `s:${b.abandoned ? 1 : 0}:${decayStep.toFixed(2)}:${b.squatted ? 1 : 0}`
    : 'ok';
  const cat = KINDS[b.kind]?.cat ?? 'res';
  const nbTag = `${nbL ? 1 : 0}${nbR ? 1 : 0}`;
  const cacheKey = `${zone}|${specialization}|${density}|${level}|${fit.fw}x${fit.fd}@${fit.cellSize}|${style}|${seedId}|${subtype ?? ''}|${policies.historic ? 1 : 0}${policies.filterIndustrialWaste ? 1 : 0}${policies.industry40 ? 1 : 0}|${nbTag}|${lod}|${cat}|${stateTag}`;

  return { params, fit, rotationY, stateTag, cacheKey };
}

/** Strip static `fx` triangles (blocky smoke puffs, opaque searchlight cones) from a group's arrays. */
function stripFx(a: GroupArrays): GroupArrays {
  const fx = a.fx;
  if (!fx || !fx.length) {
    return {
      position: new Float32Array(a.position),
      color: new Float32Array(a.color),
      lit: a.lit ? new Float32Array(a.lit) : undefined,
      glow: a.glow ? new Uint8Array(a.glow) : undefined,
    };
  }
  const pos = a.position;
  let removed = 0;
  for (let k = 0; k < fx.length; k += 2) removed += fx[k + 1] - fx[k];
  const keepLen = Math.max(0, pos.length - removed);
  const outPos = new Float32Array(keepLen);
  const outCol = new Float32Array(keepLen);
  const outLit = a.lit ? new Float32Array(keepLen / 3) : undefined;
  const outGlow = a.glow ? new Uint8Array(keepLen) : undefined;

  let src = 0;
  let dst = 0;
  for (let k = 0; k <= fx.length; k += 2) {
    const end = k < fx.length ? fx[k] : pos.length;
    if (end > src) {
      const len = end - src;
      outPos.set(pos.subarray(src, end), dst);
      outCol.set(a.color.subarray(src, end), dst);
      if (outLit && a.lit) outLit.set(a.lit.subarray(src / 3, end / 3), dst / 3);
      if (outGlow && a.glow) outGlow.set(a.glow.subarray(src, end), dst);
      dst += len;
    }
    if (k < fx.length) src = fx[k + 1];
  }
  return { position: outPos, color: outCol, lit: outLit, glow: outGlow };
}

/** Build a 3-tier terraced architectural retaining plinth descending 12 m below y = 0 so hillside buildings never float. */
function buildPlinthArrays(W: number, D: number, cat: string): GroupArrays {
  const lotC: Record<string, number> = { res: 0x86a35e, com: 0xb3aea4, off: 0xaaa69e, ind: 0x9a948a };
  const topPad = lotC[cat] ?? 0xa9a99a;
  const coping = 0xb0aba1;
  const found = 0x8f8a80;
  const deepFound = 0x78746c;

  const mb = new MeshBuilder(0);
  // Flush lot-edge terrace pad slightly below y = 0 (-0.015) so adjacent touching lots meet cleanly without overlapping plinths
  box(mb, 0, -0.365, 0, W + 0.14, 0.35, D + 0.14, coping, { bottom: false, topColor: topPad });
  box(mb, 0, -4.2, 0, W + 0.08, 3.85, D + 0.08, found, { bottom: false, top: false });
  box(mb, 0, -12.0, 0, W + 0.04, 7.82, D + 0.04, deepFound, { bottom: false, top: false });
  return mb.toArrays().base;
}

function concatGroup(first: GroupArrays, second: GroupArrays): GroupArrays {
  if (!first.position.length) return second;
  if (!second.position.length) return first;
  const pos = new Float32Array(first.position.length + second.position.length);
  pos.set(first.position, 0);
  pos.set(second.position, first.position.length);
  const col = new Float32Array(first.color.length + second.color.length);
  col.set(first.color, 0);
  col.set(second.color, first.color.length);
  return { position: pos, color: col };
}

/** Apply Cidade Viva's neglect/abandonment/moss/crumble/squat visual pass onto cloned `GroupArrays`. */
function applyBuildingStatePass(
  arrays: Record<MatGroup, GroupArrays>,
  height: number,
  seed: number,
  abandoned: boolean,
  decay: number,
  squatted: boolean,
): void {
  const H = Math.max(3, height);
  if (abandoned || decay > 0) {
    const grime = abandoned ? 0.55 + decay * 0.3 : decay * 0.5;
    for (const g of MAT_GROUPS) {
      const a = arrays[g];
      const pos = a.position;
      const col = a.color;
      for (let i = 0; i < col.length; i += 3) {
        const l = (col[i] + col[i + 1] + col[i + 2]) / 3;
        const keep = 1 - grime;
        col[i] = col[i] * keep + l * 0.82 * grime;
        col[i + 1] = col[i + 1] * keep + l * 0.8 * grime;
        col[i + 2] = col[i + 2] * keep + l * 0.72 * grime;
        const y = pos[i + 1];
        if (y > -0.35 && decay > 0.2) {
          const moss = Math.max(0, 1 - y / (1.5 + decay * H * 0.6)) * (decay - 0.2) * 1.2;
          if (moss > 0) {
            col[i] = col[i] * (1 - moss) + 0.14 * moss;
            col[i + 1] = col[i + 1] * (1 - moss) + 0.22 * moss;
            col[i + 2] = col[i + 2] * (1 - moss) + 0.08 * moss;
          }
        }
        if (g === 'neon') {
          col[i] *= 0.25;
          col[i + 1] *= 0.25;
          col[i + 2] *= 0.25;
        }
      }
      // Extinguish windows on abandoned / heavily decayed buildings
      if (a.lit && (abandoned || decay >= 0.5)) {
        for (let vi = 0; vi < a.lit.length; vi += 3) {
          if (abandoned || (((vi * 2654435761) >>> 0) % 3 === 0)) {
            a.lit[vi] = 1;
            a.lit[vi + 1] = 1;
            a.lit[vi + 2] = 1;
            const cOff = vi * 3;
            for (let k = 0; k < 9; k++) col[cOff + k] *= 0.28;
          }
        }
      }
      // Upper-storey crumble at severe decay
      if (decay >= 0.75) {
        for (let i = 0; i < pos.length; i += 3) {
          const y = pos[i + 1];
          if (y <= 0.2) continue;
          const ragged = H * (0.62 + 0.18 * Math.sin(pos[i] * 0.9 + pos[i + 2] * 1.3 + seed));
          if (y > ragged) pos[i + 1] = ragged + (y - ragged) * 0.15;
        }
      }
    }
  }
  if (squatted) {
    const col = arrays.base.color;
    const pos = arrays.base.position;
    for (let i = 0; i < col.length; i += 9) {
      if (pos[i + 1] < 0.1) continue;
      const h = ((i * 40503) >>> 0) % 5;
      if (h === 0) {
        for (let k = 0; k < 9; k += 3) { col[i + k] = 0.45; col[i + k + 1] = 0.12; col[i + k + 2] = 0.07; }
      } else if (h === 1) {
        for (let k = 0; k < 9; k += 3) { col[i + k] = 0.09; col[i + k + 1] = 0.18; col[i + k + 2] = 0.34; }
      }
    }
  }
}

export interface AdaptedBuildingData {
  cacheKey: string;
  arrays: Record<MatGroup, GroupArrays>;
  meta: BuildingMeta;
  /** Local-space anchors from `meta.anchors` (transformed per building instance to world space). */
  anchors: Anchor[];
  /** Local-space architectural horizontal extent (excluding retaining plinth) used to prevent overhang past lot lines. */
  maxAbsX: number;
  maxAbsZ: number;
}

const adaptedCache = new LruCache<string, AdaptedBuildingData>(1024);

/** Clear the Cidade Viva adapted procgen building cache (useful in tests). */
export function clearAdaptedBuildingCache(): void {
  adaptedCache.clear();
}

/**
 * Generate (or fetch from LRU cache) a Cidade Viva-adapted `procgen-buildings` geometry payload:
 * - Static `fx` blocks/cones stripped (replaced by live Cidade Viva particle/beacon anchors)
 * - 12 m terraced retaining plinth attached for hillside stability
 * - Optional decay/abandoned/squatted pass applied cleanly on cloned arrays
 */
export function buildAdaptedBuilding(
  b: BuildingView,
  lod: Lod,
  opts: { pool?: boolean; plinth?: boolean } = {},
): { mapped: MappedBuilding; data: AdaptedBuildingData } {
  const mapped = mapBuildingToProcgen(b, lod, { pool: opts.pool });
  const wantPlinth = opts.plinth !== false;
  const fullKey = wantPlinth ? mapped.cacheKey : `${mapped.cacheKey}|noplinth`;
  let data = adaptedCache.get(fullKey);
  if (!data) {
    const raw: BuildingData = getBuildingData(mapped.params, true);
    const arrays = {} as Record<MatGroup, GroupArrays>;
    let maxAbsX = mapped.fit.W * 0.5;
    let maxAbsZ = mapped.fit.D * 0.5;
    for (const g of MAT_GROUPS) {
      const stripped = stripFx(raw.arrays[g]);
      arrays[g] = stripped;
      const p = stripped.position;
      for (let i = 0; i < p.length; i += 3) {
        const ax = Math.abs(p[i]);
        const az = Math.abs(p[i + 2]);
        if (ax > maxAbsX) maxAbsX = ax;
        if (az > maxAbsZ) maxAbsZ = az;
      }
    }
    if (wantPlinth) {
      const cat = KINDS[b.kind]?.cat ?? 'res';
      arrays.base = concatGroup(buildPlinthArrays(mapped.fit.W, mapped.fit.D, cat), arrays.base);
    }
    const decayStep = Math.round((b.decay ?? 0) * 4) / 4;
    if (b.abandoned || decayStep > 0 || b.squatted) {
      // Derive state RNG deterministically from cache-keyed seed string so cache order never changes ruined geometry
      const seedStr = String(mapped.params.seed ?? 0);
      let stateSeed = 2166136261 >>> 0;
      for (let i = 0; i < seedStr.length; i++) {
        stateSeed ^= seedStr.charCodeAt(i);
        stateSeed = Math.imul(stateSeed, 16777619) >>> 0;
      }
      applyBuildingStatePass(arrays, raw.meta.height, stateSeed, b.abandoned, decayStep, !!b.squatted);
    }
    data = {
      cacheKey: fullKey,
      arrays,
      meta: raw.meta,
      anchors: raw.meta.anchors,
      maxAbsX,
      maxAbsZ,
    };
    adaptedCache.set(fullKey, data);
  }
  // Guarantee architectural geometry never exceeds the lot's OBB footprint (prevents sidewalk/neighbor overhang)
  const halfW = Math.max(1, b.w * 0.5 - 0.02);
  const halfD = Math.max(1, b.d * 0.5 - 0.02);
  if (data.maxAbsX * mapped.fit.sx > halfW) mapped.fit.sx = halfW / data.maxAbsX;
  if (data.maxAbsZ * mapped.fit.sz > halfD) mapped.fit.sz = halfD / data.maxAbsZ;
  return { mapped, data };
}

/** Transform local-space `procgen-buildings` anchors into Cidade Viva world arrays for particles, rotors, and beacons. */
export function extractWorldAnchors(
  anchors: Anchor[],
  b: BuildingView,
  sx: number,
  sz: number,
  rotationY: number,
): { smoke: number[]; blades: number[]; lights: number[] } {
  const smoke: number[] = [];
  const blades: number[] = [];
  const lights: number[] = [];
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  for (const a of anchors) {
    const lx = a.pos[0] * sx;
    const ly = a.pos[1];
    const lz = a.pos[2] * sz;
    const wx = b.x + c * lx + s * lz;
    const wy = b.y + ly;
    const wz = b.z - s * lx + c * lz;
    if (a.kind === 'smoke' || a.kind === 'steam' || a.kind === 'flare') {
      smoke.push(wx, wy, wz);
    } else if (a.kind === 'rotor') {
      blades.push(wx, wy, wz, Math.max(1.2, (a.radius ?? 3) * Math.max(sx, sz)));
    } else if (a.kind === 'beacon') {
      lights.push(wx, wy, wz);
    }
  }
  return { smoke, blades, lights };
}

/* ------------------------------------------------------------------ unified shaders */

export interface ProcgenMaterialSet {
  base: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  lit: THREE.MeshStandardMaterial;
  neon: THREE.MeshStandardMaterial;
  array: THREE.MeshStandardMaterial[];
}

function patchProcgenMaterial(
  mat: THREE.MeshStandardMaterial,
  group: MatGroup,
  key: string,
  extraUniforms: Record<string, THREE.IUniform> = {},
): void {
  const isLit = LIT_GROUPS.includes(group);
  const isNeon = group === 'neon';
  mat.onBeforeCompile = (shader) => {
    Object.assign(
      shader.uniforms,
      {
        uNight: U.uNight,
        uLitRes: U.uLitRes,
        uLitOff: U.uLitOff,
        uOutage: U.uOutage,
        uMapSize: U.uMapSize,
        uSnow: U.uSnow,
      },
      extraUniforms,
    );

    const vertCommon = isLit
      ? '#include <common>\nattribute float aLit;\nattribute vec3 aGlow;\nvarying float vLit;\nvarying vec3 vGlow;\nvarying vec3 vWP;'
      : '#include <common>\nvarying vec3 vWP;';

    const vertBegin = isLit
      ? '#include <begin_vertex>\nvLit = aLit;\nvGlow = aGlow;'
      : '#include <begin_vertex>';

    const vertWorldPos = `#include <worldpos_vertex>
      vec4 cvWp = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        cvWp = batchingMatrix * cvWp;
      #endif
      #ifdef USE_INSTANCING
        cvWp = instanceMatrix * cvWp;
      #endif
      vWP = ( modelMatrix * cvWp ).xyz;`;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', vertCommon)
      .replace('#include <begin_vertex>', vertBegin)
      .replace('#include <worldpos_vertex>', vertWorldPos);

    const fragCommon = `#include <common>
      varying vec3 vWP;
      ${isLit ? 'varying float vLit;\nvarying vec3 vGlow;' : ''}
      uniform float uNight;
      uniform float uLitRes;
      uniform float uLitOff;
      uniform sampler2D uOutage;
      uniform float uMapSize;
      uniform float uSnow;
      ${extraUniforms.uLitBoost ? 'uniform float uLitBoost;' : ''}`;

    // Compute snow coverage directly from Three.js view-space flat-shaded normal without needing a vertex normal buffer
    const fragSnow = `#include <normal_fragment_begin>
      vec3 cvUpV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
      float cvUp = clamp( dot( normal, cvUpV ), 0.0, 1.0 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.95, 1.0 ), uSnow * step( 0.85, cvUp ) );`;

    let fragEmissive = '#include <emissivemap_fragment>';
    if (isLit) {
      // Distinguish cool office glow from warm residential glow to apply Cidade Viva's separate diurnal curves + blackouts
      const boostLine = extraUniforms.uLitBoost ? 'cvSched = mix( 0.0, cvSched, uLitBoost );' : '';
      fragEmissive = `#include <emissivemap_fragment>
        float cvOut = texture2D( uOutage, vWP.xz / uMapSize ).r;
        float cvIsOff = step( 0.85, vGlow.b / max( 0.01, vGlow.r ) );
        float cvSched = mix( uLitRes, uLitOff, cvIsOff );
        ${boostLine}
        float cvLamp = 1.0 - step( 0.015, vLit );
        float cvOn = step( vLit, cvSched ) * ( 1.0 - cvOut );
        float cvDayMask = mix( 0.08 + 1.32 * uNight, 1.45 * smoothstep( 0.08, 0.35, uNight ), cvLamp );
        totalEmissiveRadiance += vGlow * cvOn * cvDayMask;`;
    } else if (isNeon) {
      const boostLine = extraUniforms.uLitBoost ? '* uLitBoost' : '';
      fragEmissive = `#include <emissivemap_fragment>
        #ifdef USE_COLOR
          float cvOutN = texture2D( uOutage, vWP.xz / uMapSize ).r;
          totalEmissiveRadiance += vColor.rgb * ( 0.15 + 1.05 * uNight ) * ( 1.0 - cvOutN ) ${boostLine};
        #endif`;
    }

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', fragCommon)
      .replace('#include <normal_fragment_begin>', fragSnow)
      .replace('#include <emissivemap_fragment>', fragEmissive);
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Create the 4 shared `procgen-buildings` materials bound to Cidade Viva's global `U` uniforms
 * (separate residential/office diurnal schedules, blackout mask `uOutage`, snow `uSnow`, calibrated night bloom).
 */
export function createProcgenMaterials(opts: { boostUniform?: { value: number }; clippingPlanes?: THREE.Plane[]; suffix?: string } = {}): ProcgenMaterialSet {
  const extra: Record<string, THREE.IUniform> = opts.boostUniform ? { uLitBoost: opts.boostUniform } : {};
  const suf = opts.suffix ?? (opts.boostUniform ? '-boost' : opts.clippingPlanes ? '-clip' : '');

  const clip = opts.clippingPlanes ? { clippingPlanes: opts.clippingPlanes } : {};
  const base = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, metalness: 0.02, ...clip });
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.25, metalness: 0.32, ...clip });
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.30, metalness: 0.28, ...clip });
  const neon = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.0, ...clip });

  patchProcgenMaterial(base, 'base', `cv-pg-base${suf}`, extra);
  patchProcgenMaterial(glass, 'glass', `cv-pg-glass${suf}`, extra);
  patchProcgenMaterial(lit, 'lit', `cv-pg-lit${suf}`, extra);
  patchProcgenMaterial(neon, 'neon', `cv-pg-neon${suf}`, extra);

  base.name = 'cv-building-base';
  glass.name = 'cv-building-glass';
  lit.name = 'cv-building-lit';
  neon.name = 'cv-building-neon';
  return { base, glass, lit, neon, array: [base, glass, lit, neon] };
}

/** Build a standalone positioned `THREE.Mesh` for construction reveal, boost transition, or demolition collapse. */
export function buildProcgenStandaloneMesh(
  b: BuildingView,
  lod: Lod,
  mats: THREE.MeshStandardMaterial[],
  opts: { pool?: boolean; plinth?: boolean } = {},
): { mesh: THREE.Mesh; meta: BuildingMeta; sx: number; sz: number; rotationY: number } {
  const { mapped, data } = buildAdaptedBuilding(b, lod, opts);
  const geo = arraysToGeometry(data.arrays);
  const mesh = new THREE.Mesh(geo, mats);
  mesh.position.set(b.x, b.y, b.z);
  mesh.rotation.y = mapped.rotationY;
  mesh.scale.set(mapped.fit.sx, 1, mapped.fit.sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, meta: data.meta, sx: mapped.fit.sx, sz: mapped.fit.sz, rotationY: mapped.rotationY };
}

/* ----------------------------------------------------------- workbench showcase */

export interface BuildingShowcaseSpec {
  id: string;
  label: string;
  category: string;
  view: BuildingView;
}

function mockView(over: Partial<BuildingView> & { kind: string }): BuildingView {
  return {
    id: 1,
    level: 1,
    wealth: 1,
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    side: 1,
    district: 0,
    w: 16,
    d: 18,
    floors: 2,
    height: 6.4,
    era: 1,
    seed: 101,
    state: 'done',
    progress: 1,
    abandoned: false,
    decay: 0,
    fire: 0,
    name: 'Showcase',
    variant: 0,
    heritage: false,
    garbage: 0,
    ...over,
  };
}

/** Curated showcase catalog covering eras, styles, zones, and states for the 3D Workbench (`--family buildings`). */
export const BUILDING_SHOWCASE_SPECS: BuildingShowcaseSpec[] = [
  { id: 'res-era0-house', label: 'Casa Era 0 (Vila / Rural)', category: 'residential', view: mockView({ kind: 'res', level: 1, era: 0, district: 0, w: 14, d: 16, seed: 11 }) },
  { id: 'res-era1-eu', label: 'Sobrado Era 1 (Europeu)', category: 'residential', view: mockView({ kind: 'res', level: 2, era: 1, district: 0, w: 16, d: 18, seed: 22 }) },
  { id: 'res-era2-tower', label: 'Torre Residencial Era 2', category: 'residential', view: mockView({ kind: 'res', level: 5, era: 2, district: 1, w: 22, d: 22, seed: 33 }) },
  { id: 'res-era3-eco', label: 'Residencial Eco Era 3', category: 'residential', view: mockView({ kind: 'res', level: 4, wealth: 2, era: 3, district: 0, w: 22, d: 22, seed: 30 }) },
  { id: 'com-street-shop', label: 'Comércio de Rua (N2)', category: 'commercial', view: mockView({ kind: 'com', level: 2, era: 1, district: 1, w: 16, d: 18, seed: 44 }) },
  { id: 'com-hotel-high', label: 'Hotel Turístico (Alto)', category: 'commercial', view: mockView({ kind: 'hotel', level: 3, era: 2, district: 2, w: 24, d: 24, seed: 55 }) },
  { id: 'off-artdeco', label: 'Escritório Art Déco (Era 1)', category: 'office', view: mockView({ kind: 'off', level: 4, era: 1, district: 1, w: 24, d: 24, seed: 66 }) },
  { id: 'off-financial', label: 'Sede Financeira (Era 3)', category: 'office', view: mockView({ kind: 'off', level: 5, wealth: 2, era: 3, district: 0, w: 26, d: 26, seed: 70 }) },
  { id: 'off-techpark', label: 'Polo de TI (Era 3)', category: 'office', view: mockView({ kind: 'techPark', level: 4, era: 3, district: 0, w: 36, d: 34, seed: 88 }) },
  { id: 'ind-factory-era1', label: 'Fábrica Tijolo (Era 1)', category: 'industrial', view: mockView({ kind: 'factory', level: 2, era: 1, district: 0, w: 46, d: 44, seed: 99 }) },
  { id: 'ind-factory-i40', label: 'Fábrica Indústria 4.0 (Era 3)', category: 'industrial', view: mockView({ kind: 'factory', level: 3, era: 3, wealth: 2, district: 1, w: 48, d: 46, seed: 108 }) },
  { id: 'ind-farm', label: 'Fazenda Agrícola', category: 'industrial', view: mockView({ kind: 'farm', level: 1, era: 0, district: 0, w: 72, d: 72, seed: 112 }) },
];

/** Convert a `procgen-buildings` adapted result into the Workbench `AssetBuildResult` contract (for sheets & LOD comparison). */
export function buildProcgenWorkbenchAsset(spec: BuildingShowcaseSpec, detail: AssetDetail = 'high'): AssetBuildResult {
  const lod: Lod = detail === 'high' ? 0 : detail === 'med' ? 1 : 2;
  const { mapped, data } = buildAdaptedBuilding(spec.view, lod, { pool: false, plinth: false });
  const sx = mapped.fit.sx;
  const sz = mapped.fit.sz;

  const bodyPos: number[] = [];
  const bodyNor: number[] = [];
  const bodyCol: number[] = [];
  const bodyTint: number[] = [];
  const bodyMat: number[] = [];

  const glowPos: number[] = [];
  const glowNor: number[] = [];
  const glowCol: number[] = [];
  const glowTint: number[] = [];
  const glowMat: number[] = [];

  const pushTri = (
    p: Float32Array,
    c: Float32Array,
    i0: number,
    rough: number,
    metal: number,
    toGlow: boolean,
    overrideCol?: [number, number, number],
  ) => {
    const ax = p[i0] * sx, ay = p[i0 + 1], az = p[i0 + 2] * sz;
    const bx = p[i0 + 3] * sx, by = p[i0 + 4], bz = p[i0 + 5] * sz;
    const cx = p[i0 + 6] * sx, cy = p[i0 + 7], cz = p[i0 + 8] * sz;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const dstPos = toGlow ? glowPos : bodyPos;
    const dstNor = toGlow ? glowNor : bodyNor;
    const dstCol = toGlow ? glowCol : bodyCol;
    const dstTint = toGlow ? glowTint : bodyTint;
    const dstMat = toGlow ? glowMat : bodyMat;

    dstPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    dstNor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (overrideCol) {
      dstCol.push(overrideCol[0], overrideCol[1], overrideCol[2], overrideCol[0], overrideCol[1], overrideCol[2], overrideCol[0], overrideCol[1], overrideCol[2]);
    } else {
      dstCol.push(c[i0], c[i0 + 1], c[i0 + 2], c[i0 + 3], c[i0 + 4], c[i0 + 5], c[i0 + 6], c[i0 + 7], c[i0 + 8]);
    }
    dstTint.push(0, 0, 0);
    dstMat.push(rough, metal, rough, metal, rough, metal);
  };

  for (const g of MAT_GROUPS) {
    const arr = data.arrays[g];
    const rough = g === 'glass' ? 0.25 : g === 'lit' ? 0.30 : g === 'neon' ? 0.45 : 0.88;
    const metal = g === 'glass' ? 0.32 : g === 'lit' ? 0.28 : 0.02;
    for (let i = 0; i < arr.position.length; i += 9) {
      pushTri(arr.position, arr.color, i, rough, metal, false);
      if (g === 'neon') {
        pushTri(arr.position, arr.color, i, 0.5, 0, true);
      } else if (arr.lit && arr.glow && arr.lit[i / 3] < 0.65) {
        const gr = arr.glow[i] / 255, gg = arr.glow[i + 1] / 255, gb = arr.glow[i + 2] / 255;
        pushTri(arr.position, arr.color, i, 0.5, 0, true, [gr, gg, gb]);
      }
    }
  }

  const mkGeo = (pos: number[], nor: number[], col: number[], tint: number[], mat: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
    geo.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 2));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  };

  const body = mkGeo(bodyPos, bodyNor, bodyCol, bodyTint, bodyMat);
  const glow = glowPos.length ? mkGeo(glowPos, glowNor, glowCol, glowTint, glowMat) : undefined;
  const bb = body.boundingBox!;
  const size: [number, number, number] = [
    Number((bb.max.x - bb.min.x).toFixed(2)),
    Number((bb.max.y - bb.min.y).toFixed(2)),
    Number((bb.max.z - bb.min.z).toFixed(2)),
  ];
  return {
    body,
    glow,
    meta: {
      id: spec.id,
      label: spec.label,
      family: 'buildings',
      triangles: bodyPos.length / 9,
      glowTriangles: glowPos.length / 9,
      emergencyGlowTriangles: 0,
      size,
      minY: Number(bb.min.y.toFixed(3)),
    },
  };
}

