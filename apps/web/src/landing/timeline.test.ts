import { describe, expect, it } from 'vitest';
import type { StoryPose } from './story';
import { cameraAt, poseAt, readoutAt, stepAt, TURNS } from './timeline';

const POSES: StoryPose[] = [
  { key: 'asDrawn', down: [0, 0, -1], support: 32400, height: 60, alongLoad: false },
  { key: 'upsideDown', down: [0, 0, 1], support: 0, height: 60, alongLoad: false },
  { key: 'onBack', down: [-1, 0, 0], support: 0, height: 60, alongLoad: true },
  { key: 'pick', down: [0, 1, 0], support: 0, height: 20, alongLoad: true },
];

describe('the landing story by scroll', () => {
  it('opens on the hero, then the three steps in order', () => {
    expect(stepAt(0)).toBe(-1);
    expect(stepAt(0.2)).toBe(0);
    expect(stepAt(0.5)).toBe(1);
    expect(stepAt(0.9)).toBe(2);
    expect(stepAt(1)).toBe(2);
  });

  it('stands as drawn, turns through the poses, and ends on the pick', () => {
    expect(poseAt(0)).toEqual({ a: 0, b: 0, k: 0 });
    const mid = poseAt((TURNS[0].from + TURNS[0].to) / 2);
    expect([mid.a, mid.b]).toEqual([0, 1]);
    expect(mid.k).toBeCloseTo(0.5);
    expect(poseAt(0.5)).toEqual({ a: 1, b: 1, k: 0 });
    expect(poseAt(1)).toEqual({ a: 3, b: 3, k: 0 });
  });

  it('reads out the engine numbers of the pose it is in', () => {
    expect(readoutAt(0, POSES, 199)).toEqual({
      support: 32.4,
      height: 60,
      alongLoad: false,
      tried: 1,
    });
    expect(readoutAt(1, POSES, 199)).toEqual({
      support: 0,
      height: 20,
      alongLoad: true,
      tried: 199,
    });
  });

  it('moves the numbers with the part, never past either end', () => {
    for (let p = 0; p <= 1; p += 0.01) {
      const r = readoutAt(p, POSES, 199);
      expect(r.support).toBeGreaterThanOrEqual(0);
      expect(r.support).toBeLessThanOrEqual(32.4);
      expect(r.height).toBeGreaterThanOrEqual(20);
      expect(r.tried).toBeGreaterThanOrEqual(1);
      expect(r.tried).toBeLessThanOrEqual(199);
    }
  });

  it('looks down on the part once it lies on its side', () => {
    expect(cameraAt(1).elevation).toBeGreaterThan(cameraAt(0.5).elevation + 0.2);
  });

  it('comes closer for the pick, which lies low', () => {
    expect(cameraAt(0.5).distance).toBe(1);
    expect(cameraAt(1).distance).toBeLessThan(0.9);
    expect(cameraAt(1).distance).toBeGreaterThan(0.6);
  });
});
