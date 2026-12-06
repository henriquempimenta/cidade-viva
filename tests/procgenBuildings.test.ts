import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/sim/world';
import { DEFAULT_PARAMS } from '../src/shared/params';
import { RoadClass } from '../src/shared/constants';
import { edgeHalfWidth, edgeOuterWidth, SIDEWALK_WIDTH } from '../src/shared/roadGeom';
import { sampleSites } from '../src/sim/siting';
import type { BuildingView } from '../src/shared/protocol';
import {
  buildAdaptedBuilding,
  BUILDING_SHOWCASE_SPECS,
  buildProcgenWorkbenchAsset,
  chooseStyle,
  clearAdaptedBuildingCache,
  extractWorldAnchors,
  isProcgenKind,
  mapBuildingToProcgen,
  procgenRotationY,
} from '../src/render/buildingAdapter';
import { BuildingsLayer } from '../src/render/buildingsLayer';
import { Particles } from '../src/render/particles';
import { MAT_GROUPS } from '../src/render/procgen/geom/MeshBuilder';
import { getBuildingData } from '../src/render/procgen';

function sampleView(over: Partial<BuildingView> & { kind: string }): BuildingView {
  return {
    id: 1,
    level: 2,
    wealth: 1,
    x: 500,
    y: 12,
    z: 600,
    angle: 0,
    side: 1,
    district: 0,
    w: 16,
    d: 18,
    floors: 2,
    height: 6.4,
    era: 1,
    seed: 12345,
    state: 'done',
    progress: 1,
    abandoned: false,
    decay: 0,
    fire: 0,
    name: 'Test',
    variant: 0,
    heritage: false,
    garbage: 0,
    ...over,
  };
}

