import { BatchedMesh, BufferGeometry, Euler, Group, LOD, Matrix4, Mesh, Quaternion, Vector3, type Camera } from 'three';
import { buildBuildingData, buildLods, type BuildingData } from './build';
import { LruCache } from './lru';
import { arraysToGeometry, groupToGeometry, MAT_GROUPS, type MatGroup } from './geom/MeshBuilder';
import { getMaterials, materialFor } from './materials';
import { resolveParams } from './resolve';
import type { Anchor, BuildingMeta, BuildingParams, Lod, ResolvedParams } from './types';

export * from './types';
export { resolveParams, specInfo, specializationsOf, ZONE_SPECS } from './resolve';
export { STYLES, STYLE_IDS } from './styles';
export { darknessAt, getMaterials, nightValue, setNight } from './materials';
export { eligibleLevel } from './capacity';
export { allArchetypes, registerArchetypes, type Archetype } from './catalog';
export {
  buildBuildingData, buildLods, clearPlanCache, GENERATOR_VERSION, lotKey, planCacheInfo, setPlanCacheLimit,
  type BuildingData, type BuildingLods,
} from './build';
export { LruCache } from './lru';
export { geometryBytes, MeshBuilder } from './geom/MeshBuilder';

export interface BuildingResult {
  geometry: BufferGeometry;
  /** Mesh pronta, com os materiais compartilhados (um por grupo). */
  object: Mesh;
  meta: BuildingMeta;
  params: ResolvedParams;
}


/** Os três LODs prontos para a cena, num `THREE.LOD` que troca pela distância. */
export interface BuildingLodResult {
  /** `THREE.LOD` com os níveis 0/1/2 nas distâncias pedidas. */
  object: LOD;
  /** Resultado de cada LOD (geometria e Mesh próprias). */
  levels: [BuildingResult, BuildingResult, BuildingResult];
  /** Meta canônica (LOD0). */
  meta: BuildingMeta;
  params: ResolvedParams;
}

export interface GenerateOptions {
  /** Usar o cache LRU de dados (padrão true). */
  cache?: boolean;
  /** Gerar os 3 LODs de uma vez (um único plano) e devolver um `THREE.LOD`. */
  lods?: boolean;
  /** Distâncias de troca LOD0→1 e LOD1→2 (padrão [60, 160] m), com `lods: true`. */
  distances?: [number, number];
}

/* -------------------------------------------------------------- cache */

const cache = new LruCache<string, BuildingData>(512);

/** Chave estável: dois lotes com a mesma chave geram exatamente o mesmo edifício. */
export function buildingKey(params: BuildingParams): string {
  return keyOf(resolveParams(params));
}

function keyOf(p: ResolvedParams): string {
  return JSON.stringify([
    p.zone, p.specialization, p.density, p.level, p.visualLevel, p.footprint.w, p.footprint.d, p.style, p.seed,
    p.subtype, p.policies, p.neighbors, p.lod, p.ground, p.cellSize, p.season, p.corner, p.frontage, p.sidewalk, p.skipPeople,
  ]);
}

/** Dados de um edifício, pelo cache LRU (uma leitura renova a entrada). */
export function getBuildingData(params: BuildingParams, useCache = true): BuildingData {
  if (!useCache) return buildBuildingData(params);
  const key = buildingKey(params);
  let data = cache.get(key);
  if (!data) {
    data = buildBuildingData(params);
    cache.set(key, data);
  }
  return data;
}

/** Os 3 LODs pelo cache: se faltar algum, monta os três com um único plano (`buildLods`). */
export function getLodsData(params: BuildingParams, useCache = true): [BuildingData, BuildingData, BuildingData] {
  if (!useCache) return buildLods(params).lods;
  const p = resolveParams({ ...params, lod: 0 });
  const keys = ([0, 1, 2] as const).map((lod) => keyOf({ ...p, lod }));
  const hit = keys.map((k) => cache.get(k));
  if (hit.every(Boolean)) return hit as [BuildingData, BuildingData, BuildingData];
  const { lods } = buildLods(params);
  lods.forEach((d, i) => cache.set(keys[i], d));
  return lods;
}

