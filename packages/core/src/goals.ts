/** The main objective the user picks. Each one is a weight vector over the metrics (WORKFLOW §2.3). */
export const GOALS = ['strength', 'looks', 'speed', 'material', 'balanced'] as const;

export type Goal = (typeof GOALS)[number];

export function isGoal(value: string): value is Goal {
  return (GOALS as readonly string[]).includes(value);
}
