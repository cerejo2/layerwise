/**
 * The Phase 1 benchmark (WORKFLOW §6): on 20 fixture parts, does our "least material" pick
 * match or beat a slicer's auto-orient in support volume, on at least 15?
 *
 * Both picks are measured with the same yardstick, the layer-by-layer slicer model in
 * slicer.ts, not with the engine's own metric. The opponent is the Tweaker-style auto-orient
 * in autoorient.ts until the OrcaSlicer runs on the real files are in.
 */
import { slicerAutoOrient } from './autoorient';
import { describePose, type PoseDescription } from './explain';
import { FIXTURES, type Fixture, type FixtureId } from './fixtures';
import type { Vec3 } from './math';
import { analyse } from './mesh';
import { orient, rank } from './orient';
import { repairMesh } from './repair';
import { estimateSupportBySlicing } from './slicer';

export const BENCHMARK_TARGET = 15;

export type Verdict = 'better' | 'match' | 'worse';

export interface BenchmarkPick {
  down: Vec3;
  pose: PoseDescription;
  /** Slicer-model support, mm³. */
  support: number;
}

export interface BenchmarkRow {
  id: FixtureId;
  note: string;
  triangles: number;
  volume: number;
  watertight: boolean;
  upload: BenchmarkPick;
  ours: BenchmarkPick & { engineSupport: number; poses: number };
  reference: BenchmarkPick & { tried: number };
  /** mm³ within which two supports count as the same. */
  tolerance: number;
  verdict: Verdict;
  ms: number;
}

export interface BenchmarkResult {
  rows: BenchmarkRow[];
  betterOrMatch: number;
  better: number;
  total: number;
  target: number;
  passed: boolean;
  overhangAngleDeg: number;
  resolution: number;
}

export interface BenchmarkOptions {
  overhangAngleDeg?: number;
  /** Slicer-model voxels along each part's longest side. */
  resolution?: number;
}

const UPLOAD: Vec3 = [0, 0, -1];

export function benchmarkPart(f: Fixture, opts: BenchmarkOptions = {}): BenchmarkRow {
  const started = Date.now();
  const angle = opts.overhangAngleDeg ?? 45;
  const sliceOpts = { overhangAngleDeg: angle, resolution: opts.resolution ?? 128 };
  const { mesh, report } = repairMesh(f.build());
  const a = analyse(mesh);

  const result = orient(a, { loads: f.loads, overhangAngleDeg: angle });
  const best = rank(result, 'material').options[0];
  const ref = slicerAutoOrient(a, { overhangAngleDeg: angle });

  const pick = (down: Vec3): BenchmarkPick => ({
    down,
    pose: describePose(down, UPLOAD),
    support: estimateSupportBySlicing(a, down, sliceOpts).supportVolume,
  });
  const ours = pick(best.evaluation.down);
  const reference = pick(ref.down);
  const upload = pick(UPLOAD);

  const tolerance = Math.max(1, 0.02 * reference.support, 0.001 * a.volume);
  const diff = ours.support - reference.support;
  const verdict: Verdict = diff < -tolerance ? 'better' : diff > tolerance ? 'worse' : 'match';

  return {
    id: f.id,
    note: f.note,
    triangles: a.triangles,
    volume: a.volume,
    watertight: report.watertight,
    upload,
    ours: {
      ...ours,
      engineSupport: best.evaluation.metrics.supportVolume,
      poses: result.evaluations.length,
    },
    reference: { ...reference, tried: ref.tried },
    tolerance,
    verdict,
    ms: Date.now() - started,
  };
}

export function runBenchmark(
  fixtures: readonly Fixture[] = FIXTURES,
  opts: BenchmarkOptions = {},
): BenchmarkResult {
  const rows = fixtures.map((f) => benchmarkPart(f, opts));
  const better = rows.filter((r) => r.verdict === 'better').length;
  const betterOrMatch = better + rows.filter((r) => r.verdict === 'match').length;
  return {
    rows,
    better,
    betterOrMatch,
    total: rows.length,
    target: BENCHMARK_TARGET,
    passed: betterOrMatch >= Math.ceil((BENCHMARK_TARGET / 20) * rows.length),
    overhangAngleDeg: opts.overhangAngleDeg ?? 45,
    resolution: opts.resolution ?? 128,
  };
}
