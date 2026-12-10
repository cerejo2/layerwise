import { describe, expect, it } from 'vitest';
import { analyse, type Mesh } from './mesh';
import { repairMesh } from './repair';
import { box } from './samples';

const tri = (m: Mesh, t: number) => Array.from(m.positions.subarray(t * 9, t * 9 + 9));
const withTris = (tris: number[][]): Mesh => ({ positions: Float32Array.from(tris.flat()) });
const allTris = (m: Mesh) => Array.from({ length: m.positions.length / 9 }, (_, t) => tri(m, t));
const flipTri = (t: number[]) => [...t.slice(0, 3), ...t.slice(6, 9), ...t.slice(3, 6)];

describe('repairMesh', () => {
  const clean = box(10, 20, 30);

  it('leaves a clean part alone', () => {
    const { mesh, report } = repairMesh(clean);
    expect(report.changed).toBe(false);
    expect(report.watertight).toBe(true);
    expect(report.vertices).toBe(8);
    expect(analyse(mesh).volume).toBeCloseTo(6000, 3);
  });

  it('puts the patches last, so a view can show where it closed a hole', () => {
    const { mesh, report } = repairMesh(withTris(allTris(clean).slice(2)));
    const all = allTris(mesh);
    const patches = all.slice(all.length - report.trianglesAdded);
    const bottom = Math.min(...all.flatMap((t) => [t[2], t[5], t[8]]));
    expect(patches.length).toBeGreaterThan(0);
    for (const t of patches) expect([t[2], t[5], t[8]]).toEqual([bottom, bottom, bottom]);
    // The analysis keeps the order: the app paints from its positions.
    expect(Array.from(analyse(mesh).positions)).toEqual(Array.from(mesh.positions));
  });

  it('drops a repeated triangle and a collapsed one', () => {
    const t = allTris(clean);
    const sliver = [0, 0, 0, 0, 0, 0, 5, 5, 5];
    const { report } = repairMesh(withTris([...t, t[3], sliver]));
    expect(report.duplicatesRemoved).toBe(1);
    expect(report.collapsedRemoved).toBe(1);
    expect(report.trianglesOut).toBe(12);
    expect(report.watertight).toBe(true);
  });

  it('turns a triangle that faces the wrong way', () => {
    const t = allTris(clean);
    t[5] = flipTri(t[5]);
    const { mesh, report } = repairMesh(withTris(t));
    expect(report.flipped).toBe(1);
    expect(analyse(mesh).volume).toBeCloseTo(6000, 3);
  });

  it('turns a whole inside-out part outward', () => {
    const { mesh, report } = repairMesh(withTris(allTris(clean).map(flipTri)));
    expect(report.flipped).toBe(12);
    const a = analyse(mesh);
    expect(a.invertedWinding).toBe(false);
    expect(a.volume).toBeCloseTo(6000, 3);
  });

  it('closes a missing face', () => {
    const t = allTris(clean).slice(2); // the bottom's two triangles are gone
    const { mesh, report } = repairMesh(withTris(t));
    expect(report.openEdges).toBe(4);
    expect(report.holesFilled).toBe(1);
    expect(report.openEdgesAfter).toBe(0);
    expect(report.watertight).toBe(true);
    expect(analyse(mesh).volume).toBeCloseTo(6000, 3);
  });

  it('welds vertices that are a hair apart (float noise from CAD exports)', () => {
    const noisy = clean.positions.map((v, i) => v + (i % 7 === 0 ? 1e-6 : 0));
    const { report } = repairMesh({ positions: noisy });
    expect(report.vertices).toBe(8);
    expect(report.watertight).toBe(true);
  });

  it('counts separate bodies as shells', () => {
    const second = box(5, 5, 5).positions.map((v, i) => (i % 3 === 0 ? v + 50 : v));
    const { report } = repairMesh(withTris([...allTris(clean), ...allTris({ positions: second })]));
    expect(report.shells).toBe(2);
    expect(report.watertight).toBe(true);
  });
});
