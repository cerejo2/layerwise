/**
 * The filament table (WORKFLOW §2.5). Starting values from typical datasheets, not
 * measurements: every brand differs, so the app always says to check the spool.
 */

/** "Where will it live?" on the objective screen. */
export const ENVIRONMENTS = ['indoors', 'outdoors', 'hot', 'flexes'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

/** The order is the tie-break: easier and more common first. */
export const MATERIAL_IDS = [
  'PLA',
  'PETG',
  'ASA',
  'ABS',
  'TPU',
  'PA',
  'PC',
  'PLA-CF',
  'PETG-CF',
  'PA-CF',
] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

export const WARP_LEVELS = ['low', 'lowMedium', 'medium', 'high', 'veryHigh'] as const;
export type WarpLevel = (typeof WARP_LEVELS)[number];

export type Enclosure = 'no' | 'helps' | 'needed';
export type Drying = 'no' | 'recommended' | 'required';
export type UvResistance = 'poor' | 'fair' | 'good';

export interface Material {
  id: MaterialId;
  /** The plain polymer of a carbon-fibre blend; itself for the others. */
  base: MaterialId;
  /** Faces steeper than this from vertical need support. */
  overhangDeg: number;
  warp: WarpLevel;
  /** Nozzle and bed temperature ranges, °C. */
  nozzleC: readonly [number, number];
  bedC: readonly [number, number];
  /** Part-cooling fan range, %. */
  fanPct: readonly [number, number];
  enclosure: Enclosure;
  dry: Drying;
  /** Wears a brass nozzle: needs a hardened one. */
  abrasive: boolean;
  flexible: boolean;
  /** Carbon fibre: stiffer, but more brittle than its base. */
  stiff: boolean;
  /** Bends a little before it breaks, instead of snapping. */
  tough: boolean;
  /** Smells and gives off fumes worth venting. */
  fumes: boolean;
  /** Roughly where it starts to soften under a light load, °C. */
  heatC: number;
  uv: UvResistance;
  /** g/cm³, for the weight estimates (Phase 4). */
  densityGcm3: number;
  /** 0 = prints anywhere, 5 = needs a tuned printer and patience. */
  difficulty: number;
}

const plain = {
  abrasive: false,
  flexible: false,
  stiff: false,
  tough: false,
  fumes: false,
} as const;

export const MATERIALS: Record<MaterialId, Material> = {
  PLA: {
    ...plain,
    id: 'PLA',
    base: 'PLA',
    overhangDeg: 50,
    warp: 'low',
    nozzleC: [200, 220],
    bedC: [55, 65],
    fanPct: [100, 100],
    enclosure: 'no',
    dry: 'no',
    heatC: 55,
    uv: 'poor',
    densityGcm3: 1.24,
    difficulty: 0,
  },
  PETG: {
    ...plain,
    id: 'PETG',
    base: 'PETG',
    overhangDeg: 45,
    warp: 'lowMedium',
    nozzleC: [230, 250],
    bedC: [70, 85],
    fanPct: [30, 50],
    enclosure: 'no',
    dry: 'recommended',
    tough: true,
    heatC: 70,
    uv: 'fair',
    densityGcm3: 1.27,
    difficulty: 1,
  },
  ASA: {
    ...plain,
    id: 'ASA',
    base: 'ASA',
    overhangDeg: 45,
    warp: 'high',
    nozzleC: [240, 260],
    bedC: [90, 110],
    fanPct: [0, 20],
    enclosure: 'needed',
    dry: 'no',
    tough: true,
    fumes: true,
    heatC: 95,
    uv: 'good',
    densityGcm3: 1.07,
    difficulty: 3,
  },
  ABS: {
    ...plain,
    id: 'ABS',
    base: 'ABS',
    overhangDeg: 45,
    warp: 'high',
    nozzleC: [240, 260],
    bedC: [90, 110],
    fanPct: [0, 20],
    enclosure: 'needed',
    dry: 'no',
    tough: true,
    fumes: true,
    heatC: 95,
    uv: 'poor',
    densityGcm3: 1.04,
    difficulty: 3,
  },
  TPU: {
    ...plain,
    id: 'TPU',
    base: 'TPU',
    overhangDeg: 35,
    warp: 'low',
    nozzleC: [210, 230],
    bedC: [30, 60],
    fanPct: [30, 60],
    enclosure: 'no',
    dry: 'recommended',
    flexible: true,
    heatC: 60,
    uv: 'fair',
    densityGcm3: 1.21,
    difficulty: 3,
  },
  PA: {
    ...plain,
    id: 'PA',
    base: 'PA',
    overhangDeg: 45,
    warp: 'high',
    nozzleC: [250, 280],
    bedC: [70, 90],
    fanPct: [0, 30],
    enclosure: 'needed',
    dry: 'required',
    tough: true,
    heatC: 80,
    uv: 'fair',
    densityGcm3: 1.14,
    difficulty: 4,
  },
  PC: {
    ...plain,
    id: 'PC',
    base: 'PC',
    overhangDeg: 45,
    warp: 'veryHigh',
    nozzleC: [260, 300],
    bedC: [100, 120],
    fanPct: [0, 20],
    enclosure: 'needed',
    dry: 'required',
    tough: true,
    fumes: true,
    heatC: 115,
    uv: 'fair',
    densityGcm3: 1.2,
    difficulty: 5,
  },
  'PLA-CF': {
    ...plain,
    id: 'PLA-CF',
    base: 'PLA',
    overhangDeg: 50,
    warp: 'low',
    nozzleC: [205, 225],
    bedC: [55, 65],
    fanPct: [100, 100],
    enclosure: 'no',
    dry: 'no',
    abrasive: true,
    stiff: true,
    heatC: 60,
    uv: 'poor',
    densityGcm3: 1.29,
    difficulty: 1,
  },
  'PETG-CF': {
    ...plain,
    id: 'PETG-CF',
    base: 'PETG',
    overhangDeg: 45,
    warp: 'low',
    nozzleC: [235, 255],
    bedC: [70, 85],
    fanPct: [30, 50],
    enclosure: 'no',
    dry: 'recommended',
    abrasive: true,
    stiff: true,
    heatC: 75,
    uv: 'fair',
    densityGcm3: 1.3,
    difficulty: 2,
  },
  'PA-CF': {
    ...plain,
    id: 'PA-CF',
    base: 'PA',
    overhangDeg: 45,
    warp: 'medium',
    nozzleC: [255, 285],
    bedC: [70, 90],
    fanPct: [0, 30],
    enclosure: 'helps',
    dry: 'required',
    abrasive: true,
    stiff: true,
    tough: true,
    heatC: 120,
    uv: 'fair',
    densityGcm3: 1.22,
    difficulty: 4,
  },
};

export function isMaterialId(value: string): value is MaterialId {
  return (MATERIAL_IDS as readonly string[]).includes(value);
}

export const baseOf = (id: MaterialId): MaterialId => MATERIALS[id].base;

/** 0 (low) to 4 (very high). */
export const warpRank = (w: WarpLevel): number => WARP_LEVELS.indexOf(w);

/** Warps enough that a long first layer lifts at the corners. */
export const warps = (m: Material): boolean => warpRank(m.warp) >= warpRank('medium');
