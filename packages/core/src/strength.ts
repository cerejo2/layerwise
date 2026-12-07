/**
 * Phase 1b, simulated (WORKFLOW §6): "3 parts × 2 orientations, printed and broken".
 *
 * Until the real prints at NERD, the specimens are virtual. Each part fails at its weakest
 * section; each section's strength depends on the angle between its stress and the layers,
 * through the Tsai-Hill criterion with typical PLA values (FDM parts are about half as strong
 * across layers as along them). Every "break" gets ±8 % scatter from a seeded random number,
 * like real specimens.
 *
 * What this checks: that the engine's strength ranking agrees with a standard anisotropic
 * failure model. What it can't check: whether that model, or these numbers, match real prints.
 * Only Phase 1b proper can.
 */
import { fixture, type FixtureId } from './fixtures';
import { describePose, type PoseDescription } from './explain';
import { normalize, dot, type Vec3 } from './math';
import type { Load } from './metrics';
import { orient, rank } from './orient';

/** Typical FDM PLA, MPa: along the layers, across them, and layer-to-layer shear. */
export const PLA = { along: 50, across: 25, shear: 30 } as const;

export interface Material {
  along: number;
  across: number;
  shear: number;
}

/** Tsai-Hill strength for uniaxial stress along `stress`, with layers stacked along `up`. */
export function tsaiHill(stress: Vec3, up: Vec3, m: Material = PLA): number {
  const a = Math.abs(dot(normalize(stress), normalize(up))); // cosine to the build direction
  const a2 = a * a;
  const b2 = 1 - a2;
  const inv =
    (b2 * b2) / (m.along * m.along) +
    (a2 * a2) / (m.across * m.across) +
    a2 * b2 * (1 / (m.shear * m.shear) - 1 / (m.along * m.along));
  return 1 / Math.sqrt(inv);
}

interface Section {
  /** Where it breaks, for the report. */
  name: string;
  /** Direction of the peak normal stress, in the part's own frame. */
  stress: Vec3;
  /** Newtons of load per MPa of strength (from beam formulas for the section). */
  newtonsPerMpa: number;
  /** Stress concentration at a corner, ≥ 1. */
  kt?: number;
}

interface StrengthCase {
  id: FixtureId;
  title: string;
  loads: Load[];
  sections: Section[];
  seed: number;
}

/**
 * Hook: the bag's weight bends the stem (σ = 6FL/bh², b 12, h 10, lever 20 mm).
 * Shelf bracket: the shelf bends the arm at the gusset and the leg at the wall (b 20, h 6,
 * lever 45 mm; the inside corner adds 10 %). Rod: straight tension, 100 mm² section.
 */
export const STRENGTH_CASES: readonly StrengthCase[] = [
  {
    id: 'hook',
    title: 'Wall hook, bag pulling down',
    loads: [{ direction: [0, 0, -1] }],
    sections: [{ name: 'stem', stress: [0, 0, 1], newtonsPerMpa: (12 * 10 * 10) / (6 * 20) }],
    seed: 11,
  },
  {
    id: 'shelfBracket',
    title: 'Shelf bracket, shelf weight on the arm',
    loads: [{ direction: [0, 0, -1] }],
    sections: [
      { name: 'arm', stress: [1, 0, 0], newtonsPerMpa: (20 * 6 * 6) / (6 * 45) },
      {
        name: 'leg at the wall',
        stress: [0, 0, 1],
        newtonsPerMpa: (20 * 6 * 6) / (6 * 45),
        kt: 1.1,
      },
    ],
    seed: 23,
  },
  {
    id: 'rod',
    title: 'Rod in tension along its length',
    loads: [{ direction: [0, 0, 1] }],
    sections: [{ name: 'shank', stress: [0, 0, 1], newtonsPerMpa: 100 }],
    seed: 37,
  },
];

export const SPECIMENS = 3;
export const SCATTER = 0.08;

/** Seeded normal numbers (LCG + Box-Muller), so the report is reproducible. */
function gaussian(seed: number): () => number {
  let s = seed >>> 0 || 1;
  const uniform = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

export interface PoseTrial {
  label: 'engine' | 'upload' | 'worst';
  down: Vec3;
  pose: PoseDescription;
  /** The engine's own measure, 0 (along the layers) to 1 (across). Lower = predicted stronger. */
  loadAcrossLayers: number;
  /** Where it breaks first, and the strength there (MPa, before scatter). */
  weakest: string;
  strengthMpa: number;
  /** Simulated break loads, N. */
  specimens: number[];
  meanN: number;
}

export interface StrengthResult {
  id: FixtureId;
  title: string;
  trials: [PoseTrial, PoseTrial];
  /** The engine's predicted stronger pose also broke at the higher mean load. */
  agrees: boolean;
}

function trial(
  c: StrengthCase,
  label: PoseTrial['label'],
  down: Vec3,
  loadAcrossLayers: number,
  rand: () => number,
): PoseTrial {
  const d = normalize(down);
  const up: Vec3 = [-d[0], -d[1], -d[2]];
  let weakest = c.sections[0];
  let failN = Infinity;
  let strength = 0;
  for (const s of c.sections) {
    const mpa = tsaiHill(s.stress, up);
    const n = (mpa * s.newtonsPerMpa) / (s.kt ?? 1);
    if (n < failN) {
      failN = n;
      weakest = s;
      strength = mpa;
    }
  }
  const specimens = Array.from({ length: SPECIMENS }, () =>
    Math.round(failN * (1 + SCATTER * rand())),
  );
  return {
    label,
    down: d,
    pose: describePose(d, [0, 0, -1]),
    loadAcrossLayers,
    weakest: weakest.name,
    strengthMpa: strength,
    specimens,
    meanN: specimens.reduce((s, x) => s + x, 0) / specimens.length,
  };
}

/** Engine's strength pick vs the upload pose (or, if they're the same, the engine's worst). */
export function runStrengthCase(c: StrengthCase): StrengthResult {
  const f = fixture(c.id);
  const result = orient(f.build(), { loads: c.loads });
  const ranked = rank(result, 'strength');
  const pick = ranked.options[0];
  const base = result.evaluations[result.baselineIndex];
  let other = { label: 'upload' as PoseTrial['label'], evaluation: base };
  if (pick.index === result.baselineIndex) {
    let worst = 0;
    for (let i = 1; i < ranked.scores.length; i++)
      if (ranked.scores[i] > ranked.scores[worst]) worst = i;
    other = { label: 'worst', evaluation: result.evaluations[worst] };
  }
  const rand = gaussian(c.seed);
  const a = trial(
    c,
    'engine',
    pick.evaluation.down,
    pick.evaluation.metrics.loadAcrossLayers,
    rand,
  );
  const b = trial(
    c,
    other.label,
    other.evaluation.down,
    other.evaluation.metrics.loadAcrossLayers,
    rand,
  );
  const predictedA = a.loadAcrossLayers <= b.loadAcrossLayers;
  const measuredA = a.meanN >= b.meanN;
  return { id: c.id, title: c.title, trials: [a, b], agrees: predictedA === measuredA };
}

export function runStrengthCheck(cases: readonly StrengthCase[] = STRENGTH_CASES): {
  results: StrengthResult[];
  agreeing: number;
  passed: boolean;
} {
  const results = cases.map(runStrengthCase);
  const agreeing = results.filter((r) => r.agrees).length;
  return { results, agreeing, passed: agreeing >= 2 };
}
