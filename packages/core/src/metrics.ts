/**
 * The metrics of one orientation (WORKFLOW §2.2). An orientation is a "down" vector: the
 * direction, in the part's own frame, that ends up pointing at the bed.
 */
import { DEG, fibonacciSphere, normalize, perpendicularBasis, type Vec3 } from './math';
import type { Analysis } from './mesh';

export interface Load {
  /** Direction of the force on the part, in the part's own frame. */
  direction: Vec3;
  weight?: number;
}

export interface EvaluateOptions {
  /** Faces steeper than this from vertical need support. Default 45°. */
  overhangAngleDeg?: number;
  loads?: readonly Load[];
  /** 1 per triangle the user marked as a visible ("cosmetic") face. */
  cosmeticMask?: Uint8Array;
  /** Support columns along the longer side of the footprint. Default 96. */
  gridResolution?: number;
}

export interface Metrics {
  /** mm³ of support material, from the bed or the part below up to each overhang. */
  supportVolume: number;
  /** mm² of surface that needs support. */
  overhangArea: number;
  /** mm. */
  buildHeight: number;
  /** mm² of flat face on the bed. */
  contactArea: number;
  /** mm², weighted: gently sloped top surfaces show visible layer steps. */
  stairStep: number;
  /** Centre-of-mass height over its distance to the edge of the footprint; 10 = unstable. */
  tippingRisk: number;
  /** 0 = load runs along the layers (strong), 1 = it pulls the layers apart (weak). */
  loadAcrossLayers: number;
  /** mm² of cosmetic surface that would sit on supports. */
  cosmeticExposure: number;
  /**
   * mm: diagonal of the first layer's bounding box. Long first layers lift at the corners in
   * warping filaments (ABS, ASA, nylon, PC). Resting on an edge, with nothing flat holding it
   * down, counts as the worst: the part's whole diagonal.
   */
  footprintSpan: number;
  /** mm² of flat surface facing straight up (within 0.5°): where ironing helps. Not ranked. */
  flatTopArea: number;
  /**
   * mm²: up-facing surface seen from above (each face times its cosine to vertical). For a
   * closed part the bottoms see as much, so this sizes the solid top and bottom layers in the
   * filament estimate. Not ranked.
   */
  skinArea: number;
  /**
   * mm: the smallest rectangle around the part's shadow on the bed, long side and short side.
   * It may sit at any angle; bed.ts decides whether it fits the printer. Not ranked.
   */
  bedLong: number;
  bedShort: number;
}

export const DEFAULT_OVERHANG_DEG = 45;
export const MAX_TIPPING = 10;
const DEFAULT_GRID = 96;
const CONTACT_COS = -0.9999; // within ~0.8° of facing straight down
const STAIR_MIN_DEG = 0.5;
const STAIR_MAX_DEG = 30;
// Sample offsets inside each column, as fractions of the cell: irrational-ish so samples
// don't land exactly on the edges of axis-aligned triangles.
const JITTER_U = 0.01379;
const JITTER_V = 0.02917;

/** Per-triangle class. */
const Kind = {
  Skip: 0,
  Up: 1,
  DownOk: 2,
  NeedsSupport: 3,
  Contact: 4,
} as const;

/** Reusable buffers, so evaluating hundreds of orientations doesn't churn the GC. */
export interface Scratch {
  proj: Float64Array;
  kind: Uint8Array;
  head: Int32Array;
  flag: Uint8Array;
  entryH: Float64Array;
  entryKind: Uint8Array;
  entryNext: Int32Array;
  sortH: Float64Array;
  sortKind: Uint8Array;
  pts: Float64Array;
}

export function createScratch(): Scratch {
  return {
    proj: new Float64Array(0),
    kind: new Uint8Array(0),
    head: new Int32Array(0),
    flag: new Uint8Array(0),
    entryH: new Float64Array(1024),
    entryKind: new Uint8Array(1024),
    entryNext: new Int32Array(1024),
    sortH: new Float64Array(64),
    sortKind: new Uint8Array(64),
    pts: new Float64Array(0),
  };
}

function frameFor(down: Vec3): { up: Vec3; e1: Vec3; e2: Vec3 } {
  const d = normalize(down);
  if (d[0] === 0 && d[1] === 0 && d[2] === 0) throw new Error('The down direction is zero.');
  const up: Vec3 = [-d[0], -d[1], -d[2]];
  const [e1, e2] = perpendicularBasis(up);
  return { up, e1, e2 };
}

