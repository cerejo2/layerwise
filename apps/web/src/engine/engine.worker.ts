/**
 * The engine runs here, off the main thread, so the page stays responsive while hundreds of
 * orientations are evaluated. The mesh never leaves the browser.
 */
import { summariseGeometry } from '@layerwise/ai/geometry';
import type { GeometrySummary } from '@layerwise/ai';
import {
  analyse,
  describePose,
  faceRegions,
  fitsBed,
  halvesSupport,
  neckCuts,
  pieceRegions,
  planBedSplit,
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
  type HalfSpace,
  type PoseDescription,
  type SplitPlan,
  type Load,
  type Mesh,
  type MeshFormat,
  type Metrics,
  type OrientResult,
  type Placement,
  type RankedOption,
  type RepairReport,
  type Vec3,
  evaluate,
  transformMesh,
  writeZipStored,
} from '@layerwise/core';
import {
  buildRecipe,
  cutPart,
  loadManifold,
  maskFor,
  type CutResult,
  type Recipe,
} from '@layerwise/cut';
import { goalWeights, type MaterialId, type Setting } from '@layerwise/materials';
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
  /** Where it came from: one of the fixture parts, a file in one of these formats, or a recipe Claude wrote. */
  format: MeshFormat | 'fixture' | 'recipe';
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

export interface SplitRequest {
  /** The part doesn't fit the bed, or it takes a lot of support. */
  reason: 'bed' | 'support';
  goal: Goal;
  material: MaterialId;
  bed: Bed;
  overhangAngleDeg: number;
  /** The answers' forces: where each touches the part (its frame) and which way it pushes. */
  loads: { point: Vec3; direction: Vec3 }[];
  cosmeticRegions: number[];
  /** Support of the whole part in the pose on the bed, mm³: what the pieces are compared with. */
  wholeSupport: number;
}

export interface SplitPiece {
  /** Triangle soup, part frame. */
  positions: Float32Array;
  /** 1 per triangle on a cut face or inside a dowel hole. */
  cutFace: Uint8Array;
  /** mm³ and mm², for the estimate. */
  volume: number;
  surfaceArea: number;
  /** Where the exploded view moves it, mm, part frame. */
  explode: Vec3;
  /** Its best pose for the goal, as the search found it. */
  down: Vec3;
  metrics: Metrics;
  pose: PoseDescription;
  fits: boolean;
}

export interface SplitSummary {
  reason: 'bed' | 'support';
  pieces: SplitPiece[];
  cuts: number;
  /** Every dowel as the exploded view shows it: between its two pieces, along the cut's normal. */
  dowels: { center: Vec3; axis: Vec3; diameter: number; length: number }[];
  /** What to print besides the pieces: one entry per dowel size. */
  prints: DowelPrintSummary[];
  /** Cuts with no room for a dowel: those are glued. */
  glueOnly: number;
  /** The pieces' support together and the whole part's, mm³. */
  support: number;
  wholeSupport: number;
  elapsedMs: number;
}

export interface DowelPrintSummary {
  diameter: number;
  length: number;
  count: number;
  /** One dowel lying on its flat, z up, the flat on z = 0. */
  positions: Float32Array;
  volume: number;
  surfaceArea: number;
  /** Lying on its flat: what its settings are worked out from. */
  metrics: Metrics;
}

/** One thing to put on the bed: the loaded part (no positions) or a piece, turned to `down`. */
export interface ExportObject {
  /** In file names. */
  name: string;
  /** As the slicer lists it: "Piece 1", "Dowel Ø6 × 20 mm". */
  label: string;
  positions?: Float32Array;
  down: Vec3;
  settings: Setting[];
  /** Copies on the same plate, for dowels. */
  copies?: number;
  /** The plain-text sheet for this object (STL export). */
  sheet?: string;
}

