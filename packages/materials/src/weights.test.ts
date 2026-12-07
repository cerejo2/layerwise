import {
  GOALS,
  GOAL_WEIGHTS,
  analyse,
  fixture,
  orient,
  rank,
  type FixtureId,
} from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { MATERIAL_IDS } from './materials';
import { goalWeights, overhangDegFor } from './weights';

const sum = (w: Record<string, number | undefined>) =>
  Object.values(w).reduce<number>((s, v) => s + (v ?? 0), 0);

describe('weights per material', () => {
  it('PLA keeps the goal weights as they are', () => {
    for (const goal of GOALS) {
      const w = goalWeights(goal, 'PLA');
      for (const [k, v] of Object.entries(GOAL_WEIGHTS[goal])) {
        expect(w[k as keyof typeof w], `${goal}.${k}`).toBeCloseTo(v, 12);
      }
      expect(w.footprintSpan ?? 0).toBe(0);
    }
  });

  it('every row still sums to 1, with no negative weight', () => {
    for (const goal of GOALS) {
      for (const id of MATERIAL_IDS) {
        const w = goalWeights(goal, id);
        expect(sum(w), `${goal}/${id}`).toBeCloseTo(1, 12);
        for (const v of Object.values(w)) expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('TPU counts supports much more: it hates them (WORKFLOW §2.4)', () => {
    for (const goal of GOALS) {
      expect(goalWeights(goal, 'TPU').supportVolume!, goal).toBeGreaterThan(
        goalWeights(goal, 'PLA').supportVolume ?? 0,
      );
    }
  });

  it('warping filaments count a long first layer, more the more they warp', () => {
    const span = (id: (typeof MATERIAL_IDS)[number]) =>
      goalWeights('balanced', id).footprintSpan ?? 0;
    for (const id of ['PLA', 'PETG', 'TPU', 'PLA-CF', 'PETG-CF'] as const)
      expect(span(id), id).toBe(0);
    for (const id of ['ABS', 'ASA', 'PA', 'PC', 'PA-CF'] as const)
      expect(span(id), id).toBeGreaterThan(0);
    expect(span('PC')).toBeGreaterThan(span('ABS'));
    expect(span('PA-CF')).toBeLessThan(span('PA'));
  });

  it('the overhang limit is the material’s', () => {
    expect(overhangDegFor('PLA')).toBe(50);
    expect(overhangDegFor('TPU')).toBe(35);
    expect(overhangDegFor('PETG')).toBe(45);
  });
});

describe('the material changes the pick', () => {
  const PARTS: FixtureId[] = ['tbar', 'hook', 'shelfBracket', 'bridge', 'mushroom', 'arm', 'clip'];

  it('TPU’s pick never needs more support than PLA’s would, on the same search', () => {
    for (const id of PARTS) {
      const result = orient(analyse(fixture(id).build()), {
        overhangAngleDeg: overhangDegFor('TPU'),
        sphereSamples: 120,
      });
      for (const goal of GOALS) {
        const pla = rank(result, goal, { weights: goalWeights(goal, 'PLA') }).options[0];
        const tpu = rank(result, goal, { weights: goalWeights(goal, 'TPU') }).options[0];
        expect(tpu.evaluation.metrics.supportVolume, `${id}/${goal}`).toBeLessThanOrEqual(
          pla.evaluation.metrics.supportVolume + 1e-6,
        );
      }
    }
  });

  it('PC’s pick never has a longer first layer than PLA’s would, on the same search', () => {
    for (const id of PARTS) {
      const result = orient(analyse(fixture(id).build()), { sphereSamples: 120 });
      for (const goal of GOALS) {
        const pla = rank(result, goal, { weights: goalWeights(goal, 'PLA') }).options[0];
        const pc = rank(result, goal, { weights: goalWeights(goal, 'PC') }).options[0];
        expect(pc.evaluation.metrics.footprintSpan, `${id}/${goal}`).toBeLessThanOrEqual(
          pla.evaluation.metrics.footprintSpan + 1e-6,
        );
      }
    }
  });
});
