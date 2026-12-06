import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingView } from '../shared/protocol';
import { buildingGeometry, patchBuildingMaterial } from './buildingGeom';
import {
  buildAdaptedBuilding,
  buildProcgenStandaloneMesh,
  createProcgenMaterials,
  extractWorldAnchors,
  isProcgenKind,
  type AdaptedBuildingData,
  type MappedBuilding,
  type ProcgenMaterialSet,
} from './buildingAdapter';
import { groupToGeometry, MAT_GROUPS, type MatGroup } from './procgen/geom/MeshBuilder';
import type { Lod } from './procgen';
import { GB } from './geomBuilder';
import type { Particles } from './particles';
import { U } from './uniforms';
import { KINDS } from '../shared/catalog';

const LEGACY_CHUNK = 300;
const LOD_DIST_0 = 135;
const LOD_DIST_1 = 310;

interface Entry {
  view: BuildingView;
  proc: boolean;
  /** True roof height above `view.y` (from `meta.height` for procgen, `view.height` for legacy). */
  actualHeight: number;
  actualFloors: number;
  // Legacy merged-chunk state
  geo: THREE.BufferGeometry | null;
  chunk: string | null;
  // Procgen BatchedMesh macro-chunk state
  procChunk: string | null;
  procKey: string;
  lod: Lod;
  sx: number;
  sz: number;
  rotationY: number;
  inst: Partial<Record<MatGroup, number>>;
  // Animated world-space anchors
  smoke: number[];
  blades: number[];
  lights: number[];
}

interface LegacyChunk {
  mesh: THREE.Mesh | null;
  ids: Set<number>;
  dirty: boolean;
  ranges: { start: number; end: number; id: number }[];
}

interface ProcBatch {
  mesh: THREE.BatchedMesh;
  geoms: Map<string, { gid: number; refs: number }>;
  ids: (number | undefined)[];
  maxVerts: number;
}

interface ProcChunk {
  key: string;
  batches: Map<MatGroup, ProcBatch>;
  entries: Set<number>;
}

export interface BuildingsLayerStats {
  total: number;
  procgen: number;
  legacy: number;
  procChunks: number;
  /** Number of global BatchedMesh objects (1 per active material group, <= 4). Emits <= 4 draw calls when WEBGL_multi_draw is supported; otherwise Three.js issues one sub-draw per visible instance sharing the same VAO/program. */
  procBatches: number;
  /** Alias of `procBatches` (GPU multi-draw call budget when WEBGL_multi_draw is available). */
  procDrawCalls: number;
  procUniqueGeoms: number;
  procInstances: number;
  legacyDrawCalls: number;
  lodCounts: [number, number, number];
}

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

/**
 * Hybrid city building renderer:
 * - Zoned market buildings use `procgen-buildings` inside 600×600 m `BatchedMesh` macro-chunks with 3-tier distance LOD.
 * - Informal housing, civic services, utilities, transport hubs, and landmarks use `buildingGeom.ts` in 300×300 m merged chunks.
 * - Active construction sites and demolitions render as individual animated visuals synchronized to real building height/floors.
 */
