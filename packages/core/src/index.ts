/**
 * @layerwise/core: the orientation engine.
 *
 * Phase 0 only defines the shared vocabulary. Analysis, candidates, metrics
 * and scoring arrive in Phase 1 (docs/WORKFLOW.md §2).
 */

/** The main objective the user picks. Each one is a weight vector over the metrics (§2.3). */
export const GOALS = ['strength', 'looks', 'speed', 'material', 'balanced'] as const;

export type Goal = (typeof GOALS)[number];

export function isGoal(value: string): value is Goal {
  return (GOALS as readonly string[]).includes(value);
}
