import { Color } from 'three';
import type { Rng } from './rng';
import type { StyleId } from './types';

export type RoofKind = 'flat' | 'gable' | 'hip' | 'pyramid' | 'shed' | 'mansard' | 'gambrel' | 'vault' | 'sawtooth' | 'hanok';
export type WindowKind = 'punched' | 'vertical' | 'ribbon' | 'curtain' | 'arched';

/**
 * Coroamento de torre (`StyleTower.crown`), a desenhar sobre a última laje:
 * - `flat`: laje plana com platibanda e equipamentos (`roof(..., kind: 'flat')`);
 * - `stepped`: recuos escalonados (zigurate) de 2–3 degraus, sem leque;
 * - `fan`: `decoCrown` (degraus + leque Art Déco + pináculo);
 * - `spire`: pináculo/antena alta sobre laje plana;
 * - `heliport`: laje plana com heliponto;
 * - `mansard`: último andar em mansarda com lucarnas (`roof(..., kind: 'mansard')`);
 * - `garden`: terraço verde na cobertura (`roof(..., kind: 'flat', green: true)`).
 */
export type TowerCrown = 'flat' | 'stepped' | 'fan' | 'spire' | 'heliport' | 'mansard' | 'garden';

/**
 * Pacote de identidade das torres e prédios altos de um estilo. **Ainda não é lido pelos
 * arquétipos**: os pacotes de zona (D residencial, E comercial, F escritórios/torres) aplicam
 * estes campos em `tower.ts`, `residential-high.ts`, `commercial.ts` e `office.ts`, usando as
 * primitivas de `geom/primitives.ts` (ver `docs/estilos.md`). Campo ausente = comportamento
 * atual. Todo sorteio feito para aplicar um campo deve usar um `fork('<canal>')` próprio.
 */
export interface StyleTower {
  /** Coroamento preferido da torre (ver `TowerCrown`). */
  crown: TowerCrown;
  /**
   * Varandas das torres residenciais: `none` (fachada lisa), `single` (varandas avulsas,
   * uma por vão alternado) ou `continuous` (faixa corrida em todo o andar).
   */
  balcony: 'none' | 'single' | 'continuous';
  /** Varandas e guarda-corpos de madeira (cor `pal.wood`) em vez de concreto/vidro. */
  woodBalcony?: boolean;
  /**
   * Escada de incêndio externa (`fireEscape` em `onFace`) numa empena lateral ou no fundo,
   * só nas torres médias (andares dentro de `midRise`). Projeta 1,1 m: conferir `faceRoom`.
   */
  fireEscape?: boolean;
  /** Brises (`brise` em `onFace`) na fachada principal e na mais ensolarada: lâminas verticais ou horizontais. */
  brise?: 'vertical' | 'horizontal';
  /**
   * Número gigante na empena (`giantNumber`, apateu coreano: 101, 102...), perto do topo da
   * face lateral cega, com 3 dígitos derivados da seed (canal próprio), no grupo `neon`.
   */
  numbering?: boolean;
  /**
   * Faixa vertical colorida na empena (cor `pal.accent`), de cima a baixo, ao lado do número
   * (apateu). Uma caixa de 0,1 m de espessura com 1/5 da largura da empena.
   */
  colorBand?: boolean;
  /**
   * Teto de andares do estilo em qualquer zona (ex.: Rural = 8). Já é aplicado: o `resolve`
   * combina este teto com o da política de gabarito em `ResolvedParams.maxFloors`, que os
   * arquétipos respeitam via `capFloors`/`growFloors`.
   */
  maxFloors?: number;
  /**
   * Faixa de andares [mín, máx] das "torres médias", onde `fireEscape` e `waterTank` valem.
   * Fora dela (torres altas), esses elementos são omitidos.
   */
  midRise?: [number, number];
  /** Caixa d'água na cobertura das torres médias: `wood` = `woodenWaterTank` (Nova York). */
  waterTank?: 'wood';
  /** Térreo livre sobre pilotis (`pilotis`) com o volume erguido um pé-direito. */
  pilotis?: boolean;
  /** Marquise na entrada: laje reta (`flat`) ou ondulada (`wave`, 3–4 segmentos). */
  marquee?: 'flat' | 'wave';
  /** Base de 1–2 andares com arcos de tijolo (janelas `arched` e pilastras em `pal.brick`). */
  brickArcade?: boolean;
  /** Volumes deslocados: blocos empilhados com deslocamento lateral alternado de 1–3 m. */
  offsetVolumes?: boolean;
  /** Terraços verdes nos recuos e na cobertura (`green: true` em `roof`). */
  greenTerrace?: boolean;
  /** Lucarnas na mansarda/telhado do topo (já desenhadas por `roof` em `mansard`). */
  dormers?: boolean;
}