export class BuildingsLayer {
  group = new THREE.Group();
  private entries = new Map<number, Entry>();
  private chunks = new Map<string, LegacyChunk>();
  private procChunks = new Map<string, ProcChunk>();
  private works = new Map<number, ConstructionVisual>();
  private boosting = new Map<number, { mesh: THREE.Mesh; t: number; disposeGeo: boolean }>();
  private rotors = new Map<number, THREE.Group[]>();
  material: THREE.MeshStandardMaterial;
  private boostMat: THREE.MeshStandardMaterial;
  private procMats: ProcgenMaterialSet;
  private procBoostMats: ProcgenMaterialSet;
  private uBoost = { value: 0 };
  private rotorGeo: THREE.BufferGeometry;
  private rotorMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f6, roughness: 0.6 });
  beacons: THREE.InstancedMesh;
  private beaconDirty = true;
  private t = 0;
  private lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastLodSweep = -10;
  private lodCursor = 0;

  constructor(private smokeP: Particles, private glowP: Particles, private dustP: Particles) {
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
    patchBuildingMaterial(this.material, U as unknown as Record<string, THREE.IUniform>);
    this.boostMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
    this.boostMat.defines = { USE_BOOST: 1 };
    patchBuildingMaterial(this.boostMat, U as unknown as Record<string, THREE.IUniform>, { uLitBoost: this.uBoost });

    this.procMats = createProcgenMaterials();
    this.procBoostMats = createProcgenMaterials({ boostUniform: this.uBoost, suffix: '-boost' });

    const rg = new GB();
    for (let i = 0; i < 3; i++) {
      rg.setTransform(0, 0, 0, 0);
      const a = (i / 3) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const L = 1, W = 0.06;
      const p = [[0, 0, 0], [c * L - s * W, s * L + c * W, 0], [c * L + s * W, s * L - c * W, 0]];
      rg.tri(p as number[][], new THREE.Color(0xf6f6f6));
      rg.tri([p[0], p[2], p[1]] as number[][], new THREE.Color(0xf6f6f6));
    }
    this.rotorGeo = rg.toGeometry(false);
    const bg = new THREE.SphereGeometry(0.7, 6, 4);
    this.beacons = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0xff3020 }), 2000);
    this.beacons.count = 0;
    this.beacons.frustumCulled = false;
    this.group.add(this.beacons);
  }

  get(id: number) { return this.entries.get(id)?.view; }
  all() { return [...this.entries.values()].map((e) => e.view); }

  upsert(v: BuildingView) {
    let e = this.entries.get(v.id);
    const prev = e?.view;
    const useProc = isProcgenKind(v.kind);
    if (!e) {
      e = {
        view: v,
        proc: useProc,
        actualHeight: v.height,
        actualFloors: v.floors,
        geo: null,
        chunk: null,
        procChunk: null,
        procKey: '',
        lod: this.initialLodFor(v),
        sx: 1,
        sz: 1,
        rotationY: 0,
        inst: {},
        smoke: [],
        blades: [],
        lights: [],
      };
      this.entries.set(v.id, e);
    }
    e.view = v;
    e.proc = useProc;

    if (v.state === 'done') {
      const changed =
        !prev ||
        Math.abs(prev.x - v.x) > 0.02 ||
        Math.abs(prev.y - v.y) > 0.02 ||
        Math.abs(prev.z - v.z) > 0.02 ||
        prev.abandoned !== v.abandoned ||
        prev.decay !== v.decay ||
        prev.squatted !== v.squatted ||
        prev.state !== 'done' ||
        prev.variant !== v.variant ||
        prev.heritage !== v.heritage ||
        prev.level !== v.level ||
        prev.kind !== v.kind ||
        !!prev.neighbors?.left !== !!v.neighbors?.left ||
        !!prev.neighbors?.right !== !!v.neighbors?.right;

      const wasWork = this.works.get(v.id);
      if (wasWork) { wasWork.dispose(this.group); this.works.delete(v.id); }
      const isBoosting = this.boosting.has(v.id);

      if (useProc) {
        const needBuild = changed || (!e.procChunk && !isBoosting);
        if (needBuild) {
          this.removeFromChunk(v.id);
          const targetLod = this.initialLodFor(v);
          const { mapped, data } = buildAdaptedBuilding(v, targetLod);
          this.applyAdaptedMeta(e, targetLod, mapped, data);

          if (prev && prev.state !== 'done') {
            this.removeFromProcChunk(v.id);
            this.clearBoost(v.id);
            const built = buildProcgenStandaloneMesh(v, targetLod, this.procBoostMats.array);
            this.group.add(built.mesh);
            this.boosting.set(v.id, { mesh: built.mesh, t: 0, disposeGeo: true });
            return;
          }
          if (isBoosting) this.clearBoost(v.id);
          this.placeInProcChunk(e, data);
        }
      } else {
        const needGeo = !e.geo || changed || (!e.chunk && !isBoosting);
        if (needGeo) {
          this.removeFromProcChunk(v.id);
          const r = buildingGeometry(v);
          e.geo?.dispose();
          e.geo = r.geo;
          e.actualHeight = v.height;
          e.actualFloors = v.floors;
          e.smoke = r.smoke;
          e.blades = r.blades;
          e.lights = r.lights;
          this.beaconDirty = true;
          this.setRotors(v.id, r.blades);
          if (prev && prev.state !== 'done') {
            this.clearBoost(v.id);
            const m = new THREE.Mesh(e.geo, this.boostMat);
            m.castShadow = true;
            m.receiveShadow = true;
            this.group.add(m);
            this.boosting.set(v.id, { mesh: m, t: 0, disposeGeo: false });
            this.removeFromChunk(v.id);
            return;
          }
          if (isBoosting) this.clearBoost(v.id);
          this.placeInChunk(v.id);
        }
      }
    } else {
      this.removeFromChunk(v.id);
      this.removeFromProcChunk(v.id);
      this.clearBoost(v.id);
      if (e.lights.length || e.blades.length || e.smoke.length) {
        e.smoke = [];
        e.blades = [];
        e.lights = [];
        this.setRotors(v.id, []);
        this.beaconDirty = true;
      }
      let w = this.works.get(v.id);
      if (!w) {
        w = new ConstructionVisual(v, this.material);
        this.works.set(v.id, w);
        this.group.add(w.group);
      }
      w.view = v;
      e.actualHeight = w.actualHeight;
      e.actualFloors = w.actualFloors;
      if (v.state === 'demolishing' && !w.demo) {
        if (useProc) {
          const built = buildProcgenStandaloneMesh({ ...v, state: 'done' }, 1, this.procMats.array);
          w.startDemolitionMesh(built.mesh, built.meta.height, true);
        } else {
          w.startDemolition(e.geo ?? buildingGeometry({ ...v, state: 'done' }).geo, this.material, false);
        }
        e.actualHeight = w.actualHeight;
      }
    }
  }

  private clearBoost(id: number) {
    const bo = this.boosting.get(id);
    if (!bo) return;
    this.group.remove(bo.mesh);
    if (bo.disposeGeo) bo.mesh.geometry.dispose();
    this.boosting.delete(id);
  }

  private applyAdaptedMeta(e: Entry, lod: Lod, mapped: MappedBuilding, data: AdaptedBuildingData) {
    e.lod = lod;
    e.sx = mapped.fit.sx;
    e.sz = mapped.fit.sz;
    e.rotationY = mapped.rotationY;
    e.actualHeight = data.meta.height;
    e.actualFloors = data.meta.floors;
    const wa = extractWorldAnchors(data.anchors, e.view, e.sx, e.sz, e.rotationY);
    e.smoke = wa.smoke;
    e.blades = wa.blades;
    e.lights = wa.lights;
    this.beaconDirty = true;
    this.setRotors(e.view.id, wa.blades);
  }

  remove(id: number) {
    this.removeFromChunk(id);
    this.removeFromProcChunk(id);
    const w = this.works.get(id);
    if (w) { w.dispose(this.group); this.works.delete(id); }
    this.clearBoost(id);
    this.setRotors(id, []);
    const e = this.entries.get(id);
    e?.geo?.dispose();
    this.entries.delete(id);
    this.beaconDirty = true;
  }

  private initialLodFor(v: BuildingView): Lod {
    if (!Number.isFinite(this.lastCamPos.x)) return 2;
    const d = Math.hypot(this.lastCamPos.x - v.x, this.lastCamPos.y - v.y, this.lastCamPos.z - v.z);
    return d < LOD_DIST_0 ? 0 : d < LOD_DIST_1 ? 1 : 2;
  }

  private setRotors(id: number, blades: number[]) {
    const old = this.rotors.get(id);
    if (old) for (const r of old) this.group.remove(r);
    this.rotors.delete(id);
    if (!blades.length) return;
    const entry = this.entries.get(id);
    if (!entry) return;
    const arr: THREE.Group[] = [];
    const rotY = entry.proc ? entry.rotationY : entry.view.angle;
    for (let i = 0; i < blades.length; i += 4) {
      const g = new THREE.Group();
      const m = new THREE.Mesh(this.rotorGeo, this.rotorMat);
      m.scale.setScalar(blades[i + 3]);
      g.add(m);
      g.position.set(blades[i], blades[i + 1], blades[i + 2]);
      g.rotation.y = rotY;
      this.group.add(g);
      arr.push(g);
    }
    this.rotors.set(id, arr);
  }

  /* ------------------------------------------------ legacy 300×300 m chunks */

  private legacyKey(v: BuildingView) { return `${Math.floor(v.x / LEGACY_CHUNK)},${Math.floor(v.z / LEGACY_CHUNK)}`; }

  private placeInChunk(id: number) {
    const e = this.entries.get(id)!;
    const k = this.legacyKey(e.view);
    if (e.chunk && e.chunk !== k) this.removeFromChunk(id);
    let c = this.chunks.get(k);
    if (!c) { c = { mesh: null, ids: new Set(), dirty: true, ranges: [] }; this.chunks.set(k, c); }
    c.ids.add(id);
    c.dirty = true;
    e.chunk = k;
  }

  private removeFromChunk(id: number) {
    const e = this.entries.get(id);
    if (!e || !e.chunk) return;
    const c = this.chunks.get(e.chunk);
    if (c) { c.ids.delete(id); c.dirty = true; }
    e.chunk = null;
  }

  private rebuildChunk(c: LegacyChunk) {
    c.dirty = false;
    if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
    const geos: THREE.BufferGeometry[] = [];
    c.ranges = [];
    let v = 0;
    for (const id of c.ids) {
      const e = this.entries.get(id);
      if (!e?.geo) continue;
      geos.push(e.geo);
      const n = e.geo.attributes.position.count;
      c.ranges.push({ start: v, end: v + n, id });
      v += n;
    }
    if (!geos.length) return;
    const merged = mergeGeometries(geos, false);
    if (!merged) return;
    const m = new THREE.Mesh(merged, this.material);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.chunk = c;
    m.name = 'bchunk';
    this.group.add(m);
    c.mesh = m;
  }

  /* --------------------------------------- procgen global BatchedMesh (≤ 4 draw calls city-wide) */

  private procKey(_v: BuildingView) { return 'global'; }

  private getOrCreateProcChunk(key: string): ProcChunk {
    let pc = this.procChunks.get(key);
    if (!pc) {
      pc = { key, batches: new Map(), entries: new Set() };
      this.procChunks.set(key, pc);
    }
    return pc;
  }

  private batchFor(pc: ProcChunk, g: MatGroup, needVerts: number): ProcBatch {
    let b = pc.batches.get(g);
    if (!b) {
      const defaultVerts = g === 'base' ? 524288 : g === 'neon' ? 32768 : 131072;
      const initVerts = Math.max(needVerts * 2, defaultVerts);
      const initCount = g === 'neon' ? 512 : 2048;
      const mesh = new THREE.BatchedMesh(initCount, initVerts, 0, this.procMats[g]);
      mesh.name = `pchunk-${pc.key}-${g}`;
      mesh.castShadow = g !== 'neon';
      mesh.receiveShadow = true;
      mesh.perObjectFrustumCulled = true;
      b = { mesh, geoms: new Map(), ids: [], maxVerts: initVerts };
      mesh.userData.procBatch = b;
      pc.batches.set(g, b);
      this.group.add(mesh);
    }
    return b;
  }

  private acquireProcGeom(pc: ProcChunk, g: MatGroup, key: string, data: AdaptedBuildingData): number {
    const arr = data.arrays[g];
    const b = this.batchFor(pc, g, arr.position.length / 3);
    const hit = b.geoms.get(key);
    if (hit) {
      hit.refs++;
      return hit.gid;
    }
    const geom = groupToGeometry(arr);
    const need = geom.getAttribute('position').count;
    const mesh = b.mesh;
    if (mesh.unusedVertexCount < need) {
      mesh.optimize();
      if (mesh.unusedVertexCount < need) {
        const used = b.maxVerts - mesh.unusedVertexCount;
        b.maxVerts = Math.ceil((used + need) * 1.6);
        mesh.setGeometrySize(b.maxVerts, 0);
      }
    }
    const gid = mesh.addGeometry(geom);
    geom.dispose();
    b.geoms.set(key, { gid, refs: 1 });
    return gid;
  }

  private releaseProcGeom(pc: ProcChunk, g: MatGroup, key: string): void {
    const b = pc.batches.get(g);
    const ref = b?.geoms.get(key);
    if (!b || !ref) return;
    if (--ref.refs > 0) return;
    b.mesh.deleteGeometry(ref.gid);
    b.geoms.delete(key);
  }

  private setProcMatrix(mesh: THREE.BatchedMesh, instId: number, e: Entry): void {
    _pos.set(e.view.x, e.view.y, e.view.z);
    _quat.setFromEuler(_euler.set(0, e.rotationY, 0));
    _scale.set(e.sx, 1, e.sz);
    mesh.setMatrixAt(instId, _mat.compose(_pos, _quat, _scale));
  }

  private placeInProcChunk(e: Entry, data: AdaptedBuildingData): void {
    const nextChunkKey = this.procKey(e.view);
    if (e.procChunk && e.procChunk !== nextChunkKey) {
      this.removeFromProcChunk(e.view.id);
    }
    const pc = this.getOrCreateProcChunk(nextChunkKey);
    const oldKey = e.procKey;
    const newKey = data.cacheKey;
    const sameGeom = e.procChunk === nextChunkKey && oldKey === newKey;

    if (sameGeom) {
      for (const g of MAT_GROUPS) {
        const instId = e.inst[g];
        if (instId !== undefined) this.setProcMatrix(pc.batches.get(g)!.mesh, instId, e);
      }
      this.invalidateProcBounds(pc);
      return;
    }

    for (const g of MAT_GROUPS) {
      const hasAfter = data.arrays[g].position.length > 0;
      const oldInst = e.inst[g];
      if (hasAfter) {
        const gid = this.acquireProcGeom(pc, g, newKey, data);
        const batch = pc.batches.get(g)!;
        if (oldInst !== undefined) {
          batch.mesh.setGeometryIdAt(oldInst, gid);
          this.setProcMatrix(batch.mesh, oldInst, e);
        } else {
          if (batch.mesh.instanceCount >= batch.mesh.maxInstanceCount) {
            batch.mesh.setInstanceCount(Math.ceil(batch.mesh.maxInstanceCount * 1.5) + 16);
          }
          const instId = batch.mesh.addInstance(gid);
          this.setProcMatrix(batch.mesh, instId, e);
          batch.ids[instId] = e.view.id;
          e.inst[g] = instId;
        }
      } else if (oldInst !== undefined) {
        const batch = pc.batches.get(g)!;
        batch.mesh.deleteInstance(oldInst);
        batch.ids[oldInst] = undefined;
        delete e.inst[g];
      }
      if (oldKey && oldInst !== undefined) {
        this.releaseProcGeom(pc, g, oldKey);
      }
    }

    e.procChunk = nextChunkKey;
    e.procKey = newKey;
    pc.entries.add(e.view.id);
    this.invalidateProcBounds(pc);
  }

  private removeFromProcChunk(id: number): void {
    const e = this.entries.get(id);
    if (!e || !e.procChunk) return;
    const pc = this.procChunks.get(e.procChunk);
    if (pc) {
      for (const g of MAT_GROUPS) {
        const instId = e.inst[g];
        if (instId === undefined) continue;
        const batch = pc.batches.get(g);
        if (batch) {
          batch.mesh.deleteInstance(instId);
          batch.ids[instId] = undefined;
        }
        if (e.procKey) this.releaseProcGeom(pc, g, e.procKey);
        delete e.inst[g];
      }
      pc.entries.delete(id);
      if (pc.entries.size === 0) {
        for (const b of pc.batches.values()) {
          this.group.remove(b.mesh);
          b.mesh.dispose();
        }
        pc.batches.clear();
        this.procChunks.delete(e.procChunk);
      } else {
        this.invalidateProcBounds(pc);
      }
    }
    e.procChunk = null;
    e.procKey = '';
  }

  private invalidateProcBounds(pc: ProcChunk): void {
    for (const b of pc.batches.values()) {
      b.mesh.boundingSphere = null;
      b.mesh.boundingBox = null;
    }
  }

  /**
   * Distance-based 3-tier LOD sweep (`LOD0 < 135m`, `LOD1 < 310m`, `LOD2 >= 310m`, 5% hysteresis).
   * On large camera cuts (> 40 m jump or first frame), immediately converges all nearby buildings so captures/cuts are sharp;
   * during smooth camera movement, caps upgrades per tick to keep frame times flat.
   */
  syncLod(camera: THREE.Camera, forceFull = false): number {
    camera.updateMatrixWorld();
    const cp = _camPos.setFromMatrixPosition(camera.matrixWorld);
    const jumpDist = Number.isFinite(this.lastCamPos.x) ? cp.distanceTo(this.lastCamPos) : Infinity;
    const cameraCut = forceFull || jumpDist > 40;
    if (!cameraCut && this.t - this.lastLodSweep < 0.2 && jumpDist < 12) return 0;

    this.lastCamPos.copy(cp);
    this.lastLodSweep = this.t;

    const procList: Entry[] = [];
    for (const e of this.entries.values()) {
      if (e.proc && e.procChunk && e.view.state === 'done' && !this.boosting.has(e.view.id)) procList.push(e);
    }
    if (!procList.length) return 0;

    const maxSwaps = cameraCut ? procList.length : 32;
    let changed = 0;
    const n = procList.length;
    const start = cameraCut ? 0 : this.lodCursor % n;

    for (let k = 0; k < n && changed < maxSwaps; k++) {
      const e = procList[(start + k) % n];
      const d = Math.hypot(cp.x - e.view.x, cp.y - e.view.y, cp.z - e.view.z);
      const cur = e.lod;
      const lodAt = (scale: number): Lod => (d < LOD_DIST_0 * scale ? 0 : d < LOD_DIST_1 * scale ? 1 : 2);
      const want = lodAt(1);
      if (want === cur) continue;
      if (!cameraCut) {
        const confirm = want > cur ? lodAt(1 / 1.05) : lodAt(1.05);
        if (confirm !== want) continue;
      }
      const { mapped, data } = buildAdaptedBuilding(e.view, want);
      this.applyAdaptedMeta(e, want, mapped, data);
      this.placeInProcChunk(e, data);
      changed++;
      if (!cameraCut) this.lodCursor = (start + k + 1) % n;
    }
    return changed;
  }

  /** Returns building id for a raycast hit on a legacy chunk, BatchedMesh macro-chunk, or construction mesh. */
  pick(hit: THREE.Intersection): number | null {
    const obj = hit.object as THREE.Mesh;
    if (obj.userData.procBatch && hit.batchId !== undefined) {
      const b = obj.userData.procBatch as ProcBatch;
      return b.ids[hit.batchId] ?? null;
    }
    if (obj.userData.chunk && hit.face) {
      const c = obj.userData.chunk as LegacyChunk;
      const vi = hit.face.a;
      for (const r of c.ranges) if (vi >= r.start && vi < r.end) return r.id;
    }
    let o: THREE.Object3D | null = obj;
    while (o) { if (o.userData.bid) return o.userData.bid; o = o.parent; }
    for (const [id, b] of this.boosting) if (b.mesh === obj) return id;
    return null;
  }

  pickables(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const pc of this.procChunks.values()) for (const b of pc.batches.values()) out.push(b.mesh);
    for (const c of this.chunks.values()) if (c.mesh) out.push(c.mesh);
    for (const w of this.works.values()) out.push(w.group);
    for (const b of this.boosting.values()) out.push(b.mesh);
    return out;
  }

  update(dt: number, simDt: number, night: number, camera?: THREE.Camera) {
    this.t += dt;
    let rebuilt = 0;
    for (const c of this.chunks.values()) if (c.dirty && rebuilt < 2) { this.rebuildChunk(c); rebuilt++; }
    if (camera) this.syncLod(camera);

    for (const [id, b] of this.boosting) {
      b.t += dt;
      this.uBoost.value = Math.min(1, b.t / 2.5);
      if (b.t > 3) {
        this.clearBoost(id);
        const e = this.entries.get(id);
        if (e && e.view.state === 'done') {
          if (e.proc) {
            const targetLod = this.initialLodFor(e.view);
            const { mapped, data } = buildAdaptedBuilding(e.view, targetLod);
            this.applyAdaptedMeta(e, targetLod, mapped, data);
            this.placeInProcChunk(e, data);
          } else {
            this.placeInChunk(id);
          }
        }
      }
    }

    for (const w of this.works.values()) w.update(dt, this.t, this.dustP);
    // rotors
    for (const arr of this.rotors.values()) for (const r of arr) r.children[0].rotation.z += dt * (0.8 + U.uWind.value * 1.5) * Math.min(4, 1 + simDt);
    // smoke from active chimneys + fires
    for (const e of this.entries.values()) {
      const v = e.view;
      if (v.state === 'done' && !v.abandoned && e.smoke.length) {
        const rate = KINDS[v.kind].cat === 'power' || KINDS[v.kind].cat === 'ind' ? 1 : 0.4;
        for (let i = 0; i < e.smoke.length; i += 3) {
          if (Math.random() < dt * 3 * rate) {
            const sh = 0.6 + Math.random() * 0.25;
            const big = v.kind === 'thermalPlant' || v.kind === 'nuclearPlant';
            this.smokeP.emit(e.smoke[i], e.smoke[i + 1], e.smoke[i + 2], (Math.random() - 0.5) * 0.6, 2 + Math.random(), (Math.random() - 0.5) * 0.6, 14, big ? 9 : 4, sh, sh, sh * 1.02, big ? 0.55 : 0.4, big ? 2.2 : 1.1);
          }
        }
      }
      if (v.fire > 0) {
        const top = v.y + e.actualHeight;
        for (let k = 0; k < 3; k++) {
          if (Math.random() < dt * 20 * v.fire) {
            const ox = (Math.random() - 0.5) * v.w * 0.6, oz = (Math.random() - 0.5) * v.d * 0.6;
            this.glowP.emit(v.x + ox, v.y + e.actualHeight * (0.6 + Math.random() * 0.4), v.z + oz, 0, 3 + Math.random() * 3, 0, 1.2, 4 + Math.random() * 3, 1, 0.45 + Math.random() * 0.3, 0.1, 0.9, -1.5);
            this.smokeP.emit(v.x + ox, top + 2, v.z + oz, 0, 4, 0, 10, 6, 0.18, 0.17, 0.16, 0.6, 2.5);
          }
        }
      }
    }
    if (this.beaconDirty) this.rebuildBeacons();
    (this.beacons.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.2 * (1 - night), 0.1).multiplyScalar(0.3 + 0.7 * (Math.sin(this.t * 3) > 0 ? 1 : 0.2));
  }

  private rebuildBeacons() {
    this.beaconDirty = false;
    const m = new THREE.Matrix4();
    let n = 0;
    for (const e of this.entries.values()) {
      for (let i = 0; i < e.lights.length && n < 2000; i += 3) {
        m.makeTranslation(e.lights[i], e.lights[i + 1], e.lights[i + 2]);
        this.beacons.setMatrixAt(n++, m);
      }
    }
    this.beacons.count = n;
    this.beacons.instanceMatrix.needsUpdate = true;
  }

  heightAtBuilding(id: number): number {
    const e = this.entries.get(id);
    return e ? e.view.y + e.actualHeight : 0;
  }

  stats(): BuildingsLayerStats {
    let procgen = 0, legacy = 0, procDrawCalls = 0, procUniqueGeoms = 0, procInstances = 0, legacyDrawCalls = 0;
    const lodCounts: [number, number, number] = [0, 0, 0];
    for (const e of this.entries.values()) {
      if (e.proc) { procgen++; lodCounts[e.lod]++; }
      else legacy++;
    }
    for (const pc of this.procChunks.values()) {
      procDrawCalls += pc.batches.size;
      for (const b of pc.batches.values()) {
        procUniqueGeoms += b.geoms.size;
        procInstances += b.mesh.instanceCount;
      }
    }
    for (const c of this.chunks.values()) if (c.mesh) legacyDrawCalls++;
    return {
      total: this.entries.size,
      procgen,
      legacy,
      procChunks: this.procChunks.size,
      procBatches: procDrawCalls,
      procDrawCalls,
      procUniqueGeoms,
      procInstances,
      legacyDrawCalls,
      lodCounts,
    };
  }
}

