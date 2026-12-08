import { analyse, repairMesh } from '@layerwise/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadManifold, type ManifoldWasm } from './cut';
import {
  buildRecipe,
  checkRecipe,
  decodeRecipe,
  encodeRecipe,
  recipeLink,
  readRecipeLink,
  type Recipe,
} from './recipe';

let wasm: ManifoldWasm;
beforeAll(async () => {
  wasm = await loadManifold();
});

const block: Recipe = {
  v: 1,
  name: 'Block',
  steps: [{ shape: 'box', size: [20, 10, 5] }],
};

/** A hook for a backpack: a plate with two screw holes and a curled arm, as Claude would write it. */
const hook: Recipe = {
  v: 1,
  name: 'Gancho para mochila',
  steps: [
    { shape: 'box', size: [30, 4, 60], round: 1.5 },
    { shape: 'cylinder', diameter: 4.5, height: 10, rotate: [90, 0, 0], at: [0, 0, 18], op: 'cut' },
    {
      shape: 'cylinder',
      diameter: 4.5,
      height: 10,
      rotate: [90, 0, 0],
      at: [0, 0, -18],
      op: 'cut',
    },
    { shape: 'box', size: [12, 40, 6], at: [0, 20, -27] },
    { shape: 'box', size: [12, 6, 16], at: [0, 37, -19] },
  ],
};

const issues = (r: unknown) => checkRecipe(r).issues.map((i) => `${i.step ?? '-'}:${i.code}`);

describe('checking a recipe', () => {
  it('takes a well-formed recipe', () => {
    expect(checkRecipe(block)).toEqual({ ok: true, issues: [], recipe: block });
    expect(checkRecipe(hook).ok).toBe(true);
  });

  it('says which step is wrong and why', () => {
    expect(issues({ ...block, steps: [{ shape: 'box', size: [20, -1, 5] }] })).toEqual(['0:size']);
    expect(issues({ ...block, steps: [{ shape: 'pyramid', size: 3 }] })).toEqual(['0:shape']);
    expect(issues({ ...block, steps: [{ shape: 'cylinder', height: 5 }] })).toEqual(['0:diameter']);
    expect(
      issues({
        ...block,
        steps: [
          {
            shape: 'extrude',
            points: [
              [0, 0],
              [1, 1],
            ],
            height: 2,
          },
        ],
      }),
    ).toEqual(['0:points']);
  });

  it('starts with something to cut from', () => {
    expect(issues({ ...block, steps: [{ ...block.steps[0], op: 'cut' }] })).toEqual([
      '0:firstStep',
    ]);
  });

  it('refuses what is not a recipe, or too big to build', () => {
    expect(issues(null)).toEqual(['-:notRecipe']);
    expect(issues({ v: 2, name: 'x', steps: [] })).toEqual(['-:version', '-:noSteps']);
    expect(issues({ ...block, steps: [{ shape: 'box', size: [5000, 1, 1] }] })).toEqual(['0:size']);
    const many = { shape: 'sphere', diameter: 2, repeat: { count: 100, step: [3, 0, 0] } };
    expect(issues({ ...block, steps: Array(6).fill(many) })).toContain('-:tooManySolids');
  });
});

