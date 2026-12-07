import { describe, expect, it } from 'vitest';
import type { Bed } from './bed';
import { extrudeZ, revolve, rotationY, transformMesh, type Pt } from './geometry';
import { dot, type Vec3 } from './math';
import { analyse, type Analysis } from './mesh';
import {
  halvesSupport,
  neckCuts,
  pieceFits,
  pieceRegions,
  planBedSplit,
  wantsSupportSplit,
  type SplitPlan,
} from './split';

const BED_180: Bed = { x: 180, y: 180, z: 180 };
const BED_220: Bed = { x: 220, y: 220, z: 250 };
const BED_256: Bed = { x: 256, y: 256, z: 256 };

/** A 30 × 15 mm channel, 400 mm long along x. */
const rail = analyse(
  transformMesh(
    extrudeZ(
      [
        [0, 0],
        [30, 0],
        [30, 15],
        [25, 15],
        [25, 4],
        [5, 4],
        [5, 15],
        [0, 15],
      ],
      [],
      400,
    ),
    rotationY(90),
  ),
);

/** A tube 90 mm across, 5 mm wall, 330 mm tall along z, its wall split every 15 mm. */
function tube(): Analysis {
  const up: Pt[] = [];
  const down: Pt[] = [];
  for (let z = 0; z <= 330; z += 15) {
    up.push([45, z]);
    down.unshift([40, z]);
  }
  return analyse(revolve([...up, ...down], 48));
}
const pipe = tube();

/** A carpenter's square: two 300 mm arms, 40 mm wide, 10 mm thick. */
const square = analyse(
  extrudeZ(
    [
      [0, 0],
      [300, 0],
      [300, 40],
      [40, 40],
      [40, 300],
      [0, 300],
    ],
    [],
    10,
  ),
);

/** Two 40 mm blocks joined by an 8 mm bar: one obvious neck. */
const dumbbell = analyse(
  extrudeZ(
    [
      [0, 0],
      [40, 0],
      [40, 16],
      [100, 16],
      [100, 0],
      [140, 0],
      [140, 40],
      [100, 40],
      [100, 24],
      [40, 24],
      [40, 40],
      [0, 40],
    ],
    [],
    10,
  ),
);

const block = analyse(
  extrudeZ(
    [
      [0, 0],
      [60, 0],
      [60, 40],
      [0, 40],
    ],
    [],
    30,
  ),
);

function expectAllFit(a: Analysis, plan: SplitPlan, bed: Bed) {
  const regions = pieceRegions(plan);
  expect(regions).toHaveLength(plan.cuts.length + 1);
  for (const r of regions) expect(pieceFits(a, r, bed)).toBe(true);
}

const along = (plan: SplitPlan, axis: Vec3) => Math.abs(dot(plan.cuts[0].normal, axis));

