/**
 * The hero of the page: a slim spool hanger, the kind people print for their filament. A plate
 * bolted under a 2020 extrusion with two M3 bolts, a shank going down, a bar the spool hangs on,
 * a tip so it can't slide off, fillets where the shank meets the plate. One section all the way
 * round (5 mm in the hook's plane, 6 mm thick), so printed on its side it lies flat. Written as a
 * recipe (the format Claude writes in the chat), so the engine builds it, studies it, and the
 * tool opens it.
 *
 * Millimetres, Z up, as it hangs: the plate on top. The spool pulls straight down, 60 mm out
 * from the shank, so the shank bends. Printed as drawn, that bending pulls across its layers:
 * see stressEstimate() for why it lets go there, along one of them (CRACK_Z), and not on its side.
 */
import { PLA, tsaiHill } from '@layerwise/core';
import type { Recipe, RecipeStep, Vec3Tuple } from '@layerwise/cut';

export const CRACK_Z = 84;
/** The spool pulls the hook down, in the hook's own frame. */
export const LOAD: Vec3Tuple = [0, 0, -1];

/** The section, mm: its width in the hook's plane and its thickness (what the fracture shows). */
export const SHANK = { w: 5, d: 6 } as const;
/** The bar the spool hangs on: its top, its height, and its span along x (between the bends). */
export const BAR = { top: 5, height: 5, from: 12, to: 108 } as const;
/** The plate's top: it sits against the extrusion. */
export const PLATE_TOP = 102.5;
export const BOLTS_X = 13;
/** Where the spool hangs on the bar: its middle, this far out from the shank, mm. */
export const LEVER = (BAR.from + BAR.to) / 2;

/** A full 1 kg spool weighs about 1.25 kg with its reel. */
export const SPOOL_KG = 1.25;
const G = 9.81;

/**
 * My estimate of the stress where the shank bends, MPa: σ = 6·F·L / (t·w²), the same beam formula
 * the engine's strength check uses, and the strength the print has there in typical PLA, printed
 * as drawn (the stress across the layers) and on its side (along them). Typical values: a real
 * print can be stronger or weaker.
 */
export function stressEstimate() {
  const force = SPOOL_KG * G;
  const stress = (6 * force * LEVER) / (SHANK.d * SHANK.w * SHANK.w);
  return {
    stress,
    /** Printed as drawn: layers stacked along z, the shank's stress along z. */
    asDrawn: tsaiHill([0, 0, 1], [0, 0, 1], PLA),
    /** On its side: layers stacked along y, the same stress along z, inside each layer. */
    onSide: tsaiHill([0, 0, 1], [0, 1, 0], PLA),
  };
}

function steps(): RecipeStep[] {
  const half = SHANK.d / 2;
  // the bends' centre-line radius: the bar starts where the first bend ends
  const r = BAR.from;
  const inner = r - SHANK.w / 2;
  const outer = r + SHANK.w / 2;
  const bend = (at: Vec3Tuple, rotate: Vec3Tuple): RecipeStep => ({
    shape: 'revolve',
    points: [
      [inner, -half],
      [outer, -half],
      [outer, half],
      [inner, half],
    ],
    degrees: 90,
    rotate,
    at,
  });
  const barZ = BAR.top - BAR.height / 2;
  const bendZ = barZ + r;
  const tipTop = 30;
  return [
    // the plate, bolted under the extrusion
    { shape: 'box', size: [44, SHANK.d, 5], at: [0, 0, 100] },
    // the shank, down to the first bend
    { shape: 'box', size: [SHANK.w, SHANK.d, 98.1 - bendZ], at: [0, 0, (98.1 + bendZ) / 2 - 0.05] },
    // fillets under the plate, both sides of the shank
    {
      shape: 'extrude',
      points: [
        [0, 0],
        [8, 0],
        [0, -8],
      ],
      height: SHANK.d,
      rotate: [90, 0, 0],
      at: [SHANK.w / 2, half, 97.5],
      mirror: 'x',
    },
    // the shank turns into the bar...
    bend([r, 0, bendZ], [-90, 90, 0]),
    // ...the bar the spool hangs on...
    { shape: 'box', size: [BAR.to - BAR.from + 0.2, SHANK.d, BAR.height], at: [LEVER, 0, barZ] },
    // ...and turns up into the tip, rounded on top
    bend([BAR.to, 0, bendZ], [-90, 0, 0]),
    {
      shape: 'box',
      size: [SHANK.w, SHANK.d, tipTop - bendZ + 0.1],
      at: [BAR.to + r, 0, (tipTop + bendZ) / 2],
    },
    {
      shape: 'cylinder',
      diameter: SHANK.w,
      height: SHANK.d,
      rotate: [90, 0, 0],
      at: [BAR.to + r, 0, tipTop],
    },
    // the two M3 holes, for T-nuts in the extrusion's slot
    { shape: 'cylinder', diameter: 3.4, height: 12, at: [BOLTS_X, 0, 100], mirror: 'x', op: 'cut' },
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