export interface Style {
  id: StyleId;
  label: string;
  walls: number[];
  roofs: number[];
  trims: number[];
  glass: number[];
  accents: number[];
  /** Pesos de telhado para casas / prédios baixos (lidos por `lowRoof` em residential-low). */
  lowRoofs: [RoofKind, number][];
  /** Pesos de telhado para prédios altos. */
  highRoofs: [RoofKind, number][];
  /**
   * Pesos de telhado para o comércio baixo (lojas, lanchonetes, pousadas). **Ainda não é
   * lido**: o pacote E (comercial) deve sortear com `r.fork('roof').weighted(style.shopRoofs)`
   * quando o campo existir. Ausente = regra atual de `commercial.ts`.
   */
  shopRoofs?: [RoofKind, number][];
  lowWindows: WindowKind;
  highWindows: WindowKind;
  floorHeight: number;
  /** Fração da largura do vão ocupada pela janela. */
  windowWidth: number;
  /** Fração da altura do andar ocupada pela janela. */
  windowHeight: number;
  /** Largura alvo de cada vão (m). */
  bay: number;
  cornice: boolean;
  sills: boolean;
  bands: boolean;
  pilasters: boolean;
  shutters: boolean;
  /** Torres com recuos escalonados no topo (zigurate). */
  steppedCrown: boolean;
  roofPitch: number;
  /** Saturação/luminosidade extra aplicada na variação da paleta. */
  hueJitter: number;
  /**
   * Lucarnas também nos telhados de duas e quatro águas (já aplicado por `roof`, LOD0,
   * quando a água da frente tem altura para isso). A mansarda sempre tem lucarnas.
   */
  dormers?: boolean;
  /** Chance (0..1) de uma cobertura plana virar terraço verde (já aplicado por `roof`). */
  roofGarden?: number;
  /** Identidade das torres (coroa, varandas, brises...). Ausente = comportamento atual. */
  tower?: StyleTower;
  /**
   * Multiplicador do peso de sorteio por arquétipo, pela chave `id` do arquétipo ou, na falta,
   * pela família (`family`). 0 = proibido neste estilo. Ausente = 1.
   */
  archetypeWeights?: Record<string, number>;
}

const S = (s: Style) => s;

