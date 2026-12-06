import { describe, expect, it } from 'vitest';
import { GOALS, isGoal } from './index';

describe('goals', () => {
  it('has the five goals from the workflow, without duplicates', () => {
    expect(GOALS).toHaveLength(5);
    expect(new Set(GOALS).size).toBe(GOALS.length);
  });

  it('recognises valid goals and rejects anything else', () => {
    expect(isGoal('strength')).toBe(true);
    expect(isGoal('balanced')).toBe(true);
    expect(isGoal('Strength')).toBe(false);
    expect(isGoal('')).toBe(false);
  });
});