export function setCacheLimit(n: number): void {
  cache.resize(n);
}

export function clearCache(): void {
  cache.clear();
}

/** Estado do cache de dados (chaves da menos para a mais recentemente usada). */
export function cacheInfo(): { size: number; max: number; keys: string[] } {
  return { size: cache.size, max: cache.max, keys: cache.keys() };
}

/* -------------------------------------------------------------- API principal */

function toResult(data: BuildingData): BuildingResult {
  const geometry = arraysToGeometry(data.arrays);
  const object = new Mesh(geometry, getMaterials().array);
  object.castShadow = true;
  object.receiveShadow = true;
  object.name = `${data.meta.archetypeName} (${data.params.seed})`;
  object.userData.meta = data.meta;
  return { geometry, object, meta: data.meta, params: data.params };
}

/** Gera um edifício pronto para a cena (origem no centro do lote, frente em +Z). */
export function generateBuilding(params: BuildingParams, opts: GenerateOptions & { lods: true }): BuildingLodResult;
export function generateBuilding(params: BuildingParams, opts?: GenerateOptions & { lods?: false }): BuildingResult;
export function generateBuilding(params: BuildingParams, opts?: GenerateOptions): BuildingResult | BuildingLodResult;
export function generateBuilding(params: BuildingParams, opts: GenerateOptions = {}): BuildingResult | BuildingLodResult {
  if (!opts.lods) return toResult(getBuildingData(params, opts.cache ?? true));
  const levels = getLodsData(params, opts.cache ?? true).map(toResult) as BuildingLodResult['levels'];
  const [d1, d2] = opts.distances ?? [60, 160];
  const object = new LOD();
  object.name = `${levels[0].meta.archetypeName} (${levels[0].params.seed}) LOD`;
  object.userData.meta = levels[0].meta;
  levels.forEach((r, i) => object.addLevel(r.object, [0, d1, d2][i]));
  return { object, levels, meta: levels[0].meta, params: levels[0].params };
}

/** Libera a geometria de um edifício (os materiais são compartilhados e não são liberados). */
export function disposeBuilding(result: BuildingResult | BuildingLodResult | Mesh): void {
  if ('levels' in result) {
    result.object.removeFromParent();
    for (const r of result.levels) disposeBuilding(r);
    return;
  }
  const mesh = 'object' in result ? result.object : result;
  mesh.removeFromParent();
  mesh.geometry.dispose();
}

/* -------------------------------------------------------------- âncoras no mundo */

/** Âncora no espaço do chunk (posição e eixo já girados e transladados pela entrada). */
export interface WorldAnchor extends Anchor {
  /** Lote de origem. */
  id: string | number;
  /** Posição no espaço do lote, antes da transformação da entrada. */
  local: [number, number, number];
  /** Rotação em Y da entrada (rad): some à rotação própria do efeito. */
  rotationY: number;
}

/**
 * Leva uma âncora do espaço do lote para o do chunk/mundo: gira `rotationY` em torno de Y
 * e soma `position` (a mesma transformação que o chunk aplica à instância).
 */
export function anchorToWorld(a: Anchor, position: [number, number, number], rotationY = 0, id: string | number = 0): WorldAnchor {
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  const [x, y, z] = a.pos;
  const out: WorldAnchor = {
    ...a, id, local: [x, y, z], rotationY,
    pos: [position[0] + c * x + s * z, position[1] + y, position[2] - s * x + c * z],
  };
  if (a.axis) {
    const [ax, ay, az] = a.axis;
    out.axis = [c * ax + s * az, ay, -s * ax + c * az];
  }
  return out;
}

