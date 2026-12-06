import { symmetricEigen3, type Vec3 } from './math';

/**
 * A triangle soup: 9 floats (three xyz vertices, in mm) per triangle, counter-clockwise when
 * seen from outside. This is what STL gives us, and it keeps the kernels branch-free.
 */
export interface Mesh {
  positions: Float32Array;
}

/** A group of triangles that face the same way: a candidate face to put on the bed. */
export interface FlatFace {
  /** Outward unit normal. Putting this face on the bed means `down = normal`. */
  normal: Vec3;
  /** Total area of the triangles facing this way, mm². */
  area: number;
}

/** Everything the engine needs to know about a part, computed once per upload. */
export interface Analysis {
  /** Positions with the winding fixed (a copy, if it had to be flipped). */
  positions: Float32Array;
  triangles: number;
  /** Unit normal per triangle (3 floats each); zero for degenerate triangles. */
  normals: Float32Array;
  /** Area per triangle, mm². */
  areas: Float64Array;
  surfaceArea: number;
  /** mm³. Meaningful for closed meshes. */
  volume: number;
  centerOfMass: Vec3;
  bboxMin: Vec3;
  bboxMax: Vec3;
  size: Vec3;
  diagonal: number;
  /** Axes of the surface's spread, longest first (unit, sign arbitrary). */
  principalAxes: [Vec3, Vec3, Vec3];
  /** Largest flat faces first, at most 24, each at least 0.5 % of the surface. */
  flatFaces: FlatFace[];
  /** The file had its triangles wound inside-out (now fixed). */
  invertedWinding: boolean;
  /** Zero-area triangles (ignored by the metrics). */
  degenerateTriangles: number;
}

export const triangleCount = (m: Mesh): number => Math.floor(m.positions.length / 9);

const FLAT_FACE_QUANT = 36;
const FLAT_FACE_MIN_SHARE = 0.005;
const FLAT_FACE_MAX = 24;

