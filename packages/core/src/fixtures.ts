/**
 * The 20-part fixture set for the Phase 1 benchmark (WORKFLOW §6).
 *
 * Stand-ins for the 20 real STLs until they are collected: parts people actually print, built
 * in code to real dimensions, and exported the way designers often export them. Some come in
 * their assembled pose (a lid opening down, a plate standing as it is screwed to a wall), which
 * is exactly where a goal-aware orientation earns its keep. Every part is one closed shell.
 */
import type { Mesh } from './mesh';
import type { Load } from './metrics';
import {
  arc,
  circle,
  extrudeZ,
  flipVertical,
  openBox,
  rect,
  regularPolygon,
  revolve,
  rotationX,
  rotationY,
  roundedRect,
  slot,
  transformMesh,
  type Pt,
} from './geometry';
import {
  BRACKET_PROFILE,
  BRIDGE_PROFILE,
  HOOK_PROFILE,
  T_PROFILE,
  box,
  extrudeProfile,
} from './samples';

export const FIXTURE_IDS = [
  'tbar',
  'hook',
  'bracket',
  'shelfBracket',
  'bridge',
  'rod',
  'mushroom',
  'cup',
  'knob',
  'pulley',
  'gear',
  'plate',
  'arm',
  'standoff',
  'clip',
  'phoneStand',
  'enclosure',
  'lid',
  'ball',
  'keyFob',
] as const;

export type FixtureId = (typeof FIXTURE_IDS)[number];

export interface Fixture {
  id: FixtureId;
  build: () => Mesh;
  /** Loads the part is designed for, in its own frame. */
  loads?: Load[];
  /** What it is, how it was exported and what it tests (for docs/benchmark.md). */
  note: string;
}

const SEGMENTS = 48;

/** A spur gear outline: straight-flank teeth, close enough to an involute for orientation. */
function gearOutline(teeth: number, module: number): Pt[] {
  const rp = (teeth * module) / 2;
  const ra = rp + module;
  const rf = rp - 1.25 * module;
  const pitch = 360 / teeth;
  const out: Pt[] = [];
  const at = (r: number, deg: number): Pt => [
    r * Math.cos((deg * Math.PI) / 180),
    r * Math.sin((deg * Math.PI) / 180),
  ];
  for (let i = 0; i < teeth; i++) {
    const t = i * pitch;
    out.push(
      at(rf, t - 0.31 * pitch),
      at(ra, t - 0.15 * pitch),
      at(ra, t + 0.15 * pitch),
      at(rf, t + 0.31 * pitch),
      at(rf, t + 0.5 * pitch),
    );
  }
  return out;
}

/** A C-shaped spring clip on a mounting foot, drawn in the x–z plane. */
function clipProfile(): Pt[] {
  const cz = 14;
  const R = 12;
  const r = 9;
  const footTop = 3;
  const a = (Math.asin((footTop - cz) / R) * 180) / Math.PI; // −66.4°: where the ring meets the foot
  return [
    ...arc(0, cz, R, 120, 180 - a, 14),
    [-14, footTop],
    [-14, 0],
    [14, 0],
    [14, footTop],
    ...arc(0, cz, R, 360 + a, 420, 14),
    ...arc(0, cz, r, 60, -240, 30),
  ];
}

/** A shelf bracket with a gusset, in its fitted pose: leg on the wall, arm on top. */
const SHELF_BRACKET: readonly Pt[] = flipVertical(
  [
    [0, 0],
    [60, 0],
    [60, 6],
    [30, 6],
    [6, 32],
    [6, 60],
    [0, 60],
  ],
  60,
);

const PHONE_STAND: readonly Pt[] = [
  [0, 0],
  [70, 0],
  [70, 6],
  [31, 6],
  [57, 55],
  [50, 55],
  [24, 6],
  [6, 6],
  [6, 14],
  [0, 14],
];

const holes = (r: number, centres: readonly Pt[], n = 24): Pt[][] =>
  centres.map(([x, y]) => circle(r, n, x, y));