/** Animated construction site: lot staking, earthwork, foundation, floor-by-floor structure with tower crane, facade, lights. */
class ConstructionVisual {
  group = new THREE.Group();
  view: BuildingView;
  actualHeight: number;
  actualFloors: number;
  private skeleton: THREE.Mesh;
  private skelMat: THREE.MeshStandardMaterial;
  private facade: THREE.Mesh;
  private facadeMats: THREE.Material[] = [];
  private scaffold: THREE.Mesh;
  private site: THREE.Mesh;
  private crane: THREE.Group | null = null;
  private jib: THREE.Group | null = null;
  private hook: THREE.Mesh | null = null;
  private load: THREE.Mesh | null = null;
  private mast: THREE.Mesh | null = null;
  private slab: THREE.Mesh;
  private skelPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  private facPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  demo: { mesh: THREE.Mesh; debris: THREE.Mesh; ownMeshGeo: boolean } | null = null;
  private digger: THREE.Mesh;
  private flH: number;

  constructor(v: BuildingView, baseMat: THREE.MeshStandardMaterial) {
    this.view = v;
    this.group.userData.bid = v.id;

    // Build finished facade first so procgen's true height & floors drive crane, skeleton, scaffold, and clip planes
    const useProc = isProcgenKind(v.kind);
    if (useProc) {
      const clipMats = createProcgenMaterials({ clippingPlanes: [this.facPlane], suffix: '-clip' });
      this.facadeMats = clipMats.array;
      const built = buildProcgenStandaloneMesh({ ...v, state: 'done' }, 1, clipMats.array);
      this.facade = built.mesh;
      this.actualHeight = Math.max(3, built.meta.height);
      this.actualFloors = Math.max(1, built.meta.floors);
    } else {
      const fm = baseMat.clone();
      fm.onBeforeCompile = baseMat.onBeforeCompile;
      fm.clippingPlanes = [this.facPlane];
      this.facadeMats = [fm];
      this.facade = new THREE.Mesh(buildingGeometry({ ...v, state: 'done' }).geo, fm);
      this.facade.castShadow = true;
      this.actualHeight = Math.max(3, v.height);
      this.actualFloors = Math.max(1, v.floors);
    }

    // lot / earthwork (with foundation skirt so construction pads on slopes never float)
    const sg = new GB();
    sg.setTransform(v.x, v.y, v.z, v.angle);
    sg.box(0, -10.0, 0, v.w + 1, 10.05, v.d + 1, new THREE.Color(0x887862), 0, { top: new THREE.Color(0x9a7a55), noBottom: true });
    const tape = new THREE.Color(0xff7a1a);
    sg.box(0, 0, -v.d / 2 - 0.6, v.w + 1.2, 0.9, 0.08, tape); sg.box(0, 0, v.d / 2 + 0.6, v.w + 1.2, 0.9, 0.08, tape);
    sg.box(-v.w / 2 - 0.6, 0, 0, 0.08, 0.9, v.d + 1.2, tape); sg.box(v.w / 2 + 0.6, 0, 0, 0.08, 0.9, v.d + 1.2, tape);
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sg.box(px * (v.w / 2 + 0.6), 0, pz * (v.d / 2 + 0.6), 0.2, 1.4, 0.2, new THREE.Color(0xffffff));
    sg.box(v.w / 2 - 2, 0, v.d / 2 - 2, 2.4, 2.6, 4.5, new THREE.Color(0xe8e2d0)); // site office
    sg.pyramid(-v.w / 3, 0, v.d / 3, 5, 5, 2.2, new THREE.Color(0x8a6a45)); // dirt pile
    this.site = new THREE.Mesh(sg.toGeometry(false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    this.site.receiveShadow = true;
    this.group.add(this.site);
    // digger
    const dg = new GB();
    dg.box(0, 0, 0, 2.4, 1.6, 3.4, new THREE.Color(0xf0b020));
    dg.box(0, 1.6, -0.4, 1.8, 1.4, 1.8, new THREE.Color(0xf0b020));
    dg.box(0, 1.4, 2.6, 0.4, 0.4, 3, new THREE.Color(0xd09010));
    this.digger = new THREE.Mesh(dg.toGeometry(false), new THREE.MeshStandardMaterial({ vertexColors: true }));
    this.digger.castShadow = true;
    this.group.add(this.digger);
    // slab
    const slabG = new THREE.BoxGeometry(v.w - 1, 1, v.d - 1);
    slabG.translate(0, 0.5, 0);
    this.slab = new THREE.Mesh(slabG, new THREE.MeshStandardMaterial({ color: 0xa8a49c, roughness: 0.9 }));
    this.slab.position.set(v.x, v.y, v.z);
    this.slab.rotation.y = -v.angle;
    this.slab.scale.y = 0.01;
    this.group.add(this.slab);
    // skeleton: slabs + columns for every floor
    this.flH = this.actualHeight / Math.max(1, this.actualFloors);
    const kg = new GB();
    kg.setTransform(v.x, v.y, v.z, v.angle);
    const conc = new THREE.Color(0xb9b5ad), rebar = new THREE.Color(0x6a5a50);
    const fw = Math.max(4, v.w * 0.8), fd = Math.max(4, v.d * 0.75);
    const isBig = KINDS[v.kind].cat === 'ind' || v.w > 40;
    const nCol = isBig ? 5 : 3;
    for (let f = 0; f < Math.max(1, this.actualFloors); f++) {
      const y = f * this.flH;
      for (let i = 0; i < nCol; i++) for (let k = 0; k < nCol; k++) {
        kg.box(-fw / 2 + (i * fw) / (nCol - 1), y, -fd / 2 + (k * fd) / (nCol - 1), 0.5, this.flH, 0.5, f % 2 ? conc : rebar);
      }
      kg.box(0, y + this.flH - 0.3, 0, fw + 0.4, 0.3, fd + 0.4, conc);
    }
    this.skelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, clippingPlanes: [this.skelPlane] });
    this.skeleton = new THREE.Mesh(kg.toGeometry(false), this.skelMat);
    this.skeleton.castShadow = true;
    this.group.add(this.skeleton);
    // final facade (revealed bottom-up)
    this.group.add(this.facade);
    // scaffold (semi-transparent net)
    const scG = new THREE.BoxGeometry(fw + 2.4, 1, fd + 2.4);
    scG.translate(0, 0.5, 0);
    this.scaffold = new THREE.Mesh(scG, new THREE.MeshStandardMaterial({ color: 0x3fa04a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    this.scaffold.position.set(v.x, v.y, v.z);
    this.scaffold.rotation.y = -v.angle;
    this.group.add(this.scaffold);
    // tower crane for taller buildings
    if (this.actualHeight > 9) this.makeCrane(v);
  }

  private makeCrane(v: BuildingView) {
    const crane = new THREE.Group();
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.6 });
    const mastG = new THREE.BoxGeometry(1.6, 1, 1.6); mastG.translate(0, 0.5, 0);
    this.mast = new THREE.Mesh(mastG, yellow);
    this.mast.castShadow = true;
    crane.add(this.mast);
    const jib = new THREE.Group();
    const L = Math.max(22, Math.max(v.w, v.d) * 1.1);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(L, 1.1, 1.1).translate(L / 2 - 6, 0, 0), yellow);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 2).translate(-6, -0.6, 0), new THREE.MeshStandardMaterial({ color: 0x777777 }));
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2).translate(0, -1.5, 1.6), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    const apex = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 4).translate(0, 3, 0), yellow);
    jib.add(arm, counter, cab, apex);
    arm.castShadow = true;
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1, 0.15).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    hook.position.x = L * 0.5;
    const load = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x8a6a45 }));
    jib.add(hook, load);
    this.hook = hook;
    this.load = load;
    crane.add(jib);
    this.jib = jib;
    const ca = Math.cos(v.angle), sa = Math.sin(v.angle);
    const ox = v.w / 2 + 3, oz = -v.d / 2 + 2;
    crane.position.set(v.x + ox * ca - oz * sa, v.y, v.z + ox * sa + oz * ca);
    this.crane = crane;
    this.group.add(crane);
  }

  startDemolition(geo: THREE.BufferGeometry, mat: THREE.Material, ownMeshGeo = false) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    this.startDemolitionMesh(mesh, this.actualHeight, ownMeshGeo);
  }

  private disposeGroupContents() {
    const disposedMats = new Set<THREE.Material>();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const isSharedDemo = this.demo && m === this.demo.mesh;
      if (m.geometry && (!isSharedDemo || this.demo!.ownMeshGeo)) {
        m.geometry.dispose();
      }
      // Dispose construction/debris-owned materials without touching shared layer materials on demo.mesh
      if (!isSharedDemo) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      }
    });
    for (const mat of this.facadeMats) {
      if (!disposedMats.has(mat)) {
        disposedMats.add(mat);
        mat.dispose();
      }
    }
    this.facadeMats = [];
    this.group.clear();
  }

  startDemolitionMesh(mesh: THREE.Mesh, height: number, ownMeshGeo: boolean) {
    this.disposeGroupContents();
    this.actualHeight = Math.max(3, height);
    const v = this.view;
    const debG = new GB();
    debG.setTransform(v.x, v.y, v.z, v.angle);
    for (let i = 0; i < 5; i++) debG.pyramid((i - 2) * v.w / 6, 0, ((i * 7) % 5 - 2) * v.d / 8, v.w / 2.5, v.d / 2.5, 1 + Math.min(6, this.actualHeight / 8), new THREE.Color([0x9a948a, 0x8a8478, 0xa8a094][i % 3]));
    const debris = new THREE.Mesh(debG.toGeometry(false), new THREE.MeshStandardMaterial({ vertexColors: true }));
    debris.scale.y = 0.01;
    this.group.add(mesh, debris);
    this.demo = { mesh, debris, ownMeshGeo };
  }

  update(dt: number, t: number, dust: Particles) {
    const v = this.view;
    if (this.demo) {
      const p = v.progress;
      const fall = Math.min(1, Math.max(0, (p - 0.15) / 0.6));
      const m = this.demo.mesh;
      const sy = Math.max(0.02, 1 - fall * fall);
      m.scale.y = sy;
      if (isProcgenKind(v.kind)) {
        m.position.y = v.y;
        m.position.x = v.x + (Math.random() - 0.5) * 0.3 * (fall > 0 && fall < 1 ? 1 : 0);
      } else {
        m.position.y = v.y * (1 - sy);
        m.position.x = (Math.random() - 0.5) * 0.3 * (fall > 0 && fall < 1 ? 1 : 0);
      }
      this.demo.debris.scale.y = Math.min(1, fall * 1.3);
      this.demo.debris.position.y = v.y * (1 - this.demo.debris.scale.y);
      if (fall > 0 && fall < 1 && Math.random() < dt * 40) {
        const r = Math.max(v.w, v.d) * 0.6;
        dust.emit(v.x + (Math.random() - 0.5) * r, v.y + Math.random() * this.actualHeight * (1 - fall), v.z + (Math.random() - 0.5) * r, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, 6, 6 + Math.random() * 6, 0.75, 0.7, 0.62, 0.5, 3);
      }
      return;
    }
    const p = v.progress;
    const H = this.actualHeight;
    const sitePhase = p < 0.22;
    this.digger.visible = sitePhase;
    if (sitePhase) {
      const ang = t * 0.5;
      const ca = Math.cos(v.angle), sa = Math.sin(v.angle);
      const lx = Math.cos(ang) * v.w * 0.25, lz = Math.sin(ang * 1.3) * v.d * 0.25;
      this.digger.position.set(v.x + lx * ca - lz * sa, v.y + 0.1, v.z + lx * sa + lz * ca);
      this.digger.rotation.y = -v.angle + ang;
      if (Math.random() < dt * 4) dust.emit(this.digger.position.x, v.y + 0.5, this.digger.position.z, (Math.random() - 0.5), 0.8, (Math.random() - 0.5), 3, 3, 0.65, 0.55, 0.42, 0.45, 1.5);
    }
    this.slab.scale.y = Math.max(0.01, Math.min(1, (p - 0.08) / 0.14));
    this.slab.visible = p > 0.08;
    // structure grows one floor at a time
    const sFrac = Math.min(1, Math.max(0, (p - 0.22) / 0.5));
    const floorsUp = Math.ceil(sFrac * this.actualFloors);
    const structTop = v.y + floorsUp * this.flH;
    this.skelPlane.constant = sFrac <= 0 ? v.y - 1 : structTop + 0.01;
    this.skeleton.visible = p > 0.22;
    const fFrac = Math.min(1, Math.max(0, (p - 0.72) / 0.28));
    this.facPlane.constant = fFrac <= 0 ? v.y - 50 : v.y + H * 1.15 * fFrac;
    this.facade.visible = p > 0.72;
    const scH = Math.max(0.1, (p < 0.72 ? floorsUp * this.flH : H * (1 - fFrac * 0.7)) + 1.5);
    this.scaffold.scale.y = scH;
    this.scaffold.visible = p > 0.22 && fFrac < 0.95;
    if (this.crane && this.mast && this.jib && this.hook) {
      const top = Math.max(12, (p < 0.72 ? floorsUp * this.flH : H) + 10);
      this.mast.scale.y = top;
      this.jib.position.y = top;
      this.jib.rotation.y = Math.sin(t * 0.25 + v.id) * 1.6;
      const hl = 4 + (Math.sin(t * 0.7 + v.id * 3) * 0.5 + 0.5) * (top - 6);
      this.hook.scale.y = hl;
      this.hook.position.x = 8 + (Math.sin(t * 0.3 + v.id) * 0.5 + 0.5) * 12;
      if (this.load) this.load.position.set(this.hook.position.x, -hl - 0.4, 0);
      this.crane.visible = fFrac < 0.9 && !v.stalled;
      if (v.stalled) this.jib.rotation.y = 0.4;
    }
  }

  dispose(parent: THREE.Group) {
    parent.remove(this.group);
    this.disposeGroupContents();
  }
}