export function analyse(mesh: Mesh): Analysis {
  const T = triangleCount(mesh);
  if (T === 0) throw new Error('The mesh has no triangles.');
  const src = mesh.positions;
  const nv = T * 3;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let v = 0; v < nv; v++) {
    const x = src[v * 3];
    const y = src[v * 3 + 1];
    const z = src[v * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const size: Vec3 = [maxX - minX, maxY - minY, maxZ - minZ];
  const diagonal = Math.hypot(size[0], size[1], size[2]);
  // Work relative to the box centre: it keeps the sums well conditioned far from the origin.
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;

  // Signed volume and its first moment, from tetrahedra (centre, a, b, c).
  let vol6 = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (let t = 0; t < T; t++) {
    const i = t * 9;
    const ax = src[i] - cx;
    const ay = src[i + 1] - cy;
    const az = src[i + 2] - cz;
    const bx = src[i + 3] - cx;
    const by = src[i + 4] - cy;
    const bz = src[i + 5] - cz;
    const qx = src[i + 6] - cx;
    const qy = src[i + 7] - cy;
    const qz = src[i + 8] - cz;
    const det = ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx);
    vol6 += det;
    mx += det * (ax + bx + qx);
    my += det * (ay + by + qy);
    mz += det * (az + bz + qz);
  }
  const solid = Math.abs(vol6) / 6 > 1e-9 * diagonal * diagonal * diagonal;
  const invertedWinding = solid && vol6 < 0;

  let positions = src;
  if (invertedWinding) {
    positions = new Float32Array(src);
    for (let t = 0; t < T; t++) {
      const i = t * 9;
      for (let k = 0; k < 3; k++) {
        const tmp = positions[i + 3 + k];
        positions[i + 3 + k] = positions[i + 6 + k];
        positions[i + 6 + k] = tmp;
      }
    }
  }

  const normals = new Float32Array(T * 3);
  const areas = new Float64Array(T);
  const degenerateLimit = 1e-12 * diagonal * diagonal;
  let degenerateTriangles = 0;
  let surfaceArea = 0;
  // Surface moments for the principal axes and the fallback centroid.
  let s0 = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  const S = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
  const groups = new Map<string, { area: number; nx: number; ny: number; nz: number }>();

  for (let t = 0; t < T; t++) {
    const i = t * 9;
    const ax = positions[i] - cx;
    const ay = positions[i + 1] - cy;
    const az = positions[i + 2] - cz;
    const bx = positions[i + 3] - cx;
    const by = positions[i + 4] - cy;
    const bz = positions[i + 5] - cz;
    const qx = positions[i + 6] - cx;
    const qy = positions[i + 7] - cy;
    const qz = positions[i + 8] - cz;
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const wx = qx - ax;
    const wy = qy - ay;
    const wz = qz - az;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    const area = len / 2;
    if (area <= degenerateLimit) {
      degenerateTriangles++;
      continue;
    }
    const ex = nx / len;
    const ey = ny / len;
    const ez = nz / len;
    normals[t * 3] = ex;
    normals[t * 3 + 1] = ey;
    normals[t * 3 + 2] = ez;
    areas[t] = area;
    surfaceArea += area;

    // ∫ p dA = A·(a+b+c)/3 and ∫ p pᵀ dA = A/12·(aaᵀ + bbᵀ + ccᵀ + ssᵀ), s = a+b+c.
    const px = ax + bx + qx;
    const py = ay + by + qy;
    const pz = az + bz + qz;
    s0 += area;
    sx += (area * px) / 3;
    sy += (area * py) / 3;
    sz += (area * pz) / 3;
    const k = area / 12;
    S[0] += k * (ax * ax + bx * bx + qx * qx + px * px);
    S[1] += k * (ax * ay + bx * by + qx * qy + px * py);
    S[2] += k * (ax * az + bx * bz + qx * qz + px * pz);
    S[3] += k * (ay * ay + by * by + qy * qy + py * py);
    S[4] += k * (ay * az + by * bz + qy * qz + py * pz);
    S[5] += k * (az * az + bz * bz + qz * qz + pz * pz);

    const key = `${Math.round(ex * FLAT_FACE_QUANT)},${Math.round(ey * FLAT_FACE_QUANT)},${Math.round(ez * FLAT_FACE_QUANT)}`;
    const g = groups.get(key);
    if (g) {
      g.area += area;
      g.nx += ex * area;
      g.ny += ey * area;
      g.nz += ez * area;
    } else {
      groups.set(key, { area, nx: ex * area, ny: ey * area, nz: ez * area });
    }
  }
  if (surfaceArea === 0) throw new Error('Every triangle in the mesh has zero area.');

  const gx = sx / s0;
  const gy = sy / s0;
  const gz = sz / s0;
  const centerOfMass: Vec3 = solid
    ? [cx + mx / (4 * vol6), cy + my / (4 * vol6), cz + mz / (4 * vol6)]
    : [cx + gx, cy + gy, cz + gz];

  const cov = [
    S[0] / s0 - gx * gx,
    S[1] / s0 - gx * gy,
    S[2] / s0 - gx * gz,
    S[3] / s0 - gy * gy,
    S[4] / s0 - gy * gz,
    S[5] / s0 - gz * gz,
  ];
  const principalAxes = symmetricEigen3(cov).vectors;

  const flatFaces: FlatFace[] = [...groups.values()]
    .filter((g) => g.area >= FLAT_FACE_MIN_SHARE * surfaceArea)
    .sort((p, q) => q.area - p.area)
    .slice(0, FLAT_FACE_MAX)
    .map((g) => {
      const l = Math.hypot(g.nx, g.ny, g.nz) || 1;
      return { normal: [g.nx / l, g.ny / l, g.nz / l] as Vec3, area: g.area };
    });

  return {
    positions,
    triangles: T,
    normals,
    areas,
    surfaceArea,
    volume: Math.abs(vol6) / 6,
    centerOfMass,
    bboxMin: [minX, minY, minZ],
    bboxMax: [maxX, maxY, maxZ],
    size,
    diagonal,
    principalAxes,
    flatFaces,
    invertedWinding,
    degenerateTriangles,
  };
}
