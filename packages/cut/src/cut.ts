/**
 * Cutting a part along the planes core picked (WORKFLOW §2.9), with Manifold: closed pieces,
 * dowel holes across each cut where the walls allow, and the dowels to print on the side. The
 * WASM only loads when a part is actually cut.
 *
 * Every face of a piece knows the part's triangle it came from (Manifold keeps the faceID we
 * give it), so the faces marked as visible and the forces follow the pieces.
 */
import {
  perpendicularBasis,
  pieceRegions,
  type Cut,
  type HalfSpace,
  type SplitPlan,
  type Vec3,
} from '@layerwise/core';
import type { Manifold, ManifoldToplevel, Mat4, SimplePolygon } from 'manifold-3d';

/** Radial play between a dowel and its hole, mm. */
export const CLEARANCE = 0.15;
/** Plastic left around a hole and below its bottom, mm. */
export const WALL = 2;
/** Dowel diameters tried, biggest first, mm. */
const DOWEL_SIZES = [8, 6, 5, 4, 3];
/** How deep each hole goes, in dowel diameters: deeper first. */
const DEPTHS = [2, 1.5, 1];
/** A dowel is this much shorter at each end than the two holes, so it never bottoms out. */
const END_GAP = 0.5;
/** A flat along the dowel, so it lies on the bed instead of rolling, mm. */
const FLAT = 0.4;
const SEGMENTS = 32;
/** Pieces smaller than this are crumbs from the arithmetic, mm³. */
const CRUMB = 1;

export type ManifoldWasm = ManifoldToplevel;

let loading: Promise<ManifoldWasm> | null = null;
let wasmBinary: Uint8Array | undefined;

/**
 * Where Manifold's WASM can't be fetched from next to its JS (an Edge Function reads it from
 * its own folder), hand the bytes over before the first cut.
 */
export function useManifoldBinary(bytes: Uint8Array): void {
  wasmBinary = bytes;
}

/** Manifold, loaded once and only when a part is cut. */
export function loadManifold(): Promise<ManifoldWasm> {
  loading ??= import('manifold-3d')
    .then(async (m) => {
      // Emscripten reads `wasmBinary`; the published types only list `locateFile`.
      const init = wasmBinary
        ? ({ wasmBinary } as unknown as Parameters<typeof m.default>[0])
        : undefined;
      const wasm = await m.default(init);
      wasm.setup();
      return wasm;
    })
    .catch((e: unknown) => {
      loading = null;
      throw e;
    });
  return loading;
}

export interface CutPiece {
  /** Triangle soup, part frame. */
  positions: Float32Array;
  /** Per triangle: the part's triangle it came from, or −1 for a cut face or a dowel hole. */
  source: Int32Array;
  /** mm³. */
  volume: number;
  /** Which of core's pieceRegions it lies in (a region can hold more than one body). */
  region: number;
}

export interface Joint {
  /** Index in plan.cuts. */
  cut: number;
  normal: Vec3;
  offset: number;
  /** Dowel diameter, mm; 0 when there's no room and the joint is glue only. */
  diameter: number;
  /** Depth of each hole on each side, mm. */
  depth: number;
  /** Each dowel's length, mm: a little short of the two holes. 0 when glue only. */
  length: number;
  /** Dowel centres on the cut plane, part frame. */
  dowels: Vec3[];
}

export interface DowelPrint {
  diameter: number;
  length: number;
  count: number;
  /** One dowel lying on its flat, triangle soup. */
  positions: Float32Array;
}

export interface CutResult {
  pieces: CutPiece[];
  joints: Joint[];
  dowels: DowelPrint[];
  /** Plastic the holes took out, mm³: the pieces add up to the part minus this. */
  holeVolume: number;
}

/** The marked faces of the part, per triangle of a piece. Cut faces are never marked. */
export function maskFor(piece: CutPiece, mask: Uint8Array): Uint8Array {
  const out = new Uint8Array(piece.source.length);
  for (let t = 0; t < out.length; t++) {
    const s = piece.source[t];
    if (s >= 0 && mask[s]) out[t] = 1;
  }
  return out;
}

