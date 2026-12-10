import { describe, expect, it } from 'vitest';
import { describePose } from './explain';
import { angleDeg } from './math';
import type { Vec3 } from './math';
import { orient, rank, ratePoses, sameOutcome, scoreAll } from './orient';
import { box, extrudeProfile, HOOK_PROFILE, T_PROFILE } from './samples';

const codes = (r: { reasons: { code: string }[] }) => r.reasons.map((x) => x.code);

describe('orient + rank', () => {
  const tbar = orient(extrudeProfile(T_PROFILE, 10));

  it('always evaluates the pose the part was uploaded in', () => {
    const base = tbar.evaluations[tbar.baselineIndex]!;
    expect(base.down).toEqual([0, 0, -1]);
    expect(base.sources).toContain('original');
    expect(tbar.evaluations.length).toBeGreaterThan(150);
  });

  it('reports each pose as it is evaluated, in order, for the live view', () => {
    const seen: [number, number][] = [];
    const downs: Vec3[] = [];
    const r = orient(box(30, 20, 10), {
      sphereSamples: 24,
      onProgress: (done, total, latest) => {
        seen.push([done, total]);
        if (latest) downs.push(latest.down);
      },
    });
    expect(downs).toEqual(r.evaluations.map((e) => e.down));
    expect(seen.at(-1)).toEqual([r.evaluations.length, r.evaluations.length]);
  });

  it('least material: the T-bar ends up needing no support', () => {
    const r = rank(tbar, 'material');
    const best = r.options[0]!;
    expect(best.evaluation.metrics.supportVolume).toBeLessThan(40); // vs ~4000 upright
    expect(best.pose.kind).not.toBe('same');
    expect(codes(best)).toContain('supportsRemoved');
  });

  it('returns three genuinely different options', () => {
    const { options } = rank(tbar, 'balanced');
    expect(options).toHaveLength(3);
    for (let i = 0; i < options.length; i++)
      for (let j = i + 1; j < options.length; j++)
        expect(
          angleDeg(options[i]!.evaluation.down, options[j]!.evaluation.down),
        ).toBeGreaterThanOrEqual(20);
  });

  it('never offers a mirror twin of an option as another option', () => {
    // Lying on its front or its back is the same print for an extruded T.
    for (const goal of ['balanced', 'material', 'speed'] as const) {
      const { options } = rank(tbar, goal);
      for (let i = 0; i < options.length; i++)
        for (let j = i + 1; j < options.length; j++)
          expect(
            sameOutcome(
              options[i]!.evaluation.metrics,
              options[j]!.evaluation.metrics,
              tbar.analysis.diagonal,
            ),
          ).toBe(false);
    }
  });

  it('without a stated load, it talks about the length, not a load', () => {
    const rod = orient(box(10, 10, 80));
    const reasons = codes(rank(rod, 'strength').options[0]!);
    expect(reasons).toContain('layersAlongLength');
    expect(reasons).not.toContain('layersAlongLoad');
  });

  it('speed: a standing rod is laid down', () => {
    const rod = orient(box(10, 10, 80));
    const best = rank(rod, 'speed').options[0]!;
    expect(best.evaluation.metrics.buildHeight).toBeLessThan(15);
    const height = best.reasons.find((x) => x.code === 'heightReduced');
    expect(height?.params?.pct).toBeGreaterThanOrEqual(80);
  });

  it('strength: the hook is laid so the load runs along the layers', () => {
    const hook = orient(extrudeProfile(HOOK_PROFILE, 12), { loads: [{ direction: [0, 0, -1] }] });
    const best = rank(hook, 'strength').options[0]!;
    expect(best.evaluation.metrics.loadAcrossLayers).toBeLessThan(0.2);
    expect(codes(best)).toContain('layersAlongLoad');
  });

  it('keeps the upload pose when nothing beats it', () => {
    // A cube is symmetric: every axis pose scores the same, so don't rotate it for nothing.
    const cube = orient(box(20, 20, 20));
    const best = rank(cube, 'material').options[0]!;
    expect(best.pose.kind).toBe('same');
    expect(codes(best)).toEqual(['alreadyBest']);
  });
});

describe('describePose', () => {
  it('names the move from the upload pose', () => {
    expect(describePose([0, 0, -1], [0, 0, -1]).kind).toBe('same');
    expect(describePose([0, 0, 1], [0, 0, -1]).kind).toBe('upsideDown');
    expect(describePose([1, 0, 0], [0, 0, -1]).kind).toBe('onSide');
    const tilted = describePose([0.5, 0, -0.866], [0, 0, -1]);
    expect(tilted.kind).toBe('tilted');
    expect(tilted.angleDeg).toBeCloseTo(30, 0);
  });
});

describe('ratePoses', () => {
  it('puts the best pose at 100 and the worst at 0 (lower score is better)', () => {
    expect([...ratePoses([3, 1, 2, 5, 4])]).toEqual([50, 100, 75, 0, 25]);
  });

  it('gives tied poses the same, higher rating', () => {
    // A mirror twin of the best pose is just as good, not one place worse.
    const r = ratePoses([1, 1, 2, 3]);
    expect([r[0], r[1], r[3]]).toEqual([100, 100, 0]);
    expect(r[2]).toBeCloseTo(100 / 3, 9);
    expect([...ratePoses([2, 2, 2])]).toEqual([100, 100, 100]);
  });

  it('rates a single pose 100', () => {
    expect([...ratePoses([7])]).toEqual([100]);
  });

  it('agrees with the ranking: the first option is the best rated for its goal', () => {
    const tbar = orient(extrudeProfile(T_PROFILE, 10));
    for (const goal of ['strength', 'looks', 'speed'] as const) {
      const ratings = ratePoses(scoreAll(tbar, goal));
      const best = rank(tbar, goal).options[0]!.index;
      expect(ratings[best]).toBe(100);
      // The worst pose may have a mirror twin, so "about 0".
      expect(Math.min(...ratings)).toBeLessThan(2);
    }
  });
});
