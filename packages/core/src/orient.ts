/** The search: try many poses, score them per goal, keep three different good ones. */
import {
  addCandidate,
  DEDUPE_DEG,
  generateCandidates,
  perturb,
  type CandidateSource,
} from './candidates';
import { fitsBed, type Bed } from './bed';
import { describePose, explain, type PoseDescription, type Reason } from './explain';
import { GOALS, type Goal } from './goals';
import { angleDeg, mulMat3Vec, rotationToBed, type Mat3, type Vec3 } from './math';
import { analyse, type Analysis, type Mesh } from './mesh';
import { createScratch, evaluate, type EvaluateOptions, type Metrics } from './metrics';
import { scoreMetrics, type Weights } from './objectives';
import { simplifyByClustering } from './simplify';

export interface OrientOptions extends EvaluateOptions {
  sphereSamples?: number;
  /** Second pass with small tilts around the best poses. Default true. */
  refine?: boolean;
  /** latest: the pose just evaluated, so a view can paint the search as it runs. */
  onProgress?: (done: number, total: number, latest?: Evaluation) => void;
  /**
   * Bigger meshes are searched on a simplified copy with about this many triangles (the full
   * mesh is kept for everything shown). Default 120 000. Not used with a cosmetic mask.
   */
  proxyTriangles?: number;
}

export interface Evaluation {
  down: Vec3;
  sources: CandidateSource[];
  metrics: Metrics;
}

export interface OrientResult {
  analysis: Analysis;
  evaluations: Evaluation[];
  /** The upload pose. Always evaluated, always index 0. */
  baselineIndex: number;
  settings: EvaluateOptions;
  elapsedMs: number;
  /** Set when the search ran on a simplified copy. */
  proxy?: { triangles: number };
}

export const DEFAULT_PROXY_TRIANGLES = 120_000;

const REFINE_SEEDS_PER_GOAL = 3;
const REFINE_TILT_DEG = 6;
const REFINE_RING = 6;

function isAnalysis(x: Mesh | Analysis): x is Analysis {
  return 'normals' in x;
}

export function orient(input: Mesh | Analysis, opts: OrientOptions = {}): OrientResult {
  const started = Date.now();
  const analysis = isAnalysis(input) ? input : analyse(input);
  const settings: EvaluateOptions = {
    overhangAngleDeg: opts.overhangAngleDeg,
    loads: opts.loads,
    cosmeticMask: opts.cosmeticMask,
    gridResolution: opts.gridResolution,
  };
  const refine = opts.refine ?? true;
  const candidates = generateCandidates(analysis, opts.sphereSamples);
  // Huge meshes: score poses on a lighter copy. Candidates still come from the full mesh.
  const proxyLimit = opts.proxyTriangles ?? DEFAULT_PROXY_TRIANGLES;
  const scored =
    analysis.triangles > proxyLimit && !opts.cosmeticMask
      ? analyse(simplifyByClustering({ positions: analysis.positions }, proxyLimit).mesh)
      : analysis;
  const maxRefined = refine ? GOALS.length * REFINE_SEEDS_PER_GOAL * REFINE_RING : 0;
  let total = candidates.length + maxRefined;
  const scratch = createScratch();
  const evaluations: Evaluation[] = [];

  for (const c of candidates) {
    const e: Evaluation = {
      down: c.down,
      sources: c.sources,
      metrics: evaluate(scored, c.down, settings, scratch),
    };
    evaluations.push(e);
    opts.onProgress?.(evaluations.length, total, e);
  }

  if (refine) {
    const seeds = new Set<number>();
    for (const goal of GOALS) {
      const scores = scoreMetrics(
        evaluations.map((e) => e.metrics),
        goal,
      );
      const order = Array.from(scores.keys()).sort((i, j) => scores[i] - scores[j]);
      for (const i of order.slice(0, REFINE_SEEDS_PER_GOAL)) seeds.add(i);
    }
    const known = evaluations.map((e) => ({ down: e.down, sources: e.sources }));
    const fresh: Vec3[] = [];
    for (const i of seeds) {
      for (const d of perturb(evaluations[i].down, REFINE_TILT_DEG, REFINE_RING)) {
        if (addCandidate(known, d, 'refined', DEDUPE_DEG)) fresh.push(known[known.length - 1].down);
      }
    }
    total = candidates.length + fresh.length;
    for (const d of fresh) {
      const e: Evaluation = {
        down: d,
        sources: ['refined'],
        metrics: evaluate(scored, d, settings, scratch),
      };
      evaluations.push(e);
      opts.onProgress?.(evaluations.length, total, e);
    }
  }

  return {
    analysis,
    evaluations,
    baselineIndex: 0,
    settings,
    elapsedMs: Date.now() - started,
    ...(scored !== analysis ? { proxy: { triangles: scored.triangles } } : {}),
  };
}

/** Scores every evaluated pose for a goal (lower is better). */
export function scoreAll(result: OrientResult, goal: Goal, weights?: Weights): Float64Array {
  return scoreMetrics(
    result.evaluations.map((e) => e.metrics),
    goal,
    weights,
  );
}

/**
 * Each pose's standing among all the poses tested, 0 to 100: the share of the other poses that
 * score no better (lower is better). The best is 100, the worst 0; ties share the higher figure.
 */
