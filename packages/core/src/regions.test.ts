import { describe, expect, it } from 'vitest';
import { fixture } from './fixtures';
import { DEG, dot, type Vec3 } from './math';
import { analyse } from './mesh';
import { faceRegions, maskFromRegions, regionsFacing, triangleNeighbours } from './regions';
import { box } from './samples';

describe('triangleNeighbours', () => {
  it('links every edge of a closed part', () => {
    const nb = triangleNeighbours(box(10, 10, 10).positions);
    expect(nb.every((t) => t >= 0)).toBe(true);
  });

  it('leaves the rim of an open part unlinked', () => {
    // One square, two triangles: one shared edge, four open ones.
    const nb = triangleNeighbours(
      Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]),
    );
    expect([...nb].filter((t) => t >= 0)).toEqual([1, 0]);
  });
});

describe('faceRegions', () => {
  it('finds the six faces of a box, largest first', () => {
    const fr = faceRegions(analyse(box(20, 10, 5)));
    expect(fr.regions).toHaveLength(6);
    expect(fr.regions.every((r) => r.flat)).toBe(true);
    expect(fr.regions.map((r) => Math.round(r.area))).toEqual([200, 200, 100, 100, 50, 50]);
    expect([...fr.regionOf].every((id) => id >= 0 && id < 6)).toBe(true);
  });

  it('gives an extruded profile one region per edge plus the two caps', () => {
    const fr = faceRegions(analyse(fixture('hook').build()));
    expect(fr.regions).toHaveLength(8 + 2);
  });

  it('cuts a sphere into curved patches that never turn more than the drift limit', () => {
    const a = analyse(fixture('ball').build());
    const fr = faceRegions(a);
    expect(fr.regions.length).toBeGreaterThan(4);
    expect(fr.regions.every((r) => !r.flat)).toBe(true);
    for (let t = 0; t < a.triangles; t++) {
      const r = fr.regions[fr.regionOf[t]];
      const n: Vec3 = [a.normals[t * 3], a.normals[t * 3 + 1], a.normals[t * 3 + 2]];
      expect(dot(n, r.normal)).toBeGreaterThan(Math.cos(60 * DEG));
    }
  });

  it('turns picked regions into a cosmetic mask and finds what faces a side', () => {
    const a = analyse(box(20, 10, 5));
    const fr = faceRegions(a);
    const front = regionsFacing(a, fr, ['front']);
    expect(front).toHaveLength(1);
    expect(fr.regions[front[0]].normal[1]).toBeCloseTo(-1);
    const mask = maskFromRegions(fr, front);
    expect(mask.reduce((s, v) => s + v, 0)).toBe(2);
  });
});
