import { fixture } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { decodeMesh, encodeMesh } from './data';

describe('the card mesh', () => {
  it('comes back within a step of the part box', () => {
    const positions = fixture('hook').build().positions;
    const m = encodeMesh(positions);
    expect(m.triangles).toBe(positions.length / 9);
    const back = decodeMesh(m);
    expect(back.length).toBe(positions.length);
    let worst = 0;
    for (let i = 0; i < positions.length; i++)
      worst = Math.max(worst, Math.abs(back[i] - positions[i]));
    const span = Math.max(...[0, 1, 2].map((a) => m.max[a] - m.min[a]));
    expect(worst).toBeLessThanOrEqual(span / 65535);
  });

  it('keeps a flat part flat and an empty one empty', () => {
    const flat = new Float32Array([0, 0, 5, 10, 0, 5, 0, 10, 5]);
    expect([...decodeMesh(encodeMesh(flat))].map((v) => Math.round(v * 1000) / 1000)).toEqual([
      ...flat,
    ]);
    const empty = encodeMesh(new Float32Array(0));
    expect(empty.triangles).toBe(0);
    expect(decodeMesh(empty).length).toBe(0);
  });
});
