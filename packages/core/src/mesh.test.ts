import { describe, expect, it } from 'vitest';
import { angleDeg } from './math';
import { analyse, triangleCount } from './mesh';
import { box, extrudeProfile, SAMPLE_PARTS, T_PROFILE } from './samples';
import { parseStl, writeStlBinary } from './stl';

describe('analyse', () => {
  it('measures a 10 × 20 × 30 box exactly', () => {
    const a = analyse(box(10, 20, 30));
    expect(a.triangles).toBe(12);
    expect(a.volume).toBeCloseTo(6000, 6);
    expect(a.surfaceArea).toBeCloseTo(2200, 6);
    expect(a.centerOfMass[0]).toBeCloseTo(5);
    expect(a.centerOfMass[1]).toBeCloseTo(10);
    expect(a.centerOfMass[2]).toBeCloseTo(15);
    expect(a.size).toEqual([10, 20, 30]);
    expect(a.invertedWinding).toBe(false);
    // Longest dimension (z) is the first principal axis.
    expect(
      Math.min(angleDeg(a.principalAxes[0], [0, 0, 1]), angleDeg(a.principalAxes[0], [0, 0, -1])),
    ).toBeLessThan(1);
  });

  it('finds the big flat faces, largest first', () => {
    const a = analyse(box(10, 20, 30));
    expect(a.flatFaces).toHaveLength(6);
    expect(a.flatFaces[0]!.area).toBeCloseTo(600); // the 20 × 30 sides, normals ±X
    expect(Math.abs(a.flatFaces[0]!.normal[0])).toBeCloseTo(1);
  });

  it('extrudes a profile into a closed solid with outward normals', () => {
    const a = analyse(extrudeProfile(T_PROFILE, 10));
    expect(a.volume).toBeCloseTo((10 * 20 + 30 * 10) * 10, 6);
    expect(a.invertedWinding).toBe(false);
  });

  it('detects and fixes inverted winding', () => {
    const m = box(10, 10, 10);
    const p = m.positions;
    for (let t = 0; t < triangleCount(m); t++) {
      for (let k = 0; k < 3; k++) {
        const i = t * 9 + 3 + k;
        const tmp = p[i]!;
        p[i] = p[i + 3]!;
        p[i + 3] = tmp;
      }
    }
    const a = analyse(m);
    expect(a.invertedWinding).toBe(true);
    expect(a.volume).toBeCloseTo(1000, 6);
    // Normals were flipped back: the bottom face points down.
    const bottom = Array.from({ length: a.triangles }, (_, t) => a.normals[t * 3 + 2]!).some(
      (z) => z < -0.99,
    );
    expect(bottom).toBe(true);
  });

  it('builds every sample part as a valid solid', () => {
    for (const s of SAMPLE_PARTS) {
      const a = analyse(s.build());
      expect(a.volume, s.id).toBeGreaterThan(0);
      expect(a.invertedWinding, s.id).toBe(false);
      expect(a.degenerateTriangles, s.id).toBe(0);
    }
  });
});

describe('STL', () => {
  it('round-trips a binary STL', () => {
    const m = box(1, 2, 3);
    const back = parseStl(writeStlBinary(m));
    expect(back.positions).toEqual(m.positions);
  });

  it('reads binary files whose header starts with "solid"', () => {
    const m = box(4, 4, 4);
    const back = parseStl(writeStlBinary(m, 'solid exported-by-a-cad-tool'));
    expect(triangleCount(back)).toBe(12);
  });

  it('reads ASCII STL', () => {
    const text = [
      'solid demo',
      'facet normal 0 0 1',
      ' outer loop',
      '  vertex 0 0 0',
      '  vertex 1 0 0',
      '  vertex 0 1.5e0 0',
      ' endloop',
      'endfacet',
      'endsolid demo',
    ].join('\n');
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    const m = parseStl(bytes);
    expect(Array.from(m.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1.5, 0]);
  });

  it('rejects files that are neither', () => {
    expect(() => parseStl(new Uint8Array([1, 2, 3]))).toThrow();
  });
});