export const STYLES: Record<StyleId, Style> = {
  international: S({
    id: 'international', label: 'Internacional',
    walls: [0xe6dcc6, 0xc9d1d3, 0xd8b896, 0xb7c3b0, 0xeeeae0, 0xc6a68c],
    roofs: [0x5b6168, 0x8a5547, 0x6f7377, 0x4f5a63],
    trims: [0xf4efe4, 0xdcd6c8],
    glass: [0x3d6378, 0x48707f, 0x355a6e],
    accents: [0xd77949, 0x5d8fb8, 0xc8a14e, 0x5f9a7a, 0xb85c5c],
    lowRoofs: [['gable', 4], ['hip', 3], ['flat', 1]],
    highRoofs: [['flat', 1]],
    lowWindows: 'punched', highWindows: 'punched',
    floorHeight: 3.0, windowWidth: 0.55, windowHeight: 0.52, bay: 3.0,
    cornice: false, sills: true, bands: true, pilasters: false, shutters: false, steppedCrown: false,
    roofPitch: 0.45, hueJitter: 0.04,
    tower: {
      crown: 'flat', balcony: 'single', fireEscape: true, waterTank: 'wood', midRise: [4, 14],
    },
    archetypeWeights: { 'res.walkup': 1.3, 'res.slab': 1.2 },
  }),
  european: S({
    id: 'european', label: 'Europeu',
    walls: [0xe8cfa6, 0xdba98d, 0xe9e0c4, 0xbfc5ad, 0xf0dcc0, 0xc98f74],
    roofs: [0x9a4d3c, 0x7a3f35, 0x5e5a5a, 0xae6448],
    trims: [0xf6eedb, 0xe8dcc0],
    glass: [0x45606a, 0x3f5862],
    accents: [0x7a2e35, 0x2f5d4f, 0x9b6b2f, 0x3b4f7a],
    lowRoofs: [['gable', 4], ['hip', 3], ['mansard', 2]],
    highRoofs: [['mansard', 3], ['gable', 2], ['flat', 1]],
    lowWindows: 'punched', highWindows: 'vertical',
    floorHeight: 3.2, windowWidth: 0.42, windowHeight: 0.6, bay: 2.6,
    cornice: true, sills: true, bands: true, pilasters: false, shutters: true, steppedCrown: false,
    roofPitch: 0.6, hueJitter: 0.035,
    dormers: true,
    tower: { crown: 'mansard', balcony: 'single', dormers: true, midRise: [4, 10] },
    archetypeWeights: { 'res.courtyard': 1.6, 'res.rowCourt': 1.4, 'res.townhouse': 1.3, 'res.tower': 0.5, 'res.twin': 0.3 },
  }),
  artDeco: S({
    id: 'artDeco', label: 'Art Déco',
    walls: [0xe3cfa6, 0xd9bba8, 0xc8cbb9, 0xe0dccb, 0xb9a88a],
    roofs: [0x5a6467, 0x8a7a55, 0x4a5258],
    trims: [0xb69b63, 0x9f8350, 0xe8dcc0],
    glass: [0x35596b, 0x2f4f5f],
    accents: [0xb69b63, 0x2f6f73, 0x8c3b3b],
    lowRoofs: [['flat', 3], ['hip', 1]],
    highRoofs: [['flat', 1]],
    lowWindows: 'vertical', highWindows: 'vertical',
    floorHeight: 3.3, windowWidth: 0.4, windowHeight: 0.66, bay: 2.4,
    cornice: true, sills: false, bands: false, pilasters: true, shutters: false, steppedCrown: true,
    roofPitch: 0.35, hueJitter: 0.03,
    tower: { crown: 'fan', balcony: 'none', midRise: [6, 16] },
    archetypeWeights: { 'res.tower': 1.4, 'off.tower': 1.4, 'com.dept': 1.4, 'com.tower': 1.3 },
  }),
  midCentury: S({
    id: 'midCentury', label: 'Mid-Century',
    walls: [0xdccfb0, 0xe6ddd0, 0xbf8564, 0x8aa095, 0xe2c07a],
    roofs: [0x4c5356, 0x857a66, 0x6d5f4c],
    trims: [0xf2e6cc, 0x3f3a35],
    glass: [0x456a7a, 0x3e6070],
    accents: [0xe07b39, 0x2f8f9d, 0xe2b13c, 0xc9503f],
    lowRoofs: [['shed', 3], ['flat', 3], ['gable', 1]],
    highRoofs: [['flat', 1]],
    lowWindows: 'ribbon', highWindows: 'ribbon',
    floorHeight: 2.9, windowWidth: 0.8, windowHeight: 0.5, bay: 3.2,
    cornice: false, sills: false, bands: true, pilasters: false, shutters: false, steppedCrown: false,
    roofPitch: 0.22, hueJitter: 0.05,
    tower: { crown: 'flat', balcony: 'continuous', brise: 'vertical', pilotis: true, marquee: 'wave' },
    archetypeWeights: { 'res.slab': 1.8, 'off.campus': 1.5, 'com.strip': 1.4, 'com.diner': 1.4 },
  }),
  korean: S({
    id: 'korean', label: 'Coreano',
    walls: [0xcfcfca, 0xeee8dc, 0x95a3a6, 0xc4a68e, 0xe3e3e3, 0xd8cbb8],
    roofs: [0x3f555a, 0x5f7072, 0x2f3e44],
    trims: [0xf2dfbd, 0x6e7a7d],
    glass: [0x4a7887, 0x3b6573],
    accents: [0x2f6db5, 0xd94848, 0x3aa17e, 0xf2b134],
    lowRoofs: [['hanok', 6], ['flat', 2], ['hip', 1]],
    shopRoofs: [['hanok', 4], ['flat', 2]],
    highRoofs: [['flat', 1]],
    lowWindows: 'ribbon', highWindows: 'punched',
    floorHeight: 2.9, windowWidth: 0.62, windowHeight: 0.5, bay: 2.8,
    cornice: false, sills: false, bands: true, pilasters: false, shutters: false, steppedCrown: false,
    roofPitch: 0.35, hueJitter: 0.03,
    tower: { crown: 'flat', balcony: 'continuous', numbering: true, colorBand: true },
    archetypeWeights: { 'res.tower': 1.5, 'res.twin': 2, 'res.slab': 1.4, 'res.house': 1.2 },
  }),
  countryside: S({
    id: 'countryside', label: 'Rural',
    walls: [0xeee2c6, 0xd2ad90, 0xb8c2a2, 0xb06a52, 0xf2ece0, 0xc9b28a],
    roofs: [0x86463b, 0x5f6157, 0x7a5a3a, 0x4b5a4f],
    trims: [0xf3ede0, 0x6b4b34],
    glass: [0x546d6b, 0x4b6463],
    accents: [0x8d3b2f, 0x4f7a4a, 0xc79a3c],
    lowRoofs: [['gable', 6], ['gambrel', 1], ['hip', 1]],
    highRoofs: [['gable', 2], ['flat', 1]],
    lowWindows: 'punched', highWindows: 'punched',
    floorHeight: 2.9, windowWidth: 0.5, windowHeight: 0.52, bay: 3.0,
    cornice: false, sills: true, bands: false, pilasters: false, shutters: true, steppedCrown: false,
    roofPitch: 0.7, hueJitter: 0.05,
    tower: { crown: 'flat', balcony: 'continuous', woodBalcony: true, maxFloors: 8 },
    // sem torres: as famílias só de torres saem do sorteio e as torres saem das cadeias
    // (res.high fica com walk-up, lâmina e pencil). Células em que TODOS os candidatos são
    // torres (polo de TI, financeiro) ignoram a proibição no catálogo; nelas vale o teto
    // `tower.maxFloors` aplicado no resolve.
    archetypeWeights: {
      'res.tower': 0, 'res.twin': 0, 'com.tower': 0, 'tour.tower': 0, 'off.tower': 0,
      'off.rowSky': 0, 'it.twist': 0, 'it.taper': 0, 'it.split': 0, 'it.narrow': 0, 'it.narrowRow': 0,
      'fin.modular': 0,
      'res.house': 1.3, 'res.cottage': 1.5,
    },
  }),
  retroIndustrial: S({
    id: 'retroIndustrial', label: 'Industrial Retrô',
    walls: [0xa5674f, 0x8f5a46, 0xb7a68c, 0x7d8a8f, 0xb98a6a],
    roofs: [0x535d62, 0x7d766a, 0x464c4f],
    trims: [0xd8cfbf, 0x5b5148],
    glass: [0x4a676f, 0x3e5a61],
    accents: [0xc98a2b, 0x2f5f6f, 0x8c2f2f],
    lowRoofs: [['gable', 3], ['sawtooth', 2], ['flat', 2]],
    highRoofs: [['flat', 1]],
    lowWindows: 'arched', highWindows: 'arched',
    floorHeight: 3.6, windowWidth: 0.5, windowHeight: 0.6, bay: 3.0,
    cornice: true, sills: true, bands: true, pilasters: true, shutters: false, steppedCrown: false,
    roofPitch: 0.4, hueJitter: 0.04,
    tower: { crown: 'flat', balcony: 'none', fireEscape: true, waterTank: 'wood', brickArcade: true, midRise: [3, 12] },
    archetypeWeights: { 'res.walkup': 1.5, 'res.row': 1.3, 'ind.brick': 1.6 },
  }),
  modern: S({
    id: 'modern', label: 'Moderno',
    walls: [0xe9ecec, 0xc7d0d4, 0x9aa5ab, 0x3d4449, 0xd9d4ca, 0xf5f5f2],
    roofs: [0x515d64, 0x3c4448, 0x6c7a80],
    trims: [0xdfe6e8, 0x2b3134],
    glass: [0x2f6a86, 0x3b7c96, 0x2a5f78, 0x467f8f],
    accents: [0x1fa6a6, 0xf2a33a, 0x3a6fd9, 0xe2493b],
    lowRoofs: [['flat', 5], ['shed', 2]],
    highRoofs: [['flat', 1]],
    lowWindows: 'ribbon', highWindows: 'curtain',
    floorHeight: 3.2, windowWidth: 0.8, windowHeight: 0.6, bay: 3.2,
    cornice: false, sills: false, bands: true, pilasters: false, shutters: false, steppedCrown: false,
    roofPitch: 0.2, hueJitter: 0.03,
    roofGarden: 0.35,
    tower: { crown: 'garden', balcony: 'continuous', offsetVolumes: true, greenTerrace: true },
    archetypeWeights: { 'res.twin': 1.4, 'res.pencil': 1.4, 'ind.modern': 1.4 },
  }),
};