interface Projection {
  up: Vec3;
  e1: Vec3;
  e2: Vec3;
  umin: number;
  umax: number;
  vmin: number;
  vmax: number;
  wmin: number;
  wmax: number;
  eps: number;
}

/** Projects every vertex into (u, v, height above the bed) and classifies every triangle. */
function projectAndClassify(
  a: Analysis,
  down: Vec3,
  opts: EvaluateOptions,
  s: Scratch,
): Projection {
  const { up, e1, e2 } = frameFor(down);
  const T = a.triangles;
  const P = a.positions;
  const nv = T * 3;
  if (s.proj.length < nv * 3) s.proj = new Float64Array(nv * 3);
  if (s.kind.length < T) s.kind = new Uint8Array(T);
  const proj = s.proj;

  let umin = Infinity;
  let umax = -Infinity;
  let vmin = Infinity;
  let vmax = -Infinity;
  let wmin = Infinity;
  let wmax = -Infinity;
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3];
    const y = P[v * 3 + 1];
    const z = P[v * 3 + 2];
    const u = x * e1[0] + y * e1[1] + z * e1[2];
    const w2 = x * e2[0] + y * e2[1] + z * e2[2];
    const h = x * up[0] + y * up[1] + z * up[2];
    proj[v * 3] = u;
    proj[v * 3 + 1] = w2;
    proj[v * 3 + 2] = h;
    if (u < umin) umin = u;
    if (u > umax) umax = u;
    if (w2 < vmin) vmin = w2;
    if (w2 > vmax) vmax = w2;
    if (h < wmin) wmin = h;
    if (h > wmax) wmax = h;
  }
  for (let v = 0; v < nv; v++) proj[v * 3 + 2] -= wmin;

  const eps = Math.max(1e-3, 1e-4 * a.diagonal);
  const sinLimit = Math.sin((opts.overhangAngleDeg ?? DEFAULT_OVERHANG_DEG) * DEG);
  const N = a.normals;
  for (let t = 0; t < T; t++) {
    if (a.areas[t] === 0) {
      s.kind[t] = Kind.Skip;
      continue;
    }
    const f = N[t * 3] * up[0] + N[t * 3 + 1] * up[1] + N[t * 3 + 2] * up[2];
    const h0 = proj[t * 9 + 2];
    const h1 = proj[t * 9 + 5];
    const h2 = proj[t * 9 + 8];
    if (f > 0) s.kind[t] = Kind.Up;
    else if (f === 0) s.kind[t] = Kind.Skip;
    else if (f < CONTACT_COS && Math.max(h0, h1, h2) < eps) s.kind[t] = Kind.Contact;
    else if (-f > sinLimit && (h0 + h1 + h2) / 3 > eps) s.kind[t] = Kind.NeedsSupport;
    else s.kind[t] = Kind.DownOk;
  }
  return { up, e1, e2, umin, umax, vmin, vmax, wmin, wmax, eps };
}

/** 1 for every triangle that needs support in this orientation. */
export function overhangMask(
  a: Analysis,
  down: Vec3,
  opts: EvaluateOptions = {},
  scratch: Scratch = createScratch(),
): Uint8Array {
  projectAndClassify(a, down, opts, scratch);
  const mask = new Uint8Array(a.triangles);
  for (let t = 0; t < a.triangles; t++) mask[t] = scratch.kind[t] === Kind.NeedsSupport ? 1 : 0;
  return mask;
}

function growEntries(s: Scratch): void {
  const n = s.entryH.length * 2;
  const h = new Float64Array(n);
  h.set(s.entryH);
  const k = new Uint8Array(n);
  k.set(s.entryKind);
  const nx = new Int32Array(n);
  nx.set(s.entryNext);
  s.entryH = h;
  s.entryKind = k;
  s.entryNext = nx;
}

/**
 * Support volume by column rasterisation: a grid of vertical columns over the footprint; in each
 * column, every overhang that needs support gets a pillar down to the surface below it (or the
 * bed). Only columns under an overhang are stored.
 */