describe('the link', () => {
  it('carries the recipe in the address and back, accents and all', () => {
    const back = decodeRecipe(encodeRecipe(hook));
    expect(back).toEqual(hook);
    const link = recipeLink('http://localhost:5173/', hook);
    expect(link).toMatch(/^http:\/\/localhost:5173\/#make=[A-Za-z0-9_-]+$/);
    expect(readRecipeLink(link.slice(link.indexOf('#')))).toEqual(hook);
  });

  it('gives nothing for a broken link', () => {
    expect(readRecipeLink('#make=@@@')).toBeNull();
    expect(readRecipeLink('#ask')).toBeNull();
    expect(decodeRecipe('e30')).toEqual({});
  });
});

describe('building', () => {
  it('builds a box centred where it is put', () => {
    const b = buildRecipe(wasm, block);
    expect(b.volume).toBeCloseTo(1000, 3);
    expect(b.size).toEqual([20, 10, 5]);
    expect(b.bodies).toBe(1);
    expect(b.issues).toEqual([]);
  });

  it('cuts holes, turns and moves', () => {
    const b = buildRecipe(wasm, {
      v: 1,
      name: 'Plate',
      steps: [
        { shape: 'box', size: [20, 20, 4] },
        { shape: 'cylinder', diameter: 6, height: 10, op: 'cut' },
        { shape: 'box', size: [2, 30, 2], rotate: [0, 0, 90], at: [0, 0, 3] },
      ],
    });
    // The hole: π·3²·4 ≈ 113 mm³ out; the bar lies along x after the turn and sticks out to ±15.
    expect(b.volume).toBeGreaterThan(1600 - 115 + 120 - 2);
    expect(b.volume).toBeLessThan(1600 - 110 + 120);
    expect(b.size[0]).toBeCloseTo(30, 3);
    expect(b.size[1]).toBeCloseTo(20, 3);
  });

  it('repeats, mirrors, keeps only the overlap', () => {
    const row = buildRecipe(wasm, {
      v: 1,
      name: 'Row',
      steps: [
        {
          shape: 'box',
          size: [2, 2, 2],
          at: [4, 0, 0],
          repeat: { count: 3, step: [5, 0, 0] },
          mirror: 'x',
        },
      ],
    });
    expect(row.volume).toBeCloseTo(6 * 8, 3);
    expect(row.bodies).toBe(6);
    expect(row.issues.map((i) => i.code)).toEqual(['pieces']);

    const lens = buildRecipe(wasm, {
      v: 1,
      name: 'Lens',
      steps: [
        { shape: 'box', size: [10, 10, 10] },
        { shape: 'box', size: [10, 10, 10], at: [5, 0, 0], op: 'keep' },
      ],
    });
    expect(lens.volume).toBeCloseTo(500, 3);
  });

  it('extrudes and revolves profiles', () => {
    const wedge = buildRecipe(wasm, {
      v: 1,
      name: 'Wedge',
      steps: [
        {
          shape: 'extrude',
          points: [
            [0, 0],
            [10, 0],
            [0, 10],
          ],
          height: 4,
        },
      ],
    });
    expect(wedge.volume).toBeCloseTo(200, 3);
    const ring = buildRecipe(wasm, {
      v: 1,
      name: 'Ring',
      steps: [
        {
          shape: 'revolve',
          points: [
            [8, 0],
            [10, 0],
            [10, 5],
            [8, 5],
          ],
        },
      ],
    });
    const exact = Math.PI * (100 - 64) * 5;
    expect(Math.abs(ring.volume - exact) / exact).toBeLessThan(0.01);
  });

  it('rounds the upright edges of a box', () => {
    const r = buildRecipe(wasm, {
      v: 1,
      name: 'R',
      steps: [{ shape: 'box', size: [20, 10, 5], round: 2 }],
    });
    const lost = (4 - Math.PI) * 4 * 5;
    expect(Math.abs(r.volume - (1000 - lost))).toBeLessThan(1);
  });

  it('says when nothing is left', () => {
    const b = buildRecipe(wasm, {
      v: 1,
      name: 'Gone',
      steps: [block.steps[0], { shape: 'box', size: [30, 30, 30], op: 'cut' }],
    });
    expect(b.issues.map((i) => i.code)).toEqual(['empty']);
    expect(b.positions.length).toBe(0);
  });

  it('builds the hook as one closed solid the engine reads', () => {
    const b = buildRecipe(wasm, hook);
    expect(b.bodies).toBe(1);
    expect(b.issues).toEqual([]);
    const { mesh, report } = repairMesh({ positions: b.positions });
    expect(report.watertight).toBe(true);
    expect(analyse(mesh).volume).toBeCloseTo(b.volume, 0);
  });
});
