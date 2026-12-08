/**
 * The part as it will print: turned so the chosen side is down, on z = 0, and turned about the
 * vertical when that is the only way it fits the bed. Every writer starts from this.
 */
import {
  BED_MARGIN,
  rotationToBed,
  transformMesh,
  type Bed,
  type Mat3,
  type Mesh,
  type Vec3,
} from '@layerwise/core';

export interface Placed {
  /** In the bed frame: z up, standing on z = 0, centred on x = y = 0. */
  mesh: Mesh;
  /** x, y, z extents, mm. */
  size: Vec3;
  /** Turn about the vertical needed to fit the bed, degrees (0 when it fits square). */
  turnDeg: number;
  /** Fits inside the bed less BED_MARGIN all round, and under its height. True with no bed. */
  fits: boolean;
}

/** Steps tried when turning to fit: half a degree, as in the split check. */
const TURN_STEP_DEG = 0.5;
const EPS = 1e-6;

interface Box {
  lo: Vec3;
  hi: Vec3;
}

function bounds(p: Float32Array): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i];
    const y = p[i + 1];
    const z = p[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return { lo: [x0, y0, z0], hi: [x1, y1, z1] };
}

/** The convex hull of the part's shadow (Andrew's monotone chain): all a turn needs to look at. */
function shadowHull(p: Float32Array): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < p.length; i += 3) pts.push([p[i], p[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** The turn about the vertical (degrees) that best fits the room, and how far it still overflows. */
function bestTurn(hull: [number, number][], roomX: number, roomY: number) {
  let best = { deg: 0, over: Infinity };
  for (let step = 0; step * TURN_STEP_DEG < 180; step++) {
    const deg = step * TURN_STEP_DEG;
    const c = Math.cos((deg * Math.PI) / 180);
    const s = Math.sin((deg * Math.PI) / 180);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [px, py] of hull) {
      const x = c * px - s * py;
      const y = s * px + c * py;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const over = Math.max(0, x1 - x0 - roomX) + Math.max(0, y1 - y0 - roomY);
    if (over < best.over - EPS) best = { deg, over };
    if (best.over <= EPS) break;
  }
  return best;
}

const turnZ = (deg: number): Mat3 => {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};

const mul = (a: Mat3, b: Mat3): Mat3 => {
  const out: number[] = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      out.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  return out as unknown as Mat3;
};

/**
 * Turns `down` (a direction in the part's own frame) onto the bed and sets the part on z = 0,
 * centred on the origin. With a bed, it also turns the part about the vertical when it only fits
 * at an angle, and says whether it fits at all.
 */
export function placeForPrint(mesh: Mesh, down: Vec3, bed?: Bed): Placed {
  let R = rotationToBed(down);
  let turned = transformMesh(mesh, R).positions;
  let box = bounds(turned);
  let turnDeg = 0;
  let fits = true;

  if (bed) {
    const roomX = bed.x - 2 * BED_MARGIN;
    const roomY = bed.y - 2 * BED_MARGIN;
    const square = box.hi[0] - box.lo[0] <= roomX + EPS && box.hi[1] - box.lo[1] <= roomY + EPS;
    if (!square) {
      const best = bestTurn(shadowHull(turned), roomX, roomY);
      if (best.deg !== 0) {
        turnDeg = best.deg;
        R = mul(turnZ(best.deg), R);
        turned = transformMesh(mesh, R).positions;
        box = bounds(turned);
      }
      fits = best.over <= EPS;
    }
    if (box.hi[2] - box.lo[2] > bed.z + EPS) fits = false;
  }

  const t: Vec3 = [-(box.lo[0] + box.hi[0]) / 2, -(box.lo[1] + box.hi[1]) / 2, -box.lo[2]];
  const placed = transformMesh({ positions: turned }, [1, 0, 0, 0, 1, 0, 0, 0, 1], t);
  const size: Vec3 = [box.hi[0] - box.lo[0], box.hi[1] - box.lo[1], box.hi[2] - box.lo[2]];
  return { mesh: placed, size, turnDeg, fits };
}

/** Moves a part to the middle of the bed, whose origin is its front-left corner (as in slicers). */
export function onBed(mesh: Mesh, bed: Bed): Mesh {
  const { lo, hi } = bounds(mesh.positions);
  return transformMesh(
    mesh,
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [bed.x / 2 - (lo[0] + hi[0]) / 2, bed.y / 2 - (lo[1] + hi[1]) / 2, -lo[2]],
  );
}

/**
 * Lays parts one behind the other along y, `gap` mm apart, each centred on x = 0 and on z = 0,
 * the whole row centred on the origin. For small prints that share a plate, like dowels.
 */
export function layoutRow(meshes: readonly Mesh[], gap: number): Mesh[] {
  const boxes = meshes.map((m) => bounds(m.positions));
  const depth =
    boxes.reduce((sum, b) => sum + (b.hi[1] - b.lo[1]), 0) + gap * Math.max(0, meshes.length - 1);
  let y = -depth / 2;
  return meshes.map((m, i) => {
    const { lo, hi } = boxes[i];
    const t: Vec3 = [-(lo[0] + hi[0]) / 2, y - lo[1], -lo[2]];
    y += hi[1] - lo[1] + gap;
    return transformMesh(m, [1, 0, 0, 0, 1, 0, 0, 0, 1], t);
  });
}
