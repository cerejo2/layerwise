/**
 * The showpieces: parts people really print, with the detail that makes them hard. Each one is a
 * recipe (the same format Claude writes in the chat, packages/cut/recipe.ts), so the page builds
 * it with Manifold in the engine worker, the engine searches it for real, and "Open it" hands the
 * same recipe to the tool through a #make= link.
 *
 * Millimetres, Z up, the bed at z = 0 as drawn.
 */
import type { Point2, Recipe, RecipeStep, Vec3Tuple } from '@layerwise/cut';

export const SHOWPIECE_IDS = [
  'nemaMount',
  'spurGear',
  'impeller',
  'enclosure',
  'droneFrame',
  'latticeShade',
  'knurledKnob',
  'pillowBlock',
] as const;
export type ShowpieceId = (typeof SHOWPIECE_IDS)[number];

const r2 = (n: number) => Math.round(n * 1000) / 1000;
const deg = (rad: number) => (rad * 180) / Math.PI;
const polar = (r: number, a: number): Point2 => [r2(r * Math.cos(a)), r2(r * Math.sin(a))];

/** A regular hexagon, corners on a circle of radius r, flats up and down. */
function hexagon(r: number): Point2[] {
  return Array.from({ length: 6 }, (_, k) => polar(r, (k * Math.PI) / 3));
}

/**
 * A spur gear's outline: involute flanks, 20° pressure angle. z teeth of module m.
 * About 12 points a tooth, so 36 teeth stay under the recipe's 500 points.
 */
export function gearOutline(z: number, m: number): Point2[] {
  const alpha = (20 * Math.PI) / 180;
  const rp = (m * z) / 2;
  const rb = rp * Math.cos(alpha);
  const ra = rp + m;
  const rf = rp - 1.25 * m;
  const inv = (a: number) => Math.tan(a) - a;
  const half = Math.PI / (2 * z) + inv(alpha);
  const flank: [number, number][] = [];
  const start = Math.max(rb, rf);
  for (let i = 0; i <= 4; i++) {
    const r = start + ((ra - start) * i) / 4;
    const a = Math.acos(Math.min(1, rb / r));
    flank.push([r, half - inv(a)]);
  }
  const pts: Point2[] = [];
  for (let t = 0; t < z; t++) {
    const c = (t * 2 * Math.PI) / z;
    const gap = Math.PI / z;
    pts.push(polar(rf, c - gap + 0.02));
    for (const [r, th] of flank) pts.push(polar(r, c - th));
    for (const [r, th] of [...flank].reverse()) pts.push(polar(r, c + th));
    pts.push(polar(rf, c + gap - 0.02));
  }
  return pts;
}

/** A NEMA 17 stepper mount: base with M5 slots, motor face with the 31 mm pattern, two gussets. */
function nemaMount(): Recipe {
  const face = -28.5;
  const z0 = 27;
  return {
    v: 1,
    name: 'NEMA 17 motor mount',
    steps: [
      { shape: 'box', size: [62, 44, 5], at: [0, 0, 2.5], round: 3 },
      { shape: 'box', size: [5, 44, 50], at: [face, 0, 25] },
      {
        shape: 'extrude',
        points: [
          [0, 0],
          [32, 0],
          [0, 34],
        ],
        height: 4,
        rotate: [90, 0, 0],
        at: [-26, 22, 5],
        mirror: 'y',
      },
      // the motor's pilot boss and the 31 mm square of M3 holes
      {
        shape: 'cylinder',
        diameter: 22.6,
        height: 12,
        rotate: [0, 90, 0],
        at: [face, 0, z0],
        op: 'cut',
      },
      {
        shape: 'cylinder',
        diameter: 3.4,
        height: 12,
        rotate: [0, 90, 0],
        at: [face, -15.5, z0 - 15.5],
        repeat: { count: 2, step: [0, 31, 0] },
        op: 'cut',
      },
      {
        shape: 'cylinder',
        diameter: 3.4,
        height: 12,
        rotate: [0, 90, 0],
        at: [face, -15.5, z0 + 15.5],
        repeat: { count: 2, step: [0, 31, 0] },
        op: 'cut',
      },
      // slots for M5 bolts into the frame, so the belt can be tensioned
      { shape: 'box', size: [16, 5.5, 12], round: 2.7, at: [14, 12, 2.5], mirror: 'y', op: 'cut' },
      // a pocket to save plastic under the motor
      { shape: 'box', size: [14, 22, 2.4], round: 3, at: [-12, 0, 5], op: 'cut' },
    ],
  };
}

