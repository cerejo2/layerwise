import { describe, expect, it } from 'vitest';
import {
  circle,
  extrudeZ,
  openBox,
  rect,
  revolve,
  rotationX,
  signedArea2,
  transformMesh,
  triangulatePolygon,
  type Pt,
} from './geometry';
import { analyse } from './mesh';

const triArea = (p: Pt[], [a, b, c]: [number, number, number]) =>
  ((p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0])) / 2;

describe('triangulatePolygon', () => {
  it('covers a square exactly', () => {
    const { points, triangles } = triangulatePolygon(rect(0, 0, 10, 10));
    expect(triangles).toHaveLength(2);
    expect(triangles.reduce((s, t) => s + triArea(points, t), 0)).toBeCloseTo(100);
  });

  it('leaves holes empty, whatever way they are drawn', () => {
    const hole = circle(2, 16, 5, 5);
    const slot: Pt[] = rect(12, 2, 18, 8).reverse();
    const { points, triangles } = triangulatePolygon(rect(0, 0, 20, 10), [hole, slot]);
    const area = triangles.reduce((s, t) => s + triArea(points, t), 0);
    expect(area).toBeCloseTo(200 - signedArea2(hole) / 2 - 36, 6);
    for (const t of triangles) expect(triArea(points, t)).toBeGreaterThan(0); // all CCW
  });
});

describe('solids', () => {
  it('extrudeZ: a plate with a hole is closed, outward and has the right volume', () => {
    const hole = circle(3, 24, 10, 10);
    const a = analyse(extrudeZ(rect(0, 0, 20, 20), [hole], 4));
    expect(a.invertedWinding).toBe(false);
    expect(a.degenerateTriangles).toBe(0);
    expect(a.volume).toBeCloseTo((400 - signedArea2(hole) / 2) * 4, 3);
  });

  it('revolve: a cylinder matches its polygon area × height', () => {
    const a = analyse(
      revolve(
        [
          [0, 0],
          [10, 0],
          [10, 30],
          [0, 30],
        ],
        64,
      ),
    );
    expect(a.invertedWinding).toBe(false);
    expect(a.volume).toBeCloseTo((signedArea2(circle(10, 64)) / 2) * 30, 1);
  });

  it('openBox: outside minus pocket', () => {
    const a = analyse(openBox(60, 40, 30, 2, 2));
    expect(a.invertedWinding).toBe(false);
    expect(a.volume).toBeCloseTo(60 * 40 * 30 - 56 * 36 * 28, 3);
  });

  it('transformMesh keeps the volume and the winding', () => {
    const m = openBox(20, 10, 5, 1, 1);
    const a = analyse(transformMesh(m, rotationX(90), [5, 5, 5]));
    expect(a.invertedWinding).toBe(false);
    expect(a.volume).toBeCloseTo(analyse(m).volume, 2);
    expect(a.size[2]).toBeCloseTo(10, 4);
  });
});
