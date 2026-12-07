/**
 * The material's say in the ranking (WORKFLOW §2.4): the goal's weights, nudged. Guesses, like
 * the goal weights themselves, until the NERD prints (§7) tune them.
 */
import { GOAL_WEIGHTS, type Goal, type Weights } from '@layerwise/core';
import { MATERIALS, warpRank, warps, type MaterialId } from './materials';

/** TPU: supports on a flexible print are slow, messy and hard to pull off. */
const TPU_SUPPORT = 0.4;
/**
 * Per warp level, from medium up: medium 0.02, high 0.03, very high 0.04 (before normalising).
 * A tie-break, not a driver: flat parts in ABS still print flat, with a brim or an enclosure
 * (the settings say so). The same again on tipping: a small base lifts more easily.
 */
const WARP_PER_LEVEL = 0.01;

/** The goal's weights for this filament, still summing to 1. PLA leaves them as they are. */
export function goalWeights(goal: Goal, material: MaterialId): Weights {
  const m = MATERIALS[material];
  const w: Weights = { ...GOAL_WEIGHTS[goal] };
  if (m.flexible) w.supportVolume = (w.supportVolume ?? 0) + TPU_SUPPORT;
  if (warps(m)) {
    const extra = WARP_PER_LEVEL * warpRank(m.warp);
    w.footprintSpan = (w.footprintSpan ?? 0) + extra;
    w.tippingRisk = (w.tippingRisk ?? 0) + extra;
  }
  const keys = Object.keys(w) as (keyof Weights)[];
  const total = keys.reduce((s, k) => s + (w[k] ?? 0), 0);
  for (const k of keys) w[k] = (w[k] ?? 0) / total;
  return w;
}

/** Faces steeper than this from vertical need support, for this filament. */
export const overhangDegFor = (material: MaterialId): number => MATERIALS[material].overhangDeg;