function supportVolume(
  a: Analysis,
  p: Projection,
  opts: EvaluateOptions,
  s: Scratch,
  pillars?: number[],
): { volume: number; cell: number } {
  const T = a.triangles;
  let anyNeeds = false;
  for (let t = 0; t < T; t++) {
    if (s.kind[t] === Kind.NeedsSupport) {
      anyNeeds = true;
      break;
    }
  }
  if (!anyNeeds) return { volume: 0, cell: 0 };

  const du = p.umax - p.umin;
  const dv = p.vmax - p.vmin;
  const cell = Math.max(du, dv) / (opts.gridResolution ?? DEFAULT_GRID);
  if (!(cell > 0)) return { volume: 0, cell: 0 };
  const nu = Math.max(1, Math.ceil(du / cell));
  const nvCols = Math.max(1, Math.ceil(dv / cell));
  const cols = nu * nvCols;
  if (s.head.length < cols) {
    s.head = new Int32Array(cols);
    s.flag = new Uint8Array(cols);
  }
  s.head.fill(-1, 0, cols);
  s.flag.fill(0, 0, cols);
  const proj = s.proj;
  let count = 0;
  let iLo = nu;
  let iHi = -1;
  let jLo = nvCols;
  let jHi = -1;

  // mode 0: flag the columns under overhangs. mode 1: record every surface crossing them.
  const raster = (t: number, mode: 0 | 1): void => {
    const o = t * 9;
    const u0 = proj[o];
    const v0 = proj[o + 1];
    const h0 = proj[o + 2];
    const u1 = proj[o + 3];
    const v1 = proj[o + 4];
    const h1 = proj[o + 5];
    const u2 = proj[o + 6];
    const v2 = proj[o + 7];
    const h2 = proj[o + 8];
    const area2 = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (Math.abs(area2) < 1e-12 * cell * cell) return;
    const inv = 1 / area2;
    let i0 = Math.ceil((Math.min(u0, u1, u2) - p.umin) / cell - 0.5 - JITTER_U);
    let i1 = Math.floor((Math.max(u0, u1, u2) - p.umin) / cell - 0.5 - JITTER_U);
    let j0 = Math.ceil((Math.min(v0, v1, v2) - p.vmin) / cell - 0.5 - JITTER_V);
    let j1 = Math.floor((Math.max(v0, v1, v2) - p.vmin) / cell - 0.5 - JITTER_V);
    if (mode === 1) {
      i0 = Math.max(i0, iLo);
      i1 = Math.min(i1, iHi);
      j0 = Math.max(j0, jLo);
      j1 = Math.min(j1, jHi);
    } else {
      i0 = Math.max(i0, 0);
      i1 = Math.min(i1, nu - 1);
      j0 = Math.max(j0, 0);
      j1 = Math.min(j1, nvCols - 1);
    }
    const kind = s.kind[t];
    for (let j = j0; j <= j1; j++) {
      const sv = p.vmin + (j + 0.5 + JITTER_V) * cell;
      for (let i = i0; i <= i1; i++) {
        const su = p.umin + (i + 0.5 + JITTER_U) * cell;
        const l0 = ((u1 - su) * (v2 - sv) - (u2 - su) * (v1 - sv)) * inv;
        const l1 = ((u2 - su) * (v0 - sv) - (u0 - su) * (v2 - sv)) * inv;
        const l2 = 1 - l0 - l1;
        if (l0 < 0 || l1 < 0 || l2 < 0) continue;
        const col = j * nu + i;
        if (mode === 0) {
          s.flag[col] = 1;
          if (i < iLo) iLo = i;
          if (i > iHi) iHi = i;
          if (j < jLo) jLo = j;
          if (j > jHi) jHi = j;
          continue;
        }
        if (!s.flag[col]) continue;
        if (count === s.entryH.length) growEntries(s);
        s.entryH[count] = l0 * h0 + l1 * h1 + l2 * h2;
        s.entryKind[count] = kind;
        s.entryNext[count] = s.head[col];
        s.head[col] = count;
        count++;
      }
    }
  };

  for (let t = 0; t < T; t++) if (s.kind[t] === Kind.NeedsSupport) raster(t, 0);
  if (iHi < 0) return { volume: 0, cell };
  for (let t = 0; t < T; t++) if (s.kind[t] !== Kind.Skip) raster(t, 1);

  let total = 0;
  for (let j = jLo; j <= jHi; j++) {
    for (let i = iLo; i <= iHi; i++) {
      const col = j * nu + i;
      if (!s.flag[col]) continue;
      // Gather and insertion-sort this column's crossings by height; at equal height a
      // top surface comes before a bottom one, so touching bodies leave no gap.
      let n = 0;
      for (let e = s.head[col]; e !== -1; e = s.entryNext[e]) {
        if (n === s.sortH.length) {
          const h = new Float64Array(n * 2);
          h.set(s.sortH);
          const k = new Uint8Array(n * 2);
          k.set(s.sortKind);
          s.sortH = h;
          s.sortKind = k;
        }
        const h = s.entryH[e];
        const k = s.entryKind[e];
        const rank = k === Kind.Up ? 0 : 1;
        let m = n - 1;
        while (m >= 0) {
          const hm = s.sortH[m];
          const rm = s.sortKind[m] === Kind.Up ? 0 : 1;
          if (hm > h || (hm === h && rm > rank)) {
            s.sortH[m + 1] = hm;
            s.sortKind[m + 1] = s.sortKind[m];
            m--;
          } else break;
        }
        s.sortH[m + 1] = h;
        s.sortKind[m + 1] = k;
        n++;
      }
      let below = 0; // the bed
      for (let m = 0; m < n; m++) {
        const h = s.sortH[m];
        if (s.sortKind[m] === Kind.NeedsSupport && h > below) {
          total += h - below;
          pillars?.push(
            p.umin + (i + 0.5 + JITTER_U) * cell,
            p.vmin + (j + 0.5 + JITTER_V) * cell,
            below,
            h,
          );
        }
        below = h;
      }
    }
  }
  return { volume: total * cell * cell, cell };
}

