import {
  analyse,
  extrudeZ,
  pieceRegions,
  planBedSplit,
  revolve,
  type Pt,
  type SplitPlan,
} from '@layerwise/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLEARANCE, WALL, cutPart, loadManifold, maskFor, type CutResult } from './cut';

type Wasm = Awaited<ReturnType<typeof loadManifold>>;
let wasm: Wasm;
beforeAll(async () => {
  wasm = await loadManifold();
});

const bar = extrudeZ(
  [
    [0, 0],
    [100, 0],
    [100, 40],
    [0, 40],
  ],
  [],
  20,
);

function tube(): Float32Array {
  const up: Pt[] = [];
  const down: Pt[] = [];
  for (let z = 0; z <= 120; z += 20) {
    up.push([45, z]);
    down.unshift([40, z]);
  }
  return revolve([...up, ...down], 48).positions;
}

const square = extrudeZ(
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
);

const half = (offset: number): SplitPlan => ({
  reason: 'bed',
  cuts: [{ piece: 0, normal: [1, 0, 0], offset, area: 800 }],
});

/** Every edge used twice, once each way: a closed surface. */
function closed(positions: Float32Array): boolean {
  const key = (i: number) =>
    `${positions[i * 3].toFixed(4)},${positions[i * 3 + 1].toFixed(4)},${positions[i * 3 + 2].toFixed(4)}`;
  const edges = new Map<string, number>();
  const T = positions.length / 9;
  for (let t = 0; t < T; t++) {
    for (let j = 0; j < 3; j++) {
      const a = key(t * 3 + j);
      const b = key(t * 3 + ((j + 1) % 3));
      if (a === b) continue;
      edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
    }
  }
  for (const [e, n] of edges) {
    const [a, b] = e.split('>');
    if (n !== 1 || edges.get(`${b}>${a}`) !== 1) return false;
  }
  return true;
}

const total = (r: CutResult) => r.pieces.reduce((s, p) => s + p.volume, 0);

describe('cutPart', () => {
  it('cuts a bar in two closed pieces, the first one below the plane', () => {
    const r = cutPart(wasm, bar.positions, half(50));
    expect(r.pieces).toHaveLength(2);
    for (const p of r.pieces) expect(closed(p.positions)).toBe(true);
    const xs = (i: number) => {
      const P = r.pieces[i].positions;
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < P.length; k += 3) {
        lo = Math.min(lo, P[k]);
        hi = Math.max(hi, P[k]);
      }
      return [lo, hi];
    };
    expect(xs(0)[1]).toBeLessThanOrEqual(50 + 1e-3);
    expect(xs(1)[0]).toBeGreaterThanOrEqual(50 - 1e-3);
  });

  it('drills two dowel holes with walls of at least 2 mm, and keeps the volume', () => {
    const r = cutPart(wasm, bar.positions, half(50));
    const [joint] = r.joints;
    expect(joint.dowels).toHaveLength(2);
    expect(joint.diameter).toBeGreaterThanOrEqual(4);
    const need = joint.diameter / 2 + CLEARANCE + WALL;
    for (const [, y, z] of joint.dowels) {
      // The section is 40 × 20 (y × z).
      expect(Math.min(y, 40 - y, z, 20 - z)).toBeGreaterThanOrEqual(need - 0.05);
    }
    const whole = analyse(bar).volume;
    expect(r.holeVolume).toBeGreaterThan(0);
    expect(total(r)).toBeCloseTo(whole - r.holeVolume, 0);
    // One dowel to print per hole pair, a little shorter than the two holes.
    expect(r.dowels).toHaveLength(1);
    expect(r.dowels[0].count).toBe(2);
    expect(r.dowels[0].length).toBeLessThan(2 * joint.depth);
    expect(closed(r.dowels[0].positions)).toBe(true);
  });

  it('only glues when the wall is too thin for a dowel', () => {
    const positions = tube();
    const plan: SplitPlan = {
      reason: 'bed',
      cuts: [{ piece: 0, normal: [0, 0, 1], offset: 60, area: 1 }],
    };
    const r = cutPart(wasm, positions, plan);
    expect(r.pieces).toHaveLength(2);
    expect(r.joints[0].dowels).toHaveLength(0);
    expect(r.joints[0].diameter).toBe(0);
    expect(r.holeVolume).toBe(0);
    expect(total(r)).toBeCloseTo(analyse({ positions }).volume, 0);
  });

  it('tells which triangle of the part each face came from', () => {
    const a = analyse(bar);
    const r = cutPart(wasm, bar.positions, half(50));
    for (const p of r.pieces) {
      let fromPart = 0;
      for (let t = 0; t < p.source.length; t++) {
        const s = p.source[t];
        if (s < 0) continue;
        fromPart++;
        const P = p.positions;
        const o = t * 9;
        const u = [P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]];
        const v = [P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const len = Math.hypot(n[0], n[1], n[2]);
        if (len < 1e-9) continue;
        const d =
          (n[0] * a.normals[s * 3] + n[1] * a.normals[s * 3 + 1] + n[2] * a.normals[s * 3 + 2]) /
          len;
        expect(d).toBeGreaterThan(0.999);
      }
      expect(fromPart).toBeGreaterThan(0);
      expect(fromPart).toBeLessThan(p.source.length);
    }
  });

  it('carries the faces marked as visible to the pieces', () => {
    const a = analyse(bar);
    // Mark the top (z = 20).
    const mask = new Uint8Array(a.triangles);
    for (let t = 0; t < a.triangles; t++) if (a.normals[t * 3 + 2] > 0.99) mask[t] = 1;
    const r = cutPart(wasm, bar.positions, half(50));
    for (const p of r.pieces) {
      const m = maskFor(p, mask);
      expect(m).toHaveLength(p.source.length);
      let area = 0;
      for (let t = 0; t < m.length; t++) {
        if (!m[t]) continue;
        const P = p.positions;
        const o = t * 9;
        const u = [P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]];
        const v = [P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]];
        area += Math.abs(u[0] * v[1] - u[1] * v[0]) / 2;
      }
      expect(area).toBeCloseTo(50 * 40, 0);
    }
  });

  it('cuts the square in the three pieces core planned, each closed', () => {
    const plan = planBedSplit(analyse(square), { bed: { x: 220, y: 220, z: 250 } })!;
    expect(plan.cuts).toHaveLength(2);
    const r = cutPart(wasm, square.positions, plan);
    expect(r.pieces).toHaveLength(3);
    expect(new Set(r.pieces.map((p) => p.region))).toEqual(new Set([0, 1, 2]));
    expect(pieceRegions(plan)).toHaveLength(3);
    for (const p of r.pieces) expect(closed(p.positions)).toBe(true);
    expect(total(r)).toBeCloseTo(analyse(square).volume - r.holeVolume, -1);
  });
});
