/**
 * Phase 4's "done when" (WORKFLOW §6): the three large parts on beds of 180, 220 and 256 mm, cut
 * and measured. "Printable" means it passes these measures, not that a slicer said so:
 *
 * - 2 or 3 pieces;
 * - every piece closed (core's repair finds no open or non-manifold edge);
 * - every piece fits the bed in the pose the search picks for it, as the app shows it;
 * - every piece stands steady in that pose (no taller than STEADY times its base is wide, the
 *   figure from which the settings ask for a brim and a slower print);
 * - every dowel hole is as deep and as wide as planned, with WALL of plastic around and below
 *   it (a cylinder that much bigger fits inside the uncut piece);
 * - the pieces add up to the part minus the holes.
 *
 * The measures don't reuse the cutting code: they rebuild what they need from the plan.
 */
import {
  BED_MARGIN,
  LARGE_PARTS,
  analyse,
  mulMat3Vec,
  orient,
  pieceRegions,
  placeOnBed,
  planBedSplit,
  rank,
  repairMesh,
  type Bed,
  type HalfSpace,
  type LargePartId,
  type SplitPlan,
  type Vec3,
} from '@layerwise/core';
import type { Manifold } from 'manifold-3d';
import { CLEARANCE, WALL, cutPart, type DowelPrint, type ManifoldWasm } from './cut';

export const CHECK_BEDS: { name: string; bed: Bed }[] = [
  { name: '180 × 180 × 180', bed: { x: 180, y: 180, z: 180 } },
  { name: '220 × 220 × 250', bed: { x: 220, y: 220, z: 250 } },
  { name: '256 × 256 × 256', bed: { x: 256, y: 256, z: 256 } },
];

/** The wall around a hole may be this much under WALL, mm: the hole is a polygon. */
const WALL_TOLERANCE = 0.05;
/** The holes' volume against round holes of the planned size. */
const HOLE_TOLERANCE = 0.03;
/** The pieces plus the holes against the part. */
const VOLUME_TOLERANCE = 1e-3;
/** Tipping risk (metrics.ts) from which settings.ts calls a pose tall. */
const STEADY = 3;

export interface SplitCheckRow {
  part: LargePartId;
  bed: string;
  pieces: number;
  closed: boolean;
  fits: boolean;
  steady: boolean;
  dowels: number;
  /** One per size: diameter × length, mm. */
  dowelSizes: { diameter: number; length: number; count: number }[];
  glueOnly: number;
  /** Every hole as planned, with its wall intact. */
  holes: boolean;
  /** (pieces + holes − part) / part. */
  volumeError: number;
  holeVolume: number;
  ms: number;
  passed: boolean;
  /** Each piece in the pose the search picked, on the bed (z = 0): for STL. */
  placed: Float32Array[];
  dowelPrints: DowelPrint[];
}

const inside = (region: readonly HalfSpace[], p: Vec3): boolean =>
  region.every((h) => {
    const d = p[0] * h.normal[0] + p[1] * h.normal[1] + p[2] * h.normal[2];
    return h.below ? d < h.offset : d > h.offset;
  });

const along = (c: Vec3, n: Vec3, t: number): Vec3 => [
  c[0] + t * n[0],
  c[1] + t * n[1],
  c[2] + t * n[2],
];

/** The plan's pieces before any hole, straight from Manifold's split. */
function uncutPieces(wasm: ManifoldWasm, positions: Float32Array, plan: SplitPlan): Manifold[] {
  const T = Math.floor(positions.length / 9);
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(positions.subarray(0, T * 9)),
    triVerts: Uint32Array.from({ length: T * 3 }, (_, i) => i),
  });
  mesh.merge();
  const pieces = [new wasm.Manifold(mesh)];
  for (const c of plan.cuts) {
    const parent = pieces[c.piece];
    const [above, below] = parent.splitByPlane([c.normal[0], c.normal[1], c.normal[2]], c.offset);
    parent.delete();
    pieces[c.piece] = below;
    pieces.push(above);
  }
  return pieces;
}

/** A cylinder from `from` along `dir` (unit), `length` long. */
function cylinderAt(
  wasm: ManifoldWasm,
  from: Vec3,
  dir: Vec3,
  radius: number,
  length: number,
): Manifold {
  const c = wasm.Manifold.cylinder(length, radius, radius, 64, false);
  // A frame whose z is `dir`.
  const helper: Vec3 = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const x = normalize(cross(helper, dir));
  const y = cross(dir, x);
  const moved = c.transform([
    x[0],
    x[1],
    x[2],
    0,
    y[0],
    y[1],
    y[2],
    0,
    dir[0],
    dir[1],
    dir[2],
    0,
    from[0],
    from[1],
    from[2],
    1,
  ]);
  c.delete();
  return moved;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Turns a piece on the bed (about z, through its middle) until it fits the bed square to the
 * axes, margin included, so the STL loads ready to slice. Some pieces only fit at a slant.
 */
function turnToFit(positions: Float32Array, bed: Bed): Float32Array {
  const room = [bed.x - 2 * BED_MARGIN, bed.y - 2 * BED_MARGIN];
  let best = { angle: 0, over: Infinity };
  for (let step = 0; step < 360 && best.over > 0; step++) {
    const angle = (step * Math.PI) / 360;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const x = c * positions[i] - s * positions[i + 1];
      const y = s * positions[i] + c * positions[i + 1];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const over = Math.max(0, x1 - x0 - room[0]) + Math.max(0, y1 - y0 - room[1]);
    if (over < best.over) best = { angle, over };
  }
  if (best.angle === 0) return positions;
  const c = Math.cos(best.angle);
  const s = Math.sin(best.angle);
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    out[i] = c * positions[i] - s * positions[i + 1];
    out[i + 1] = s * positions[i] + c * positions[i + 1];
    out[i + 2] = positions[i + 2];
  }
  return out;
}

