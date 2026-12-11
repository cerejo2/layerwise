import { buildRecipe, checkRecipe, loadManifold, type ManifoldWasm } from '@layerwise/cut';
import { beforeAll, describe, expect, it } from 'vitest';
import { SHOWPIECE_IDS, gearOutline, showpieceRecipe } from './recipes';

let wasm: ManifoldWasm;
beforeAll(async () => {
  wasm = await loadManifold();
});

describe('showpieces', () => {
  it.each(SHOWPIECE_IDS)('%s is a valid recipe that builds into one solid', (id) => {
    const recipe = showpieceRecipe(id);
    const check = checkRecipe(recipe);
    expect(check.issues.filter((i) => i.level === 'error')).toEqual([]);
    const built = buildRecipe(wasm, recipe);
    expect(built.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(built.bodies).toBe(1);
    expect(built.triangles).toBeGreaterThan(400);
    // Sits on the bed as drawn.
    expect(built.min[2]).toBeCloseTo(0, 1);
  });

  it('draws a gear with every tooth', () => {
    const pts = gearOutline(36, 1.5);
    expect(pts.length).toBe(36 * 12);
    const r = pts.map(([x, y]) => Math.hypot(x, y));
    expect(Math.max(...r)).toBeCloseTo(28.5, 1);
    expect(Math.min(...r)).toBeCloseTo(25.125, 1);
  });
});