const inside = (region: readonly HalfSpace[], p: Vec3): boolean =>
  region.every((h) => {
    const d = p[0] * h.normal[0] + p[1] * h.normal[1] + p[2] * h.normal[2];
    return h.below ? d < h.offset : d > h.offset;
  });

/** A frame whose z axis is `dir`, as a column-major Mat4 placed at `at`. */
function frame(dir: Vec3, at: Vec3): Mat4 {
  const [a, b] = perpendicularBasis(dir);
  return [
    a[0],
    a[1],
    a[2],
    0,
    b[0],
    b[1],
    b[2],
    0,
    dir[0],
    dir[1],
    dir[2],
    0,
    at[0],
    at[1],
    at[2],
    1,
  ];
}

/** The cross-section of `m` on the plane n·p = offset, in the plane's (e1, e2) coordinates. */
function section(m: Manifold, n: Vec3, offset: number): SimplePolygon[] {
  const [e1, e2] = perpendicularBasis(n);
  // Rows e1, e2, n: the plane becomes z = 0.
  const toPlane: Mat4 = [
    e1[0],
    e2[0],
    n[0],
    0,
    e1[1],
    e2[1],
    n[1],
    0,
    e1[2],
    e2[2],
    n[2],
    0,
    0,
    0,
    -offset,
    1,
  ];
  const moved = m.transform(toPlane);
  const cs = moved.slice(0);
  const polys = cs.toPolygons();
  cs.delete();
  moved.delete();
  return polys;
}

interface Spot {
  u: number;
  v: number;
  /** Distance to the edge of the section, mm. */
  room: number;
}

/** Places on a section with at least `need` mm to its edge, on a grid. */
function roomyspots(polys: SimplePolygon[], need: number): Spot[] {
  let u0 = Infinity;
  let v0 = Infinity;
  let u1 = -Infinity;
  let v1 = -Infinity;
  const edges: number[] = [];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      edges.push(p[0], p[1], q[0], q[1]);
      u0 = Math.min(u0, p[0]);
      v0 = Math.min(v0, p[1]);
      u1 = Math.max(u1, p[0]);
      v1 = Math.max(v1, p[1]);
    }
  }
  if (edges.length === 0 || Math.min(u1 - u0, v1 - v0) < 2 * need) return [];
  const step = Math.min(2, Math.max(0.4, Math.max(u1 - u0, v1 - v0) / 100));
  const out: Spot[] = [];
  for (let u = u0 + need; u <= u1 - need + 1e-9; u += step) {
    for (let v = v0 + need; v <= v1 - need + 1e-9; v += step) {
      let crossings = 0;
      let room = Infinity;
      for (let e = 0; e < edges.length; e += 4) {
        const [ax, ay, bx, by] = [edges[e], edges[e + 1], edges[e + 2], edges[e + 3]];
        if (ay > v !== by > v && u < ax + ((v - ay) * (bx - ax)) / (by - ay)) crossings++;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const s = len2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / len2)) : 0;
        room = Math.min(room, Math.hypot(u - ax - s * dx, v - ay - s * dy));
      }
      if (crossings % 2 === 1 && room >= need) out.push({ u, v, room });
    }
  }
  return out;
}

/** Two spots far apart (they stop the pieces turning), at least `gap` between centres. */
function pairOf(spots: Spot[], gap: number): Spot[] | null {
  if (spots.length < 2) return null;
  let cu = 0;
  let cv = 0;
  for (const s of spots) {
    cu += s.u;
    cv += s.v;
  }
  cu /= spots.length;
  cv /= spots.length;
  const far = (from: { u: number; v: number }) =>
    spots.reduce((b, s) =>
      Math.hypot(s.u - from.u, s.v - from.v) > Math.hypot(b.u - from.u, b.v - from.v) ? s : b,
    );
  const a = far({ u: cu, v: cv });
  const b = far(a);
  return Math.hypot(a.u - b.u, a.v - b.v) >= gap ? [a, b] : null;
}

/** The single roomiest spot. */
const singleOf = (spots: Spot[]): Spot[] | null =>
  spots.length ? [spots.reduce((b, s) => (s.room > b.room ? s : b))] : null;

