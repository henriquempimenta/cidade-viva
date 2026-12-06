import { Rng } from './rng';
import { STYLES } from './styles';
import type { BuildingParams, CellCount, Density, ResolvedParams, Season, Specialization, Zone } from './types';

export interface SpecInfo {
  label: string;
  densities: Density[];
  maxLevel: number;
  wallToWall?: boolean;
  resource?: 'fertile' | 'forest' | 'ore' | 'oil';
  /** Multiplicadores do briefing (1 = neutro). */
  modifiers: Record<string, number>;
  /** Nível equivalente de empregos para especializações de nível fixo. */
  equivalentLevel?: number;
}

/** Tabela de regras de zoneamento (fonte única para a UI, os testes e a resolução). */
export const ZONE_SPECS: Record<Zone, Partial<Record<Specialization, SpecInfo>>> = {
  residential: {
    generic: { label: 'Residencial genérico', densities: ['low', 'high'], maxLevel: 5, modifiers: {} },
    selfSufficient: {
      label: 'Edifícios autossuficientes', densities: ['low', 'high'], maxLevel: 5,
      modifiers: { energy: 0.7, garbage: 0.7, tax: 0.7 },
    },
    wallToWall: {
      label: 'Residencial conjugado', densities: ['high'], maxLevel: 5, wallToWall: true,
      modifiers: { fireStart: 0.8, fireSpread: 1.5 },
    },
  },
  commercial: {
    generic: { label: 'Comercial genérico', densities: ['low', 'high'], maxLevel: 3, modifiers: {} },
    leisure: { label: 'Lazer', densities: ['low'], maxLevel: 1, equivalentLevel: 3, modifiers: { noise: 1.8, nightActivity: 2 } },
    tourism: { label: 'Turismo', densities: ['low', 'high'], maxLevel: 1, equivalentLevel: 2, modifiers: { noise: 1.3, tourists: 2 } },
    organic: {
      label: 'Produtos orgânicos e locais', densities: ['low'], maxLevel: 1,
      modifiers: { localGoods: 0.5, freightTraffic: 0.5, garbage: 0.8, energy: 1.2 },
    },
    wallToWall: {
      label: 'Comercial conjugado', densities: ['high'], maxLevel: 3, wallToWall: true,
      modifiers: { fireStart: 0.8, fireSpread: 1.5 },
    },
  },
  industrial: {
    generic: { label: 'Indústria genérica', densities: ['single'], maxLevel: 3, modifiers: {} },
    farming: {
      label: 'Agrícola', densities: ['single'], maxLevel: 1, resource: 'fertile',
      modifiers: { groundPollution: 0, water: 1.25, sewage: 1.25, tax: 1.1 },
    },
    forestry: {
      label: 'Florestal', densities: ['single'], maxLevel: 1, resource: 'forest',
      modifiers: { groundPollution: 0, noise: 1.3, energy: 1.07, tax: 1.1 },
    },
    ore: {
      label: 'Mineração', densities: ['single'], maxLevel: 1, resource: 'ore',
      modifiers: { groundPollution: 1.2, energy: 1.1, tax: 1.2 },
    },
    oil: {
      label: 'Petróleo', densities: ['single'], maxLevel: 1, resource: 'oil',
      modifiers: { groundPollution: 1.3, energy: 1.15, tax: 1.35 },
    },
  },
  office: {
    generic: { label: 'Escritórios genéricos', densities: ['single'], maxLevel: 3, modifiers: {} },
    itCluster: {
      label: 'Polo de TI', densities: ['single'], maxLevel: 1, equivalentLevel: 3,
      modifiers: { jobs: 0.5, energy: 1.3, tax: 1.3, digitalGoods: 1 },
    },
    financial: { label: 'Escritórios financeiros', densities: ['single'], maxLevel: 3, modifiers: { tax: 1.1 } },
    wallToWall: {
      label: 'Escritórios conjugados', densities: ['single'], maxLevel: 3, wallToWall: true,
      modifiers: { fireStart: 0.8, fireSpread: 1.5 },
    },
  },
};

export function specInfo(zone: Zone, spec: Specialization): SpecInfo {
  const info = ZONE_SPECS[zone]?.[spec];
  if (!info) throw new RangeError(`Especialização "${spec}" não existe na zona "${zone}"`);
  return info;
}