/**
 * Directions for the part's outline. The vertex farthest along each lies on the convex hull, so
 * these few hundred points stand in for the whole mesh when boxing its shadow. The gap they
 * leave is under 0.7% of the part's size, well inside the bed margin.
 */
const OUTLINE_DIRECTIONS = fibonacciSphere(256);
const outlineCache = new WeakMap<Analysis, Float64Array>();

/** Hull vertices of the part (x, y, z packed), found once per analysis. */
function outlinePoints(a: Analysis): Float64Array {
  const cached = outlineCache.get(a);
  if (cached) return cached;
  const out = extremePoints(a.positions, OUTLINE_DIRECTIONS);
  outlineCache.set(a, out);
  return out;
}

/**
 * The points (x, y, z packed) that reach furthest along each direction, each once: an inner
 * stand-in for the convex hull, as close as the directions are dense.
 */
export function extremePoints(P: ArrayLike<number>, dirs: readonly Vec3[]): Float64Array {
  const nv = Math.floor(P.length / 3);
  const best = new Int32Array(dirs.length).fill(-1);
  const bestDot = new Float64Array(dirs.length).fill(-Infinity);
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3];
    const y = P[v * 3 + 1];
    const z = P[v * 3 + 2];
    for (let k = 0; k < dirs.length; k++) {
      const d = dirs[k];
      const dot = x * d[0] + y * d[1] + z * d[2];
      if (dot > bestDot[k]) {
        bestDot[k] = dot;
        best[k] = v;
      }
    }
  }
  const unique = [...new Set(best)].filter((v) => v >= 0);
  const out = new Float64Array(unique.length * 3);
  unique.forEach((v, i) => {
    out[i * 3] = P[v * 3];
    out[i * 3 + 1] = P[v * 3 + 1];
    out[i * 3 + 2] = P[v * 3 + 2];
  });
  return out;
}

/** Smallest rectangle around the shadow on the bed: [long, short], mm. */
function bedRectangle(a: Analysis, p: Projection): [number, number] {
  return shadowRectangle(outlinePoints(a), p.e1, p.e2);
}

/** Smallest rectangle around points (x, y, z packed) seen along e1 × e2: [long, short], mm. */
export function shadowRectangle(pts3: Float64Array, e1: Vec3, e2: Vec3): [number, number] {
  const n = pts3.length / 3;
  const uv = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pts3[i * 3];
    const y = pts3[i * 3 + 1];
    const z = pts3[i * 3 + 2];
    uv[i * 2] = x * e1[0] + y * e1[1] + z * e1[2];
    uv[i * 2 + 1] = x * e2[0] + y * e2[1] + z * e2[2];
  }
  const hull = n >= 3 ? convexHull(uv, n) : [];
  if (hull.length < 3) {
    // A shadow with no area (or a single point): its length is all there is.
    let len = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        len = Math.max(len, Math.hypot(uv[i * 2] - uv[j * 2], uv[i * 2 + 1] - uv[j * 2 + 1]));
    return [len, 0];
  }
  // The smallest box has a side along one of the hull's edges.
  let bestArea = Infinity;
  let best: [number, number] = [0, 0];
  for (let k = 0; k < hull.length; k++) {
    const i = hull[k];
    const j = hull[(k + 1) % hull.length];
    const ex = uv[j * 2] - uv[i * 2];
    const ey = uv[j * 2 + 1] - uv[i * 2 + 1];
    const len = Math.hypot(ex, ey);
    if (len === 0) continue;
    const cx = ex / len;
    const cy = ey / len;
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    for (const h of hull) {
      const along = uv[h * 2] * cx + uv[h * 2 + 1] * cy;
      const across = -uv[h * 2] * cy + uv[h * 2 + 1] * cx;
      if (along < a0) a0 = along;
      if (along > a1) a1 = along;
      if (across < b0) b0 = across;
      if (across > b1) b1 = across;
    }
    const w = a1 - a0;
    const d = b1 - b0;
    if (w * d < bestArea - 1e-9) {
      bestArea = w * d;
      best = w >= d ? [w, d] : [d, w];
    }
  }
  return best;
}

