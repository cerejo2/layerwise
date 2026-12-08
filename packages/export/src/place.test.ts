import { describe, expect, it } from 'vitest';
import {
  BED_MARGIN,
  analyse,
  extrudeZ,
  fixture,
  normalize,
  rect,
  type Bed,
  type Mesh,
  type Vec3,
} from '@layerwise/core';
import { layoutRow, onBed, placeForPrint } from './place';

const BED_220: Bed = { x: 220, y: 220, z: 250 };

function bounds(m: Mesh) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const p = m.positions;
  for (let i = 0; i < p.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[i + k]);
      hi[k] = Math.max(hi[k], p[i + k]);
    }
  return { lo, hi };
}

/** How far the part reaches along a direction: its height once that direction points down. */
function extent(m: Mesh, dir: Vec3): number {
  const d = normalize(dir);
  let lo = Infinity;
  let hi = -Infinity;
  const p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    const s = p[i] * d[0] + p[i + 1] * d[1] + p[i + 2] * d[2];
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return hi - lo;
}

describe('placeForPrint', () => {
  const rod = fixture('rod').build();
  const hook = fixture('hook').build();

  it('puts the chosen side down, on z = 0, centred on the origin', () => {
    for (const [mesh, down] of [
      [rod, [1, 0, 0]],
      [hook, [0, 0, -1]],
      [hook, [0.3, -0.5, 0.8]],
    ] as [Mesh, Vec3][]) {
      const placed = placeForPrint(mesh, down);
      const { lo, hi } = bounds(placed.mesh);
      expect(lo[2]).toBeCloseTo(0, 4);
      expect((lo[0] + hi[0]) / 2).toBeCloseTo(0, 4);
      expect((lo[1] + hi[1]) / 2).toBeCloseTo(0, 4);
      expect(hi[2] - lo[2]).toBeCloseTo(extent(mesh, down), 3);
      expect(placed.size[2]).toBeCloseTo(hi[2] - lo[2], 4);
    }
  });

  it('keeps the volume and the outside out: a turn, never a mirror', () => {
    for (const down of [
      [0, 0, 1],
      [0, -1, 0],
      [0.6, 0.2, -0.77],
    ] as Vec3[]) {
      const before = analyse(hook);
      const after = analyse(placeForPrint(hook, down).mesh);
      expect(after.invertedWinding).toBe(false);
      expect(after.volume).toBeCloseTo(before.volume, 0);
      expect(Math.abs(after.volume / before.volume - 1)).toBeLessThan(1e-4);
    }
  });

  it('leaves the part square to the bed when it fits that way', () => {
    const placed = placeForPrint(rod, [0, 0, -1], BED_220);
    expect(placed.turnDeg).toBe(0);
    expect(placed.fits).toBe(true);
  });

  it('turns a part that only fits on the diagonal, and says so', () => {
    // 260 × 20 × 6: too long for 214 mm straight, fine on the diagonal of a 220 bed.
    const bar = extrudeZ(rect(0, 0, 260, 20), [], 6);
    const placed = placeForPrint(bar, [0, 0, -1], BED_220);
    expect(placed.fits).toBe(true);
    expect(placed.turnDeg).not.toBe(0);
    const { lo, hi } = bounds(placed.mesh);
    const room = BED_220.x - 2 * BED_MARGIN;
    expect(hi[0] - lo[0]).toBeLessThanOrEqual(room + 1e-3);
    expect(hi[1] - lo[1]).toBeLessThanOrEqual(room + 1e-3);
  });

  it('says when nothing makes it fit', () => {
    const slab = extrudeZ(rect(0, 0, 300, 300), [], 6);
    expect(placeForPrint(slab, [0, 0, -1], BED_220).fits).toBe(false);
    const tower = extrudeZ(rect(0, 0, 20, 20), [], 300);
    expect(placeForPrint(tower, [0, 0, -1], BED_220).fits).toBe(false);
  });
});

describe('onBed', () => {
  it('moves a placed part to the middle of the bed, origin at the front-left corner', () => {
    const placed = placeForPrint(fixture('rod').build(), [1, 0, 0]);
    const { lo, hi } = bounds(onBed(placed.mesh, BED_220));
    expect((lo[0] + hi[0]) / 2).toBeCloseTo(110, 4);
    expect((lo[1] + hi[1]) / 2).toBeCloseTo(110, 4);
    expect(lo[2]).toBeCloseTo(0, 4);
  });
});

describe('layoutRow', () => {
  it('sets parts side by side with a gap, the row centred on the origin', () => {
    const peg = placeForPrint(extrudeZ(rect(0, 0, 19, 5), [], 4.6), [0, 0, -1]).mesh;
    const row = layoutRow([peg, peg, peg], 4);
    expect(row).toHaveLength(3);
    const boxes = row.map(bounds);
    for (let i = 1; i < boxes.length; i++)
      expect(boxes[i].lo[1] - boxes[i - 1].hi[1]).toBeCloseTo(4, 4);
    const lo = Math.min(...boxes.map((b) => b.lo[1]));
    const hi = Math.max(...boxes.map((b) => b.hi[1]));
    expect((lo + hi) / 2).toBeCloseTo(0, 4);
    for (const b of boxes) {
      expect(b.lo[2]).toBeCloseTo(0, 4);
      expect((b.lo[0] + b.hi[0]) / 2).toBeCloseTo(0, 4);
    }
  });
});
