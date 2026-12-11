/**
 * A part drawn in characters: a tiny rasteriser with a depth buffer that turns triangles into a
 * grid of glyphs, darker to brighter as the faces turn to the light. A character cell is about
 * twice as tall as it is wide, so x is stretched to keep the part's proportions.
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';

const RAMP = ' .,:-=+*#%@';

export class AsciiView {
  private positions = new Float32Array(0);
  private centre: Vec3 = [0, 0, 0];
  private radius = 1;
  private depth: Float32Array;
  private shade: Uint8Array;

  constructor(
    readonly cols: number,
    readonly rows: number,
  ) {
    this.depth = new Float32Array(cols * rows);
    this.shade = new Uint8Array(cols * rows);
  }

  /** A part, Z up, turned onto `down` first (the engine's pose). */
  setMesh(positions: Float32Array, down: Vec3 = [0, 0, -1]) {
    const r = rotationToBed(down);
    const p = new Float32Array(positions.length);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const y = positions[i + 1];
      const z = positions[i + 2];
      const v = [
        r[0] * x + r[1] * y + r[2] * z,
        r[3] * x + r[4] * y + r[5] * z,
        r[6] * x + r[7] * y + r[8] * z,
      ];
      for (let k = 0; k < 3; k++) {
        p[i + k] = v[k];
        lo[k] = Math.min(lo[k], v[k]);
        hi[k] = Math.max(hi[k], v[k]);
      }
    }
    this.positions = p;
    this.centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    this.radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1;
  }

  /** The frame as text: `yaw` turns about the vertical, `pitch` tilts towards you. */
  render(yaw: number, pitch: number): string {
    const { cols, rows, positions } = this;
    this.depth.fill(-Infinity);
    this.shade.fill(0);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    // x is stretched by 2 (a cell is twice as tall as wide): fit both ways
    const scale = (Math.min(cols / 4, rows / 2) * 0.94) / this.radius;
    const [cx0, cy0, cz0] = this.centre;
    const L = [-0.45, -0.55, 0.7];
    const sx = new Float32Array(3);
    const syy = new Float32Array(3);
    const sz = new Float32Array(3);
    const vx = new Float32Array(3);
    const vz = new Float32Array(3);
    for (let t = 0; t < positions.length; t += 9) {
      for (let k = 0; k < 3; k++) {
        const x = positions[t + k * 3] - cx0;
        const y = positions[t + k * 3 + 1] - cy0;
        const z = positions[t + k * 3 + 2] - cz0;
        // view: x right, z up, y towards the viewer
        const x1 = cy * x - sy * y;
        const y1 = sy * x + cy * y;
        const y2 = cp * y1 + sp * z;
        const z2 = -sp * y1 + cp * z;
        sx[k] = cols / 2 + x1 * scale * 2;
        syy[k] = rows / 2 - z2 * scale;
        sz[k] = -y2;
        vx[k] = x1;
        vz[k] = z2;
      }
      const ax = sx[1] - sx[0];
      const ay = syy[1] - syy[0];
      const bx = sx[2] - sx[0];
      const by = syy[2] - syy[0];
      const area = ax * by - ay * bx;
      if (Math.abs(area) < 1e-6) continue;
      // the face's normal in view space (x right, y away, z up)
      const ux = vx[1] - vx[0];
      const uy = -(sz[1] - sz[0]);
      const uz = vz[1] - vz[0];
      const wx = vx[2] - vx[0];
      const wy = -(sz[2] - sz[0]);
      const wz = vz[2] - vz[0];
      let nx = uy * wz - uz * wy;
      let ny = uz * wx - ux * wz;
      let nz = ux * wy - uy * wx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const lit = Math.abs(nx * L[0] + ny * L[1] + nz * L[2]);
      const level = 1 + Math.min(RAMP.length - 2, Math.floor(lit * (RAMP.length - 1)));
      const minX = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2])));
      const maxX = Math.min(cols - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
      const minY = Math.max(0, Math.floor(Math.min(syy[0], syy[1], syy[2])));
      const maxY = Math.min(rows - 1, Math.ceil(Math.max(syy[0], syy[1], syy[2])));
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const qx = px + 0.5 - sx[0];
          const qy = py + 0.5 - syy[0];
          const u = (qx * by - qy * bx) / area;
          const v = (ax * qy - ay * qx) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const d = sz[0] + u * (sz[1] - sz[0]) + v * (sz[2] - sz[0]);
          const i = py * cols + px;
          if (d > this.depth[i]) {
            this.depth[i] = d;
            this.shade[i] = level;
          }
        }
      }
    }
    let out = '';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) out += RAMP[this.shade[y * cols + x]];
      out += '\n';
    }
    return out;
  }
}