/** A 36-tooth spur gear, module 1.5, with a hub, a D bore, six lightening holes and a set screw. */
function spurGear(): Recipe {
  const steps: RecipeStep[] = [
    { shape: 'extrude', points: gearOutline(36, 1.5), height: 8 },
    { shape: 'cylinder', diameter: 16, height: 14, at: [0, 0, 7] },
    { shape: 'cylinder', diameter: 5.2, height: 40, at: [0, 0, 7], op: 'cut' },
    { shape: 'box', size: [6, 0.9, 14], at: [0, 2.15, 7] },
    { shape: 'cylinder', diameter: 3, height: 12, rotate: [90, 0, 0], at: [0, 6, 11.5], op: 'cut' },
  ];
  for (let k = 0; k < 6; k++) {
    const [x, y] = polar(15.5, (k * Math.PI) / 3 + Math.PI / 6);
    steps.push({ shape: 'cylinder', diameter: 7, height: 20, at: [x, y, 4], op: 'cut' });
  }
  return { v: 1, name: 'Spur gear, 36 teeth', steps };
}

/** A blower impeller: backward-curved blades on a disc, a hub with a bore. */
function impeller(): Recipe {
  const blade: Point2[] = [];
  const side: Point2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = 10 + 19 * t;
    const a = 0.95 * t * t;
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    const nx = -Math.sin(a + 0.6);
    const ny = Math.cos(a + 0.6);
    const w = 0.9 - 0.25 * t;
    blade.push([r2(x + nx * w), r2(y + ny * w)]);
    side.push([r2(x - nx * w), r2(y - ny * w)]);
  }
  const outline = [...blade, ...side.reverse()];
  const steps: RecipeStep[] = [
    { shape: 'cylinder', diameter: 62, height: 2.4, at: [0, 0, 1.2] },
    { shape: 'cylinder', diameter: 15, height: 16, top_diameter: 12, at: [0, 0, 8] },
  ];
  for (let k = 0; k < 12; k++) {
    steps.push({
      shape: 'extrude',
      points: outline,
      height: 13,
      at: [0, 0, 2],
      rotate: [0, 0, k * 30],
    });
  }
  steps.push({ shape: 'cylinder', diameter: 5.2, height: 40, at: [0, 0, 8], op: 'cut' });
  steps.push({ shape: 'cylinder', diameter: 66, height: 30, at: [0, 0, 15], op: 'keep' });
  return { v: 1, name: 'Blower impeller', steps };
}

/** An electronics box: 2 mm walls, honeycomb vents on both long sides, four standoffs, a USB-C port. */
function enclosure(): Recipe {
  const hex = hexagon(3.1);
  const steps: RecipeStep[] = [
    { shape: 'box', size: [90, 60, 32], round: 5, at: [0, 0, 16] },
    { shape: 'box', size: [86, 56, 32], round: 3, at: [0, 0, 18], op: 'cut' },
  ];
  const rows: [number, number, number][] = [
    [-32, 9, 9],
    [-28, 15, 8],
    [-32, 21, 9],
  ];
  for (const [x0, z, n] of rows) {
    steps.push({
      shape: 'extrude',
      points: hex,
      height: 70,
      rotate: [90, 30, 0],
      at: [x0, 35, z],
      repeat: { count: n, step: [8, 0, 0] },
      op: 'cut',
    });
  }
  steps.push(
    { shape: 'cylinder', diameter: 6.5, height: 7, at: [36, 21, 5], mirror: 'x' },
    { shape: 'cylinder', diameter: 6.5, height: 7, at: [36, -21, 5], mirror: 'x' },
    { shape: 'cylinder', diameter: 2.6, height: 8, at: [36, 21, 6], mirror: 'x', op: 'cut' },
    { shape: 'cylinder', diameter: 2.6, height: 8, at: [36, -21, 6], mirror: 'x', op: 'cut' },
    { shape: 'box', size: [6, 9.4, 3.6], round: 1.6, at: [44, 0, 7.5], op: 'cut' },
    // a lip for the lid
    { shape: 'box', size: [87.6, 57.6, 3], round: 4, at: [0, 0, 31.5], op: 'cut' },
  );
  return { v: 1, name: 'Electronics enclosure', steps };
}

