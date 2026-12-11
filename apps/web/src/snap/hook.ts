/**
 * The hero of the page: a spool hanger, the kind people print for their filament. A plate bolted
 * under a 2020 extrusion with two M5 bolts, a shank going down, a bar the spool hangs on, a tip so
 * it can't slide off, fillets where the shank meets the plate. Written as a recipe (the format
 * Claude writes in the chat), so the engine builds it, studies it, and the tool opens it.
 *
 * Millimetres, Z up, as it hangs: the plate on top. The spool pulls straight down.
 * Printed like that (as drawn) the layers are stacked along the pull: it lets go along one of
 * them, here, CRACK_Z, just under the fillets where the pull concentrates.
 */
import type { Recipe, RecipeStep, Vec3Tuple } from '@layerwise/cut';

export const CRACK_Z = 84;
/** The spool pulls the hook down, in the hook's own frame. */
export const LOAD: Vec3Tuple = [0, 0, -1];

/** The shank's cross-section, mm: what the fracture face shows. */
export const SHANK = { w: 12, d: 10 } as const;
/** Where the spool's hole rests: the top of the bar, and the bar's span along x. */
export const BAR = { top: 12, from: 14, to: 86 } as const;
/** The plate's top: it sits against the extrusion. */
export const PLATE_TOP = 102.5;
export const BOLTS_X = 13;

function steps(): RecipeStep[] {
  const bend = (at: Vec3Tuple, rotate: Vec3Tuple): RecipeStep => ({
    shape: 'revolve',
    points: [
      [8, -5],
      [20, -5],
      [20, 5],
      [8, 5],
    ],
    degrees: 90,
    rotate,
    at,
  });
  return [
    // the plate, bolted under the extrusion
    { shape: 'box', size: [44, 10, 5], at: [0, 0, 100] },
    // the shank, down to the first bend
    { shape: 'box', size: [12, 10, 81.5], at: [0, 0, 57.75] },
    // fillets under the plate, both sides of the shank
    {
      shape: 'extrude',
      points: [
        [0, 0],
        [9, 0],
        [0, -9],
      ],
      height: 10,
      rotate: [90, 0, 0],
      at: [6, 5, 97.5],
      mirror: 'x',
    },
    // the shank turns into the bar...
    bend([14, 0, 20], [-90, 90, 0]),
    // ...the bar the spool hangs on...
    { shape: 'box', size: [72.2, 10, 12], at: [50, 0, 6] },
    // ...and turns up into the tip, rounded on top
    bend([86, 0, 20], [-90, 0, 0]),
    { shape: 'box', size: [12, 10, 22.2], at: [100, 0, 31] },
    { shape: 'cylinder', diameter: 12, height: 10, rotate: [90, 0, 0], at: [100, 0, 42] },
    // the two M5 holes
    { shape: 'cylinder', diameter: 5.4, height: 12, at: [BOLTS_X, 0, 100], mirror: 'x', op: 'cut' },
  ];
}

export function hookRecipe(): Recipe {
  return { v: 1, name: 'Spool hanger', steps: steps() };
}

/** What stays bolted on, or what falls: the hook cut along the layer at CRACK_Z. */
export function hookPiece(which: 'top' | 'bottom'): Recipe {
  return {
    v: 1,
    name: which === 'top' ? 'Spool hanger, top' : 'Spool hanger, bottom',
    steps: [
      ...steps(),
      {
        shape: 'box',
        size: [400, 400, 200],
        at: [0, 0, which === 'top' ? CRACK_Z + 100 : CRACK_Z - 100],
        op: 'keep',
      },
    ],
  };
}
