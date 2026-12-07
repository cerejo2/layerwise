/**
 * Faces as the user means them: "the top of the arm", "the inside of the hook". A region is a
 * patch of neighbouring triangles with no sharp edge inside it, so one click picks a whole flat
 * face, or a sensible piece of a curved one. Regions are what the user clicks on the objective
 * screen and what the AI's loads and visible sides are snapped to (WORKFLOW §1.1 step 4, §3.4).
 */
import { DEG, dot, type Vec3 } from './math';
import type { Analysis } from './mesh';
import { edgeKey, weld } from './repair';
import { SIDE_DIRECTIONS, type Side } from './sides';

/** Neighbours meeting at more than this are on different faces (a crease). */
export const CREASE_DEG = 25;
/** A region stops growing once it turns this far from where it started (curved surfaces). */
export const DRIFT_DEG = 50;

export interface Region {
  id: number;
  /** Area-weighted mean outward normal, unit. */
  normal: Vec3;
  /** mm². */
  area: number;
  /** Area-weighted centroid, mm. */
  centroid: Vec3;
  triangles: number;
  /** Every triangle within 1° of the mean normal. */
  flat: boolean;
}

export interface FaceRegions {
  /** Region id per triangle; −1 for degenerate (zero-area) triangles. */
  regionOf: Int32Array;
  /** Largest first, ids match the index. */
  regions: Region[];
}

/** For each triangle, its neighbour across each edge (−1 for an open or non-manifold edge). */
export function triangleNeighbours(positions: Float32Array): Int32Array {
  const T = Math.floor(positions.length / 9);
  const { index } = weld(positions, T, undefined);
  const key = (t: number, s: number) => edgeKey(index[t * 3 + s], index[t * 3 + ((s + 1) % 3)]);
  const count = new Map<number, number>();
  for (let t = 0; t < T; t++) {
    for (let s = 0; s < 3; s++) count.set(key(t, s), (count.get(key(t, s)) ?? 0) + 1);
  }
  // Only edges shared by exactly two triangles link them; open and non-manifold edges do not.
  const out = new Int32Array(T * 3).fill(-1);
  const first = new Map<number, number>(); // edge → t * 3 + side of the first triangle on it
  for (let t = 0; t < T; t++) {
    for (let s = 0; s < 3; s++) {
      const k = key(t, s);
      if (count.get(k) !== 2) continue;
      const f = first.get(k);
      if (f === undefined) {
        first.set(k, t * 3 + s);
      } else {
        out[t * 3 + s] = Math.floor(f / 3);
        out[f] = t;
      }
    }
  }
  return out;
}

export function faceRegions(
  a: Analysis,
  opts: { creaseDeg?: number; driftDeg?: number; neighbours?: Int32Array } = {},
): FaceRegions {
  const T = a.triangles;
  const N = a.normals;
  const P = a.positions;
  const nb = opts.neighbours ?? triangleNeighbours(P);
  const cosCrease = Math.cos((opts.creaseDeg ?? CREASE_DEG) * DEG);
  const cosDrift = Math.cos((opts.driftDeg ?? DRIFT_DEG) * DEG);
  const cosFlat = Math.cos(1 * DEG);

  // Seeds go largest triangle first, so big faces grow as one piece.
  const order = new Uint32Array(T);
  for (let t = 0; t < T; t++) order[t] = t;
  order.sort((x, y) => a.areas[y] - a.areas[x]);

  const regionOf = new Int32Array(T).fill(-1);
  const raw: Region[] = [];
  const stack: number[] = [];
  for (const seed of order) {
    if (regionOf[seed] !== -1 || a.areas[seed] <= 0) continue;
    const id = raw.length;
    const sx = N[seed * 3];
    const sy = N[seed * 3 + 1];
    const sz = N[seed * 3 + 2];
    let area = 0;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let count = 0;
    let minCos = 1;
    regionOf[seed] = id;
    stack.push(seed);
    while (stack.length > 0) {
      const t = stack.pop() as number;
      const w = a.areas[t];
      const tx = N[t * 3];
      const ty = N[t * 3 + 1];
      const tz = N[t * 3 + 2];
      area += w;
      nx += tx * w;
      ny += ty * w;
      nz += tz * w;
      const o = t * 9;
      cx += ((P[o] + P[o + 3] + P[o + 6]) / 3) * w;
      cy += ((P[o + 1] + P[o + 4] + P[o + 7]) / 3) * w;
      cz += ((P[o + 2] + P[o + 5] + P[o + 8]) / 3) * w;
      count++;
      minCos = Math.min(minCos, tx * sx + ty * sy + tz * sz);
      for (let s = 0; s < 3; s++) {
        const u = nb[t * 3 + s];
        if (u < 0 || regionOf[u] !== -1 || a.areas[u] <= 0) continue;
        const ux = N[u * 3];
        const uy = N[u * 3 + 1];
        const uz = N[u * 3 + 2];
        if (ux * tx + uy * ty + uz * tz < cosCrease) continue;
        if (ux * sx + uy * sy + uz * sz < cosDrift) continue;
        regionOf[u] = id;
        stack.push(u);
      }
    }
    const len = Math.hypot(nx, ny, nz);
    raw.push({
      id,
      normal: len > 0 ? [nx / len, ny / len, nz / len] : [sx, sy, sz],
      area,
      centroid: [cx / area, cy / area, cz / area],
      triangles: count,
      flat: minCos >= cosFlat,
    });
  }

  // Renumber largest first.
  const byArea = raw.map((r) => r.id).sort((x, y) => raw[y].area - raw[x].area);
  const newId = new Int32Array(raw.length);
  byArea.forEach((old, i) => (newId[old] = i));
  for (let t = 0; t < T; t++) if (regionOf[t] >= 0) regionOf[t] = newId[regionOf[t]];
  const regions = byArea.map((old, i) => ({ ...raw[old], id: i }));
  return { regionOf, regions };
}

/** 1 per triangle in any of the given regions: the `cosmeticMask` that `orient` takes. */
export function maskFromRegions(fr: FaceRegions, ids: Iterable<number>): Uint8Array {
  const wanted = new Set(ids);
  const mask = new Uint8Array(fr.regionOf.length);
  for (let t = 0; t < mask.length; t++) if (wanted.has(fr.regionOf[t])) mask[t] = 1;
  return mask;
}

/**
 * The regions that face a side of the part (normal within 45° of it): what "the front must
 * look good" means when the AI says it. Tiny slivers (under 0.5 % of the surface) are left out.
 */
export function regionsFacing(a: Analysis, fr: FaceRegions, sides: readonly Side[]): number[] {
  const cos45 = Math.cos(45 * DEG);
  const minArea = 0.005 * a.surfaceArea;
  const out: number[] = [];
  for (const r of fr.regions) {
    if (r.area < minArea) continue;
    if (sides.some((s) => dot(r.normal, SIDE_DIRECTIONS[s]) >= cos45)) out.push(r.id);
  }
  return out;
}
