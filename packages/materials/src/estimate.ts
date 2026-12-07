/**
 * Filament, time and cost for one pose (WORKFLOW §2.8, v1 heuristic). Built from the settings
 * the app recommends and a few measures of the pose; always a range, because a slicer's paths,
 * the printer's real speed and the filament brand all move the number. Phase 5 checks it
 * against a real slicer.
 */
import type { Metrics } from '@layerwise/core';
import { MATERIALS, isMaterialId, type MaterialId } from './materials';
import type { Printer } from './printer';
import type { SettingKey, SettingsAdvice } from './settings';

/** Starting prices, € per kg for a typical 1 kg spool (2026). The user can change them. */
export const PRICE_PER_KG: Record<MaterialId, number> = {
  PLA: 20,
  PETG: 22,
  ASA: 28,
  ABS: 22,
  TPU: 32,
  PA: 45,
  PC: 40,
  'PLA-CF': 35,
  'PETG-CF': 38,
  'PA-CF': 60,
};

/** Slicers draw lines a little wider than the nozzle. */
const LINE_WIDTH = 1.125;
/**
 * Average melted plastic per second on a 0.4 mm nozzle at normal speed, mm³/s, over the
 * whole print (accelerations and short moves included): between an older bed-slinger and a
 * fast core-XY. The range below covers both ends.
 */
const FLOW_04 = 7;
const SPEED_FLOW: Record<string, number> = { normal: 1, slowOuter: 0.85, slow: 0.5, fast: 1.4 };
/** How fast each filament can be pushed through, against PLA. */
const MATERIAL_FLOW: Record<MaterialId, number> = {
  PLA: 1,
  PETG: 0.85,
  ASA: 0.9,
  ABS: 0.9,
  TPU: 0.6,
  PA: 0.75,
  PC: 0.7,
  'PLA-CF': 0.9,
  'PETG-CF': 0.8,
  'PA-CF': 0.7,
};
/** Seconds each layer costs beyond extruding: the move up, travel, retractions. */
const PER_LAYER_S = 3;
/** Travel between islands and features, as a share of extrusion time. */
const TRAVEL = 1.15;
/** How much of the support envelope gets filled with plastic. */
const SUPPORT_FILL: Record<string, number> = { normal: 0.18, tree: 0.12 };
/** Lightning fills only under the top, far less than its nominal density. */
const PATTERN_FILL: Record<string, number> = { gyroid: 1, grid: 1, lightning: 0.5 };

/** The spread around the middle figure. */
const GRAMS_RANGE = [0.85, 1.2] as const;
const TIME_RANGE = [0.65, 1.5] as const;

export interface EstimateInput {
  /** The whole part, mm³ and mm² (not the search's simplified copy). */
  volume: number;
  surfaceArea: number;
  /** The pose. */
  metrics: Metrics;
  /** The settings recommended for that pose. */
  advice: SettingsAdvice;
  material: MaterialId;
  printer: Printer;
  /** € per kg. */
  pricePerKg: number;
}

export interface Estimate {
  grams: [number, number];
  minutes: [number, number];
  /** €. */
  cost: [number, number];
  /** Middle figures, mm³ of plastic, for anyone checking the sums. */
  parts: { walls: number; skins: number; infill: number; support: number; brim: number };
}

export function estimatePrint(x: EstimateInput): Estimate {
  const get = (key: SettingKey) => x.advice.settings.find((s) => s.key === key)?.value;
  const num = (key: SettingKey) => {
    const v = get(key);
    return typeof v === 'number' ? v : 0;
  };
  const m = x.metrics;
  const line = LINE_WIDTH * x.printer.nozzleMm;
  const layer = num('layerHeight');

  // Walls run up the sides; skins cover what faces up and down (as much down as up).
  const sides = Math.max(0, x.surfaceArea - 2 * m.skinArea);
  const wallsRaw = sides * num('walls') * line;
  const skinsRaw = m.skinArea * (num('topLayers') + num('bottomLayers')) * layer;
  const shellRaw = wallsRaw + skinsRaw;
  // A small or thin part is all shell: never more than the part itself.
  const shrink = shellRaw > x.volume ? x.volume / shellRaw : 1;
  const walls = wallsRaw * shrink;
  const skins = skinsRaw * shrink;
  const pattern = String(get('infillPattern') ?? 'gyroid');
  const infill =
    Math.max(0, x.volume - walls - skins) * (num('infill') / 100) * (PATTERN_FILL[pattern] ?? 1);
  const supportKind = String(get('supports') ?? 'off');
  const support = m.supportVolume * (SUPPORT_FILL[supportKind] ?? 0);
  const brim = num('brim') * 2 * (m.bedLong + m.bedShort) * layer;
  const mm3 = walls + skins + infill + support + brim;

  const grams = (mm3 / 1000) * MATERIALS[x.material].densityGcm3;
  const flow =
    FLOW_04 *
    Math.pow(x.printer.nozzleMm / 0.4, 1.5) *
    (SPEED_FLOW[String(get('speed'))] ?? 1) *
    MATERIAL_FLOW[x.material];
  const layers = layer > 0 ? Math.ceil(m.buildHeight / layer) : 0;
  const minutes = ((mm3 / flow) * TRAVEL + layers * PER_LAYER_S) / 60;

  const g: [number, number] = [grams * GRAMS_RANGE[0], grams * GRAMS_RANGE[1]];
  return {
    grams: g,
    minutes: [minutes * TIME_RANGE[0], minutes * TIME_RANGE[1]],
    cost: [(g[0] * x.pricePerKg) / 1000, (g[1] * x.pricePerKg) / 1000],
    parts: { walls, skins, infill, support, brim },
  };
}

/** Prices above this are a typo, not a filament. */
export const PRICE_MAX = 1000;

/** A price the user typed, € per kg: a positive number below PRICE_MAX, comma or point. */
export function parsePrice(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw.trim().replace(',', '.')) : raw;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 && n < PRICE_MAX ? n : null;
}

/** Prices read back from storage: known filaments, sensible numbers; the rest from defaults. */
export function parsePrices(raw: unknown): Record<MaterialId, number> {
  const out = { ...PRICE_PER_KG };
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = parsePrice(v);
    if (isMaterialId(k) && n !== null) out[k] = n;
  }
  return out;
}