export const FIXTURES: readonly Fixture[] = [
  {
    id: 'tbar',
    build: () => extrudeProfile(T_PROFILE, 10),
    note: 'T-bar, exported upright: both 10 mm wings overhang. The textbook flip.',
  },
  {
    id: 'hook',
    build: () => extrudeProfile(HOOK_PROFILE, 12),
    loads: [{ direction: [0, 0, -1] }],
    note: 'Wall hook, upright as it hangs. The bag pulls down (−Z): layers must not run across it.',
  },
  {
    id: 'bracket',
    build: () => extrudeProfile(BRACKET_PROFILE, 20),
    note: 'L-bracket, 8 mm thick, one leg on the bed. Already printable: nothing to gain.',
  },
  {
    id: 'shelfBracket',
    build: () => extrudeProfile(SHELF_BRACKET, 20),
    loads: [{ direction: [0, 0, -1] }],
    note: 'Gusseted shelf bracket in its fitted pose (arm on top). The arm’s underside overhangs; on its side it needs nothing.',
  },
  {
    id: 'bridge',
    build: () => extrudeProfile(BRIDGE_PROFILE, 15),
    note: 'Bridge, upright: a 20 mm flat ceiling between two legs.',
  },
  {
    id: 'rod',
    build: () => box(10, 10, 80),
    note: 'Rod, 10 × 10 × 80 mm, standing up: tall and tippy, no supports either way.',
  },
  {
    id: 'mushroom',
    build: () =>
      revolve(
        [
          [0, 0],
          [6, 0],
          [6, 20],
          [20, 20],
          [20, 26],
          [0, 26],
        ],
        SEGMENTS,
      ),
    note: 'Mushroom: a Ø40 cap on a Ø12 stem, exported upright. Upside down it needs no support.',
  },
  {
    id: 'cup',
    build: () =>
      revolve(
        [
          [0, 0],
          [25, 0],
          [32, 80],
          [30, 80],
          [23, 2],
          [0, 2],
        ],
        SEGMENTS,
      ),
    note: 'Tapered cup, 2 mm walls, exported upright. Upright is right; upside down fills the inside with support.',
  },
  {
    id: 'knob',
    build: () =>
      revolve(
        [
          [4, 0],
          [15, 0],
          [15, 10],
          [12, 14],
          [12, 20],
          [0, 20],
          [0, 12],
          [4, 12],
        ],
        SEGMENTS,
      ),
    note: 'Knob with a blind Ø8 bore, exported bore-down (as it sits on the shaft). Flipped, the 37° chamfer prints and the bore ceiling is gone.',
  },
  {
    id: 'pulley',
    build: () =>
      revolve(
        [
          [4, 0],
          [20, 0],
          [20, 4],
          [15, 8],
          [20, 12],
          [20, 16],
          [4, 16],
        ],
        SEGMENTS,
      ),
    note: 'V-groove pulley, Ø40, Ø8 bore. The groove’s lower flank (51° from vertical) overhangs in any flat pose.',
  },
  {
    id: 'gear',
    build: () => extrudeZ(gearOutline(20, 2), [circle(2.5, 24)], 8),
    note: 'Spur gear, 20 teeth, module 2, 8 mm thick, Ø5 bore, exported flat. Already right.',
  },
  {
    id: 'plate',
    build: () =>
      transformMesh(
        extrudeZ(
          rect(0, 0, 80, 50),
          [
            ...holes(2.25, [
              [6, 6],
              [74, 6],
              [6, 44],
              [74, 44],
            ]),
            slot(30, 50, 25, 2.5),
          ],
          4,
        ),
        rotationX(90),
      ),
    note: 'Mounting plate 80 × 50 × 4 with four Ø4.5 holes and a slot, exported standing (as screwed to a wall). Lay it flat.',
  },
  {
    id: 'arm',
    build: () =>
      extrudeZ(
        roundedRect(0, 0, 120, 16, 4),
        [
          ...holes(
            1.5,
            [
              [6, 4.5],
              [6, 11.5],
              [114, 4.5],
              [114, 11.5],
            ],
            16,
          ),
          slot(22, 36, 8, 3),
          slot(44, 58, 8, 3),
          slot(66, 80, 8, 3),
          slot(88, 100, 8, 3),
        ],
        8,
      ),
    note: 'Drone arm 120 × 16 × 8 with M3 holes and four lightening slots, exported flat.',
  },
  {
    id: 'standoff',
    build: () => extrudeZ(regularPolygon(6, 8), [circle(1.5, 16)], 30),
    note: 'Hex standoff, 8 mm across flats, 30 mm tall, Ø3 bore, upright. Upright needs nothing; lying down, the bore’s ceiling does.',
  },
  {
    id: 'clip',
    build: () => extrudeProfile(clipProfile(), 10),
    note: 'C-clip (Ø24) on a mounting foot, exported standing. Printed on its side it needs no support and flexes along its layers.',
  },
  {
    id: 'phoneStand',
    build: () => extrudeProfile(PHONE_STAND, 70),
    note: 'Phone stand with a 28° backrest and a front lip, exported upright. Already printable.',
  },
  {
    id: 'enclosure',
    build: () => openBox(60, 40, 30, 2, 2),
    note: 'Electronics enclosure 60 × 40 × 30, 2 mm walls, opening up. Upside down would fill it with support.',
  },
  {
    id: 'lid',
    build: () => transformMesh(openBox(64, 44, 8, 2, 2), rotationX(180)),
    note: 'Lid for the enclosure, exported as fitted (opening down): its whole underside needs support. Flip it.',
  },
  {
    id: 'ball',
    build: () => revolve(arc(0, 0, 15, -90, 90, 24), SEGMENTS),
    note: 'Ø30 ball: no flat face, every pose is the same. Tests ties and the "rests on a point" warning.',
  },
  {
    id: 'keyFob',
    build: () => extrudeZ(roundedRect(0, 0, 50, 25, 5), [circle(3, 24, 8, 12.5)], 3),
    note: 'Key fob 50 × 25 × 3 with a Ø6 hole, exported flat. Already right.',
  },
];

