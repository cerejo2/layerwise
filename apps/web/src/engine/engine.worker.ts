/**
 * The engine runs here, off the main thread, so the page stays responsive while hundreds of
 * orientations are evaluated. The mesh never leaves the browser.
 */
import { summariseGeometry } from '@layerwise/ai/geometry';
import type { GeometrySummary } from '@layerwise/ai';
import {
  analyse,
  faceRegions,
  fixture,
  loadMeshFile,
  maskFromRegions,
  placeLoad,
  regionsFacing,
  mulMat3Vec,
  orient,
  overhangMask,
  placeOnBed,
  rank,
  ratePoses,
  scoreAll,
  repairMesh,
  supportPillars,
  type Analysis,
  type Bed,
  type CandidateSource,
  type FaceRegions,
  type LoadHint,
  type PlacedLoad,
  type Side,
  type FixtureId,
  type Goal,
  type Load,
  type Mesh,
  type MeshFormat,
  type Metrics,
  type OrientResult,
  type Placement,
  type RankedOption,
  type RepairReport,
  type Vec3,
} from '@layerwise/core';
import { goalWeights, type MaterialId } from '@layerwise/materials';
import * as Comlink from 'comlink';

export interface PartSummary {
  name: string;
  triangles: number;
  size: Vec3;
  volume: number;
  /** mm², for the filament estimate. */
  surfaceArea: number;
  centerOfMass: Vec3;
  diagonal: number;
  invertedWinding: boolean;
  degenerateTriangles: number;
  loads: Load[] | undefined;
  /** Where it came from: one of the fixture parts, or a file in one of these formats. */
  format: MeshFormat | 'fixture';
  /** Separate objects in the file (3MF build items). */
  objects: number;
  /** What repair did on the way in. */
  repair: RepairReport;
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
  /** Set when the search ran on a simplified copy of a big mesh. */
  proxyTriangles?: number;
}

/** Faces the user can click: one id per triangle, and what each face is. */
export interface RegionsView {
  regionOf: Int32Array;
  regions: { normal: Vec3; area: number; centroid: Vec3; flat: boolean }[];
}

export interface SearchOptions {
  /** Replaces the part's own loads (the fixtures carry some); [] means none given. */
  loads?: Load[];
  /** Faces that must look good. */
  cosmeticRegions?: number[];
}

export interface RankSummary {
  goal: Goal;
  scores: Float64Array;
  options: RankedOption[];
  /** False when no pose fits the bed it was ranked for. */
  fits: boolean;
  /** Every pose's standing for strength and for looks, 0–100 (ratePoses). */
  ratings: { strength: Float64Array; looks: Float64Array };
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

let part: {
  analysis: Analysis;
  loads?: Load[];
  report: RepairReport;
  regions?: FaceRegions;
} | null = null;
let result: OrientResult | null = null;

/** Repairs, analyses and keeps the part for the next search. */
function load(
  name: string,
  mesh: Mesh,
  source: { format: MeshFormat | 'fixture'; objects: number; loads?: Load[] },
): PartSummary {
  const { mesh: fixed, report } = repairMesh(mesh);
  const analysis = analyse(fixed);
  part = { analysis, loads: source.loads, report };
  result = null;
  const positions = new Float32Array(analysis.positions);
  // A part that was inside out as a whole reads better as one line than as "N triangles turned".
  const insideOut = analysis.invertedWinding || report.flipped > report.trianglesOut / 2;
  return Comlink.transfer(
    {
      name,
      triangles: analysis.triangles,
      size: analysis.size,
      volume: analysis.volume,
      surfaceArea: analysis.surfaceArea,
      centerOfMass: analysis.centerOfMass,
      diagonal: analysis.diagonal,
      invertedWinding: insideOut,
      degenerateTriangles: analysis.degenerateTriangles,
      loads: source.loads,
      format: source.format,
      objects: source.objects,
      repair: insideOut ? { ...report, flipped: 0 } : report,
      positions,
    },
    [positions.buffer],
  );
}

/** Raw DEFLATE, for 3MF packages, with the browser's own decompressor. */
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function currentPart() {
  if (!part) throw new Error('No part loaded.');
  return part;
}

/** Computed on first use: the debug view never needs them. */
function currentRegions(): FaceRegions {
  const p = currentPart();
  p.regions ??= faceRegions(p.analysis);
  return p.regions;
}

const PROGRESS_EVERY_MS = 50;

const api = {
  loadFixture(id: FixtureId): PartSummary {
    const f = fixture(id);
    return load(id, f.build(), { format: 'fixture', objects: 1, loads: f.loads });
  },

  /** STL, OBJ or 3MF. */
  async loadFile(bytes: ArrayBuffer, name: string): Promise<PartSummary> {
    const { mesh, format, objects } = await loadMeshFile(name, bytes, inflateRaw);
    return load(name, mesh, { format, objects });
  },

  regions(): RegionsView {
    const fr = currentRegions();
    const regionOf = new Int32Array(fr.regionOf);
    return Comlink.transfer(
      {
        regionOf,
        regions: fr.regions.map(({ normal, area, centroid, flat }) => ({
          normal,
          area,
          centroid,
          flat,
        })),
      },
      [regionOf.buffer],
    );
  },

  /** The numbers sent to an AI with the views. */
  geometry(): GeometrySummary {
    const { analysis, report } = currentPart();
    return summariseGeometry(analysis, { shells: report.shells, closed: report.watertight });
  },

  /** Puts the AI's suggested loads on real faces. */
  placeHints(hints: LoadHint[]): (PlacedLoad | null)[] {
    const fr = currentRegions();
    return hints.map((h) => placeLoad(currentPart().analysis, fr, h));
  },

  /** Faces looking towards the given sides ("the front must look good"). */
  facing(sides: Side[]): number[] {
    return regionsFacing(currentPart().analysis, currentRegions(), sides);
  },

  search(
    overhangAngleDeg: number,
    onProgress?: (done: number, total: number) => unknown,
    options: SearchOptions = {},
  ): SearchSummary {
    const { analysis } = currentPart();
    const loads = options.loads ?? currentPart().loads;
    const cosmeticMask =
      options.cosmeticRegions && options.cosmeticRegions.length > 0
        ? maskFromRegions(currentRegions(), options.cosmeticRegions)
        : undefined;
    let last = 0;
    result = orient(analysis, {
      overhangAngleDeg,
      loads,
      cosmeticMask,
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
      proxyTriangles: result.proxy?.triangles,
    };
  },

  /**
   * Ranks the last search for a goal; with a material, by that material's weights; with a bed,
   * offering only poses that fit it when any does.
   */
  rank(goal: Goal, material?: MaterialId, bed?: Bed): RankSummary {
    if (!result) throw new Error('Search first.');
    const weights = (g: Goal) => (material ? goalWeights(g, material) : undefined);
    const r = rank(result, goal, {
      ...(material ? { weights: weights(goal) } : {}),
      ...(bed ? { bed } : {}),
    });
    const ratings = {
      strength: ratePoses(scoreAll(result, 'strength', weights('strength'))),
      looks: ratePoses(scoreAll(result, 'looks', weights('looks'))),
    };
    return Comlink.transfer({ goal, scores: r.scores, options: r.options, fits: r.fits, ratings }, [
      r.scores.buffer,
      ratings.strength.buffer,
      ratings.looks.buffer,
    ]);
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