/** A 5-inch quad frame's bottom plate: four arms, 16 mm motor patterns, a 30.5 mm stack. */
function droneFrame(): Recipe {
  const m = 77.8;
  const steps: RecipeStep[] = [
    { shape: 'box', size: [50, 50, 4], round: 9, at: [0, 0, 2] },
    {
      shape: 'box',
      size: [104, 15, 4],
      round: 4,
      rotate: [0, 0, 45],
      at: [44, 44, 2],
      mirror: 'x',
    },
    {
      shape: 'box',
      size: [104, 15, 4],
      round: 4,
      rotate: [0, 0, -45],
      at: [44, -44, 2],
      mirror: 'x',
    },
    { shape: 'cylinder', diameter: 29, height: 4, at: [m, m, 2], mirror: 'x' },
    { shape: 'cylinder', diameter: 29, height: 4, at: [m, -m, 2], mirror: 'x' },
    { shape: 'cylinder', diameter: 7, height: 10, at: [m, m, 2], mirror: 'x', op: 'cut' },
    { shape: 'cylinder', diameter: 7, height: 10, at: [m, -m, 2], mirror: 'x', op: 'cut' },
  ];
  for (const sy of [1, -1]) {
    for (const dy of [-8, 8]) {
      steps.push({
        shape: 'cylinder',
        diameter: 3.2,
        height: 10,
        at: [m - 8, sy * m + dy, 2],
        repeat: { count: 2, step: [16, 0, 0] },
        mirror: 'x',
        op: 'cut',
      });
    }
  }
  steps.push(
    {
      shape: 'cylinder',
      diameter: 3.4,
      height: 10,
      at: [15.25, 15.25, 2],
      repeat: { count: 2, step: [0, -30.5, 0] },
      mirror: 'x',
      op: 'cut',
    },
    {
      shape: 'box',
      size: [44, 5, 10],
      round: 2.4,
      rotate: [0, 0, 45],
      at: [46, 46, 2],
      mirror: 'x',
      op: 'cut',
    },
    {
      shape: 'box',
      size: [44, 5, 10],
      round: 2.4,
      rotate: [0, 0, -45],
      at: [46, -46, 2],
      mirror: 'x',
      op: 'cut',
    },
    { shape: 'box', size: [22, 3.4, 10], round: 1.6, at: [0, 19, 2], mirror: 'y', op: 'cut' },
    { shape: 'cylinder', diameter: 10, height: 10, at: [0, 0, 2], op: 'cut' },
  );
  return { v: 1, name: '5-inch quad frame plate', steps };
}

/** A lamp shade: a curved 2 mm shell with a diagrid of diamond windows, printable without support. */
function latticeShade(): Recipe {
  const outer: Point2[] = [];
  const inner: Point2[] = [];
  for (let i = 0; i <= 24; i++) {
    const h = (120 * i) / 24;
    const r = 36 + 12 * Math.sin((h / 120) * Math.PI) + h * 0.06;
    outer.push([r2(r), r2(h)]);
    inner.push([r2(r - 2), r2(h)]);
  }
  const steps: RecipeStep[] = [{ shape: 'revolve', points: [...outer, ...inner.reverse()] }];
  for (let row = 0; row < 8; row++) {
    const z = 16 + row * 12;
    for (let k = 0; k < 7; k++) {
      const theta = (k * 180) / 7 + (row % 2) * (90 / 7);
      steps.push({
        shape: 'box',
        size: [6.4, 6.4, 140],
        rotate: [90, 45, r2(theta)],
        at: [0, 0, z],
        op: 'cut',
      });
    }
  }
  return { v: 1, name: 'Diagrid lamp shade', steps };
}

