/**
 * Stickers: a tiny software renderer that draws a part as a flat cartoon on a 2D canvas, with a
 * thick ink outline and three tones of plastic. No WebGL, so a page can show dozens of them, and
 * the slot machine can spin through hundreds of poses a second. Faces that would need support
 * can be drawn red, as a slicer would.
 *
 * Positions are the part's triangle soup in mm, Z up; `down` is the engine's pose (rotationToBed).
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';

export interface ToonStyle {
  fill: string;
  light: string;
  shade: string;
  ink: string;
  danger?: string;
  /** Outline width, CSS px. */
  outline?: number;
}

export interface ToonView {
  /** Turn about the vertical axis, radians, then the tilt towards the viewer. */
  yaw: number;
  pitch: number;
  down?: Vec3;
  /** Draw faces steeper than 45° down (and off the bed) in the danger colour. */
  overhangs?: boolean;
}

interface Prepared {
  tri: Float32Array; // projected: x0 y0 x1 y1 x2 y2 per triangle
  depth: Float32Array;
  tone: Uint8Array; // 0 shade, 1 fill, 2 light, 3 danger
  order: Uint32Array;
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Projects and shades every triangle for one view. */
export function prepare(positions: Float32Array, view: ToonView): Prepared {
  const r = rotationToBed(view.down ?? [0, 0, -1]);
  const n = positions.length / 9;
  const p = new Float32Array(positions.length);
  let minZ = Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    p[i] = r[0] * x + r[1] * y + r[2] * z;
    p[i + 1] = r[3] * x + r[4] * y + r[5] * z;
    p[i + 2] = r[6] * x + r[7] * y + r[8] * z;
    if (p[i + 2] < minZ) minZ = p[i + 2];
  }
  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);
  // light from the upper left, towards the viewer
  const L = [-0.45, -0.55, 0.7];
  const ll = Math.hypot(L[0], L[1], L[2]);
  const tri = new Float32Array(n * 6);
  const depth = new Float32Array(n);
  const tone = new Uint8Array(n);
  const keep: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const v = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    let zLow = Infinity;
    for (let k = 0; k < 3; k++) {
      const x = p[o + k * 3];
      const y = p[o + k * 3 + 1];
      const z = p[o + k * 3 + 2];
      if (z < zLow) zLow = z;
      // yaw about Z, then pitch about X: view x right, view y into the screen, view z up
      const x1 = cy * x - sy * y;
      const y1 = sy * x + cy * y;
      v[k * 3] = x1;
      v[k * 3 + 1] = cp * y1 - sp * z;
      v[k * 3 + 2] = sp * y1 + cp * z;
    }
    // normals: in the bed frame for overhangs, in the view frame for light and culling
    const ax = p[o + 3] - p[o];
    const ay = p[o + 4] - p[o + 1];
    const az = p[o + 5] - p[o + 2];
    const bx = p[o + 6] - p[o];
    const by = p[o + 7] - p[o + 1];
    const bz = p[o + 8] - p[o + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const ux = v[3] - v[0];
    const uy = v[4] - v[1];
    const uz = v[5] - v[2];
    const wx = v[6] - v[0];
    const wy = v[7] - v[1];
    const wz = v[8] - v[2];
    const mx = uy * wz - uz * wy;
    const my = uz * wx - ux * wz;
    const mz = ux * wy - uy * wx;
    const ml = Math.hypot(mx, my, mz) || 1;
    if (my / ml > 0.02) continue; // facing away (the viewer looks along +y)
    const lit = (mx * L[0] + my * L[1] + mz * L[2]) / ml / ll;
    let tn = lit > 0.62 ? 2 : lit > 0.18 ? 1 : 0;
    if (view.overhangs && nz / nl < -0.71 && zLow > minZ + 0.4) tn = 3;
    tone[t] = tn;
    depth[t] = v[1] + v[4] + v[7];
    for (let k = 0; k < 3; k++) {
      const sx = v[k * 3];
      const sy2 = -v[k * 3 + 2];
      tri[t * 6 + k * 2] = sx;
      tri[t * 6 + k * 2 + 1] = sy2;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy2 < minY) minY = sy2;
      if (sy2 > maxY) maxY = sy2;
    }
    keep.push(t);
  }
  const order = Uint32Array.from(keep).sort((a, b) => depth[b] - depth[a]);
  return { tri, depth, tone, order, count: order.length, minX, maxX, minY, maxY };
}

/**
 * Draws a prepared part into the canvas's box (CSS px), centred, with room for the outline.
 * `fit` fixes the scale (mm → px) so a reel of poses keeps one size; omitted, the part fills it.
 */
export function drawToon(
  ctx: CanvasRenderingContext2D,
  part: Prepared,
  style: ToonStyle,
  box: { w: number; h: number },
  fit?: number,
): number {
  const outline = style.outline ?? 5;
  const pw = part.maxX - part.minX || 1;
  const ph = part.maxY - part.minY || 1;
  const scale = fit ?? Math.min((box.w - outline * 4) / pw, (box.h - outline * 4) / ph);
  const ox = box.w / 2 - ((part.minX + part.maxX) / 2) * scale;
  const oy = box.h / 2 - ((part.minY + part.maxY) / 2) * scale;
  const { tri, order, tone } = part;
  const tones = [style.shade, style.fill, style.light, style.danger ?? style.fill];

  // The outline: every face in ink, stroked wide, under the colours.
  ctx.lineJoin = 'round';
  ctx.fillStyle = style.ink;
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = outline * 2;
  ctx.beginPath();
  for (let i = 0; i < part.count; i++) {
    const t = order[i] * 6;
    ctx.moveTo(ox + tri[t] * scale, oy + tri[t + 1] * scale);
    ctx.lineTo(ox + tri[t + 2] * scale, oy + tri[t + 3] * scale);
    ctx.lineTo(ox + tri[t + 4] * scale, oy + tri[t + 5] * scale);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // The colours, back to front, each face stroked thinly in its own tone to close the seams.
  ctx.lineWidth = 0.7;
  for (let i = 0; i < part.count; i++) {
    const t = order[i] * 6;
    const c = tones[tone[order[i]]];
    ctx.fillStyle = c;
    ctx.strokeStyle = c;
    ctx.beginPath();
    ctx.moveTo(ox + tri[t] * scale, oy + tri[t + 1] * scale);
    ctx.lineTo(ox + tri[t + 2] * scale, oy + tri[t + 3] * scale);
    ctx.lineTo(ox + tri[t + 4] * scale, oy + tri[t + 5] * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return scale;
}

/** Sizes a canvas to its CSS box at the device's pixel ratio and returns a context in CSS px. */
export function fitCanvas(
  canvas: HTMLCanvasElement,
): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Layout size, not the transformed box: a sticker may be mid-spring, scaled to nothing.
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(canvas.offsetWidth));
  const h = Math.max(1, Math.round(canvas.offsetHeight));
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}