describe('planBedSplit', () => {
  it('leaves a part that already fits in one piece', () => {
    const plan = planBedSplit(block, { bed: BED_220 });
    expect(plan).not.toBeNull();
    expect(plan!.cuts).toHaveLength(0);
  });

  it('cuts a 400 mm rail across its length into two pieces that fit', () => {
    const plan = planBedSplit(rail, { bed: BED_220 })!;
    expect(plan.cuts).toHaveLength(1);
    expect(along(plan, [1, 0, 0])).toBeGreaterThan(0.99);
    expectAllFit(rail, plan, BED_220);
  });

  it('fits the rail on a small bed in at most three pieces', () => {
    const plan = planBedSplit(rail, { bed: BED_180 })!;
    expect(plan.cuts.length).toBeGreaterThanOrEqual(1);
    expect(plan.cuts.length).toBeLessThanOrEqual(2);
    expectAllFit(rail, plan, BED_180);
  });

  it('cuts a tall tube across its axis', () => {
    const plan = planBedSplit(pipe, { bed: BED_180 })!;
    expect(plan.cuts).toHaveLength(1);
    expect(along(plan, [0, 0, 1])).toBeGreaterThan(0.99);
    expectAllFit(pipe, plan, BED_180);
  });

  it('takes a square apart in two on a big bed and three on smaller ones', () => {
    const big = planBedSplit(square, { bed: BED_256 })!;
    expect(big.cuts).toHaveLength(1);
    expectAllFit(square, big, BED_256);
    for (const bed of [BED_220, BED_180]) {
      const plan = planBedSplit(square, { bed })!;
      expect(plan.cuts).toHaveLength(2);
      expectAllFit(square, plan, bed);
    }
  });

  it('never cuts through a face marked as visible', () => {
    // The outer wall between 150 and 180 mm must look good.
    const mask = new Uint8Array(pipe.triangles);
    for (let t = 0; t < pipe.triangles; t++) {
      const z =
        (pipe.positions[t * 9 + 2] + pipe.positions[t * 9 + 5] + pipe.positions[t * 9 + 8]) / 3;
      const r = Math.hypot(pipe.positions[t * 9], pipe.positions[t * 9 + 1]);
      if (z > 150 && z < 180 && r > 44) mask[t] = 1;
    }
    const plan = planBedSplit(pipe, { bed: BED_220, cosmeticMask: mask })!;
    expect(plan.cuts).toHaveLength(1);
    const z = Math.abs(plan.cuts[0].offset);
    expect(z < 150 || z > 180).toBe(true);
    expectAllFit(pipe, plan, BED_220);
  });

  it('keeps away from where a force goes in', () => {
    const plan = planBedSplit(pipe, { bed: BED_220, loadPoints: [[45, 0, 165]] })!;
    expect(plan.cuts).toHaveLength(1);
    expect(Math.abs(Math.abs(plan.cuts[0].offset) - 165)).toBeGreaterThanOrEqual(10);
    expectAllFit(pipe, plan, BED_220);
  });

  it('gives up when three pieces are not enough', () => {
    const long = analyse(
      transformMesh(
        extrudeZ(
          [
            [0, 0],
            [20, 0],
            [20, 20],
            [0, 20],
          ],
          [],
          1000,
        ),
        rotationY(90),
      ),
    );
    expect(planBedSplit(long, { bed: BED_180 })).toBeNull();
  });
});

describe('pieceRegions', () => {
  it('turns the cuts into the sides each piece keeps', () => {
    const plan: SplitPlan = {
      reason: 'bed',
      cuts: [
        { piece: 0, normal: [1, 0, 0], offset: 100, area: 1 },
        { piece: 1, normal: [0, 1, 0], offset: 50, area: 1 },
      ],
    };
    const [a, b, c] = pieceRegions(plan);
    expect(a).toEqual([{ normal: [1, 0, 0], offset: 100, below: true }]);
    expect(b).toEqual([
      { normal: [1, 0, 0], offset: 100, below: false },
      { normal: [0, 1, 0], offset: 50, below: true },
    ]);
    expect(c).toEqual([
      { normal: [1, 0, 0], offset: 100, below: false },
      { normal: [0, 1, 0], offset: 50, below: false },
    ]);
  });
});

describe('neckCuts', () => {
  it('finds the bar between the two blocks', () => {
    const [first] = neckCuts(dumbbell);
    expect(first).toBeDefined();
    expect(first.reason).toBe('support');
    expect(along(first, [1, 0, 0])).toBeGreaterThan(0.99);
    const x = Math.abs(first.cuts[0].offset);
    expect(x).toBeGreaterThan(40);
    expect(x).toBeLessThan(100);
    expect(first.cuts[0].area).toBeCloseTo(80, -1);
  });

  it('finds nothing worth cutting in a plain block', () => {
    expect(neckCuts(block)).toEqual([]);
  });
});

describe('the support trigger', () => {
  it('asks only when support is over a quarter of the part', () => {
    expect(wantsSupportSplit(260, 1000)).toBe(true);
    expect(wantsSupportSplit(250, 1000)).toBe(false);
  });

  it('offers the split only when the pieces need half the support or less', () => {
    expect(halvesSupport(1000, [200, 300])).toBe(true);
    expect(halvesSupport(1000, [300, 300])).toBe(false);
  });
});