export function fixture(id: FixtureId): Fixture {
  const f = FIXTURES.find((x) => x.id === id);
  if (!f) throw new Error(`Unknown fixture: ${id}`);
  return f;
}

/**
 * Three parts too big for most beds, for the split check (WORKFLOW §6, Phase 4). Kept apart from
 * the 20 benchmark parts: they test where and how to cut, not which way up.
 */
export const LARGE_PART_IDS = ['rail', 'tube', 'square'] as const;

export type LargePartId = (typeof LARGE_PART_IDS)[number];

export interface LargePart {
  id: LargePartId;
  build: () => Mesh;
  note: string;
}

/** A tube 90 mm across, 5 mm wall, 330 mm tall, with a ring of vertices every 15 mm. */
function tube(): Mesh {
  const outside: Pt[] = [];
  const inside: Pt[] = [];
  for (let z = 0; z <= 330; z += 15) {
    outside.push([45, z]);
    inside.unshift([40, z]);
  }
  return revolve([...outside, ...inside], 48);
}

export const LARGE_PARTS: LargePart[] = [
  {
    id: 'rail',
    build: () =>
      transformMesh(
        extrudeZ(
          [
            [0, 0],
            [30, 0],
            [30, 15],
            [25, 15],
            [25, 4],
            [5, 4],
            [5, 15],
            [0, 15],
          ],
          [],
          400,
        ),
        rotationY(90),
      ),
    note: 'U channel 30 × 15, 400 mm long, 4 mm floor and 5 mm sides. Longer than any of the beds.',
  },
  {
    id: 'tube',
    build: tube,
    note: 'Tube Ø90 with a 5 mm wall, 330 mm tall. Taller than the beds; the wall is too thin for dowels.',
  },
  {
    id: 'square',
    build: () =>
      extrudeZ(
        [
          [0, 0],
          [300, 0],
          [300, 40],
          [40, 40],
          [40, 300],
          [0, 300],
        ],
        [],
        10,
      ),
    note: "Carpenter's square: two 300 mm arms, 40 wide, 10 thick. Too wide flat, too tall standing.",
  },
];

export function largePart(id: LargePartId): LargePart {
  const p = LARGE_PARTS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown large part: ${id}`);
  return p;
}
