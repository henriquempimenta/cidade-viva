export type Zone = 'residential' | 'commercial' | 'industrial' | 'office';

export type Specialization =
  | 'generic'
  | 'selfSufficient'
  | 'wallToWall'
  | 'leisure'
  | 'tourism'
  | 'organic'
  | 'farming'
  | 'forestry'
  | 'ore'
  | 'oil'
  | 'itCluster'
  | 'financial';

export type Density = 'low' | 'high' | 'single';

export type StyleId =
  | 'international'
  | 'european'
  | 'artDeco'
  | 'midCentury'
  | 'korean'
  | 'countryside'
  | 'retroIndustrial'
  | 'modern';

export type CellCount = 1 | 2 | 3 | 4;
export type Lod = 0 | 1 | 2;
export type IndustrySubtype = 'extractor' | 'processor';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** Lado da esquina do lote, olhando da rua (a frente fica em +Z). */
export type Corner = 'left' | 'right';

/** Tipos de âncora de animação/efeito que o jogo pode instanciar sobre o edifício. */
export type AnchorKind =
  | 'smoke' | 'steam' | 'flare' | 'rotor' | 'pumpjack' | 'beacon' | 'flag'
  | 'conveyor' | 'crane' | 'fountain' | 'sign';

/**
 * Ponto de animação/efeito no espaço do lote (origem no centro, frente em +Z, metros).
 * A biblioteca só descreve onde e como; a animação fica a cargo do jogo.
 */
export interface Anchor {
  kind: AnchorKind;
  /** Posição no espaço do lote. */
  pos: [number, number, number];
  /** Eixo (normalizado) de rotação/emissão: rotor, esteira, direção da fumaça... */
  axis?: [number, number, number];
  /** Raio característico (m): pás do rotor, boca da chaminé, alcance do holofote. */
  radius?: number;
  /** Fase inicial (0..1) para não sincronizar edifícios vizinhos. */
  phase?: number;
  /** Escala/intensidade relativa (1 = padrão). */
  scale?: number;
  /** Cor sugerida (0xRRGGBB), ex.: vermelho da baliza. */
  color?: number;
}

export interface Policies {
  /** Edifício histórico: a estatística continua a subir, mas o visual fica congelado neste nível. */
  historic?: { frozenVisualLevel: number };
  /** Proibição de arranha-céus: o nível máximo fica limitado a (máx - 1) e a altura é limitada. */
  highRiseBan?: boolean;
  /** Filtrar resíduos industriais: chaminés com filtro, menos fumaça e poluição. */
  filterIndustrialWaste?: boolean;
  /** Indústria 4.0: visual automatizado, mais produção e menos empregos. */
  industry40?: boolean;
}

export interface BuildingParams {
  zone: Zone;
  specialization?: Specialization;
  /** Ignorada quando a especialização força a densidade. */
  density?: Density;
  /** 1–5 (residencial) ou 1–3 (demais); níveis fixos são forçados a 1. */
  level?: number;
  footprint?: { w: CellCount; d: CellCount };
  style?: StyleId;
  seed?: number | string;
  /** Indústria especializada sobre o recurso natural: pode gerar extratores. */
  onResource?: boolean;
  /** Força extrator/processador (o extrator só é válido com onResource). */
  subtype?: IndustrySubtype;
  policies?: Policies;
  /** Vizinhos colados (lotes conjugados): as laterais encostadas ficam sem janelas. */
  neighbors?: { left?: boolean; right?: boolean };
  lod?: Lod;
  /** Gerar o chão do lote (grama, calçada). Use false se o jogo já desenha o terreno. */
  ground?: boolean;
  /** Tamanho de uma célula em metros (padrão 8). */
  cellSize?: number;
  /** Estação do ano (vegetação, campos). Sem efeito por enquanto. */
  season?: Season;
  /** Lote de esquina: lado que também dá para a rua. Sem efeito por enquanto. */
  corner?: Corner;
  /** Testada (m): largura da frente voltada para a rua (padrão: a largura do lote). Sem efeito por enquanto. */
  frontage?: number;
  /**
   * Profundidade da calçada (m) na frente do lote. Padrão: `clamp(cellSize × 0,2, 0,8, 2)`.
   * Use `0` com `ground: false` quando o jogo já desenha a calçada: o edifício avança até a divisa.
   */
  sidewalk?: number;
  /** Quando true, suprime pessoas estáticas em `grammar/life.ts` (útil quando o jogo já anima pedestres vivos). */
  skipPeople?: boolean;
}

export interface ResolvedParams {
  zone: Zone;
  specialization: Specialization;
  density: Density;
  /** Nível estatístico (moradores, empregos, impostos). */
  level: number;
  /** Nível usado para a geometria (pode ficar congelado pelo histórico). */
  visualLevel: number;
  maxLevel: number;
  /** Nível máximo permitido depois das políticas. */
  levelCap: number;
  fixedLevel: boolean;
  footprint: { w: CellCount; d: CellCount };
  style: StyleId;
  seed: string;
  onResource: boolean;
  subtype: IndustrySubtype | null;
  policies: Required<Omit<Policies, 'historic'>> & { historic: Policies['historic'] | null };
  neighbors: { left: boolean; right: boolean };
  lod: Lod;
  ground: boolean;
  cellSize: number;
  /** Dimensões do lote em metros. */
  W: number;
  D: number;
  /** Teto de andares imposto por políticas (Infinity quando não há). */
  maxFloors: number;
  /** Estação pedida (`null` = neutra, aparência atual). */
  season: Season | null;
  /** Lado de esquina (`null` = lote de meio de quadra). */
  corner: Corner | null;
  /** Testada em metros, limitada a (0, W]; padrão W. */
  frontage: number;
  /** Profundidade da calçada em metros (0 = sem calçada). */
  sidewalk: number;
  /** Se true, omite bonecos estáticos de `life.ts`. */
  skipPeople: boolean;
}

export interface Capacity {
  households: number;
  jobs: number;
}

export interface BuildingMeta {
  archetype: string;
  archetypeName: string;
  /** Linha evolutiva do lote (estável entre níveis). */
  family: string;
  zone: Zone;
  specialization: Specialization;
  density: Density;
  statLevel: number;
  visualLevel: number;
  subtype: IndustrySubtype | null;
  floors: number;
  floorArea: number;
  /** Altura do edifício (m), sem efeitos como fumaça; o `boundingBox` inclui tudo. */
  height: number;
  lot: { w: number; d: number; widthM: number; depthM: number };
  boundingBox: { min: [number, number, number]; max: [number, number, number] };
  triangleCount: number;
  capacity: Capacity;
  /** Multiplicadores de consumo/produção para a simulação (1 = neutro). */
  modifiers: Record<string, number>;
  tags: string[];
  /** Pontos de animação/efeito (fumaça, rotores, balizas...) no espaço do lote. */
  anchors: Anchor[];
  /**
   * Versão do gerador que produziu o edifício (`GENERATOR_VERSION`). Muda quando a saída para
   * os mesmos parâmetros muda: use-a para invalidar caches persistidos pelo jogo.
   */
  generatorVersion: string;
}
