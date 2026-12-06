import { registerArchetypes } from '../catalog';
import { COMMERCIAL } from './commercial';
import { FARMING } from './industrial/farming';
import { FORESTRY } from './industrial/forestry';
import { INDUSTRY_GENERIC } from './industrial/generic';
import { OIL } from './industrial/oil';
import { INDUSTRY_SMALL } from './industrial/small';
import { ORE_ARCHETYPES } from './industrial/ore';
import { NARROW_COM } from './narrow-com';
import { NARROW_OFF } from './narrow-off';
import { NARROW_RES } from './narrow-res';
import { OFFICE } from './office';
import { RESIDENTIAL_HIGH } from './residential-high';
import { RESIDENTIAL_LOW } from './residential-low';

/** Residencial na ordem histórica do catálogo (baixa densidade e depois alta). */
export const RESIDENTIAL = [...RESIDENTIAL_LOW, ...RESIDENTIAL_HIGH];
/** Arquétipos estreitos (1×N e N×1) na ordem histórica do catálogo. */
export const NARROW = [...NARROW_RES, ...NARROW_COM, ...NARROW_OFF];

let done = false;

/**
 * Registra o catálogo padrão (idempotente). A ordem de registro importa: a seleção ponderada
 * percorre as famílias nessa ordem, então mudá-la muda o arquétipo sorteado dos lotes.
 * Novos arquétipos: `registerArchetypes([...])`.
 */
export function ensureArchetypes(): void {
  if (done) return;
  done = true;
  registerArchetypes([...RESIDENTIAL, ...COMMERCIAL, ...OFFICE, ...INDUSTRY_GENERIC, ...FARMING, ...FORESTRY, ...ORE_ARCHETYPES, ...OIL, ...NARROW, ...INDUSTRY_SMALL]);
}
