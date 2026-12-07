/** Goals as weight vectors over the metrics (WORKFLOW §2.3). */
import type { Goal } from './goals';
import type { Metrics } from './metrics';

export const METRIC_KEYS = [
  'supportVolume',
  'overhangArea',
  'buildHeight',
  'contactArea',
  'stairStep',
  'tippingRisk',
  'loadAcrossLayers',
  'cosmeticExposure',
  'footprintSpan',
] as const satisfies readonly (keyof Metrics)[];

export type MetricKey = (typeof METRIC_KEYS)[number];

/** Every metric is "lower is better" except these. */
export const HIGHER_IS_BETTER: ReadonlySet<MetricKey> = new Set<MetricKey>(['contactArea']);

export type Weights = Partial<Record<MetricKey, number>>;

/** Each row sums to 1. Tuned on the sample parts; revisit with the 20-part benchmark. */
export const GOAL_WEIGHTS: Record<Goal, Weights> = {
  strength: {
    loadAcrossLayers: 0.55,
    supportVolume: 0.1,
    tippingRisk: 0.15,
    contactArea: 0.1,
    buildHeight: 0.05,
    overhangArea: 0.05,
  },
  looks: {
    overhangArea: 0.3,
    cosmeticExposure: 0.3,
    stairStep: 0.25,
    supportVolume: 0.1,
    tippingRisk: 0.05,
  },
  speed: { buildHeight: 0.45, supportVolume: 0.35, tippingRisk: 0.1, contactArea: 0.1 },
  material: { supportVolume: 0.7, overhangArea: 0.1, tippingRisk: 0.1, contactArea: 0.1 },
  balanced: {
    supportVolume: 0.3,
    overhangArea: 0.15,
    buildHeight: 0.15,
    loadAcrossLayers: 0.15,
    stairStep: 0.1,
    tippingRisk: 0.1,
    contactArea: 0.05,
  },
};

/**
 * Scores every evaluation for a goal: each metric is min-max normalised over all the poses
 * tried (0 = best seen, 1 = worst seen), then weighted. Lower is better.
 */
export function scoreMetrics(
  metrics: readonly Metrics[],
  goal: Goal,
  weights: Weights = GOAL_WEIGHTS[goal],
): Float64Array {
  const scores = new Float64Array(metrics.length);
  for (const key of METRIC_KEYS) {
    const w = weights[key];
    if (!w) continue;
    let min = Infinity;
    let max = -Infinity;
    for (const m of metrics) {
      if (m[key] < min) min = m[key];
      if (m[key] > max) max = m[key];
    }
    const range = max - min;
    // Differences at rounding-noise level are not differences.
    if (!(range > 1e-9 * Math.max(1, Math.abs(max)))) continue;
    const higher = HIGHER_IS_BETTER.has(key);
    for (let i = 0; i < metrics.length; i++) {
      const t = (metrics[i][key] - min) / range;
      scores[i] += w * (higher ? 1 - t : t);
    }
  }
  return scores;
}