/** A Z-axis cylinder moved onto `dir` at `at`; centred on it or starting there. */
function cylinder(
  wasm: ManifoldWasm,
  dir: Vec3,
  at: Vec3,
  length: number,
  radius: number,
  centred: boolean,
): Manifold {
  const c = wasm.Manifold.cylinder(length, radius, radius, SEGMENTS, centred);
  const placed = c.transform(frame(dir, at));
  c.delete();
  return placed;
}

/** Is all of `test` inside `piece`? */
function within(test: Manifold, piece: Manifold): boolean {
  const outside = test.subtract(piece);
  const v = outside.volume();
  outside.delete();
  return v <= 1e-3 * test.volume();
}

interface Placement {
  joint: Joint;
  /** Holes to drill: piece index and the cylinder. */
  holes: { piece: number; hole: Manifold }[];
}

function placeDowels(
  wasm: ManifoldWasm,
  cut: Cut,
  index: number,
  polys: SimplePolygon[],
  pieces: Manifold[],
  regions: HalfSpace[][],
): Placement {
  const n = cut.normal;
  const back: Vec3 = [-n[0], -n[1], -n[2]];
  const [e1, e2] = perpendicularBasis(n);
  const at = (s: Spot): Vec3 => [
    s.u * e1[0] + s.v * e2[0] + cut.offset * n[0],
    s.u * e1[1] + s.v * e2[1] + cut.offset * n[1],
    s.u * e1[2] + s.v * e2[2] + cut.offset * n[2],
  ];
  const regionAt = (p: Vec3, sign: number): number =>
    regions.findIndex((r) =>
      inside(r, [p[0] + sign * 0.01 * n[0], p[1] + sign * 0.01 * n[1], p[2] + sign * 0.01 * n[2]]),
    );
  // The hole is a polygon: its flats sit at the clearance, so the dowel's corners clear it.
  const holeRadius = (d: number) => (d / 2 + CLEARANCE) / Math.cos(Math.PI / SEGMENTS);

  for (const layout of [pairOf, singleOf]) {
    for (const d of DOWEL_SIZES) {
      const r = holeRadius(d);
      const spots = roomyspots(polys, r + WALL);
      const chosen = layout === pairOf ? pairOf(spots, 2 * r + WALL) : singleOf(spots);
      if (!chosen) continue;
      const centres = chosen.map(at);
      const sides = centres.map((c) => [regionAt(c, -1), regionAt(c, 1)] as const);
      if (sides.some(([below, above]) => below < 0 || above < 0)) continue;
      for (const k of DEPTHS) {
        const depth = k * d;
        const fits = centres.every((c, i) => {
          const [below, above] = sides[i];
          const up = cylinder(wasm, n, c, depth + WALL, r + WALL, false);
          const down = cylinder(wasm, back, c, depth + WALL, r + WALL, false);
          const ok = within(up, pieces[above]) && within(down, pieces[below]);
          up.delete();
          down.delete();
          return ok;
        });
        if (!fits) continue;
        const holes: Placement['holes'] = [];
        centres.forEach((c, i) => {
          for (const piece of sides[i])
            holes.push({ piece, hole: cylinder(wasm, n, c, 2 * depth, r, true) });
        });
        return {
          joint: {
            cut: index,
            normal: n,
            offset: cut.offset,
            diameter: d,
            depth,
            length: 2 * depth - 2 * END_GAP,
            dowels: centres,
          },
          holes,
        };
      }
    }
  }
  return {
    joint: {
      cut: index,
      normal: n,
      offset: cut.offset,
      diameter: 0,
      depth: 0,
      length: 0,
      dowels: [],
    },
    holes: [],
  };
}

/** Triangle soup of a manifold, and where each triangle came from in the part. */
function soup(m: Manifold, partID: number): { positions: Float32Array; source: Int32Array } {
  const mesh = m.getMesh();
  const V = mesh.vertProperties;
  const np = mesh.numProp;
  const tv = mesh.triVerts;
  const T = tv.length / 3;
  const positions = new Float32Array(T * 9);
  for (let t = 0; t < T; t++)
    for (let j = 0; j < 3; j++) {
      const v = tv[t * 3 + j];
      positions[t * 9 + j * 3] = V[v * np];
      positions[t * 9 + j * 3 + 1] = V[v * np + 1];
      positions[t * 9 + j * 3 + 2] = V[v * np + 2];
    }
  const source = new Int32Array(T).fill(-1);
  const runs = mesh.runOriginalID;
  for (let r = 0; r < runs.length; r++) {
    if (runs[r] !== partID) continue;
    for (let t = mesh.runIndex[r] / 3; t < mesh.runIndex[r + 1] / 3; t++)
      source[t] = mesh.faceID[t];
  }
  return { positions, source };
}

