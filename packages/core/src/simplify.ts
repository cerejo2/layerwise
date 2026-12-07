/**
 * Vertex clustering: snap vertices to a grid, merge each cell into its average, drop the
 * triangles that collapse. Crude next to edge collapse, but fast and predictable, and enough
 * for what it's used for: a lighter copy of a huge mesh to search orientations on (the shape
 * of a 2 mm cell doesn't change which side should face the bed).
 */
import type { Mesh } from './mesh';

export interface SimplifyResult {
  mesh: Mesh;
  /** Grid cell edge used, mm. */
  cell: number;
}

export function simplifyByClustering(mesh: Mesh, targetTriangles: number): SimplifyResult {
  const P = mesh.positions;
  const T = Math.floor(P.length / 9);
  if (T <= targetTriangles) return { mesh, cell: 0 };

  let area = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  for (let t = 0; t < T; t++) {
    const o = t * 9;
    const ux = P[o + 3] - P[o];
    const uy = P[o + 4] - P[o + 1];
    const uz = P[o + 5] - P[o + 2];
    const vx = P[o + 6] - P[o];
    const vy = P[o + 7] - P[o + 1];
    const vz = P[o + 8] - P[o + 2];
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let k = 0; k < 9; k += 3) {
      minX = Math.min(minX, P[o + k]);
      minY = Math.min(minY, P[o + k + 1]);
      minZ = Math.min(minZ, P[o + k + 2]);
    }
  }

  // A cell about the size of an average target triangle's edge, grown until under target.
  let cell = Math.sqrt((2 * area) / targetTriangles);
  for (let attempt = 0; attempt < 12; attempt++) {
    const out = cluster(P, T, cell, minX, minY, minZ);
    if (out.length / 9 <= targetTriangles) return { mesh: { positions: out }, cell };
    cell *= 1.3;
  }
  return { mesh: { positions: cluster(P, T, cell, minX, minY, minZ) }, cell };
}

function cluster(
  P: Float32Array,
  T: number,
  cell: number,
  minX: number,
  minY: number,
  minZ: number,
): Float32Array {
  const ids = new Map<string, number>();
  const sums: number[] = [];
  const vid = new Int32Array(T * 3);
  for (let v = 0; v < T * 3; v++) {
    const x = P[v * 3];
    const y = P[v * 3 + 1];
    const z = P[v * 3 + 2];
    const key = `${Math.floor((x - minX) / cell)},${Math.floor((y - minY) / cell)},${Math.floor((z - minZ) / cell)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
      sums.push(0, 0, 0, 0);
    }
    sums[id * 4] += x;
    sums[id * 4 + 1] += y;
    sums[id * 4 + 2] += z;
    sums[id * 4 + 3] += 1;
    vid[v] = id;
  }

  const seen = new Set<string>();
  const out: number[] = [];
  for (let t = 0; t < T; t++) {
    const a = vid[t * 3];
    const b = vid[t * 3 + 1];
    const c = vid[t * 3 + 2];
    if (a === b || b === c || a === c) continue;
    const lo = Math.min(a, b, c);
    // Keep winding in the key: two faces of a thin wall share cells but face opposite ways.
    const rot = a === lo ? [a, b, c] : b === lo ? [b, c, a] : [c, a, b];
    const key = `${rot[0]},${rot[1]},${rot[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const id of [a, b, c]) {
      const n = sums[id * 4 + 3];
      out.push(sums[id * 4] / n, sums[id * 4 + 1] / n, sums[id * 4 + 2] / n);
    }
  }
  return Float32Array.from(out);
}
