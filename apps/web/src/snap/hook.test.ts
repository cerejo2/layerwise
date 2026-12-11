import { buildRecipe, checkRecipe, loadManifold, type ManifoldWasm } from '@layerwise/cut';
import { beforeAll, describe, expect, it } from 'vitest';
import { BAR, CRACK_Z, PLATE_TOP, SHANK, hookPiece, hookRecipe, stressEstimate } from './hook';

let wasm: ManifoldWasm;
beforeAll(async () => {
  wasm = await loadManifold();
});

describe('the spool hanger', () => {
  it('is one solid, plate on top, the bar at the bottom, the tip past the spool', () => {
    const r = hookRecipe();
    expect(checkRecipe(r).issues.filter((i) => i.level === 'error')).toEqual([]);
    const b = buildRecipe(wasm, r);
    expect(b.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(b.bodies).toBe(1);
    expect(b.min[2]).toBeCloseTo(0, 1);
    expect(b.min[2] + b.size[2]).toBeCloseTo(PLATE_TOP, 1);
    // one thickness all the way round: on its side it lies flat
    expect(b.size[1]).toBeCloseTo(SHANK.d, 3);
    // the tip stands clear of a 70 mm spool hung in the middle of the bar
    expect(b.min[0] + b.size[0]).toBeGreaterThan((BAR.from + BAR.to) / 2 + 35 + 10);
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

  it('would let go as drawn and hold on its side, with typical PLA', () => {
    const e = stressEstimate();
    expect(e.stress).toBeGreaterThan(e.asDrawn * 1.1);
    expect(e.stress).toBeLessThan(e.onSide / 1.5);
  });
});
