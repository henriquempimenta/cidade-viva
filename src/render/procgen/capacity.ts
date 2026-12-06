import { specInfo } from './resolve';
import type { Capacity, ResolvedParams } from './types';

/**
 * Capacidade ilustrativa (moradias/empregos) a partir da área construída e do nível.
 * Valores de balanceamento: ajuste à economia do seu jogo.
 */
export function computeCapacity(p: ResolvedParams, floorArea: number, lotArea: number): Capacity {
  const info = specInfo(p.zone, p.specialization);
  const L = p.level; // estatística (pode passar do visual se histórico)
  const levelBoost = 1 + (p.level - p.visualLevel) * 0.15;
  const mod = (k: string) => info.modifiers[k] ?? 1;
  if (p.zone === 'residential') {
    const perHome = p.density === 'low' ? 140 + L * 25 : 75 + L * 8;
    return { households: Math.max(1, Math.round((floorArea * levelBoost) / perHome)), jobs: 0 };
  }
  const eqL = info.equivalentLevel ?? L;
  let jobs: number;
  if (p.zone === 'commercial') jobs = (floorArea * levelBoost) / (p.density === 'low' ? 32 : 26) * (0.9 + eqL * 0.1);
  else if (p.zone === 'office') jobs = (floorArea * levelBoost) / 18 * (0.85 + eqL * 0.15);
  else {
    // indústria: depende mais da área do lote do que da área construída
    const base = Math.max(floorArea, lotArea * 0.35);
    jobs = base / 45 * (0.9 + L * 0.15);
    if (p.policies.industry40) jobs *= 0.8;
  }
  return { households: 0, jobs: Math.max(1, Math.round(jobs * mod('jobs'))) };
}

export function computeModifiers(p: ResolvedParams): Record<string, number> {
  const info = specInfo(p.zone, p.specialization);
  const m: Record<string, number> = { ...info.modifiers };
  if (p.zone === 'industrial' && p.specialization === 'generic') {
    m.groundPollution = (m.groundPollution ?? 1) * (1 - (p.visualLevel - 1) * 0.2);
    if (p.policies.filterIndustrialWaste) m.groundPollution *= 0.5;
    if (p.policies.industry40) {
      m.production = (m.production ?? 1) * 1.3;
      m.educationRequired = 3;
    }
  }
  return m;
}

/**
 * Nível sugerido a partir de métricas do jogo (0..1).
 * Residencial: valor do terreno + escolaridade; comercial: valor do terreno + riqueza;
 * indústria/escritórios: serviços + escolaridade.
 */
export function eligibleLevel(p: ResolvedParams, m: { landValue?: number; education?: number; wealth?: number; services?: number }): number {
  if (p.fixedLevel) return 1;
  const c = (v?: number) => Math.min(1, Math.max(0, v ?? 0));
  const score =
    p.zone === 'residential' ? (c(m.landValue) + c(m.education)) / 2 : p.zone === 'commercial' ? (c(m.landValue) + c(m.wealth)) / 2 : (c(m.services) + c(m.education)) / 2;
  return Math.min(p.levelCap, 1 + Math.floor(score * (p.maxLevel - 1) + 1e-9));
}
