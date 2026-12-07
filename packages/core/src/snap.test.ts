import { describe, expect, it } from 'vitest';
import { fixture } from './fixtures';
import { angleDeg, type Vec3 } from './math';
import { analyse } from './mesh';
import { faceRegions } from './regions';
import { closestPointOnTriangle, loadFromPick, placeLoad, snapDirection } from './snap';

const setUp = (id: Parameters<typeof fixture>[0]) => {
  const a = analyse(fixture(id).build());
  return { a, fr: faceRegions(a) };
};

describe('snapDirection', () => {
  it('snaps near an axis or a normal and leaves the rest alone', () => {
    expect(snapDirection([0.1, 0, -1], [[0, 0, -1]])).toEqual([0, 0, -1]);
    const far = snapDirection([1, 0, -1], [[0, 0, -1]]);
    expect(far[0]).toBeCloseTo(Math.SQRT1_2);
    expect(far[2]).toBeCloseTo(-Math.SQRT1_2);
  });
});

describe('closestPointOnTriangle', () => {
  const A: Vec3 = [0, 0, 0];
  const B: Vec3 = [10, 0, 0];
  const C: Vec3 = [0, 10, 0];
  it('projects inside, clamps to edges and corners', () => {
    expect(closestPointOnTriangle([2, 2, 5], A, B, C)).toEqual([2, 2, 0]);
    expect(closestPointOnTriangle([5, -3, 0], A, B, C)).toEqual([5, 0, 0]);
    expect(closestPointOnTriangle([-1, -1, 1], A, B, C)).toEqual(A);
    const hyp = closestPointOnTriangle([10, 10, 0], A, B, C);
    expect(hyp[0]).toBeCloseTo(5);
    expect(hyp[1]).toBeCloseTo(5);
  });
});

describe('placeLoad', () => {
  it('puts a shelf load on top of the bracket arm', () => {
    const { a, fr } = setUp('shelfBracket');
    const placed = placeLoad(a, fr, { direction: [0, 0, -1], at: [0.5, 0.5, 1] });
    expect(placed).not.toBeNull();
    expect(fr.regions[placed!.region].normal[2]).toBeCloseTo(1);
    expect(placed!.point[2]).toBeCloseTo(60);
    expect(placed!.direction).toEqual([0, 0, -1]);
  });

  it('finds the inside of the hook, not the top of the stem or the lip', () => {
    const { a, fr } = setUp('hook');
    // Bag hangs in the J: x 10–20 of 30, z = 10 of 60.
    const placed = placeLoad(a, fr, { direction: [0, 0.05, -1], at: [0.5, 0.5, 0.2] });
    const r = fr.regions[placed!.region];
    expect(r.normal[2]).toBeCloseTo(1);
    expect(r.centroid[0]).toBeCloseTo(15);
    expect(r.centroid[2]).toBeCloseTo(10);
    expect(placed!.direction).toEqual([0, 0, -1]);
  });

  it('leans the phone on the backrest and snaps the push square to it', () => {
    const { a, fr } = setUp('phoneStand');
    const placed = placeLoad(a, fr, { direction: [0.7, 0, -0.7], at: [0.5, 0.5, 0.5] });
    const r = fr.regions[placed!.region];
    // Backrest front: from (24, 6) up to (50, 55) in x–z, facing up and forward.
    expect(r.normal[0]).toBeCloseTo(-0.883, 2);
    expect(r.normal[2]).toBeCloseTo(0.47, 2);
    expect(angleDeg(placed!.direction, [0.883, 0, -0.47])).toBeLessThan(1);
  });

  it('without a point, picks the face pushed most squarely, larger first', () => {
    const { a, fr } = setUp('shelfBracket');
    const placed = placeLoad(a, fr, { direction: [0, 0, -1], at: null });
    expect(fr.regions[placed!.region].normal[2]).toBeCloseTo(1);
  });

  it('returns nothing for a force that pushes into no face', () => {
    const { a, fr } = setUp('hook');
    expect(placeLoad(a, fr, { direction: [0, 0, 0], at: null })).toBeNull();
  });
});

describe('loadFromPick', () => {
  it('pushes straight into the clicked face', () => {
    const { fr } = setUp('shelfBracket');
    const top = fr.regions.find((r) => r.normal[2] > 0.99)!;
    const t = fr.regionOf.indexOf(top.id);
    const load = loadFromPick(fr, t, [30, 10, 60]);
    expect(load!.direction[2]).toBeCloseTo(-1);
  });
});