export function specializationsOf(zone: Zone): Specialization[] {
  return Object.keys(ZONE_SPECS[zone]) as Specialization[];
}

const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

const clampInt = (v: unknown, def: number, min: number, max: number): number => {
  const n = Math.round(Number(v ?? def));
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : def));
};

/** Aplica as regras do zoneamento e das políticas, preenchendo valores padrão. */
export function resolveParams(p: BuildingParams): ResolvedParams {
  const zone = p.zone;
  if (!(zone in ZONE_SPECS)) throw new RangeError(`Zona desconhecida: ${zone}`);
  const specialization = p.specialization ?? 'generic';
  const info = specInfo(zone, specialization);

  // A especialização força o porte quando só admite uma densidade (ex.: conjugado → alta).
  const density: Density = p.density && info.densities.includes(p.density) ? p.density : info.densities[0];

  const policies = {
    highRiseBan: !!p.policies?.highRiseBan,
    filterIndustrialWaste: !!p.policies?.filterIndustrialWaste,
    industry40: !!p.policies?.industry40,
    historic: p.policies?.historic ?? null,
  };

  const maxLevel = info.maxLevel;
  const fixedLevel = maxLevel === 1;
  // Proibição de arranha-céus: atinge apenas variantes "altas" (alta densidade e escritórios).
  const affectedByBan = policies.highRiseBan && maxLevel > 1 && (density === 'high' || zone === 'office');
  const levelCap = affectedByBan ? maxLevel - 1 : maxLevel;
  const level = fixedLevel ? 1 : clampInt(p.level, 1, 1, levelCap);
  const visualLevel = policies.historic ? Math.min(level, clampInt(policies.historic.frozenVisualLevel, level, 1, maxLevel)) : level;

  const fw = clampInt(p.footprint?.w, 2, 1, 4) as CellCount;
  const fd = clampInt(p.footprint?.d, 2, 1, 4) as CellCount;
  const cellSize = Math.min(32, Math.max(4, Number(p.cellSize ?? 8) || 8));

  const style = p.style && p.style in STYLES ? p.style : 'international';
  const seed = String(p.seed ?? 'lote-0');

  const onResource = !!p.onResource && !!info.resource;
  let subtype: ResolvedParams['subtype'] = null;
  if (info.resource) {
    if (!onResource) subtype = 'processor';
    else if (p.subtype) subtype = p.subtype;
    else subtype = new Rng(`${seed}|subtype`).chance(0.7) ? 'extractor' : 'processor';
  }

  // teto de andares: política de gabarito e teto do estilo (`Style.tower.maxFloors`, ex.: Rural = 8)
  const maxFloors = Math.min(policies.highRiseBan ? 8 : Infinity, STYLES[style].tower?.maxFloors ?? Infinity);

  // contratos da rodada 3 (ainda sem efeito na geometria)
  const season = p.season && SEASONS.includes(p.season) ? p.season : null;
  const corner = p.corner === 'left' || p.corner === 'right' ? p.corner : null;
  const W = fw * cellSize;
  const fr = Number(p.frontage);
  const frontage = Number.isFinite(fr) && fr > 0 ? Math.min(W, fr) : W;

  // calçada: padrão atual quando não informada; 0 é aceito (ex.: com ground:false)
  const D = fd * cellSize;
  const sw = Number(p.sidewalk);
  const sidewalk = p.sidewalk !== undefined && Number.isFinite(sw)
    ? Math.min(Math.max(0, sw), D / 4)
    : Math.min(2, Math.max(0.8, cellSize * 0.2));

  return {
    zone, specialization, density, level, visualLevel, maxLevel, levelCap, fixedLevel,
    footprint: { w: fw, d: fd }, style, seed, onResource, subtype, policies,
    neighbors: { left: !!p.neighbors?.left, right: !!p.neighbors?.right },
    lod: clampInt(p.lod, 0, 0, 2) as 0 | 1 | 2,
    ground: p.ground !== false,
    cellSize, W, D, maxFloors, season, corner, frontage, sidewalk,
    skipPeople: !!p.skipPeople,
  };
}