describe('Integração procgen-buildings (Frente 5)', () => {
  it('1. Orientação de fachada (+Z) sempre aponta para a rua em side = +1 e side = -1 em todos os quadrantes', () => {
    const angles = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, -Math.PI / 2, -0.63, 2.17];
    for (const angle of angles) {
      const ux = Math.cos(angle), uz = Math.sin(angle);
      for (const side of [1, -1] as const) {
        // siting.ts places the lot along normal (nx, nz) = (-uz * side, ux * side) from the road
        const towardRoadX = uz * side;
        const towardRoadZ = -ux * side;
        const rotY = procgenRotationY(angle, side);
        // Three.js rotationY maps local +Z (0,0,1) -> (sin(rotY), 0, cos(rotY))
        const frontX = Math.sin(rotY);
        const frontZ = Math.cos(rotY);
        const dot = frontX * towardRoadX + frontZ * towardRoadZ;
        expect(dot, `angle=${angle.toFixed(2)} side=${side}`).toBeGreaterThan(0.9999);
      }
    }
  });

  it('2. Encaixe de lote, fundação de 12 m para encostas, remoção de fx opacos e skipPeople sem desvio de arquétipo', () => {
    clearAdaptedBuildingCache();
    const kinds: [string, number, number, number][] = [
      ['res', 14, 16, 1], ['res', 22, 22, 5],
      ['com', 16, 18, 2], ['com', 20, 22, 4],
      ['hotel', 24, 24, 3], ['hostel', 16, 18, 2], ['restaurant', 14, 16, 1], ['souvenir', 14, 14, 1], ['mall', 80, 70, 3],
      ['off', 22, 22, 3], ['off', 26, 26, 5], ['techPark', 40, 36, 4],
      ['farm', 85, 85, 1], ['foodPlant', 42, 42, 2], ['factory', 48, 48, 2], ['steelMill', 68, 58, 3], ['warehouse', 46, 36, 2], ['mine', 68, 68, 1],
    ];
    for (const [kind, w, d, level] of kinds) {
      expect(isProcgenKind(kind)).toBe(true);
      const v = sampleView({ kind, w, d, level, era: 2, seed: 42 + level });
      const { mapped, data } = buildAdaptedBuilding(v, 0, { pool: false });

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const g of MAT_GROUPS) {
        const arr = data.arrays[g];
        // fx must be stripped completely
        expect(arr.fx).toBeUndefined();
        const pos = arr.position;
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i] * mapped.fit.sx;
          const y = pos[i + 1];
          const z = pos[i + 2] * mapped.fit.sz;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
      }
      // 12 m retaining plinth descends below y = -11.9 so hillside lots never float
      expect(minY, `${kind} plinth minY`).toBeLessThanOrEqual(-11.9);
      expect(maxY, `${kind} roof height`).toBeGreaterThan(2.5);
      // Scaled building + eaves stay strictly within lot bounds (+0.45 m coping lip tolerance)
      expect(Math.max(Math.abs(minX), Math.abs(maxX)), `${kind} X bounds`).toBeLessThanOrEqual(w / 2 + 0.55);
      expect(Math.max(Math.abs(minZ), Math.abs(maxZ)), `${kind} Z bounds`).toBeLessThanOrEqual(d / 2 + 0.55);
    }

    // skipPeople preserves archetype & floor count while reducing static frozen person triangles
    const restView = sampleView({ kind: 'restaurant', w: 16, d: 16, level: 1, seed: 7 });
    const mapped = mapBuildingToProcgen(restView, 0, { pool: false });
    const withPeople = getBuildingData({ ...mapped.params, skipPeople: false }, false);
    const withoutPeople = getBuildingData({ ...mapped.params, skipPeople: true }, false);
    expect(withoutPeople.meta.archetype).toBe(withPeople.meta.archetype);
    expect(withoutPeople.meta.floors).toBe(withPeople.meta.floors);
    expect(withoutPeople.meta.triangleCount).toBeLessThanOrEqual(withPeople.meta.triangleCount);

    // Informal & civic/landmark kinds remain on the dedicated legacy generator
    for (const legacyKind of ['informal', 'hospital', 'school', 'thermalPlant', 'airport', 'stadium', 'cathedral']) {
      expect(isProcgenKind(legacyKind)).toBe(false);
    }
  });

  it('3. Estilos coerentes por Era/Bairro e pós-pass de abandono/decay/squat sem mutar cache base', () => {
    clearAdaptedBuildingCache();
    expect(['countryside', 'european']).toContain(chooseStyle(sampleView({ kind: 'res', era: 0, district: 0 })));
    expect(['european', 'countryside', 'artDeco']).toContain(chooseStyle(sampleView({ kind: 'res', era: 3, heritage: true })));

    const okView = sampleView({ kind: 'res', level: 4, w: 22, d: 22, era: 2, seed: 77 });
    const cleanBefore = buildAdaptedBuilding(okView, 0, { pool: false });
    const cleanMaxYBefore = cleanBefore.data.meta.height;
    let cleanLitOnBefore = 0;
    for (const v of cleanBefore.data.arrays.lit.lit ?? []) if (v < 0.99) cleanLitOnBefore++;
    expect(cleanLitOnBefore).toBeGreaterThan(0);

    const decayedView = sampleView({ kind: 'res', level: 4, w: 22, d: 22, era: 2, seed: 77, abandoned: true, decay: 1.0, squatted: true });
    const decayed = buildAdaptedBuilding(decayedView, 0, { pool: false });
    // Abandoned extinguishes all lit windows (aLit = 1.0)
    let decayedLitOn = 0;
    for (const v of decayed.data.arrays.lit.lit ?? []) if (v < 0.99) decayedLitOn++;
    expect(decayedLitOn).toBe(0);

    // Severe decay crumbles top vertices below original roof height
    let decayedMaxY = -Infinity;
    for (let i = 1; i < decayed.data.arrays.base.position.length; i += 3) {
      if (decayed.data.arrays.base.position[i] > decayedMaxY) decayedMaxY = decayed.data.arrays.base.position[i];
    }
    expect(decayedMaxY).toBeLessThan(cleanMaxYBefore - 0.5);

    // Underlying clean cache entry must NOT have been mutated
    const cleanAfter = buildAdaptedBuilding(okView, 0, { pool: false });
    let cleanLitOnAfter = 0;
    for (const v of cleanAfter.data.arrays.lit.lit ?? []) if (v < 0.99) cleanLitOnAfter++;
    expect(cleanLitOnAfter).toBe(cleanLitOnBefore);
  });

  it('4. Ponte de âncoras (smoke/rotor/beacon) + Workbench showcase (12 variantes × 3 LODs)', () => {
    const v = sampleView({ kind: 'factory', w: 48, d: 48, era: 1, angle: Math.PI / 2, side: -1 });
    const wa = extractWorldAnchors(
      [
        { kind: 'smoke', pos: [0, 20, 4] },
        { kind: 'rotor', pos: [2, 15, 0], radius: 4 },
        { kind: 'beacon', pos: [0, 35, 0] },
      ],
      v,
      1.0,
      1.0,
      procgenRotationY(v.angle, v.side),
    );
    // rotY = -pi/2 -> local (0, 20, +4) maps to (-4, 20, 0)
    expect(wa.smoke.length).toBe(3);
    expect(wa.smoke[0]).toBeCloseTo(v.x - 4, 2);
    expect(wa.smoke[1]).toBeCloseTo(v.y + 20, 2);
    expect(wa.smoke[2]).toBeCloseTo(v.z, 2);
    expect(wa.blades.length).toBe(4);
    expect(wa.lights.length).toBe(3);

    for (const spec of BUILDING_SHOWCASE_SPECS) {
      const hi = buildProcgenWorkbenchAsset(spec, 'high');
      const med = buildProcgenWorkbenchAsset(spec, 'med');
      const lo = buildProcgenWorkbenchAsset(spec, 'low');
      expect(hi.meta.triangles).toBeGreaterThan(50);
      expect(lo.meta.triangles).toBeLessThanOrEqual(hi.meta.triangles);
      expect(med.meta.triangles).toBeLessThanOrEqual(hi.meta.triangles);
      hi.body.dispose(); hi.glow?.dispose();
      med.body.dispose(); med.glow?.dispose();
      lo.body.dispose(); lo.glow?.dispose();
    }
  });

  it('5. Dia 40 em vale: BuildingsLayer híbrido com BatchedMesh + dedup + autoLod + picking dentro do orçamento', async () => {
    clearAdaptedBuildingCache();
    const w = new World({ ...DEFAULT_PARAMS, seed: 1234, terrain: 'vale' });
    const steps = Math.round(40 * 4800);
    for (let i = 0; i < steps; i++) {
      w.step(0.5);
      if ((i & 2047) === 2047) await new Promise((r) => setImmediate(r));
    }

    const smokeP = new Particles(256, false);
    const glowP = new Particles(256, true);
    const dustP = new Particles(256, false);
    const layer = new BuildingsLayer(smokeP, glowP, dustP);

    const t0 = performance.now();
    for (const b of w.buildings.list) layer.upsert(w.buildings.view(b));
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 1.5, 14000);
    cam.position.set(w.center.x, 80, w.center.z + 60);
    cam.updateMatrixWorld();
    layer.update(0.016, 0.016, 0, cam);
    const elapsedMs = performance.now() - t0;

    const st = layer.stats();
    expect(st.total).toBeGreaterThan(800);
    expect(st.procgen).toBeGreaterThan(st.total * 0.7);
    expect(st.procChunks).toBe(1);
    // Global BatchedMesh groups all procgen buildings into <= 4 material batches (<= 4 draw calls with WEBGL_multi_draw)
    expect(st.procBatches).toBeLessThanOrEqual(4);
    expect(st.procDrawCalls).toBe(st.procBatches);
    // Global BatchedMesh + variant pooling MUST achieve strong GPU geometry deduplication (< 38% unique geoms per instance)
    expect(st.procUniqueGeoms).toBeLessThan(st.procInstances * 0.38);
    // All 3 LOD tiers populated around the city center camera
    expect(st.lodCounts[0]).toBeGreaterThan(0);
    expect(st.lodCounts[1]).toBeGreaterThan(0);
    expect(st.lodCounts[2]).toBeGreaterThan(0);
    // Initial full city population + LOD convergence stays fast
    expect(elapsedMs).toBeLessThan(3500);

    // Picking a BatchedMesh instance resolves back to the exact BuildingView.id
    const procBatchMesh = layer.pickables().find((o) => o.name.startsWith('pchunk-')) as THREE.BatchedMesh;
    expect(procBatchMesh).toBeDefined();
    const pickedId = layer.pick({
      distance: 10,
      point: new THREE.Vector3(),
      object: procBatchMesh,
      batchId: 0,
    } as THREE.Intersection);
    expect(pickedId).not.toBeNull();
    expect(layer.get(pickedId!)).toBeDefined();
  }, 240000);

  it('6. Lotes encostam na calçada real da via e se alinham lado a lado sem sobreposição', () => {
    const w = new World({ ...DEFAULT_PARAMS, seed: 777, terrain: 'vale' });
    const R = w.roads;
    // Upgrade founding dirt streets to paved local streets so sidewalks are active
    for (const e of R.edges) {
      if (e.alive && e.cls === RoadClass.Dirt) {
        e.cls = RoadClass.Local;
        e.lanes = 1;
        R.rasterize(e);
      }
    }
    const localEdges = R.edges.filter((e) => e.alive && e.cls === RoadClass.Local && !e.bridge && e.len > 60);
    expect(localEdges.length).toBeGreaterThan(0);

    const ctx = w.siteCtx();
    const sites = sampleSites(ctx, 14, 16, 20, { allowHighway: false });
    expect(sites.length).toBeGreaterThan(0);
    for (const s of sites) {
      if (s.edge < 0) continue;
      const e = R.edges[s.edge];
      if (!e || e.cls === RoadClass.Highway || e.cls === RoadClass.Dirt) continue;
      const a = R.nodes[e.a], b = R.nodes[e.b];
      const ux = (b.x - a.x) / e.len, uz = (b.z - a.z) / e.len;
      const nx = -uz * s.side, nz = ux * s.side;
      const perpDist = (s.x - a.x) * nx + (s.z - a.z) * nz;
      const lotFrontFromCenter = perpDist - 16 / 2;
      const sidewalkOuter = edgeHalfWidth(e) + SIDEWALK_WIDTH;
      // Front of lot must sit flush against sidewalk outer edge (~0.15 m, NOT the old 11.5 m gap)
      expect(Math.abs(lotFrontFromCenter - sidewalkOuter)).toBeLessThan(0.35);
    }

    // Placing two adjacent lots side-by-side on the same street & side activates reciprocal `neighbors`
    const e = localEdges[0];
    const a = R.nodes[e.a], b = R.nodes[e.b];
    const ux = (b.x - a.x) / e.len, uz = (b.z - a.z) / e.len;
    const angle = Math.atan2(uz, ux);
    const side = 1;
    const nx = -uz * side, nz = ux * side;
    const setback = edgeHalfWidth(e) + SIDEWALK_WIDTH + 8 + 0.15;
    const t1 = 0.42;
    const t2 = t1 + (14 + 0.15) / e.len;
    const c1 = { x: a.x + ux * (e.len * t1) + nx * setback, z: a.z + uz * (e.len * t1) + nz * setback, angle, edge: e.id, t: t1, side, access: e.a, offDist: 0, total: 0, terms: {} };
    const c2 = { x: a.x + ux * (e.len * t2) + nx * setback, z: a.z + uz * (e.len * t2) + nz * setback, angle, edge: e.id, t: t2, side, access: e.a, offDist: 0, total: 0, terms: {} };
    const b1 = w.buildings.create('res', c1, { level: 2, wealth: 1, era: 1, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true });
    const b2 = w.buildings.create('res', c2, { level: 2, wealth: 1, era: 1, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true });
    expect(b1.neighbors?.left || b1.neighbors?.right).toBe(true);
    expect(b2.neighbors?.left || b2.neighbors?.right).toBe(true);
  });

  it('7. Alargamento de via desapropria imóveis encostados, financia indenização na dívida e amortiza ao longo do tempo', () => {
    const w = new World({ ...DEFAULT_PARAMS, seed: 888, terrain: 'vale' });
    const R = w.roads;
    // Build a clean isolated local road segment so widening is the only congestion option
    const na = R.addNode(w.center.x + 260, w.center.z + 260);
    const nb = R.addNode(w.center.x + 360, w.center.z + 260);
    const e = R.addEdge(na.id, nb.id, RoadClass.Local, { progress: 1, lanes: 1 });
    const nx = 0, nz = 1;
    const setback = edgeHalfWidth(e) + SIDEWALK_WIDTH + 8 + 0.15; // 6.6 + 8.15 = 14.75 m (inside widened collector/avenue corridor!)
    const c = { x: na.x + 50, z: na.z + nz * setback, angle: 0, edge: e.id, t: 0.5, side: 1, access: na.id, offDist: 0, total: 0, terms: {} };
    const house = w.buildings.create('res', c, { level: 2, wealth: 1, era: 1, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true });

    // Simulate heavy chronic congestion on `e` so RoadUpgrades evaluates widening
    w.budget.money = 10000;
    w.budget.debt = 0;
    e.volume = [200, 200];
    e.vcHistory = [1.4, 1.5, 1.5, 1.6];
    e.congestedDays = 4;

    const expectedIndemnity = w.upgrades.expropriationIndemnity(house);
    expect(expectedIndemnity).toBeGreaterThan(0);

    const dec = w.upgrades.evaluate(e);
    expect(dec).not.toBeNull();
    expect(e.upgrading).toBe(true);
    expect(house.state).toBe('demolishing');
    expect(house.pendingRebuild).toBeUndefined();
    expect(w.budget.debt).toBeCloseTo(expectedIndemnity, 2);

    // Daily municipal budget service must gradually amortize the expropriation debt over time
    const debtBefore = w.budget.debt;
    w.budget.money = 12000;
    w.cityHall.daily();
    expect(w.budget.debt).toBeLessThan(debtBefore);

    // Protected heritage or public buildings in the corridor must block widening
    const nc = R.addNode(w.center.x + 260, w.center.z + 360);
    const nd = R.addNode(w.center.x + 360, w.center.z + 360);
    const e2 = R.addEdge(nc.id, nd.id, RoadClass.Local, { progress: 1, lanes: 1 });
    const c2 = { x: nc.x + 50, z: nc.z + setback, angle: 0, edge: e2.id, t: 0.5, side: 1, access: nc.id, offDist: 0, total: 0, terms: {} };
    const heritage = w.buildings.create('res', c2, { level: 2, wealth: 1, era: 0, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true });
    heritage.heritage = true;
    e2.volume = [200, 200];
    e2.vcHistory = [1.5, 1.5, 1.5, 1.5];
    const dec2 = w.upgrades.evaluate(e2);
    const widenOpt = dec2?.options.find((o) => o.label.startsWith('Alargar'));
    expect(widenOpt?.feasible).toBe(false);
    expect(heritage.state).toBe('done');

    // Exact corridor width alignment: a public well outside Collector 2-lane outer sidewalk (9.55 m), e.g. at 10.00 m, must NOT veto widening
    const ne = R.addNode(w.center.x + 260, w.center.z + 580);
    const nf = R.addNode(w.center.x + 360, w.center.z + 580);
    const e3 = R.addEdge(ne.id, nf.id, RoadClass.Local, { progress: 1, lanes: 1 });
    const wellD = 12;
    const wellCenterZ = ne.z + 10.0 + wellD / 2; // front edge at exact 10.00 m (> 9.55 m rendered sidewalk)
    const c3 = { x: ne.x + 50, z: wellCenterZ, angle: 0, edge: e3.id, t: 0.5, side: 1, access: ne.id, offDist: 0, total: 0, terms: {} };
    const well = w.buildings.create('well', c3, { level: 1, wealth: 1, era: 1, day: 1, w: 12, d: wellD, maxDensity: 5, decision: null, instant: true });
    e3.volume = [200, 200];
    e3.vcHistory = [1.5, 1.5, 1.5, 1.5];
    const dec3 = w.upgrades.evaluate(e3);
    const widenOpt3 = dec3?.options.find((o) => o.label.startsWith('Alargar'));
    expect(widenOpt3?.feasible).toBe(true);
    expect(e3.upgrading).toBe(true);
    expect(well.state).toBe('done');

    // Corridor lock during widening: sampleSites must NOT propose any site on an upgrading edge
    const sitesDuringUpgrade = sampleSites(w.siteCtx(), 14, 16, 40, { nearX: ne.x + 50, nearZ: ne.z, nearR: 80 });
    expect(sitesDuringUpgrade.every((s) => s.edge !== e3.id)).toBe(true);

    // Dirt road reserves the same sidewalk verge as Local so paving never encroaches on preexisting flush lots
    const ng = R.addNode(w.center.x + 260, w.center.z + 820);
    const nh = R.addNode(w.center.x + 360, w.center.z + 820);
    const eDirt = R.addEdge(ng.id, nh.id, RoadClass.Dirt, { progress: 1, lanes: 1 });
    const dirtSites = sampleSites(w.siteCtx(), 14, 16, 20, { nearX: ng.x + 50, nearZ: ng.z, nearR: 60 }).filter((s) => s.edge === eDirt.id);
    expect(dirtSites.length).toBeGreaterThan(0);
    const localOuter = edgeHalfWidth({ cls: RoadClass.Local, lanes: 1, oneway: 0 }) + SIDEWALK_WIDTH;
    for (const ds of dirtSites) {
      expect(Math.abs(ds.z - ng.z) - 8).toBeGreaterThanOrEqual(localOuter - 0.01);
    }
  });

  it('10. Split durante obra preserva alargamento, trecho curto aguarda demolição e planSegment respeita calçada real', () => {
    // 1) Splitting an upgrading edge must preserve active widening & roadWorks on BOTH halves
    const w1 = new World({ ...DEFAULT_PARAMS, seed: 889, terrain: 'vale' });
    w1.budget.money = 10000;
    const nA = w1.roads.addNode(w1.center.x + 260, w1.center.z + 260);
    const nB = w1.roads.addNode(w1.center.x + 360, w1.center.z + 260);
    const eSplit = w1.roads.addEdge(nA.id, nB.id, RoadClass.Local, { progress: 1, lanes: 1 });
    const sb = edgeHalfWidth(eSplit) + SIDEWALK_WIDTH + 8 + 0.15;
    const hSplit = w1.buildings.create(
      'res',
      { x: nA.x + 30, z: nA.z + sb, angle: 0, edge: eSplit.id, t: 0.3, side: 1, access: nA.id, offDist: 0, total: 0, terms: {} },
      { level: 2, wealth: 1, era: 1, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true },
    );
    eSplit.volume = [200, 200];
    eSplit.vcHistory = [1.5, 1.5, 1.5, 1.5];
    w1.upgrades.evaluate(eSplit);
    expect(eSplit.upgrading).toBe(true);
    expect(hSplit.state).toBe('demolishing');
    const mid = w1.roads.splitEdge(eSplit.id, 0.5);
    const [h1, h2] = mid.edges.map((id) => w1.roads.edges[id]);
    expect(h1.upgrading).toBe(true);
    expect(h2.upgrading).toBe(true);
    expect(w1.roadWorks.has(h1.id)).toBe(true);
    expect(w1.roadWorks.has(h2.id)).toBe(true);

    // 2) Short edge (40 m) must hold widening until expropriated building finishes demolishing
    const w2 = new World({ ...DEFAULT_PARAMS, seed: 890, terrain: 'vale' });
    w2.budget.money = 10000;
    const nShortA = w2.roads.addNode(w2.center.x + 260, w2.center.z + 260);
    const nShortB = w2.roads.addNode(w2.center.x + 300, w2.center.z + 260);
    const eShort = w2.roads.addEdge(nShortA.id, nShortB.id, RoadClass.Local, { progress: 1, lanes: 1 });
    const hShort = w2.buildings.create(
      'res',
      { x: nShortA.x + 20, z: nShortA.z + sb, angle: 0, edge: eShort.id, t: 0.5, side: 1, access: nShortA.id, offDist: 0, total: 0, terms: {} },
      { level: 2, wealth: 1, era: 1, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true },
    );
    eShort.volume = [200, 200];
    eShort.vcHistory = [1.5, 1.5, 1.5, 1.5];
    w2.upgrades.evaluate(eShort);
    expect(eShort.upgrading).toBe(true);
    expect(hShort.state).toBe('demolishing');
    let sawHold = false;
    for (let k = 0; k < 2000 && eShort.upgrading; k++) {
      w2.step(0.5);
      if (hShort.alive && hShort.state === 'demolishing') {
        expect(eShort.upgrading).toBe(true);
        if (eShort.workP >= 0.98) sawHold = true;
      }
    }
    expect(sawHold).toBe(true);
    expect(hShort.alive).toBe(false);
    expect(eShort.upgrading).toBe(false);
    expect(eShort.lanes).toBe(2);

    // 3) planSegment must reject a new Local street whose rendered sidewalk (6.35 m) overlaps an existing lot at 5.85 m
    const w3 = new World({ ...DEFAULT_PARAMS, seed: 891, terrain: 'vale' });
    const nPlanA = w3.roads.addNode(w3.center.x + 260, w3.center.z + 260);
    const blockerLot = w3.buildings.create(
      'res',
      { x: nPlanA.x + 40, z: nPlanA.z + 5.85 + 8, angle: 0, edge: -1, t: 0, side: 1, access: nPlanA.id, offDist: 0, total: 0, terms: {} },
      { level: 1, wealth: 1, era: 1, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true },
    );
    expect(blockerLot.alive).toBe(true);
    const blockedPlan = w3.roads.planSegment(nPlanA.id, nPlanA.x + 90, nPlanA.z, RoadClass.Local);
    expect(blockedPlan.ok).toBe(false);

    // 4) Widening a Highway from 3 -> 4 lanes/dir expands edgeOuterWidth to 17.40 m and expropriates a lot at 15.50 m
    expect(edgeOuterWidth({ cls: RoadClass.Highway, lanes: 4, oneway: 0 })).toBeCloseTo(17.4, 2);
    const w4 = new World({ ...DEFAULT_PARAMS, seed: 892, terrain: 'vale' });
    w4.budget.money = 20000;
    w4.budget.debt = 0;
    const nhA = w4.roads.addNode(w4.center.x + 260, w4.center.z + 260);
    const nhB = w4.roads.addNode(w4.center.x + 360, w4.center.z + 260);
    const eHw = w4.roads.addEdge(nhA.id, nhB.id, RoadClass.Highway, { progress: 1, lanes: 3 });
    const hwHouse = w4.buildings.create(
      'res',
      { x: nhA.x + 50, z: nhA.z + 15.5 + 8, angle: 0, edge: -1, t: 0, side: 1, access: nhA.id, offDist: 0, total: 0, terms: {} },
      { level: 2, wealth: 1, era: 2, day: 1, w: 14, d: 16, maxDensity: 5, decision: null, instant: true },
    );
    eHw.volume = [500, 500];
    eHw.vcHistory = [1.6, 1.6, 1.6, 1.6];
    w4.upgrades.evaluate(eHw);
    expect(eHw.upgrading).toBe(true);
    expect(hwHouse.state).toBe('demolishing');
    expect(w4.budget.debt).toBeGreaterThan(0);
  });

  it('8. Malhas procgen respeitam a divisa do lote (shopping 80×70, fazenda 110×110) e ruína independe da ordem do cache', () => {
    // Department store / mall 80×70 at LOD0 must never exceed lot front line (d/2 = 35 m)
    for (const seed of [1, 7, 19, 42, 101]) {
      const mallView = sampleView({ kind: 'mall', level: 3, era: 2, w: 80, d: 70, seed });
      const { mapped, data } = buildAdaptedBuilding(mallView, 0, { plinth: false });
      for (const g of ['base', 'glass', 'lit', 'neon'] as const) {
        const pos = data.arrays[g].position;
        for (let i = 0; i < pos.length; i += 3) {
          expect(Math.abs(pos[i] * mapped.fit.sx)).toBeLessThanOrEqual(mallView.w / 2 + 0.01);
          expect(Math.abs(pos[i + 2] * mapped.fit.sz)).toBeLessThanOrEqual(mallView.d / 2 + 0.01);
        }
      }
    }

    // Large 110×110 farm must fill >= 96% of its lot width/depth cleanly (via cellSize 28)
    const farmView = sampleView({ kind: 'farm', level: 1, era: 0, w: 110, d: 110, seed: 13 });
    const farm = buildAdaptedBuilding(farmView, 0, { plinth: false });
    expect(farm.mapped.fit.W * farm.mapped.fit.sx).toBeGreaterThan(106);
    expect(farm.mapped.fit.D * farm.mapped.fit.sz).toBeGreaterThan(106);

    // Decay/abandoned geometry must be deterministic regardless of cache insertion order
    clearAdaptedBuildingCache();
    const ruinedA = sampleView({ kind: 'res', level: 2, era: 1, w: 14, d: 16, seed: 3, abandoned: true, decay: 0.75 });
    const ruinedB = sampleView({ kind: 'res', level: 2, era: 1, w: 14, d: 16, seed: 9, abandoned: true, decay: 0.75 }); // same pooled state seed (3 % 3 === 9 % 3 === 0)
    const first = buildAdaptedBuilding(ruinedA, 0).data.arrays.base.position.slice();
    const secondWarm = buildAdaptedBuilding(ruinedB, 0).data.arrays.base.position.slice();
    clearAdaptedBuildingCache();
    const secondCold = buildAdaptedBuilding(ruinedB, 0).data.arrays.base.position.slice();
    expect(secondWarm.length).toBe(secondCold.length);
    expect(secondWarm.length).toBe(first.length);
    let diffs = 0;
    for (let i = 0; i < secondWarm.length; i++) if (Math.abs(secondWarm[i] - secondCold[i]) > 1e-6) diffs++;
    expect(diffs).toBe(0);
  });

  it('9. Ciclo obra → conclusão/boost → demolição sem duplicidade nem vazamento de geometrias e syncLod atualiza altura/balizas', () => {
    const smokeP = new Particles(64, false);
    const glowP = new Particles(64, true);
    const dustP = new Particles(64, false);
    const layer = new BuildingsLayer(smokeP, glowP, dustP);

    // 1) Construction -> completion boost -> repeated upsert during boost -> demolition during boost
    const vBase = sampleView({ id: 501, kind: 'off', level: 4, wealth: 2, era: 3, w: 28, d: 28, seed: 11, state: 'structure', progress: 0.5 });
    layer.upsert(vBase);
    layer.upsert({ ...vBase, state: 'done', progress: 1 }); // enters boost transition
    expect(layer.stats().procInstances).toBe(0);
    // Repeated identical upsert while boosting must NOT also insert into BatchedMesh
    layer.upsert({ ...vBase, state: 'done', progress: 1 });
    expect(layer.stats().procInstances).toBe(0);
    // Starting demolition while boosting must clear boost and never re-insert after 3s
    layer.upsert({ ...vBase, state: 'demolishing', progress: 0.1 });
    layer.update(4.0, 4.0, 0);
    expect(layer.stats().procInstances).toBe(0);
    layer.remove(501);

    // 2) Direct construction -> demolition disposes all construction geometries cleanly
    const vDirect = sampleView({ id: 502, kind: 'res', level: 3, era: 2, w: 20, d: 22, seed: 5, state: 'structure', progress: 0.6 });
    layer.upsert(vDirect);
    const workObj = layer.pickables().find((o) => o.userData?.bid === 502)!;
    const geosBefore: THREE.BufferGeometry[] = [];
    workObj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) geosBefore.push(m.geometry);
    });
    expect(geosBefore.length).toBeGreaterThan(5);
    let disposedCount = 0;
    for (const g of geosBefore) {
      const orig = g.dispose.bind(g);
      g.dispose = () => { disposedCount++; orig(); };
    }
    layer.upsert({ ...vDirect, state: 'demolishing', progress: 0.1 });
    expect(disposedCount).toBe(geosBefore.length);
    layer.remove(502);

    // 3) Camera cut upgrading LOD2 -> LOD0 must refresh heightAtBuilding and rooftop beacons
    const tower = sampleView({ id: 503, kind: 'off', level: 4, wealth: 2, era: 3, w: 30, d: 30, seed: 7, state: 'done', x: 0, y: 0, z: 0 });
    const farCam = new THREE.PerspectiveCamera(42, 16 / 9, 1.5, 14000);
    farCam.position.set(0, 120, 600);
    farCam.updateMatrixWorld();
    layer.syncLod(farCam, true);
    layer.upsert(tower);
    expect(layer.stats().lodCounts[2]).toBe(1);

    const expectedLod0 = buildAdaptedBuilding(tower, 0).data;
    const expectedBeacons = expectedLod0.anchors.filter((a) => a.kind === 'beacon').length;
    const nearCam = new THREE.PerspectiveCamera(42, 16 / 9, 1.5, 14000);
    nearCam.position.set(0, 30, 40);
    nearCam.updateMatrixWorld();
    layer.update(0.016, 0.016, 0, nearCam);
    expect(layer.stats().lodCounts[0]).toBe(1);
    expect(layer.heightAtBuilding(503)).toBeCloseTo(expectedLod0.meta.height, 2);
    // Access internal beacons InstancedMesh count from scene group
    const beaconMesh = layer.group.children.find((c) => (c as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
    expect(beaconMesh.count).toBe(expectedBeacons);

    // Entering demolition must immediately extinguish rooftop beacons (never leave beacons floating at 100 m)
    layer.upsert({ ...tower, state: 'demolishing', progress: 0.2 });
    layer.update(0.016, 0.016, 0, nearCam);
    expect(beaconMesh.count).toBe(0);
    layer.remove(503);
  });
});
