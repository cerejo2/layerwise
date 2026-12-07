import { describe, expect, it } from 'vitest';
import { BED_MARGIN, fitsBed, rectFits } from './bed';
import { transformMesh, rotationZ } from './geometry';
import { analyse } from './mesh';
import { evaluate } from './metrics';
import { orient, rank } from './orient';
import { box } from './samples';

const UPRIGHT = [0, 0, -1] as const;

describe('rectFits: one rectangle inside another, turned if it helps', () => {
  it('fits straight when both sides fit', () => {
    expect(rectFits(100, 50, 220, 220)).toBe(true);
    expect(rectFits(50, 100, 100, 50)).toBe(true); // either way round
    expect(rectFits(230, 10, 220, 220)).toBe(true); // too long straight, fits on the diagonal
  });

  it('fits a long thin rod on the diagonal, and knows when even that fails', () => {
    // A 200 × 20 rod on a 180 × 180 bed: too long straight, fine turned 45°.
    expect(rectFits(200, 20, 180, 180)).toBe(true);
    // 100 × 30 on 90 × 90: the diagonal isn't enough for something that wide.
    expect(rectFits(100, 30, 90, 90)).toBe(false);
    // Longer than the bed's diagonal never fits.
    expect(rectFits(260, 5, 180, 180)).toBe(false);
    expect(rectFits(400, 30, 220, 220)).toBe(false);
  });

  it('never fits something wider than the bed in both directions', () => {
    expect(rectFits(230, 230, 220, 220)).toBe(false);
    expect(rectFits(150, 120, 200, 100)).toBe(false);
  });
});

describe('the part on the bed', () => {
  it('measures the smallest rectangle around its shadow', () => {
    const a = analyse(box(10, 20, 30));
    const up = evaluate(a, UPRIGHT);
    expect(up.bedLong).toBeCloseTo(20, 6);
    expect(up.bedShort).toBeCloseTo(10, 6);
    const side = evaluate(a, [-1, 0, 0]);
    expect(side.bedLong).toBeCloseTo(30, 6);
    expect(side.bedShort).toBeCloseTo(20, 6);
  });

  it('finds that rectangle even when the part sits turned in its own file', () => {
    const turned = analyse(transformMesh(box(10, 40, 30), rotationZ(30)));
    const m = evaluate(turned, UPRIGHT);
    expect(m.bedLong).toBeCloseTo(40, 4);
    expect(m.bedShort).toBeCloseTo(10, 4);
  });

  it('fits when the shadow and the height fit, keeping a margin on every side', () => {
    const bed = { x: 220, y: 220, z: 250 };
    expect(fitsBed({ bedLong: 200, bedShort: 100, buildHeight: 200 }, bed)).toBe(true);
    expect(fitsBed({ bedLong: 200, bedShort: 100, buildHeight: 260 }, bed)).toBe(false);
    // Right at the edge: the margin (skirt, purge line, brim) says no.
    expect(fitsBed({ bedLong: 219, bedShort: 219, buildHeight: 10 }, bed)).toBe(false);
    expect(fitsBed({ bedLong: 220 - 2 * BED_MARGIN, bedShort: 100, buildHeight: 10 }, bed)).toBe(
      true,
    );
  });
});

describe('rank on a bed', () => {
  it('lays a rod down when it is taller than the bed', () => {
    const rod = orient(box(20, 20, 200), { sphereSamples: 60 });
    const bed = { x: 180, y: 180, z: 180 };
    for (const goal of ['strength', 'looks', 'speed', 'material', 'balanced'] as const) {
      const r = rank(rod, goal, { bed });
      expect(r.fits).toBe(true);
      for (const o of r.options) {
        expect(o.evaluation.metrics.buildHeight, goal).toBeLessThanOrEqual(180);
        expect(fitsBed(o.evaluation.metrics, bed)).toBe(true);
      }
    }
  });

  it('says so when no pose fits, and still shows the best ones', () => {
    const rail = orient(box(400, 30, 20), { sphereSamples: 60 });
    const r = rank(rail, 'balanced', { bed: { x: 220, y: 220, z: 250 } });
    expect(r.fits).toBe(false);
    expect(r.options.length).toBeGreaterThan(0);
  });

  it('without a bed, every pose counts', () => {
    const rail = orient(box(400, 30, 20), { sphereSamples: 60 });
    expect(rank(rail, 'balanced').fits).toBe(true);
  });
});
