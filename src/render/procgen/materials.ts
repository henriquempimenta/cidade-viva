import { MeshStandardMaterial, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import type { MatGroup } from './geom/MeshBuilder';

/**
 * Materiais compartilhados por todos os edifícios (um por grupo).
 * - base: paredes, telhados, adereços (flat shading, cor por vértice)
 * - glass: janelas (mais lisas/reflexivas); podem acender tarde da noite
 * - lit: janelas que acendem cedo, luminárias de entrada e postes
 * - neon: letreiros, emissivo = cor do vértice × noite
 *
 * Noite gradual: `glass` e `lit` leem os atributos `aLit` (limiar 0..1) e `aGlow` (cor da luz).
 * Um vértice emite `aGlow` quando o uniform `uNight` passa do limiar (`uNight > aLit`).
 * Nenhum material precisa do atributo `normal`: flatShading calcula a normal por derivadas.
 */
export interface BuildingMaterials {
  base: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  lit: MeshStandardMaterial;
  neon: MeshStandardMaterial;
  /** Na ordem dos grupos da geometria (MAT_GROUPS). */
  array: Material[];
}

let shared: BuildingMaterials | null = null;
const neonUniform = { value: 0.15 };
/** Limiar global de acendimento (0..1): janela acesa quando `uNight > aLit`. */
const nightUniform = { value: 0 };
/** Intensidade da luz emitida pelas janelas acesas (0 de dia). */
const glowUniform = { value: 0 };

function patchLit(mat: MeshStandardMaterial, key: string): void {
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uNight = nightUniform;
    shader.uniforms.uGlow = glowUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLit;\nattribute vec3 aGlow;\nuniform float uNight;\nvarying vec3 vGlowOn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlowOn = uNight > aLit ? aGlow : vec3(0.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nvarying vec3 vGlowOn;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlowOn * uGlow;');
  };
  mat.customProgramCacheKey = () => key;
}

export function getMaterials(): BuildingMaterials {
  if (shared) return shared;
  const base = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  const glass = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.25, metalness: 0.35 });
  const lit = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.3, metalness: 0.3 });
  patchLit(glass, 'procgen-glass-night');
  patchLit(lit, 'procgen-lit-night');
  const neon = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0 });
  neon.onBeforeCompile = (shader) => {
    shader.uniforms.uNeon = neonUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNeon;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance += vColor.rgb * uNeon;\n#endif');
  };
  neon.customProgramCacheKey = () => 'procgen-neon';
  base.name = 'building-base';
  glass.name = 'building-glass';
  lit.name = 'building-lit';
  neon.name = 'building-neon';
  shared = { base, glass, lit, neon, array: [base, glass, lit, neon] };
  return shared;
}

export function materialFor(group: MatGroup): MeshStandardMaterial {
  return getMaterials()[group];
}

/* ------------------------------------------------------------------ noite */

/**
 * Faixas de limiar `aLit` gravadas pela fachada:
 * - janelas do grupo `lit` (a fração `litChance` do lote): [LIT_EARLY_MIN, LIT_EARLY_MAX);
 * - janelas do grupo `glass` (as demais): [LIT_EARLY_MAX, 1), só acendem no pico da noite;
 * - luminárias de entrada e postes: 0 (acendem assim que escurece).
 */
export const LIT_EARLY_MIN = 0.02;
export const LIT_EARLY_MAX = 0.6;

/** `uNight` de `setNight(t)` sem hora: todas as janelas "cedo" e poucas tardias (aspecto da rodada 2). */
export const DEFAULT_NIGHT = 0.66;

/**
 * Curva da noite por hora (0..24): valor de `uNight` com escuridão total.
 * Pico às 20–21 h; de madrugada (1–5 h) fica em ~0,1, o que deixa no máximo ~10 % das janelas acesas.
 */
const HOUR_CURVE: readonly [number, number][] = [
  [0, 0.34], [1, 0.18], [2, 0.1], [3, 0.07], [4, 0.07], [5, 0.1], [6, 0.12], [7, 0.06], [8, 0],
  [17, 0], [18, 0.3], [19, 0.58], [20, 0.72], [21, 0.72], [22, 0.62], [23, 0.48], [24, 0.34],
];

/** Valor de `uNight` para a escuridão `t` (0..1) e a hora opcional. Função pura (usada nos testes). */
export function nightValue(t: number, hour?: number): number {
  const k = Math.min(1, Math.max(0, t));
  if (hour === undefined) return k * DEFAULT_NIGHT;
  const h = ((hour % 24) + 24) % 24;
  let v = 0;
  for (let i = 1; i < HOUR_CURVE.length; i++) {
    const [h0, v0] = HOUR_CURVE[i - 1], [h1, v1] = HOUR_CURVE[i];
    if (h <= h1) {
      v = v0 + ((v1 - v0) * (h - h0)) / (h1 - h0);
      break;
    }
  }
  return k * v;
}

/** Escuridão (0 = dia, 1 = noite) por hora, com crepúsculo entre 17–19 h e 5–7 h. */
export function darknessAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 19 || h < 5) return 1;
  if (h >= 7 && h < 17) return 0;
  return h < 12 ? 1 - (h - 5) / 2 : (h - 17) / 2;
}

/**
 * 0 = dia, 1 = noite: acende janelas (gradualmente, por limiar), luminárias e letreiros.
 * Com `hour`, a fração de janelas acesas segue a curva da noite (pico 20–21 h, ≤ 10 % de madrugada).
 */
export function setNight(t: number, opts: { hour?: number } = {}): void {
  getMaterials();
  const k = Math.min(1, Math.max(0, t));
  nightUniform.value = nightValue(k, opts.hour);
  glowUniform.value = 1.1 * Math.min(1, k * 1.5);
  neonUniform.value = 0.15 + 1.6 * k;
}

/** Estado atual dos uniforms da noite (para depuração e testes). */
export function nightState(): { uNight: number; glow: number; neon: number } {
  return { uNight: nightUniform.value, glow: glowUniform.value, neon: neonUniform.value };
}