/** Convex hull (monotone chain) of 2D points packed as [u0, v0, u1, v1, ...]. CCW. */
function convexHull(pts: Float64Array, n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  order.sort((p, q) => pts[p * 2] - pts[q * 2] || pts[p * 2 + 1] - pts[q * 2 + 1]);
  const cross = (o: number, p: number, q: number): number =>
    (pts[p * 2] - pts[o * 2]) * (pts[q * 2 + 1] - pts[o * 2 + 1]) -
    (pts[p * 2 + 1] - pts[o * 2 + 1]) * (pts[q * 2] - pts[o * 2]);
  const lower: number[] = [];
  for (const i of order) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0)
      lower.pop();
    lower.push(i);
  }
  const upper: number[] = [];
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0)
      upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function tippingRisk(a: Analysis, p: Projection, s: Scratch): number {
  const T = a.triangles;
  const proj = s.proj;
  let n = 0;
  const ensure = (k: number) => {
    if (s.pts.length < k * 2) {
      const next = new Float64Array(Math.max(k * 2, s.pts.length * 2));
      next.set(s.pts.subarray(0, n * 2));
      s.pts = next;
    }
  };
  for (let t = 0; t < T; t++) {
    if (s.kind[t] !== Kind.Contact) continue;
    ensure(n + 3);
    for (let k = 0; k < 3; k++) {
      s.pts[n * 2] = proj[t * 9 + k * 3];
      s.pts[n * 2 + 1] = proj[t * 9 + k * 3 + 1];
      n++;
    }
  }
  if (n === 0) {
    // No flat face on the bed: it rests on whatever vertices touch it.
    for (let v = 0; v < T * 3; v++) {
      if (proj[v * 3 + 2] >= p.eps) continue;
      ensure(n + 1);
      s.pts[n * 2] = proj[v * 3];
      s.pts[n * 2 + 1] = proj[v * 3 + 1];
      n++;
    }
  }
  if (n < 3) return MAX_TIPPING;
  const hull = convexHull(s.pts, n);
  if (hull.length < 3) return MAX_TIPPING;

  const c = a.centerOfMass;
  const cu = c[0] * p.e1[0] + c[1] * p.e1[1] + c[2] * p.e1[2];
  const cv = c[0] * p.e2[0] + c[1] * p.e2[1] + c[2] * p.e2[2];
  const ch = c[0] * p.up[0] + c[1] * p.up[1] + c[2] * p.up[2] - p.wmin;
  let dist = Infinity;
  for (let k = 0; k < hull.length; k++) {
    const i = hull[k];
    const j = hull[(k + 1) % hull.length];
    const ex = s.pts[j * 2] - s.pts[i * 2];
    const ey = s.pts[j * 2 + 1] - s.pts[i * 2 + 1];
    const len = Math.hypot(ex, ey);
    if (len === 0) continue;
    // Signed distance, positive inside a counter-clockwise hull.
    const d = (ex * (cv - s.pts[i * 2 + 1]) - ey * (cu - s.pts[i * 2])) / len;
    if (d < dist) dist = d;
  }
  if (!(dist > 0)) return MAX_TIPPING; // the centre of mass is outside the footprint
  return Math.min(MAX_TIPPING, Math.max(0, ch) / Math.max(dist, 0.01 * a.diagonal));
}

function loadAcrossLayers(a: Analysis, up: Vec3, loads: readonly Load[] | undefined): number {
  if (loads && loads.length > 0) {
    let sum = 0;
    let weights = 0;
    for (const load of loads) {
      const w = load.weight ?? 1;
      const d = normalize(load.direction);
      sum += w * Math.abs(d[0] * up[0] + d[1] * up[1] + d[2] * up[2]);
      weights += w;
    }
    return weights > 0 ? sum / weights : 0;
  }
  // No loads given: assume the part is stressed along its longest axis.
  const ax = a.principalAxes[0];
  return Math.abs(ax[0] * up[0] + ax[1] * up[1] + ax[2] * up[2]);
}

