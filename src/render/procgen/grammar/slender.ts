/**
 * Esbeltez: altura do topo de uma "pilha" de volumes (medida do chão) dividida pelo menor
 * lado do volume que forma a base dessa pilha (o pódio, mais largo, não conta).
 *
 * O limite evita torres "lápis" que destoam do low poly de brinquedo (ex.: 8 m × 117 m).
 * O código usa 6,5; o teste aceita até 7 (as lajes entre os volumes e os coroamentos dão a folga).
 */
export const MAX_SLENDERNESS = 6.5;

/**
 * Exceção do Polo de TI ("arranha-céus altíssimos"): 8 × o menor lado da base. As torres de TI
 * ocupam o retângulo útil do lote na base e afinam (escalonamento, torção com redução), então a
 * esbeltez é medida na base, não no topo. O teste aceita até 8,5 para elas.
 */
export const IT_SLENDERNESS = 8;

/** Altura máxima (m) de uma pilha cuja base tem `minSide` metros no lado menor. */
export function maxStackHeight(minSide: number, k = MAX_SLENDERNESS): number {
  return k * Math.max(0, minSide);
}

/**
 * Número máximo de andares de altura `fh`, começando na cota `y0`, para que o topo fique
 * dentro do limite de esbeltez de uma base com `minSide` metros. Nunca menos que `min`.
 */
export function slenderFloors(minSide: number, fh: number, y0 = 0, min = 1, k = MAX_SLENDERNESS): number {
  return Math.max(min, Math.floor((maxStackHeight(minSide, k) - y0) / fh + 1e-6));
}
