import { describe, expect, it } from 'vitest';
import { BENCHMARK_TARGET, runBenchmark } from './benchmark';
import { fixture } from './fixtures';
import { analyse } from './mesh';
import { orient } from './orient';
import { revolve, arc } from './geometry';
import { simplifyByClustering } from './simplify';
import { PLA, runStrengthCheck, tsaiHill } from './strength';

describe('Phase 1 benchmark (simulated opponent)', () => {
  it(`matches or beats the reference auto-orient on at least ${BENCHMARK_TARGET} of 20 parts`, () => {
    const b = runBenchmark();
    expect(b.total).toBe(20);
    for (const r of b.rows) expect(r.watertight).toBe(true);
    expect(b.betterOrMatch).toBeGreaterThanOrEqual(BENCHMARK_TARGET);
    expect(b.passed).toBe(true);
  }, 120_000);
});

describe('simulated Phase 1b', () => {
  it('Tsai-Hill gives the material values along and across the layers', () => {
    expect(tsaiHill([1, 0, 0], [0, 0, 1])).toBeCloseTo(PLA.along, 6);
    expect(tsaiHill([0, 0, 1], [0, 0, 1])).toBeCloseTo(PLA.across, 6);
    const diagonal = tsaiHill([1, 0, 1], [0, 0, 1]);
    expect(diagonal).toBeLessThan(PLA.along);
    expect(diagonal).toBeGreaterThan(PLA.across * 0.8);
  });

  it('the strength ranking agrees with the failure model on at least 2 of 3 parts', () => {
    const s = runStrengthCheck();
    expect(s.results).toHaveLength(3);
    expect(s.agreeing).toBeGreaterThanOrEqual(2);
  }, 60_000);
});

describe('big meshes', () => {
  it('clustering keeps the shape with far fewer triangles', () => {
    const sphere = revolve(arc(0, 0, 20, -90, 90, 100), 100); // ≈ 20k triangles
    const { mesh } = simplifyByClustering(sphere, 3000);
    const full = analyse(sphere);
    const lite = analyse(mesh);
    expect(lite.triangles).toBeLessThanOrEqual(3000);
    expect(lite.volume / full.volume).toBeGreaterThan(0.93);
    expect(lite.volume / full.volume).toBeLessThan(1.07);
  });

  it('orient searches on a lighter copy past the limit, and keeps the full part', () => {
    const a = analyse(fixture('cup').build());
    const r = orient(a, { proxyTriangles: 300, refine: false });
    expect(r.proxy?.triangles).toBeLessThanOrEqual(300);
    expect(r.analysis).toBe(a);
    expect(orient(a, { refine: false }).proxy).toBeUndefined();
  });
});