/* -------------------------------------------------------------- chunk (BatchedMesh) */

const tmpV = new Vector3();

export interface ChunkEntry {
  params: BuildingParams;
  position: [number, number, number];
  /** Rotação em Y (radianos). Use múltiplos de π/2 para alinhar à grade. */
  rotationY?: number;
  /** Identificador do lote no jogo (devolvido por `pickChunk`). Padrão: o índice de inserção. */
  id?: string | number;
}

export interface ChunkStats {
  /** Lotes no chunk. */
  entries: number;
  /** Instâncias ativas somando os BatchedMesh. */
  instances: number;
  /** Geometrias únicas ativas somando os BatchedMesh (edifícios iguais compartilham). */
  geometries: number;
  /** BatchedMesh no grupo = draw calls (≤ 4, um por material). */
  drawCalls: number;
  triangles: number;
}

export interface Chunk {
  group: Group;
  /** instanceId por grupo de material → id do lote. */
  lookup: Map<BatchedMesh, (string | number | undefined)[]>;
  /** Metas na ordem de inserção dos lotes presentes. */
  readonly metas: BuildingMeta[];
  /**
   * Âncoras de todos os lotes no espaço do **grupo** do chunk (posição e eixo já transformados
   * pela `position`/`rotationY` de cada entrada). Só coincide com o mundo quando `group` está
   * na origem, sem rotação nem escala; para o mundo, use `worldAnchors()`.
   */
  readonly anchors: WorldAnchor[];
  /**
   * Âncoras no espaço do **mundo**: as de `anchors` com `group.matrixWorld` aplicada (posição,
   * eixo normalizado, raio pela maior escala e `rotationY` somada ao giro do grupo em Y).
   * Atualiza a matriz do grupo (e dos pais) antes; recalculada a cada chamada.
   */
  worldAnchors(): WorldAnchor[];
  /** Ids dos lotes, na ordem de inserção. */
  ids(): (string | number)[];
  has(id: string | number): boolean;
  /** Cópia da entrada atual do lote (parâmetros, posição e rotação). */
  entry(id: string | number): ChunkEntry | undefined;
  meta(id: string | number): BuildingMeta | undefined;
  /** Acrescenta um lote e devolve o id. Um id repetido substitui o lote anterior. */
  add(entry: ChunkEntry): string | number;
  /** Troca os parâmetros do lote (mesclados com os atuais); `position`/`rotationY` opcionais. */
  update(id: string | number, params: Partial<BuildingParams>, place?: { position?: [number, number, number]; rotationY?: number }): boolean;
  /** Retira o lote. Geometrias sem uso são descartadas. */
  remove(id: string | number): boolean;
  /** Troca o LOD de um lote (equivale a `update(id, { lod })`). */
  setLod(id: string | number, lod: Lod): boolean;
  /**
   * LOD pela distância da câmera a cada lote: < d1 → 0, < d2 → 1, senão 2 (com 5 % de
   * histerese para não oscilar na borda). Devolve quantos lotes trocaram.
   */
  autoLod(camera: Camera, distances: [number, number]): number;
  stats(): ChunkStats;
  dispose(): void;
}

interface Slot {
  id: string | number;
  entry: ChunkEntry;
  key: string;
  data: BuildingData;
  /** instanceId por grupo de material. */
  inst: Partial<Record<MatGroup, number>>;
  anchors: WorldAnchor[];
}

interface Batch {
  mesh: BatchedMesh;
  /** chave do edifício → geometria e quantas instâncias a usam. */
  geoms: Map<string, { gid: number; refs: number }>;
  ids: (string | number | undefined)[];
  /** Capacidade atual do buffer de vértices. */
  maxVerts: number;
}

const vertsOf = (d: BuildingData, g: MatGroup) => d.arrays[g].position.length / 3;