/** All the metrics of one orientation. */
export function evaluate(
  a: Analysis,
  down: Vec3,
  opts: EvaluateOptions = {},
  scratch: Scratch = createScratch(),
): Metrics {
  const p = projectAndClassify(a, down, opts, scratch);
  const T = a.triangles;
  const N = a.normals;
  const cosStairMax = Math.cos(STAIR_MAX_DEG * DEG);
  const cosStairMin = Math.cos(STAIR_MIN_DEG * DEG);
  const cosmetic = opts.cosmeticMask;
  let overhangArea = 0;
  let contactArea = 0;
  let stairStep = 0;
  let cosmeticExposure = 0;
  let flatTopArea = 0;
  let skinArea = 0;
  const proj = scratch.proj;
  let fu0 = Infinity;
  let fu1 = -Infinity;
  let fv0 = Infinity;
  let fv1 = -Infinity;
  for (let t = 0; t < T; t++) {
    const k = scratch.kind[t];
    const area = a.areas[t];
    if (k === Kind.Contact) {
      contactArea += area;
      for (let i = t * 9; i < t * 9 + 9; i += 3) {
        if (proj[i] < fu0) fu0 = proj[i];
        if (proj[i] > fu1) fu1 = proj[i];
        if (proj[i + 1] < fv0) fv0 = proj[i + 1];
        if (proj[i + 1] > fv1) fv1 = proj[i + 1];
      }
    } else if (k === Kind.NeedsSupport) {
      overhangArea += area;
      if (cosmetic && cosmetic[t]) cosmeticExposure += area;
    } else if (k === Kind.Up) {
      const f = N[t * 3] * p.up[0] + N[t * 3 + 1] * p.up[1] + N[t * 3 + 2] * p.up[2];
      skinArea += area * f;
      if (f >= cosStairMin) flatTopArea += area;
      if (f > cosStairMax && f < cosStairMin) {
        const tilt = Math.acos(Math.min(1, f)) / DEG;
        stairStep += area * (1 - tilt / STAIR_MAX_DEG);
      }
    }
  }
  const [bedLong, bedShort] = bedRectangle(a, p);
  return {
    supportVolume: supportVolume(a, p, opts, scratch).volume,
    overhangArea,
    buildHeight: p.wmax - p.wmin,
    contactArea,
    stairStep,
    tippingRisk: tippingRisk(a, p, scratch),
    loadAcrossLayers: loadAcrossLayers(a, p.up, opts.loads),
    cosmeticExposure,
    footprintSpan: fu1 >= fu0 ? Math.hypot(fu1 - fu0, fv1 - fv0) : a.diagonal,
    flatTopArea,
    skinArea,
    bedLong,
    bedShort,
  };
}

/** The support the engine measured, as vertical pillars (one per grid column and overhang). */
export interface SupportPillars {
  /** Side of each square pillar, mm. */
  cell: number;
  /** Per pillar: base point (x, y, z) in the part's own frame, then its height. */
  data: Float64Array;
  /** Direction the pillars rise along, in the part's own frame (= −down). */
  up: Vec3;
}

export function supportPillars(
  a: Analysis,
  down: Vec3,
  opts: EvaluateOptions = {},
  scratch: Scratch = createScratch(),
): SupportPillars {
  const p = projectAndClassify(a, down, opts, scratch);
  const raw: number[] = [];
  const { cell } = supportVolume(a, p, opts, scratch, raw);
  const n = raw.length / 4;
  const data = new Float64Array(n * 4);
  for (let k = 0; k < n; k++) {
    const u = raw[k * 4];
    const v = raw[k * 4 + 1];
    const bottom = raw[k * 4 + 2] + p.wmin; // back from "height above the bed" to the part frame
    data[k * 4] = u * p.e1[0] + v * p.e2[0] + bottom * p.up[0];
    data[k * 4 + 1] = u * p.e1[1] + v * p.e2[1] + bottom * p.up[1];
    data[k * 4 + 2] = u * p.e1[2] + v * p.e2[2] + bottom * p.up[2];
    data[k * 4 + 3] = raw[k * 4 + 3] - raw[k * 4 + 2];
  }
  return { cell, data, up: p.up };
}