function checkOne(wasm: ManifoldWasm, id: LargePartId, bedName: string, bed: Bed): SplitCheckRow {
  const started = Date.now();
  const part = LARGE_PARTS.find((p) => p.id === id);
  if (!part) throw new Error(`Unknown large part: ${id}`);
  const a = analyse(repairMesh(part.build()).mesh);
  const plan = planBedSplit(a, { bed });
  const empty = {
    part: id,
    bed: bedName,
    pieces: plan ? 1 : 0,
    closed: false,
    fits: false,
    steady: false,
    dowels: 0,
    dowelSizes: [],
    glueOnly: 0,
    holes: false,
    volumeError: 1,
    holeVolume: 0,
    ms: Date.now() - started,
    passed: false,
    placed: [],
    dowelPrints: [],
  };
  if (!plan || plan.cuts.length === 0) return empty;

  const cut = cutPart(wasm, a.positions, plan);
  const regions = pieceRegions(plan);

  let closed = true;
  let fits = true;
  let steady = true;
  const placed: Float32Array[] = [];
  for (const p of cut.pieces) {
    const { mesh, report } = repairMesh({ positions: p.positions });
    closed &&= report.watertight;
    const pa = analyse(mesh);
    const r = rank(orient(pa), 'balanced', { bed, count: 1 });
    fits &&= r.fits;
    const best = r.options[0].evaluation;
    steady &&= best.metrics.tippingRisk < STEADY;
    const { rotation, translation } = placeOnBed(pa, best.down);
    const out = new Float32Array(pa.positions.length);
    for (let i = 0; i < out.length; i += 3) {
      const q = mulMat3Vec(rotation, [pa.positions[i], pa.positions[i + 1], pa.positions[i + 2]]);
      out[i] = q[0] + translation[0];
      out[i + 1] = q[1] + translation[1];
      out[i + 2] = q[2] + translation[2];
    }
    placed.push(turnToFit(out, bed));
  }

  // Holes: each as planned, and a cylinder WALL bigger all round and below fits in the uncut piece.
  const uncut = uncutPieces(wasm, a.positions, plan);
  let holes = true;
  let planned = 0;
  for (const j of cut.joints) {
    const r = j.diameter / 2 + CLEARANCE;
    for (const c of j.dowels) {
      for (const side of [-1, 1]) {
        const dir: Vec3 = [side * j.normal[0], side * j.normal[1], side * j.normal[2]];
        const region = regions.findIndex((reg) => inside(reg, along(c, dir, j.depth / 2)));
        if (region < 0) {
          holes = false;
          continue;
        }
        planned += Math.PI * r * r * j.depth;
        const wall = cylinderAt(
          wasm,
          c,
          dir,
          r + WALL - WALL_TOLERANCE,
          j.depth + WALL - WALL_TOLERANCE,
        );
        const outside = wall.subtract(uncut[region]);
        if (outside.volume() > 0.01) holes = false;
        wall.delete();
        outside.delete();
      }
    }
  }
  for (const m of uncut) m.delete();
  if (planned > 0 && Math.abs(cut.holeVolume - planned) > HOLE_TOLERANCE * planned) holes = false;
  if (planned === 0 && cut.holeVolume > 0) holes = false;

  const total = cut.pieces.reduce((s, p) => s + p.volume, 0);
  const volumeError = (total + cut.holeVolume - a.volume) / a.volume;
  const pieces = cut.pieces.length;
  const passed =
    pieces >= 2 &&
    pieces <= 3 &&
    closed &&
    fits &&
    steady &&
    holes &&
    Math.abs(volumeError) < VOLUME_TOLERANCE;
  return {
    part: id,
    bed: bedName,
    pieces,
    closed,
    fits,
    steady,
    dowels: cut.joints.reduce((s, j) => s + j.dowels.length, 0),
    dowelSizes: cut.dowels.map(({ diameter, length, count }) => ({ diameter, length, count })),
    glueOnly: cut.joints.filter((j) => j.dowels.length === 0).length,
    holes,
    volumeError,
    holeVolume: cut.holeVolume,
    ms: Date.now() - started,
    passed,
    placed,
    dowelPrints: cut.dowels,
  };
}

/** Every large part on every bed. */
export function runSplitCheck(wasm: ManifoldWasm): SplitCheckRow[] {
  const rows: SplitCheckRow[] = [];
  for (const p of LARGE_PARTS)
    for (const b of CHECK_BEDS) rows.push(checkOne(wasm, p.id, b.name, b.bed));
  return rows;
}