export function ratePoses(scores: ArrayLike<number>): Float64Array {
  const n = scores.length;
  const out = new Float64Array(n);
  if (n === 1) out[0] = 100;
  if (n <= 1) return out;
  const sorted = Float64Array.from(scores).sort();
  for (let i = 0; i < n; i++) {
    // How many score clearly lower (better): the first index at or above s − TIE.
    const limit = scores[i] - TIE;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < limit) lo = mid + 1;
      else hi = mid;
    }
    out[i] = (100 * (n - 1 - lo)) / (n - 1);
  }
  return out;
}

export interface RankedOption {
  index: number;
  evaluation: Evaluation;
  score: number;
  pose: PoseDescription;
  reasons: Reason[];
}

export interface RankResult {
  goal: Goal;
  scores: Float64Array;
  options: RankedOption[];
  /** False when a bed was given and no pose fits it: the options are the best anyway. */
  fits: boolean;
}

export interface RankOptions {
  count?: number;
  /** Options closer than this are the same idea twice. Default 20°. */
  minSeparationDeg?: number;
  /** The goal's weights adjusted for the material (packages/materials). Default: the goal's. */
  weights?: Weights;
  /** Only poses that fit this printer are offered, when any does (bed.ts). */
  bed?: Bed;
}

/** Scores within this are a tie; ties go to the pose closest to the upload pose. */
const TIE = 1e-6;

/**
 * Two poses that measure the same on every metric (a mirror image, a symmetric part turned
 * over) are one option to the user, not two.
 */
export function sameOutcome(p: Metrics, q: Metrics, diagonal: number): boolean {
  const L = Math.max(diagonal, 1);
  const close = (x: number, y: number, abs: number) =>
    Math.abs(x - y) <= 0.02 * Math.max(Math.abs(x), Math.abs(y)) + abs;
  return (
    close(p.supportVolume, q.supportVolume, 1e-4 * L * L * L) &&
    close(p.overhangArea, q.overhangArea, 1e-4 * L * L) &&
    close(p.buildHeight, q.buildHeight, 1e-3 * L) &&
    close(p.contactArea, q.contactArea, 1e-4 * L * L) &&
    close(p.stairStep, q.stairStep, 1e-4 * L * L) &&
    close(p.tippingRisk, q.tippingRisk, 0.02) &&
    close(p.loadAcrossLayers, q.loadAcrossLayers, 0.02) &&
    close(p.cosmeticExposure, q.cosmeticExposure, 1e-4 * L * L) &&
    close(p.footprintSpan, q.footprintSpan, 1e-3 * L)
  );
}

export function rank(result: OrientResult, goal: Goal, opts: RankOptions = {}): RankResult {
  const count = opts.count ?? 3;
  const minSep = opts.minSeparationDeg ?? 20;
  const evals = result.evaluations;
  const scores = scoreAll(result, goal, opts.weights);
  const base = evals[result.baselineIndex];
  const fromBase = evals.map((e) => angleDeg(e.down, base.down));
  const chosen: number[] = [];
  const bed = opts.bed;
  const fitting = bed ? evals.map((e) => fitsBed(e.metrics, bed)) : null;
  // Nothing fits: offer the best anyway and say so (the split takes it from there).
  const fits = !fitting || fitting.some(Boolean);
  const allowed = (i: number) => !fitting || !fits || fitting[i];

  while (chosen.length < count) {
    const diag = result.analysis.diagonal;
    const eligible = (i: number) =>
      allowed(i) &&
      chosen.every(
        (c) =>
          angleDeg(evals[i].down, evals[c].down) >= minSep &&
          !sameOutcome(evals[i].metrics, evals[c].metrics, diag),
      );
    let min = Infinity;
    for (let i = 0; i < evals.length; i++) if (scores[i] < min && eligible(i)) min = scores[i];
    if (min === Infinity) break;
    let pick = -1;
    for (let i = 0; i < evals.length; i++) {
      if (scores[i] > min + TIE || !eligible(i)) continue;
      if (pick < 0 || fromBase[i] < fromBase[pick] - 1e-9) pick = i;
    }
    chosen.push(pick);
  }

  const options = chosen.map((i, k) => {
    const e = evals[i];
    return {
      index: i,
      evaluation: e,
      score: scores[i],
      pose: describePose(e.down, base.down),
      reasons: explain({
        goal,
        analysis: result.analysis,
        settings: result.settings,
        down: e.down,
        metrics: e.metrics,
        baselineDown: base.down,
        baseline: base.metrics,
        isBest: k === 0,
        weights: opts.weights,
      }),
    };
  });
  return { goal, scores, options, fits };
}

export interface Placement {
  /** Row-major rotation from the part frame to the bed frame (z up). */
  rotation: Mat3;
  /** Added after rotating: centres the part on the bed origin and sets it on z = 0. */
  translation: Vec3;
}

/** How to show a pose: rotate `down` onto −Z, then drop the part onto the bed, centred. */
export function placeOnBed(a: Analysis, down: Vec3): Placement {
  const rotation = rotationToBed(down);
  const P = a.positions;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let v = 0; v < a.triangles * 3; v++) {
    const [x, y, z] = mulMat3Vec(rotation, [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
  }
  return { rotation, translation: [-(minX + maxX) / 2, -(minY + maxY) / 2, -minZ] };
}
