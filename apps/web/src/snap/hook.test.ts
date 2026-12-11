import { buildRecipe, checkRecipe, loadManifold, type ManifoldWasm } from '@layerwise/cut';
import { beforeAll, describe, expect, it } from 'vitest';
import { CRACK_Z, PLATE_TOP, hookPiece, hookRecipe } from './hook';

let wasm: ManifoldWasm;
beforeAll(async () => {
  wasm = await loadManifold();
});

describe('the spool hanger', () => {
  it('is one solid, plate on top, the bar at the bottom', () => {
    const r = hookRecipe();
    expect(checkRecipe(r).issues.filter((i) => i.level === 'error')).toEqual([]);
    const b = buildRecipe(wasm, r);
    expect(b.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(b.bodies).toBe(1);
    expect(b.min[2]).toBeCloseTo(0, 1);
    expect(b.min[2] + b.size[2]).toBeCloseTo(PLATE_TOP, 1);
    // from the plate's left edge to the tip
    expect(b.min[0]).toBeCloseTo(-22, 1);
    expect(b.min[0] + b.size[0]).toBeCloseTo(106, 1);
  });

  it('breaks into two pieces that add up to the whole, along the layer at CRACK_Z', () => {
    const whole = buildRecipe(wasm, hookRecipe());
    const top = buildRecipe(wasm, hookPiece('top'));
    const bottom = buildRecipe(wasm, hookPiece('bottom'));
    expect(top.bodies).toBe(1);
    expect(bottom.bodies).toBe(1);
    expect(top.volume + bottom.volume).toBeCloseTo(whole.volume, 0);
    expect(top.min[2]).toBeCloseTo(CRACK_Z, 3);
    expect(bottom.min[2] + bottom.size[2]).toBeCloseTo(CRACK_Z, 3);
  });
});
