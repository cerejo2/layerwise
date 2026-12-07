/**
 * Puts a load on the part: from the AI's guess ("down, at the top of the arm") or from a click.
 * The arrow always sits on a real face, and its direction snaps to that face or to an axis when
 * it is close, so the user confirms something exact (WORKFLOW §3.4).
 */
import { DEG, dot, normalize, sub, type Vec3 } from './math';
import type { Analysis } from './mesh';
import type { FaceRegions } from './regions';

/** A force pushes into the face it acts on: at least this much against the face's normal. */
const MIN_OPPOSITION = 0.2;
/** Directions this close to a face normal or an axis snap onto it. */
export const SNAP_DEG = 20;

const AXES: readonly Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export interface LoadHint {
  /** Direction of the force on the part, any length. */
  direction: Vec3;
  /** Where it acts, as bounding-box fractions; null if unknown. */
  at: Vec3 | null;
}

export interface PlacedLoad {
  region: number;
  triangle: number;
  /** Where the arrow touches the part, mm. */
  point: Vec3;
  /** Unit direction of the force, after snapping. */
  direction: Vec3;
}

/** The closest of `targets` to `d` when within `maxDeg`, else `d` itself (unit either way). */
export function snapDirection(d: Vec3, targets: readonly Vec3[], maxDeg = SNAP_DEG): Vec3 {
  const u = normalize(d);
  let best: Vec3 = u;
  let bestCos = Math.cos(maxDeg * DEG);
  for (const t of targets) {
    const n = normalize(t);
    const c = dot(u, n);
    if (c >= bestCos) {
      bestCos = c;
      best = n;
    }
  }
  return best;
}

const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

/** Snap targets for a load on a face with this outward normal: straight in, or an axis. */
export const loadTargets = (faceNormal: Vec3): Vec3[] => [neg(faceNormal), ...AXES];

function vertex(P: Float32Array, t: number, k: number): Vec3 {
  const o = t * 9 + k * 3;
  return [P[o], P[o + 1], P[o + 2]];
}

/** Closest point to p on triangle abc (Ericson, Real-Time Collision Detection §5.1.5). */
export function closestPointOnTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
  }
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

/** The triangle of a region nearest to its centroid, and the point on it. */
function regionAnchor(a: Analysis, fr: FaceRegions, region: number): { t: number; q: Vec3 } {
  const c = fr.regions[region].centroid;
  let best = { t: -1, q: c, d: Infinity };
  for (let t = 0; t < a.triangles; t++) {
    if (fr.regionOf[t] !== region) continue;
    const q = closestPointOnTriangle(
      c,
      vertex(a.positions, t, 0),
      vertex(a.positions, t, 1),
      vertex(a.positions, t, 2),
    );
    const e = sub(q, c);
    const d = dot(e, e);
    if (d < best.d) best = { t, q, d };
  }
  return { t: best.t, q: best.q };
}

/**
 * Where a suggested load lands. With a point, the nearest triangle the force pushes into wins
 * (distance first, a little weight on how squarely it pushes). Without one, the region it
 * pushes into most squarely, larger faces first. Null if the force pushes into nothing.
 */
export function placeLoad(a: Analysis, fr: FaceRegions, hint: LoadHint): PlacedLoad | null {
  const d = normalize(hint.direction);
  const N = a.normals;
  if (!Number.isFinite(d[0])) return null;

  let triangle = -1;
  let point: Vec3 = [0, 0, 0];
  if (hint.at) {
    const p: Vec3 = [
      a.bboxMin[0] + hint.at[0] * a.size[0],
      a.bboxMin[1] + hint.at[1] * a.size[1],
      a.bboxMin[2] + hint.at[2] * a.size[2],
    ];
    let bestCost = Infinity;
    for (let t = 0; t < a.triangles; t++) {
      if (fr.regionOf[t] < 0) continue;
      const c = N[t * 3] * d[0] + N[t * 3 + 1] * d[1] + N[t * 3 + 2] * d[2];
      if (c > -MIN_OPPOSITION) continue;
      const q = closestPointOnTriangle(
        p,
        vertex(a.positions, t, 0),
        vertex(a.positions, t, 1),
        vertex(a.positions, t, 2),
      );
      const e = sub(q, p);
      const cost = Math.sqrt(dot(e, e)) / a.diagonal + 0.25 * (1 + c);
      if (cost < bestCost) {
        bestCost = cost;
        triangle = t;
        point = q;
      }
    }
  } else {
    const maxArea = fr.regions.reduce((m, r) => Math.max(m, r.area), 0);
    let bestScore = 0;
    let region = -1;
    for (const r of fr.regions) {
      const push = -dot(r.normal, d);
      if (push < MIN_OPPOSITION) continue;
      const score = push * (0.5 + 0.5 * Math.sqrt(r.area / maxArea));
      if (score > bestScore) {
        bestScore = score;
        region = r.id;
      }
    }
    if (region >= 0) {
      const anchor = regionAnchor(a, fr, region);
      triangle = anchor.t;
      point = anchor.q;
    }
  }
  if (triangle < 0) return null;
  const region = fr.regionOf[triangle];
  return {
    region,
    triangle,
    point,
    direction: snapDirection(d, loadTargets(fr.regions[region].normal)),
  };
}

/** A load from a click on the model: straight into the face that was clicked. */
export function loadFromPick(fr: FaceRegions, triangle: number, point: Vec3): PlacedLoad | null {
  const region = fr.regionOf[triangle];
  if (region < 0) return null;
  return { region, triangle, point, direction: neg(fr.regions[region].normal) };
}
