/** Which orientations to try (WORKFLOW §2.1). */
import { BED_DOWN, DEG, dot, fibonacciSphere, normalize, ringAround, type Vec3 } from './math';
import type { Analysis } from './mesh';

export const CANDIDATE_SOURCES = [
  'original',
  'axis',
  'flat-face',
  'principal',
  'sphere',
  'refined',
] as const;
export type CandidateSource = (typeof CANDIDATE_SOURCES)[number];

export interface Candidate {
  down: Vec3;
  /** Every reason this direction was proposed (merged when two land on the same pose). */
  sources: CandidateSource[];
}

export const DEFAULT_SPHERE_SAMPLES = 160;
/** Two candidates closer than this are the same pose. */
export const DEDUPE_DEG = 2;

const AXES: Vec3[] = [
  [0, 0, -1],
  [0, 0, 1],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
];

/** Adds `down` unless it is within `minDeg` of one already there; then it merges the source. */
export function addCandidate(
  list: Candidate[],
  down: Vec3,
  source: CandidateSource,
  minDeg = DEDUPE_DEG,
): boolean {
  const d = normalize(down);
  const limit = Math.cos(minDeg * DEG);
  for (const c of list) {
    if (dot(c.down, d) >= limit) {
      if (!c.sources.includes(source)) c.sources.push(source);
      return false;
    }
  }
  list.push({ down: d, sources: [source] });
  return true;
}

/**
 * The upload pose first (always index 0), then the six axes, every big flat face on the bed,
 * the principal axes both ways and an even spread over the sphere.
 */
export function generateCandidates(
  a: Analysis,
  sphereSamples = DEFAULT_SPHERE_SAMPLES,
): Candidate[] {
  const list: Candidate[] = [{ down: BED_DOWN, sources: ['original'] }];
  for (const d of AXES) addCandidate(list, d, 'axis');
  for (const f of a.flatFaces) addCandidate(list, f.normal, 'flat-face');
  for (const ax of a.principalAxes) {
    addCandidate(list, ax, 'principal');
    addCandidate(list, [-ax[0], -ax[1], -ax[2]], 'principal');
  }
  for (const d of fibonacciSphere(sphereSamples)) addCandidate(list, d, 'sphere');
  return list;
}

/** Small tilts around a promising pose, for the refinement pass. */
export function perturb(down: Vec3, angleDeg = 6, count = 6): Vec3[] {
  return ringAround(down, angleDeg, count);
}
