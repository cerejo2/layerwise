import { describe, expect, it } from 'vitest';
import { slicerAutoOrient, referenceTerms } from './autoorient';
import { fixture } from './fixtures';
import { angleDeg } from './math';
import { analyse } from './mesh';
import { box, extrudeProfile, BRIDGE_PROFILE, T_PROFILE } from './samples';
import { estimateSupportBySlicing } from './slicer';

const UPRIGHT = [0, 0, -1] as const;
const FLIPPED = [0, 0, 1] as const;

describe('slicer model', () => {
  it('a box needs nothing, and the voxels add up to its volume', () => {
    const a = analyse(box(20, 30, 10));
    const s = estimateSupportBySlicing(a, UPRIGHT);
    expect(s.supportVolume).toBe(0);
    expect(s.partVolume / a.volume).toBeGreaterThan(0.95);
    expect(s.partVolume / a.volume).toBeLessThan(1.05);
  });

  it('T-bar upright: two 10 × 10 wings, 20 mm above the bed ≈ 4000 mm³', () => {
    const a = analyse(extrudeProfile(T_PROFILE, 10));
    const up = estimateSupportBySlicing(a, UPRIGHT).supportVolume;
    expect(up).toBeGreaterThan(3600);
    expect(up).toBeLessThan(4400);
    expect(estimateSupportBySlicing(a, FLIPPED).supportVolume).toBe(0);
  });

  it('bridge: the 20 × 15 deck underside, 15 mm up ≈ 4500 mm³', () => {
    const a = analyse(extrudeProfile(BRIDGE_PROFILE, 15));
    const v = estimateSupportBySlicing(a, UPRIGHT).supportVolume;
    expect(v).toBeGreaterThan(4000);
    expect(v).toBeLessThan(5000);
  });

  it('a steeper limit lets more hang', () => {
    const a = analyse(fixture('knob').build());
    const strict = estimateSupportBySlicing(a, FLIPPED, { overhangAngleDeg: 30 }).supportVolume;
    const loose = estimateSupportBySlicing(a, FLIPPED, { overhangAngleDeg: 60 }).supportVolume;
    expect(strict).toBeGreaterThanOrEqual(loose);
  });
});

describe('reference auto-orient (Tweaker-style)', () => {
  it('turns the lid over', () => {
    const a = analyse(fixture('lid').build());
    expect(angleDeg(slicerAutoOrient(a).down, FLIPPED)).toBeLessThan(1);
  });

  it('lays the standing plate flat', () => {
    const a = analyse(fixture('plate').build());
    const down = slicerAutoOrient(a).down;
    expect(Math.abs(down[1])).toBeCloseTo(1, 3); // the plate's broad faces point along ±y
  });

  it('keeps a part that is already right', () => {
    const a = analyse(fixture('enclosure').build());
    expect(angleDeg(slicerAutoOrient(a).down, UPRIGHT)).toBeLessThan(1);
  });

  it('measures bed contact and its outline', () => {
    const t = referenceTerms(analyse(box(20, 10, 5)), UPRIGHT);
    expect(t.bottom).toBeCloseTo(200, 3);
    expect(t.contour).toBeCloseTo(60, 3);
    expect(t.overhang).toBe(0);
  });
});