/**
 * Agrupa muitos lotes em até 4 BatchedMesh (um por material): poucos draw calls por chunk.
 * Edifícios idênticos (mesma chave) compartilham a mesma geometria. O chunk é incremental:
 * `add`, `update`, `remove`, `setLod` e `autoLod` mexem só nas instâncias afetadas
 * (`addInstance`/`setGeometryIdAt`/`deleteInstance`/`deleteGeometry`), crescendo os buffers
 * quando preciso.
 */
export function createChunk(entries: ChunkEntry[] = []): Chunk {
  const group = new Group();
  group.name = 'procgen-chunk';
  const lookup = new Map<BatchedMesh, (string | number | undefined)[]>();
  const batches = new Map<MatGroup, Batch>();
  const slots = new Map<string | number, Slot>();
  let seq = 0;
  let anchorsCache: WorldAnchor[] | null = null;
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(1, 1, 1), pos = new Vector3(), eul = new Euler();

  // capacidade inicial: a soma exata do lote inicial, com folga para edições
  const initial = entries.map((e) => ({ key: buildingKey(e.params), data: getBuildingData(e.params) }));
  const reserve = new Map<MatGroup, { verts: number; count: number }>();
  {
    const seen = new Set<string>();
    for (const { key, data } of initial) {
      for (const g of MAT_GROUPS) {
        const n = vertsOf(data, g);
        if (!n) continue;
        const r = reserve.get(g) ?? { verts: 0, count: 0 };
        r.count++;
        if (!seen.has(`${g}|${key}`)) r.verts += n;
        seen.add(`${g}|${key}`);
        reserve.set(g, r);
      }
    }
  }

  function batchFor(g: MatGroup, needVerts: number): Batch {
    let b = batches.get(g);
    if (!b) {
      const r = reserve.get(g);
      const verts = Math.max(needVerts, Math.ceil((r?.verts ?? 0) * 1.25), 3 * 1024);
      const count = Math.max(8, Math.ceil((r?.count ?? 0) * 1.25));
      const mesh = new BatchedMesh(count, verts, 0, materialFor(g));
      mesh.name = `chunk-${g}`;
      mesh.castShadow = g !== 'neon';
      mesh.receiveShadow = true;
      b = { mesh, geoms: new Map(), ids: [], maxVerts: verts };
      batches.set(g, b);
      lookup.set(mesh, b.ids);
      // ordem estável dos draw calls: a de MAT_GROUPS
      group.add(mesh);
      group.children.sort((a, c) => MAT_GROUPS.indexOf(a.name.slice(6) as MatGroup) - MAT_GROUPS.indexOf(c.name.slice(6) as MatGroup));
    }
    return b;
  }

  /** Geometria do edifício `key` no grupo `g`, reaproveitada ou acrescentada. */
  function acquire(g: MatGroup, key: string, data: BuildingData): number {
    const b = batchFor(g, vertsOf(data, g));
    const hit = b.geoms.get(key);
    if (hit) {
      hit.refs++;
      return hit.gid;
    }
    const geom = groupToGeometry(data.arrays[g]);
    const need = geom.getAttribute('position').count;
    const mesh = b.mesh;
    if (mesh.unusedVertexCount < need) {
      mesh.optimize();
      if (mesh.unusedVertexCount < need) {
        const used = b.maxVerts - mesh.unusedVertexCount;
        b.maxVerts = Math.ceil((used + need) * 1.5);
        mesh.setGeometrySize(b.maxVerts, 0);
      }
    }
    const gid = mesh.addGeometry(geom);
    geom.dispose();
    b.geoms.set(key, { gid, refs: 1 });
    return gid;
  }

  function release(g: MatGroup, key: string): void {
    const b = batches.get(g);
    const ref = b?.geoms.get(key);
    if (!b || !ref) return;
    if (--ref.refs > 0) return;
    b.mesh.deleteGeometry(ref.gid);
    b.geoms.delete(key);
  }

  function place(mesh: BatchedMesh, inst: number, e: ChunkEntry): void {
    pos.fromArray(e.position);
    q.setFromEuler(eul.set(0, e.rotationY ?? 0, 0));
    mesh.setMatrixAt(inst, m.compose(pos, q, s));
  }

  function newInstance(g: MatGroup, gid: number, slot: Slot): void {
    const b = batches.get(g)!;
    if (b.mesh.instanceCount >= b.mesh.maxInstanceCount) b.mesh.setInstanceCount(Math.ceil(b.mesh.maxInstanceCount * 1.5) + 4);
    const inst = b.mesh.addInstance(gid);
    place(b.mesh, inst, slot.entry);
    b.ids[inst] = slot.id;
    slot.inst[g] = inst;
  }

  function dropInstance(g: MatGroup, slot: Slot): void {
    const b = batches.get(g)!;
    const inst = slot.inst[g]!;
    b.mesh.deleteInstance(inst);
    b.ids[inst] = undefined;
    delete slot.inst[g];
  }

  const worldAnchors = (slot: Slot) =>
    slot.data.meta.anchors.map((a) => anchorToWorld(a, slot.entry.position, slot.entry.rotationY ?? 0, slot.id));

  function touched(): void {
    anchorsCache = null;
    // o frustum culling do BatchedMesh usa a esfera envolvente: recalcula sob demanda
    for (const b of batches.values()) {
      b.mesh.boundingSphere = null;
      b.mesh.boundingBox = null;
    }
  }

  /** Aplica `data` ao lote: troca, acrescenta ou retira instâncias grupo a grupo. */
  function assign(slot: Slot, key: string, data: BuildingData): void {
    const oldKey = slot.key, had = slot.data;
    for (const g of MAT_GROUPS) {
      const before = had ? vertsOf(had, g) > 0 : false;
      const after = vertsOf(data, g) > 0;
      if (after) {
        const gid = acquire(g, key, data);
        if (before && slot.inst[g] !== undefined) batches.get(g)!.mesh.setGeometryIdAt(slot.inst[g]!, gid);
        else newInstance(g, gid, slot);
      } else if (before && slot.inst[g] !== undefined) dropInstance(g, slot);
      if (before) release(g, oldKey);
    }
    slot.key = key;
    slot.data = data;
    slot.anchors = worldAnchors(slot);
  }

  function add(entry: ChunkEntry, pre?: { key: string; data: BuildingData }): string | number {
    let id = entry.id;
    if (id === undefined) {
      while (slots.has(seq)) seq++;
      id = seq++;
    }
    if (slots.has(id)) remove(id);
    const e: ChunkEntry = { ...entry, params: { ...entry.params }, position: [...entry.position] as [number, number, number], id };
    const slot: Slot = { id, entry: e, key: '', data: undefined as unknown as BuildingData, inst: {}, anchors: [] };
    slots.set(id, slot);
    const key = pre?.key ?? buildingKey(e.params);
    assign(slot, key, pre?.data ?? getBuildingData(e.params));
    touched();
    return id;
  }

  function update(id: string | number, params: Partial<BuildingParams>, placeAt?: { position?: [number, number, number]; rotationY?: number }): boolean {
    const slot = slots.get(id);
    if (!slot) return false;
    slot.entry.params = { ...slot.entry.params, ...params };
    let moved = false;
    if (placeAt?.position) { slot.entry.position = [...placeAt.position] as [number, number, number]; moved = true; }
    if (placeAt?.rotationY !== undefined) { slot.entry.rotationY = placeAt.rotationY; moved = true; }
    const key = buildingKey(slot.entry.params);
    if (key !== slot.key) assign(slot, key, getBuildingData(slot.entry.params));
    if (moved) {
      for (const g of MAT_GROUPS) if (slot.inst[g] !== undefined) place(batches.get(g)!.mesh, slot.inst[g]!, slot.entry);
      slot.anchors = worldAnchors(slot);
    }
    touched();
    return true;
  }

  function remove(id: string | number): boolean {
    const slot = slots.get(id);
    if (!slot) return false;
    for (const g of MAT_GROUPS) {
      if (slot.inst[g] === undefined) continue;
      dropInstance(g, slot);
      release(g, slot.key);
    }
    slots.delete(id);
    touched();
    return true;
  }

  const camLocal = new Vector3(), inv = new Matrix4();
  function autoLod(camera: Camera, [d1, d2]: [number, number]): number {
    camera.updateMatrixWorld();
    group.updateMatrixWorld();
    camLocal.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv.copy(group.matrixWorld).invert());
    let changed = 0;
    for (const slot of slots.values()) {
      const [x, y, z] = slot.entry.position;
      const d = Math.hypot(camLocal.x - x, camLocal.y - y, camLocal.z - z);
      const cur = (slot.entry.params.lod ?? 0) as Lod;
      // histerese: só troca quando passa 5 % além da borda
      const lodAt = (k: number): Lod => (d < d1 * k ? 0 : d < d2 * k ? 1 : 2);
      const want = lodAt(1);
      if (want === cur) continue;
      const confirm = want > cur ? lodAt(1 / 1.05) : lodAt(1.05);
      if (confirm !== want) continue;
      update(slot.id, { lod: want });
      changed++;
    }
    return changed;
  }

  initial.forEach((pre, i) => add({ ...entries[i], id: entries[i].id ?? i }, pre));
  seq = entries.length;

  return {
    group,
    lookup,
    get metas() {
      return [...slots.values()].map((sl) => sl.data.meta);
    },
    get anchors() {
      if (!anchorsCache) anchorsCache = [...slots.values()].flatMap((sl) => sl.anchors);
      return anchorsCache;
    },
    worldAnchors() {
      group.updateWorldMatrix(true, false);
      const m = group.matrixWorld;
      const e = m.elements;
      const yaw = Math.atan2(e[8], e[10]);
      const k = m.getMaxScaleOnAxis();
      const all = [...slots.values()].flatMap((sl) => sl.anchors);
      return all.map((a) => {
        const out: WorldAnchor = { ...a, pos: tmpV.set(...a.pos).applyMatrix4(m).toArray() as [number, number, number], rotationY: a.rotationY + yaw };
        if (a.axis) out.axis = tmpV.set(...a.axis).transformDirection(m).toArray() as [number, number, number];
        if (a.radius !== undefined) out.radius = a.radius * k;
        return out;
      });
    },
    ids: () => [...slots.keys()],
    has: (id) => slots.has(id),
    entry(id) {
      const e = slots.get(id)?.entry;
      return e && { ...e, params: { ...e.params }, position: [...e.position] as [number, number, number] };
    },
    meta: (id) => slots.get(id)?.data.meta,
    add: (entry) => add(entry),
    update,
    remove,
    setLod: (id, lod) => update(id, { lod }),
    autoLod,
    stats() {
      let instances = 0, geometries = 0, triangles = 0;
      for (const b of batches.values()) {
        instances += b.mesh.instanceCount;
        geometries += b.geoms.size;
      }
      for (const sl of slots.values()) triangles += sl.data.meta.triangleCount;
      return { entries: slots.size, instances, geometries, drawCalls: group.children.length, triangles };
    },
    dispose() {
      group.removeFromParent();
      for (const c of group.children) (c as BatchedMesh).dispose();
      group.clear();
      slots.clear();
      batches.clear();
      lookup.clear();
    },
  };
}

/** Converte uma interseção de raycast num chunk no id do lote. */
export function pickChunk(chunk: Chunk, hit: { object: unknown; batchId?: number }): string | number | null {
  const ids = chunk.lookup.get(hit.object as BatchedMesh);
  return ids && hit.batchId !== undefined ? ids[hit.batchId] ?? null : null;
}