export interface ExportRequest {
  format: '3mf' | 'stl';
  /** File names start with this. */
  base: string;
  /** The ZIP's name when there is more than one file. */
  zipName: string;
  bed: Bed;
  objects: ExportObject[];
  /** Names of the sheet files: `${base}-${name}-${sheetName}.txt`. */
  sheetName: string;
}

export interface ExportFile {
  name: string;
  bytes: Uint8Array;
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
  source: { format: MeshFormat | 'fixture' | 'recipe'; objects: number; loads?: Load[] },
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

/** Written as the 3MF's Application. */
const APPLICATION = 'Layerwise';
/** Between copies of a small print on one plate, mm. */
const COPY_GAP = 6;

/** The loaded part, or the piece the main thread sends back. */
const meshOf = (o: { positions?: Float32Array }): Mesh => ({
  positions: o.positions ?? currentPart().analysis.positions,
});

/** Each side of a cut moves this far in the exploded view: a share of the part, at least 8 mm. */
const EXPLODE_SHARE = 0.12;
const EXPLODE_MIN = 8;

const inside = (region: readonly HalfSpace[], p: Vec3): boolean =>
  region.every((h) => {
    const d = p[0] * h.normal[0] + p[1] * h.normal[1] + p[2] * h.normal[2];
    return h.below ? d < h.offset : d > h.offset;
  });

/** The cut pieces of one plan, each searched with the same answers as the whole part. */
interface SearchedPlan {
  plan: SplitPlan;
  cut: CutResult;
  pieces: {
    surfaceArea: number;
    down: Vec3;
    metrics: Metrics;
    pose: PoseDescription;
    fits: boolean;
  }[];
  support: number;
}

function searchPieces(
  plan: SplitPlan,
  cut: CutResult,
  req: SplitRequest,
  mask: Uint8Array | undefined,
  step: () => void,
): SearchedPlan {
  const regions = pieceRegions(plan);
  const weights = goalWeights(req.goal, req.material);
  const pieces = cut.pieces.map((p) => {
    const a = analyse({ positions: p.positions });
    const own = mask ? maskFor(p, mask) : undefined;
    const loads = req.loads
      .filter((l) => inside(regions[p.region], l.point))
      .map((l) => ({ direction: l.direction }));
    const found = orient(a, {
      overhangAngleDeg: req.overhangAngleDeg,
      loads,
      cosmeticMask: own?.some(Boolean) ? own : undefined,
    });
    const r = rank(found, req.goal, { weights, bed: req.bed, count: 1 });
    const best = r.options[0]?.evaluation ?? found.evaluations[found.baselineIndex];
    const baseline = found.evaluations[found.baselineIndex].down;
    step();
    return {
      surfaceArea: a.surfaceArea,
      down: best.down,
      metrics: best.metrics,
      pose: describePose(best.down, baseline),
      fits: fitsBed(best.metrics, req.bed),
    };
  });
  return { plan, cut, pieces, support: pieces.reduce((s, p) => s + p.metrics.supportVolume, 0) };
}

/** The summary the panel and the exploded view need, with the buffers ready to hand over. */
function splitSummary(
  chosen: SearchedPlan,
  req: SplitRequest,
  diagonal: number,
  started: number,
): SplitSummary {
  const { plan, cut } = chosen;
  const regions = pieceRegions(plan);
  const gap = Math.max(EXPLODE_MIN, EXPLODE_SHARE * diagonal);
  // Each piece moves away from every plane that bounds it, so cuts open up like a drawing.
  const explodeOf = regions.map((region): Vec3 => {
    const v = [0, 0, 0];
    for (const h of region) {
      const s = h.below ? -gap : gap;
      for (let k = 0; k < 3; k++) v[k] += s * h.normal[k];
    }
    return [v[0], v[1], v[2]];
  });
  const dowels: SplitSummary['dowels'] = [];
  for (const j of cut.joints) {
    for (const c of j.dowels) {
      const side = (s: number) => {
        const p: Vec3 = [c[0] + s * j.normal[0], c[1] + s * j.normal[1], c[2] + s * j.normal[2]];
        const r = regions.findIndex((region) => inside(region, p));
        return r >= 0 ? explodeOf[r] : ([0, 0, 0] as Vec3);
      };
      const below = side(-0.5);
      const above = side(0.5);
      dowels.push({
        center: [
          c[0] + (below[0] + above[0]) / 2,
          c[1] + (below[1] + above[1]) / 2,
          c[2] + (below[2] + above[2]) / 2,
        ],
        axis: j.normal,
        diameter: j.diameter,
        length: j.length,
      });
    }
  }
  const pieces: SplitPiece[] = cut.pieces.map((p, i) => {
    const cutFace = new Uint8Array(p.source.length);
    for (let t = 0; t < cutFace.length; t++) cutFace[t] = p.source[t] < 0 ? 1 : 0;
    return {
      positions: p.positions,
      cutFace,
      volume: p.volume,
      explode: explodeOf[p.region],
      ...chosen.pieces[i],
    };
  });
  return {
    reason: plan.reason,
    pieces,
    cuts: plan.cuts.length,
    dowels,
    prints: cut.dowels.map(({ diameter, length, count, positions }) => {
      const a = analyse({ positions });
      return {
        diameter,
        length,
        count,
        positions,
        volume: a.volume,
        surfaceArea: a.surfaceArea,
        metrics: evaluate(a, [0, 0, -1], { overhangAngleDeg: req.overhangAngleDeg }),
      };
    }),
    glueOnly: cut.joints.filter((j) => j.dowels.length === 0).length,
    support: chosen.support,
    wholeSupport: req.wholeSupport,
    elapsedMs: Date.now() - started,
  };
}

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

