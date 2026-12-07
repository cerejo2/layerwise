/**
 * A slicer's view of support, as an independent yardstick for the benchmark.
 *
 * The engine's own `supportVolume` works from triangle normals (WORKFLOW §2.3). This module
 * doesn't look at normals at all: it voxelises the part in the print pose, walks it layer by
 * layer like a slicer, and calls a spot unsupported when nothing in the layer below is within
 * the overhang angle's reach (45° = one voxel sideways per voxel up). Support fills the empty
 * voxels under each unsupported spot, down to the bed or the part. Different method, same
 * question, so the engine isn't marking its own homework.
 *
 * It is a model of a slicer, not OrcaSlicer: no tree supports, no bridging, no support gap or
 * interface layers. docs/benchmark.md says so next to every number.
 */
import { DEG, rotationToBed, type Vec3 } from './math';
import type { Analysis } from './mesh';

export interface SliceOptions {
  /** Default 45°. */
  overhangAngleDeg?: number;
  /** Voxels along the part's longest side. Default 128. */
  resolution?: number;
}

export interface SliceEstimate {
  /** mm³ of support. */
  supportVolume: number;
  /** mm² of part surface left hanging (seen from below, voxel resolution). */
  overhangArea: number;
  /** Solid volume the voxelisation found, mm³ (a sanity check against the mesh volume). */
  partVolume: number;
  /** Voxel edge, mm. */
  voxel: number;
  layers: number;
  height: number;
}

const MAX_VOXELS = 4_000_000;
// Column sample offsets (fractions of a voxel). Deliberately not the engine's values.
const JX = 0.0211;
const JY = 0.0389;

export function estimateSupportBySlicing(
  a: Analysis,
  down: Vec3,
  opts: SliceOptions = {},
): SliceEstimate {
  const R = rotationToBed(down);
  const T = a.triangles;
  const P = a.positions;
  const nv = T * 3;
  const xs = new Float64Array(nv);
  const ys = new Float64Array(nv);
  const zs = new Float64Array(nv);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let v = 0; v < nv; v++) {
    const px = P[v * 3];
    const py = P[v * 3 + 1];
    const pz = P[v * 3 + 2];
    const x = R[0] * px + R[1] * py + R[2] * pz;
    const y = R[3] * px + R[4] * py + R[5] * pz;
    const z = R[6] * px + R[7] * py + R[8] * pz;
    xs[v] = x;
    ys[v] = y;
    zs[v] = z;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const res = opts.resolution ?? 128;
  let h = Math.max(maxX - minX, maxY - minY, maxZ - minZ) / res;
  // Coarsen the grid until it fits the voxel budget.
  const cells = (span: number) => Math.max(1, Math.ceil(span / h));
  while (cells(maxX - minX) * cells(maxY - minY) * cells(maxZ - minZ) > MAX_VOXELS) h *= 1.25;
  const nx = cells(maxX - minX);
  const ny = cells(maxY - minY);
  const nz = cells(maxZ - minZ);
  const solid = new Uint8Array(nx * ny * nz);
  const at = (ix: number, iy: number, iz: number) => (iz * ny + iy) * nx + ix;

  // Where each vertical column (one per voxel, sampled near its centre) crosses the surface.
  const hits: number[][] = Array.from({ length: nx * ny }, () => []);
  for (let t = 0; t < T; t++) {
    const i0 = t * 3;
    const ax = xs[i0];
    const ay = ys[i0];
    const bx = xs[i0 + 1];
    const by = ys[i0 + 1];
    const cx = xs[i0 + 2];
    const cy = ys[i0 + 2];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-12) continue; // vertical: no column crosses it
    const lo = (v: number, m: number, j: number) => Math.ceil((v - m) / h - 0.5 - j);
    const hi = (v: number, m: number, j: number) => Math.floor((v - m) / h - 0.5 - j);
    const ix0 = Math.max(0, lo(Math.min(ax, bx, cx), minX, JX));
    const ix1 = Math.min(nx - 1, hi(Math.max(ax, bx, cx), minX, JX));
    const iy0 = Math.max(0, lo(Math.min(ay, by, cy), minY, JY));
    const iy1 = Math.min(ny - 1, hi(Math.max(ay, by, cy), minY, JY));
    for (let iy = iy0; iy <= iy1; iy++) {
      const py = minY + (iy + 0.5 + JY) * h;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = minX + (ix + 0.5 + JX) * h;
        // Barycentric weights; inside when all have the sign of the area.
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        hits[iy * nx + ix].push(w0 * zs[i0] + w1 * zs[i0 + 1] + w2 * zs[i0 + 2]);
      }
    }
  }

  // Even-odd fill along each column.
  let solidCount = 0;
  for (let c = 0; c < hits.length; c++) {
    const zz = hits[c];
    if (zz.length < 2) continue;
    zz.sort((p, q) => p - q);
    const ix = c % nx;
    const iy = (c - ix) / nx;
    for (let k = 0; k + 1 < zz.length; k += 2) {
      const iz0 = Math.max(0, Math.ceil((zz[k] - minZ) / h - 0.5));
      const iz1 = Math.min(nz - 1, Math.floor((zz[k + 1] - minZ) / h - 0.5));
      for (let iz = iz0; iz <= iz1; iz++) {
        solid[at(ix, iy, iz)] = 1;
        solidCount++;
      }
    }
  }

  // The overhang angle as a reach: how far sideways a layer may stick out over the one below.
  const theta = (opts.overhangAngleDeg ?? 45) * DEG;
  const reach = Math.tan(theta) + 1e-9;
  const r = Math.floor(reach);
  const reachOffsets: [number, number][] = [];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if ((dx !== 0 || dy !== 0) && dx * dx + dy * dy <= reach * reach) reachOffsets.push([dx, dy]);

  let supportVoxels = 0;
  let hanging = 0;
  for (let iz = 1; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        if (!solid[at(ix, iy, iz)] || solid[at(ix, iy, iz - 1)]) continue;
        let held = false;
        for (const [dx, dy] of reachOffsets) {
          const jx = ix + dx;
          const jy = iy + dy;
          if (jx >= 0 && jy >= 0 && jx < nx && jy < ny && solid[at(jx, jy, iz - 1)]) {
            held = true;
            break;
          }
        }
        if (held) continue;
        hanging++;
        for (let k = iz - 1; k >= 0 && !solid[at(ix, iy, k)]; k--) supportVoxels++;
      }
    }
  }

  return {
    supportVolume: supportVoxels * h * h * h,
    overhangArea: hanging * h * h,
    partVolume: solidCount * h * h * h,
    voxel: h,
    layers: nz,
    height: maxZ - minZ,
  };
}
