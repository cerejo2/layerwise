/**
 * The engine runs here, off the main thread, so the page stays responsive while hundreds of
 * orientations are evaluated. The mesh never leaves the browser.
 */
import {
  analyse,
  mulMat3Vec,
  orient,
  overhangMask,
  parseStl,
  placeOnBed,
  rank,
  SAMPLE_PARTS,
  supportPillars,
  type Analysis,
  type CandidateSource,
  type Goal,
  type Load,
  type Metrics,
  type OrientResult,
  type Placement,
  type RankedOption,
  type SamplePartId,
  type Vec3,
} from '@layerwise/core';
import * as Comlink from 'comlink';

export interface PartSummary {
  name: string;
  triangles: number;
  size: Vec3;
  volume: number;
  centerOfMass: Vec3;
  diagonal: number;
  invertedWinding: boolean;
  degenerateTriangles: number;
  loads: Load[] | undefined;
  /** Winding-fixed triangle soup, for the 3D view. */
  positions: Float32Array;
}

export interface EvaluationSummary {
  down: Vec3;
  sources: CandidateSource[];
  metrics: Metrics;
}

export interface SearchSummary {
  evaluations: EvaluationSummary[];
  baselineIndex: number;
  elapsedMs: number;
}

export interface RankSummary {
  goal: Goal;
  scores: Float64Array;
  options: RankedOption[];
}

export interface PoseView {
  placement: Placement;
  /** 1 per triangle that needs support in this pose. */
  overhang: Uint8Array;
  /** Support pillars on the bed (z up): x, y, bottom, top per pillar. */
  supports: Float32Array;
  /** Side of each pillar, mm. */
  supportCell: number;
}

let part: { analysis: Analysis; loads?: Load[] } | null = null;
let result: OrientResult | null = null;

function load(name: string, analysis: Analysis, loads?: Load[]): PartSummary {
  part = { analysis, loads };
  result = null;
  const positions = new Float32Array(analysis.positions);
  return Comlink.transfer(
    {
      name,
      triangles: analysis.triangles,
      size: analysis.size,
      volume: analysis.volume,
      centerOfMass: analysis.centerOfMass,
      diagonal: analysis.diagonal,
      invertedWinding: analysis.invertedWinding,
      degenerateTriangles: analysis.degenerateTriangles,
      loads,
      positions,
    },
    [positions.buffer],
  );
}

function currentPart() {
  if (!part) throw new Error('No part loaded.');
  return part;
}

const PROGRESS_EVERY_MS = 50;

const api = {
  loadSample(id: SamplePartId): PartSummary {
    const sample = SAMPLE_PARTS.find((p) => p.id === id);
    if (!sample) throw new Error(`Unknown sample part: ${id}`);
    return load(id, analyse(sample.build()), sample.loads);
  },

  loadStl(bytes: ArrayBuffer, name: string): PartSummary {
    return load(name, analyse(parseStl(bytes)));
  },

  search(
    overhangAngleDeg: number,
    onProgress?: (done: number, total: number) => unknown,
  ): SearchSummary {
    const { analysis, loads } = currentPart();
    let last = 0;
    result = orient(analysis, {
      overhangAngleDeg,
      loads,
      onProgress: onProgress
        ? (done, total) => {
            const now = Date.now();
            if (now - last >= PROGRESS_EVERY_MS || done === total) {
              last = now;
              void onProgress(done, total);
            }
          }
        : undefined,
    });
    return {
      evaluations: result.evaluations.map(({ down, sources, metrics }) => ({
        down,
        sources,
        metrics,
      })),
      baselineIndex: result.baselineIndex,
      elapsedMs: result.elapsedMs,
    };
  },

  rank(goal: Goal): RankSummary {
    if (!result) throw new Error('Search first.');
    const r = rank(result, goal);
    return Comlink.transfer({ goal, scores: r.scores, options: r.options }, [r.scores.buffer]);
  },

  pose(down: Vec3, overhangAngleDeg: number): PoseView {
    const { analysis } = currentPart();
    const settings = { overhangAngleDeg };
    const overhang = overhangMask(analysis, down, settings);
    const placement = placeOnBed(analysis, down);
    const pillars = supportPillars(analysis, down, settings);
    const n = pillars.data.length / 4;
    const supports = new Float32Array(n * 4);
    const [tx, ty, tz] = placement.translation;
    for (let k = 0; k < n; k++) {
      const d = pillars.data;
      const [x, y, z] = mulMat3Vec(placement.rotation, [d[k * 4], d[k * 4 + 1], d[k * 4 + 2]]);
      supports[k * 4] = x + tx;
      supports[k * 4 + 1] = y + ty;
      supports[k * 4 + 2] = z + tz;
      supports[k * 4 + 3] = z + tz + d[k * 4 + 3];
    }
    return Comlink.transfer({ placement, overhang, supports, supportCell: pillars.cell }, [
      overhang.buffer,
      supports.buffer,
    ]);
  },
};

export type EngineApi = typeof api;

Comlink.expose(api);