  /** A part Claude made in the chat (WORKFLOW §3.5), built here with Manifold from its recipe. */
  async loadRecipe(recipe: Recipe): Promise<PartSummary> {
    const built = buildRecipe(await loadManifold(), recipe);
    const errors = built.issues.filter((i) => i.level === 'error');
    if (errors.length > 0) throw new Error(errors.map((i) => i.message).join(' '));
    return load(
      recipe.name,
      { positions: built.positions },
      { format: 'recipe', objects: built.bodies },
    );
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
    /** poses: the ones evaluated since the last call, 4 numbers each (down x, y, z, support mm³). */
    onProgress?: (done: number, total: number, poses: number[]) => unknown,
    options: SearchOptions = {},
  ): SearchSummary {
    const { analysis } = currentPart();
    const loads = options.loads ?? currentPart().loads;
    const cosmeticMask =
      options.cosmeticRegions && options.cosmeticRegions.length > 0
        ? maskFromRegions(currentRegions(), options.cosmeticRegions)
        : undefined;
    let last = 0;
    let poses: number[] = [];
    result = orient(analysis, {
      overhangAngleDeg,
      loads,
      cosmeticMask,
      onProgress: onProgress
        ? (done, total, latest) => {
            if (latest) poses.push(...latest.down, latest.metrics.supportVolume);
            const now = Date.now();
            if (now - last >= PROGRESS_EVERY_MS || done === total) {
              last = now;
              void onProgress(done, total, poses);
              poses = [];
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

  /**
   * Cuts the part (WORKFLOW §2.9) and searches every piece with the same answers. For the bed,
   * the plan from core; for support, the narrowings core finds, kept only when the pieces need
   * half the support or less, the one that saves most. Null when there's no such split.
   */
  async split(
    req: SplitRequest,
    onProgress?: (done: number, total: number) => unknown,
  ): Promise<SplitSummary | null> {
    const started = Date.now();
    const { analysis } = currentPart();
    const mask =
      req.cosmeticRegions.length > 0
        ? maskFromRegions(currentRegions(), req.cosmeticRegions)
        : undefined;
    const planOpts = { loadPoints: req.loads.map((l) => l.point), cosmeticMask: mask };
    let plans: SplitPlan[];
    if (req.reason === 'bed') {
      const plan = planBedSplit(analysis, { ...planOpts, bed: req.bed });
      plans = plan && plan.cuts.length > 0 ? [plan] : [];
    } else {
      plans = neckCuts(analysis, planOpts, 3);
    }
    if (plans.length === 0) return null;

    const wasm = await loadManifold();
    const cuts = plans.map((plan) => ({ plan, cut: cutPart(wasm, analysis.positions, plan) }));
    const total = cuts.reduce((s, c) => s + c.cut.pieces.length, 0);
    let done = 0;
    const step = () => void onProgress?.(++done, total);
    void onProgress?.(0, total);
    const searched = cuts.map(({ plan, cut }) => searchPieces(plan, cut, req, mask, step));

    const usable =
      req.reason === 'bed'
        ? searched
        : searched.filter((s) =>
            halvesSupport(
              req.wholeSupport,
              s.pieces.map((p) => p.metrics.supportVolume),
            ),
          );
    if (usable.length === 0) return null;
    const chosen = usable.reduce((b, s) => (s.support < b.support ? s : b));
    const summary = splitSummary(chosen, req, analysis.diagonal, started);
    return Comlink.transfer(summary, [
      ...summary.pieces.flatMap((p) => [p.positions.buffer, p.cutFace.buffer]),
      ...summary.prints.map((d) => d.positions.buffer),
    ]);
  },

  /**
   * Each object turned as it will print and centred on the bed's origin, z from 0: for the
   * report's pictures. The writers load on first use.
   */
  async placed(
    objects: { positions?: Float32Array; down: Vec3 }[],
    bed: Bed,
  ): Promise<Float32Array[]> {
    const { placeForPrint } = await import('@layerwise/export');
    const out = objects.map((o) => placeForPrint(meshOf(o), o.down, bed).mesh.positions);
    return Comlink.transfer(
      out,
      out.map((p) => p.buffer as ArrayBuffer),
    );
  },

  /**
   * The files for the slicer (WORKFLOW §1.1 step 9). One object: one 3MF, or a ZIP with its STL
   * and sheet. Several: a ZIP with a 3MF, or an STL and a sheet, for each.
   */
  async exportFiles(req: ExportRequest): Promise<ExportFile> {
    const ex = await import('@layerwise/export');
    const many = req.objects.length > 1;
    const fileBase = (o: ExportObject) => (many ? `${req.base}-${o.name}` : req.base);
    const files: ExportFile[] = [];
    for (const o of req.objects) {
      const turned = ex.placeForPrint(meshOf(o), o.down, req.bed).mesh;
      if (req.format === '3mf') {
        const copies = Math.max(1, o.copies ?? 1);
        const row = copies > 1 ? ex.layoutRow(Array(copies).fill(turned), COPY_GAP) : [turned];
        const onBed = row.map((m) =>
          transformMesh(m, [1, 0, 0, 0, 1, 0, 0, 0, 1], [req.bed.x / 2, req.bed.y / 2, 0]),
        );
        const plate = copies > 1 ? onBed : [ex.onBed(turned, req.bed)];
        files.push({
          name: `${fileBase(o)}.3mf`,
          bytes: ex.writeSlicer3mf(
            plate.map((mesh, k) => ({
              name: copies > 1 ? `${o.label} (${k + 1})` : o.label,
              mesh,
              settings: o.settings,
            })),
            { application: APPLICATION, title: o.label },
          ),
        });
      } else {
        files.push({
          name: `${fileBase(o)}.stl`,
          bytes: new Uint8Array(ex.printStl(turned, o.label)),
        });
        if (o.sheet)
          files.push({
            name: `${fileBase(o)}-${req.sheetName}.txt`,
            bytes: ex.sheetBytes(o.sheet),
          });
      }
    }
    const out =
      files.length === 1
        ? files[0]
        : {
            name: req.zipName,
            bytes: writeZipStored(files.map((f) => ({ name: f.name, data: f.bytes }))),
          };
    return Comlink.transfer(out, [out.bytes.buffer as ArrayBuffer]);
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