function dowelMesh(wasm: ManifoldWasm, d: number, length: number): Float32Array {
  // Lying along x, a thin flat underneath, sitting on z = 0.
  const c = wasm.Manifold.cylinder(length, d / 2, d / 2, SEGMENTS, true);
  const lying = c.rotate([0, 90, 0]);
  const flat = lying.trimByPlane([0, 0, 1], -d / 2 + FLAT);
  const placed = flat.translate([0, 0, d / 2 - FLAT]);
  const out = soup(placed, -1).positions;
  for (const m of [c, lying, flat, placed]) m.delete();
  return out;
}

/**
 * Cuts the part (a closed triangle soup, the part's own frame) as the plan says. Throws when
 * Manifold won't take the mesh as a closed solid.
 */
export function cutPart(wasm: ManifoldWasm, positions: Float32Array, plan: SplitPlan): CutResult {
  const { Manifold, Mesh } = wasm;
  const T = Math.floor(positions.length / 9);
  // Our own ID on the part's triangles, so every face of a piece can say it came from the part.
  const partID = Manifold.reserveIDs(1);
  const mesh = new Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(positions.subarray(0, T * 9)),
    triVerts: Uint32Array.from({ length: T * 3 }, (_, i) => i),
    faceID: Uint32Array.from({ length: T }, (_, i) => i),
    runIndex: Uint32Array.of(0, T * 3),
    runOriginalID: Uint32Array.of(partID),
  });
  mesh.merge();
  const part = new Manifold(mesh);
  const owned: Manifold[] = [part];
  try {
    const status = part.status();
    if (status !== 'NoError') throw new Error(`Manifold can't use this mesh: ${status}`);

    const pieces: Manifold[] = [part];
    const sections: SimplePolygon[][] = [];
    for (const c of plan.cuts) {
      const parent = pieces[c.piece];
      sections.push(section(parent, c.normal, c.offset));
      const [above, below] = parent.splitByPlane([c.normal[0], c.normal[1], c.normal[2]], c.offset);
      owned.push(above, below);
      pieces[c.piece] = below;
      pieces.push(above);
    }

    const regions = pieceRegions(plan);
    const joints: Joint[] = [];
    const holes: Manifold[][] = pieces.map(() => []);
    plan.cuts.forEach((c, j) => {
      const placed = placeDowels(wasm, c, j, sections[j], pieces, regions);
      joints.push(placed.joint);
      for (const h of placed.holes) {
        owned.push(h.hole);
        holes[h.piece].push(h.hole);
      }
    });

    let holeVolume = 0;
    const out: CutPiece[] = [];
    pieces.forEach((piece, region) => {
      let drilled = piece;
      if (holes[region].length > 0) {
        const all = Manifold.union(holes[region]);
        drilled = piece.subtract(all);
        owned.push(all, drilled);
        holeVolume += piece.volume() - drilled.volume();
      }
      const bodies = drilled.decompose();
      owned.push(...bodies);
      for (const body of bodies) {
        const volume = body.volume();
        if (volume < CRUMB) continue;
        out.push({ ...soup(body, partID), volume, region });
      }
    });

    // One entry per size of dowel, counted over every joint.
    const sizes = new Map<string, DowelPrint>();
    for (const j of joints) {
      if (j.dowels.length === 0) continue;
      const length = j.length;
      const key = `${j.diameter}x${length}`;
      const known = sizes.get(key);
      if (known) known.count += j.dowels.length;
      else
        sizes.set(key, {
          diameter: j.diameter,
          length,
          count: j.dowels.length,
          positions: dowelMesh(wasm, j.diameter, length),
        });
    }

    return { pieces: out, joints, dowels: [...sizes.values()], holeVolume };
  } finally {
    for (const m of owned) m.delete();
  }
}