/** A knurled knob for an M5 bolt: grip grooves, a hex nut trap, a pointer dimple. */
function knurledKnob(): Recipe {
  const steps: RecipeStep[] = [
    {
      shape: 'revolve',
      points: [
        [0, 0],
        [17, 0],
        [18, 1],
        [18, 14],
        [16.5, 17],
        [0, 17],
      ],
    },
    { shape: 'cylinder', diameter: 12, height: 6, top_diameter: 9, at: [0, 0, 20] },
  ];
  for (let k = 0; k < 24; k++) {
    const a = (k * 2 * Math.PI) / 24;
    const [x, y] = polar(18.6, a);
    steps.push({
      shape: 'box',
      size: [2.6, 2.2, 13],
      rotate: [0, 0, r2((deg(a) + 45) % 360)],
      at: [x, y, 8.5],
      op: 'cut',
    });
  }
  steps.push(
    { shape: 'extrude', points: hexagon(4.7), height: 4.2, at: [0, 0, -0.01], op: 'cut' },
    { shape: 'cylinder', diameter: 5.4, height: 60, at: [0, 0, 10], op: 'cut' },
    { shape: 'sphere', diameter: 3, at: [12.5, 0, 17.2], op: 'cut' },
  );
  return { v: 1, name: 'Knurled knob, M5', steps };
}

/** A pillow block for a 608 bearing: base with slots, the housing, the bearing seat and a shoulder. */
function pillowBlock(): Recipe {
  const axisZ = 24;
  const along: Vec3Tuple = [90, 0, 0];
  return {
    v: 1,
    name: 'Pillow block, 608 bearing',
    steps: [
      { shape: 'box', size: [74, 24, 8], round: 4, at: [0, 0, 4] },
      { shape: 'cylinder', diameter: 36, height: 24, rotate: along, at: [0, 0, axisZ] },
      { shape: 'box', size: [36, 24, axisZ], at: [0, 0, axisZ / 2] },
      {
        shape: 'extrude',
        points: [
          [0, 0],
          [10, 0],
          [0, 12],
        ],
        height: 24,
        rotate: [90, 0, 0],
        at: [18, 12, 8],
        mirror: 'x',
      },
      {
        shape: 'cylinder',
        diameter: 22.15,
        height: 7.2,
        rotate: along,
        at: [0, 8.5, axisZ],
        op: 'cut',
      },
      {
        shape: 'cylinder',
        diameter: 22.15,
        height: 7.2,
        rotate: along,
        at: [0, -8.5, axisZ],
        op: 'cut',
      },
      { shape: 'cylinder', diameter: 17, height: 30, rotate: along, at: [0, 0, axisZ], op: 'cut' },
      { shape: 'box', size: [13, 5.6, 20], round: 2.75, at: [28, 0, 4], mirror: 'x', op: 'cut' },
      { shape: 'cylinder', diameter: 4, height: 14, at: [0, 0, axisZ + 18], op: 'cut' },
    ],
  };
}

const BUILDERS: Record<ShowpieceId, () => Recipe> = {
  nemaMount,
  spurGear,
  impeller,
  enclosure,
  droneFrame,
  latticeShade,
  knurledKnob,
  pillowBlock,
};

export function showpieceRecipe(id: ShowpieceId): Recipe {
  return BUILDERS[id]();
}

/**
 * What each part carries, for the engine's strength goal, in the part's frame as drawn.
 * The motor mount: the belt runs up from the motor, so it pulls the motor face up. The pillow
 * block: the shaft's weight. The quad plate: the arms bend up under thrust.
 */
export const SHOWPIECE_LOADS: Partial<Record<ShowpieceId, Vec3Tuple>> = {
  nemaMount: [0, 0, 1],
  pillowBlock: [0, 0, -1],
  droneFrame: [0, 0, 1],
};