export const STYLE_IDS = Object.keys(STYLES) as StyleId[];

/** Paleta concreta de um edifício (já variada pela seed). */
export interface Palette {
  wall: number;
  wall2: number;
  roof: number;
  trim: number;
  glass: number;
  accent: number;
  accent2: number;
  door: number;
  concrete: number;
  asphalt: number;
  metal: number;
  steel: number;
  rust: number;
  brick: number;
  wood: number;
  grass: number;
  grassDark: number;
  soil: number;
  leaf: number;
  leafDark: number;
  water: number;
  solar: number;
  white: number;
  dark: number;
  warmLight: number;
}

const tmp = new Color();
const hsl = { h: 0, s: 0, l: 0 };

/** Varia levemente matiz/saturação/luminosidade de uma cor sRGB. */
export function vary(hex: number, rng: Rng, amount: number): number {
  tmp.setHex(hex);
  tmp.getHSL(hsl);
  tmp.setHSL(
    (hsl.h + rng.jitter(0, amount * 0.5) + 1) % 1,
    Math.min(1, Math.max(0, hsl.s + rng.jitter(0, amount))),
    Math.min(0.95, Math.max(0.05, hsl.l + rng.jitter(0, amount))),
  );
  return tmp.getHex();
}

export function shade(hex: number, dl: number): number {
  tmp.setHex(hex);
  tmp.getHSL(hsl);
  tmp.setHSL(hsl.h, hsl.s, Math.min(0.97, Math.max(0.03, hsl.l + dl)));
  return tmp.getHex();
}

export function makePalette(style: Style, rng: Rng, visualLevel: number): Palette {
  const j = style.hueJitter;
  const wall = vary(rng.pick(style.walls), rng, j);
  const quality = (visualLevel - 1) * 0.015;
  return {
    wall,
    wall2: vary(rng.pick(style.walls), rng, j),
    roof: vary(rng.pick(style.roofs), rng, j * 0.6),
    trim: rng.pick(style.trims),
    glass: shade(rng.pick(style.glass), quality),
    accent: rng.pick(style.accents),
    accent2: rng.pick(style.accents),
    door: shade(rng.pick([0x4a3b30, 0x2f3a40, 0x5c2f2a, 0x34433a]), 0),
    concrete: vary(0xa9a79f, rng, 0.02),
    asphalt: 0x56595b,
    metal: vary(0x8b969b, rng, 0.02),
    steel: 0x6f787c,
    rust: vary(0xa0623f, rng, 0.03),
    brick: vary(0xa55a44, rng, 0.03),
    wood: vary(0x8c6444, rng, 0.03),
    grass: vary(0x86a05f, rng, 0.03),
    grassDark: 0x6f8a4e,
    soil: vary(0x9a7656, rng, 0.03),
    leaf: vary(0x5f8f4e, rng, 0.05),
    leafDark: vary(0x46704a, rng, 0.04),
    water: 0x4aa3c2,
    solar: 0x243c63,
    white: 0xeeeae0,
    dark: 0x3a4044,
    warmLight: 0xffd28a,
  };
}
