/**
 * Where to cut a part in pieces (WORKFLOW §2.9): when it doesn't fit the bed in any position,
 * or when every position needs a lot of support. Only the planes: cutting the mesh, the dowel
 * holes and the search per piece happen in the app.
 *
 * A cut goes where the part is narrowest, across its principal axes or the bed's, never
 * through a face the user marked as visible and never next to where a force goes in. For the
 * bed, every piece must fit lying down (not tilted on a corner); two pieces when two do it,
 * three when they don't.
 */
import { fitsBed, type Bed } from './bed';
import { cross, DEG, dot, fibonacciSphere, normalize, perpendicularBasis, type Vec3 } from './math';
import type { Analysis } from './mesh';
import { extremePoints, shadowRectangle } from './metrics';
import { weld } from './repair';
import { simplifyByClustering } from './simplify';

/** One side of a plane: n·p < offset (below) or n·p > offset. */
export interface HalfSpace {
  normal: Vec3;
  offset: number;
  below: boolean;
}

/**
 * A plane through one piece (0 is the whole part). That piece keeps the side below the plane
 * (n·p < offset); the side above becomes a new piece at the end of the list.
 */
export interface Cut {
  piece: number;
  normal: Vec3;
  offset: number;
  /** The cross-section the cut leaves, mm²: the faces that get joined. */
  area: number;
}

export interface SplitPlan {
  reason: 'bed' | 'support';
  cuts: Cut[];
}

export interface SplitOptions {
  /** Where the user put forces on the part (its own frame). Cuts keep away from them. */
  loadPoints?: readonly Vec3[];
  /** 1 per triangle the user marked as visible. Cuts never cross those. */
  cosmeticMask?: Uint8Array;
}

export interface BedSplitOptions extends SplitOptions {
  bed: Bed;
}

/** Support over this share of the part's volume makes splitting worth a look. */
export const SUPPORT_SPLIT_SHARE = 0.25;

export const wantsSupportSplit = (supportVolume: number, partVolume: number): boolean =>
  supportVolume > SUPPORT_SPLIT_SHARE * partVolume;

/** The split for support is offered only when the pieces need half the support or less. */
export const halvesSupport = (whole: number, pieces: readonly number[]): boolean =>
  pieces.reduce((s, v) => s + v, 0) <= 0.5 * whole;

/** mm a cut keeps from a force. */
export const LOAD_CLEARANCE = 10;

/** Bigger meshes are planned on a simplified copy; the bed margin absorbs the difference. */
const PLAN_TRIANGLES = 20_000;
/** Places tried along each direction. */
const SAMPLES = 96;
/** No sliver pieces: at least this thick along the cut, mm and share of the length. */
const MIN_PIECE_MM = 5;
const MIN_PIECE_SHARE = 0.04;
/** Directions closer than this are the same direction. */
const SAME_AXIS_COS = Math.cos(10 * DEG);
/** Among cuts about as narrow, the one nearer the middle of where cutting works. */
const BALANCE = 0.05;
/** A neck is at most this share of the part on both sides of it. */
const NECK = 0.5;
/** mm a cut keeps from a face marked as visible. */
const MARK_CLEARANCE = 0.5;
/**
 * A piece lies steady when it is at most this many times taller than its shadow is wide: a
 * plate stood on its edge to squeeze onto the bed would wobble (settings.ts slows "tall" parts
 * down from the same figure).
 */
const STEADY = 3;

const AXES: Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
/** Directions whose extreme points stand in for a piece's hull: coarse to search, fine to confirm. */
const SEARCH_HULL = [...fibonacciSphere(96), ...AXES];
const EXACT_HULL = [...fibonacciSphere(256), ...AXES];

/** A welded copy of the mesh: unique vertices and three indices per triangle. */
interface Geometry {
  verts: Float64Array;
  tris: Uint32Array;
}

interface Context {
  a: Analysis;
  geo: Geometry;
  bed: Bed | null;
  hull: readonly Vec3[];
  downs: readonly Vec3[];
  marked: Float64Array;
  loads: readonly Vec3[];
}

/**
 * Ways a piece can lie: on its own cut face (tried first, when it's square to the part), on one
 * of the part's flat faces, or along the bed's axes as loaded (round parts have no flat face). A piece
 * that only fits standing on a corner, tilted through the printer, or stood tall on a thin
 * edge (STEADY), doesn't count: nobody wants to print it like that. The principal axes are left out on purpose: in an L they run
 * corner to corner.
 */
function lyingDowns(a: Analysis): Vec3[] {
  const out: Vec3[] = [];
  const add = (v: Vec3) => {
    if (out.every((o) => dot(o, v) < 0.9999)) out.push(v);
  };
  for (const f of a.flatFaces) add(f.normal);
  for (const v of AXES) add(v);
  return out;
}

/** The same context with the fine hull, to confirm a plan. */
const confirming = (ctx: Context): Context => ({ ...ctx, hull: EXACT_HULL });

const fullGeometry = new WeakMap<Analysis, Geometry>();

function geometryOf(positions: Float32Array): Geometry {
  const T = Math.floor(positions.length / 9);
  const { verts, index } = weld(positions, T, undefined);
  return { verts: Float64Array.from(verts), tris: index };
}

function planningGeometry(a: Analysis): Geometry {
  if (a.triangles <= PLAN_TRIANGLES) return exactGeometry(a);
  return geometryOf(
    simplifyByClustering({ positions: a.positions }, PLAN_TRIANGLES).mesh.positions,
  );
}

function exactGeometry(a: Analysis): Geometry {
  let g = fullGeometry.get(a);
  if (!g) {
    g = geometryOf(a.positions);
    fullGeometry.set(a, g);
  }
  return g;
}

function context(a: Analysis, opts: SplitOptions, bed: Bed | null, exact = false): Context {
  // Marked triangles as packed corners, to keep cuts off them in any direction.
  const mask = opts.cosmeticMask;
  const marked: number[] = [];
  if (mask)
    for (let t = 0; t < a.triangles; t++)
      if (mask[t]) for (let k = 0; k < 9; k++) marked.push(a.positions[t * 9 + k]);
  const ctx: Context = {
    a,
    geo: exact ? exactGeometry(a) : planningGeometry(a),
    bed,
    hull: SEARCH_HULL,
    downs: lyingDowns(a),
    marked: Float64Array.from(marked),
    loads: opts.loadPoints ?? [],
  };
  return exact ? confirming(ctx) : ctx;
}

/** The part's principal axes and the bed's, each once. */
function cutDirections(a: Analysis): Vec3[] {
  const out: Vec3[] = [];
  const all: Vec3[] = [...a.principalAxes, [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const d of all) {
    const n = normalize(d);
    if (out.every((o) => Math.abs(dot(o, n)) < SAME_AXIS_COS)) out.push(n);
  }
  return out;
}

const side = (h: HalfSpace, x: number, y: number, z: number): number => {
  const d = x * h.normal[0] + y * h.normal[1] + z * h.normal[2];
  return h.below ? h.offset - d : d - h.offset;
};

const inside = (region: readonly HalfSpace[], p: Vec3): boolean =>
  region.every((h) => side(h, p[0], p[1], p[2]) >= 0);

/** Every corner of the piece (x, y, z packed): its vertices and where the planes cut it. */
function regionPoints(g: Geometry, region: readonly HalfSpace[]): Float64Array {
  const V = g.verts;
  const nv = V.length / 3;
  if (region.length === 0) return V;
  const dist = region.map((h) => {
    const d = new Float64Array(nv);
    for (let v = 0; v < nv; v++) d[v] = side(h, V[v * 3], V[v * 3 + 1], V[v * 3 + 2]);
    return d;
  });
  const out: number[] = [];
  const isIn = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    if (dist.every((d) => d[v] >= 0)) {
      isIn[v] = 1;
      out.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]);
    }
  }
  const T = g.tris.length / 3;
  for (let t = 0; t < T; t++) {
    const i0 = g.tris[t * 3];
    const i1 = g.tris[t * 3 + 1];
    const i2 = g.tris[t * 3 + 2];
    if (isIn[i0] && isIn[i1] && isIn[i2]) continue;
    if (dist.some((d) => d[i0] < 0 && d[i1] < 0 && d[i2] < 0)) continue;
    // Clip the triangle to every half-space (Sutherland–Hodgman) and keep the new corners.
    let poly: Vec3[] = [i0, i1, i2].map((i): Vec3 => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]]);
    for (const h of region) {
      const next: Vec3[] = [];
      for (let k = 0; k < poly.length; k++) {
        const p = poly[k];
        const q = poly[(k + 1) % poly.length];
        const dp = side(h, p[0], p[1], p[2]);
        const dq = side(h, q[0], q[1], q[2]);
        if (dp >= 0) next.push(p);
        if (dp >= 0 !== dq >= 0) {
          const s = dp / (dp - dq);
          next.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, p[2] + (q[2] - p[2]) * s]);
        }
      }
      poly = next;
      if (poly.length === 0) break;
    }
    for (const p of poly) out.push(p[0], p[1], p[2]);
  }
  return Float64Array.from(out);
}

/** Does some way of laying these points down fit the bed? Cut faces down are tried first. */
function fitsSomeWay(pts: Float64Array, bed: Bed, downs: readonly Vec3[]): boolean {
  const n = pts.length / 3;
  if (n === 0) return true;
  for (const d of downs) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const h = -(pts[i * 3] * d[0] + pts[i * 3 + 1] * d[1] + pts[i * 3 + 2] * d[2]);
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    if (hi - lo > bed.z + 1e-6) continue;
    const [e1, e2] = perpendicularBasis([-d[0], -d[1], -d[2]]);
    const [bedLong, bedShort] = shadowRectangle(pts, e1, e2);
    if (hi - lo > STEADY * bedShort) continue;
    if (fitsBed({ bedLong, bedShort, buildHeight: hi - lo }, bed)) return true;
  }
  return false;
}

function fits(ctx: Context, region: readonly HalfSpace[]): boolean {
  if (!ctx.bed) return true;
  const pts = extremePoints(regionPoints(ctx.geo, region), ctx.hull);
  // A cut face is a base only when it's square to the part (a mitre would lean the piece).
  const caps = region
    .map((h): Vec3 => (h.below ? h.normal : [-h.normal[0], -h.normal[1], -h.normal[2]]))
    .filter((c) => ctx.downs.some((d) => Math.abs(dot(c, d)) > SAME_AXIS_COS));
  return fitsSomeWay(pts, ctx.bed, [...caps, ...ctx.downs]);
}

/** Cross-sections along one direction, through the part or through one piece of it. */
interface Profile {
  normal: Vec3;
  /** Where each cut could go (n·p). */
  t: Float64Array;
  /** mm² of the cross-section there. */
  area: Float64Array;
  /** 1 where a cut may go: not a sliver, not across a marked face, not next to a force. */
  allowed: Uint8Array;
  lo: number;
  hi: number;
}

/** `base` is at most one half-space: the piece the cut goes through. */
function profile(ctx: Context, n: Vec3, base: readonly HalfSpace[]): Profile | null {
  const pts = regionPoints(ctx.geo, base);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const d = pts[i] * n[0] + pts[i + 1] * n[1] + pts[i + 2] * n[2];
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  const extent = hi - lo;
  const minPiece = Math.max(MIN_PIECE_MM, MIN_PIECE_SHARE * extent);
  if (!(extent > 2 * minPiece)) return null;
  const K = SAMPLES;
  const step = extent / K;
  const count = K - 1;
  const t = new Float64Array(count);
  for (let k = 0; k < count; k++) t[k] = lo + (k + 1) * step;

  // The piece's own plane, when the section has to be clipped to it.
  const h = base[0];
  const c = h ? dot(h.normal, n) : 0;
  const clip = h !== undefined && 1 - c * c > 1e-6;
  const com = ctx.a.centerOfMass;

  const area = new Float64Array(count);
  const V = ctx.geo.verts;
  const tris = ctx.geo.tris;
  const T = tris.length / 3;
  const P: Vec3[] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const d = [0, 0, 0];
  for (let tri = 0; tri < T; tri++) {
    let dmin = Infinity;
    let dmax = -Infinity;
    for (let j = 0; j < 3; j++) {
      const i = tris[tri * 3 + j];
      P[j] = [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
      d[j] = dot(P[j], n);
      dmin = Math.min(dmin, d[j]);
      dmax = Math.max(dmax, d[j]);
    }
    // Planes with dmin < t ≤ dmax cross this triangle.
    const k0 = Math.max(0, Math.floor((dmin - lo) / step));
    const k1 = Math.min(count - 1, Math.floor((dmax - lo) / step) - 1);
    if (k1 < k0) continue;
    const N = cross(
      [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]],
      [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]],
    );
    const along = cross(n, N);
    for (let k = k0; k <= k1; k++) {
      const tk = t[k];
      if (!(dmin < tk && tk <= dmax)) continue;
      const hits: Vec3[] = [];
      for (let j = 0; j < 3; j++) {
        const a = j;
        const b = (j + 1) % 3;
        if (d[a] >= tk !== d[b] >= tk) {
          const s = (tk - d[a]) / (d[b] - d[a]);
          hits.push([
            P[a][0] + (P[b][0] - P[a][0]) * s,
            P[a][1] + (P[b][1] - P[a][1]) * s,
            P[a][2] + (P[b][2] - P[a][2]) * s,
          ]);
        }
      }
      if (hits.length !== 2) continue;
      let [p, q] = hits;
      if (dot([q[0] - p[0], q[1] - p[1], q[2] - p[2]], along) < 0) [p, q] = [q, p];
      // Origin on the line where the two planes meet: the edge the clip adds there adds
      // no area, so the open contour still measures the clipped section.
      let o: Vec3 = com;
      if (clip) {
        const sp = side(h, p[0], p[1], p[2]);
        const sq = side(h, q[0], q[1], q[2]);
        if (sp < 0 && sq < 0) continue;
        if (sp < 0 || sq < 0) {
          const s = sp / (sp - sq);
          const m: Vec3 = [
            p[0] + (q[0] - p[0]) * s,
            p[1] + (q[1] - p[1]) * s,
            p[2] + (q[2] - p[2]) * s,
          ];
          if (sp < 0) p = m;
          else q = m;
        }
        const det = 1 - c * c;
        const al = (h.offset - c * tk) / det;
        const be = (tk - c * h.offset) / det;
        o = [
          al * h.normal[0] + be * n[0],
          al * h.normal[1] + be * n[1],
          al * h.normal[2] + be * n[2],
        ];
      }
      const u: Vec3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
      const w: Vec3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
      area[k] += 0.5 * dot(cross(u, w), n);
    }
  }
  for (let k = 0; k < count; k++) area[k] = Math.abs(area[k]);

  const allowed = new Uint8Array(count);
  for (let k = 0; k < count; k++)
    allowed[k] = t[k] - lo >= minPiece && hi - t[k] >= minPiece ? 1 : 0;
  const block = (from: number, to: number) => {
    for (let k = 0; k < count; k++) if (t[k] >= from && t[k] <= to) allowed[k] = 0;
  };
  const M = ctx.marked;
  for (let i = 0; i < M.length; i += 9) {
    const centroid: Vec3 = [
      (M[i] + M[i + 3] + M[i + 6]) / 3,
      (M[i + 1] + M[i + 4] + M[i + 7]) / 3,
      (M[i + 2] + M[i + 5] + M[i + 8]) / 3,
    ];
    if (!inside(base, centroid)) continue;
    let mn = Infinity;
    let mx = -Infinity;
    for (let j = 0; j < 9; j += 3) {
      const dd = M[i + j] * n[0] + M[i + j + 1] * n[1] + M[i + j + 2] * n[2];
      mn = Math.min(mn, dd);
      mx = Math.max(mx, dd);
    }
    block(mn - MARK_CLEARANCE, mx + MARK_CLEARANCE);
  }
  for (const p of ctx.loads) {
    if (!inside(base, p)) continue;
    const dd = dot(p, n);
    block(dd - LOAD_CLEARANCE + 1e-9, dd + LOAD_CLEARANCE - 1e-9);
  }
  return { normal: n, t, area, allowed, lo, hi };
}

interface Choice {
  k: number;
  offset: number;
  area: number;
  score: number;
}

/** The narrowest allowed cut between two places, nearer the middle when it's a tie. */
function narrowest(p: Profile, from: number, to: number): Choice | null {
  let maxArea = 0;
  for (const v of p.area) maxArea = Math.max(maxArea, v);
  if (maxArea <= 0) return null;
  const mid = (p.t[from] + p.t[to]) / 2;
  const half = (p.hi - p.lo) / 2;
  let best: Choice | null = null;
  for (let k = from; k <= to; k++) {
    if (!p.allowed[k]) continue;
    const score = p.area[k] / maxArea + (BALANCE * Math.abs(p.t[k] - mid)) / half;
    if (!best || score < best.score) best = { k, offset: p.t[k], area: p.area[k], score };
  }
  return best;
}

const below = (p: Profile, k: number): HalfSpace => ({
  normal: p.normal,
  offset: p.t[k],
  below: true,
});
const above = (p: Profile, k: number): HalfSpace => ({
  normal: p.normal,
  offset: p.t[k],
  below: false,
});

/** The last place where the side below still fits (it only grows), or −1. */
function lastFittingBelow(ctx: Context, p: Profile, base: readonly HalfSpace[]): number {
  const n = p.t.length;
  const ok = (k: number) => fits(ctx, [...base, below(p, k)]);
  if (!ok(0)) return -1;
  if (ok(n - 1)) return n - 1;
  let a = 0;
  let b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (ok(m)) a = m;
    else b = m;
  }
  return a;
}

/** The first place from which the side above fits (it only shrinks), within [0, limit], or −1. */
function firstFittingAbove(
  ctx: Context,
  p: Profile,
  base: readonly HalfSpace[],
  limit: number,
): number {
  const ok = (k: number) => fits(ctx, [...base, above(p, k)]);
  if (!ok(limit)) return -1;
  if (ok(0)) return 0;
  let a = 0;
  let b = limit;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (ok(m)) b = m;
    else a = m;
  }
  return b;
}

/** The best single cut of a piece along a profile with both sides fitting, or null. */
function bestCut(ctx: Context, p: Profile, base: readonly HalfSpace[]): Choice | null {
  const last = lastFittingBelow(ctx, p, base);
  if (last < 0) return null;
  const first = firstFittingAbove(ctx, p, base, last);
  if (first < 0) return null;
  return narrowest(p, first, last);
}

/** Where to cut so that one side fits by itself: its biggest version, and its narrowest. */
function oneSideCuts(ctx: Context, p: Profile, keepBelow: boolean): Choice[] {
  const n = p.t.length;
  let from: number;
  let to: number;
  if (keepBelow) {
    const last = lastFittingBelow(ctx, p, []);
    if (last < 0) return [];
    [from, to] = [0, last];
  } else {
    const first = firstFittingAbove(ctx, p, [], n - 1);
    if (first < 0) return [];
    [from, to] = [first, n - 1];
  }
  const out: Choice[] = [];
  // The biggest piece that fits leaves the least for the other two.
  const edge = keepBelow ? to : from;
  for (let k = edge; keepBelow ? k >= from : k <= to; k += keepBelow ? -1 : 1) {
    if (p.allowed[k]) {
      out.push({ k, offset: p.t[k], area: p.area[k], score: 0 });
      break;
    }
  }
  const narrow = narrowest(p, from, to);
  if (narrow && !out.some((c) => c.k === narrow.k)) out.push(narrow);
  let maxArea = 0;
  for (const v of p.area) maxArea = Math.max(maxArea, v);
  return out.map((c) => ({ ...c, score: c.area / maxArea }));
}

/** The pieces a plan makes, each as the sides of the planes it keeps. */
export function pieceRegions(plan: SplitPlan): HalfSpace[][] {
  const regions: HalfSpace[][] = [[]];
  for (const c of plan.cuts) {
    const base = regions[c.piece];
    regions[c.piece] = [...base, { normal: c.normal, offset: c.offset, below: true }];
    regions.push([...base, { normal: c.normal, offset: c.offset, below: false }]);
  }
  return regions;
}

/** Does this piece of the part fit the bed some way? Checked on the full mesh. */
export function pieceFits(a: Analysis, region: readonly HalfSpace[], bed: Bed): boolean {
  return fits(context(a, {}, bed, true), region);
}

const confirmed = (exact: Context, plan: SplitPlan): boolean =>
  pieceRegions(plan).every((r) => fits(exact, r));

/**
 * How to cut a part that doesn't fit the bed: a plan with no cuts if it fits whole, one or two
 * cuts otherwise, or null when three pieces aren't enough (or every place to cut is ruled out).
 */
export function planBedSplit(a: Analysis, opts: BedSplitOptions): SplitPlan | null {
  const ctx = context(a, opts, opts.bed);
  const exact = confirming(ctx);
  if (fits(exact, [])) return { reason: 'bed', cuts: [] };

  const dirs = cutDirections(a);
  const profiles = dirs.map((n) => profile(ctx, n, []));

  const twos: { plan: SplitPlan; score: number }[] = [];
  for (const p of profiles) {
    if (!p) continue;
    const c = bestCut(ctx, p, []);
    if (c)
      twos.push({
        plan: {
          reason: 'bed',
          cuts: [{ piece: 0, normal: p.normal, offset: c.offset, area: c.area }],
        },
        score: c.score,
      });
  }
  twos.sort((x, y) => x.score - y.score);
  for (const { plan } of twos) if (confirmed(exact, plan)) return plan;

  const threes: { plan: SplitPlan; score: number }[] = [];
  for (const p1 of profiles) {
    if (!p1) continue;
    for (const keepBelow of [true, false]) {
      for (const c1 of oneSideCuts(ctx, p1, keepBelow)) {
        const rest: HalfSpace = { normal: p1.normal, offset: c1.offset, below: !keepBelow };
        const first: Cut = { piece: 0, normal: p1.normal, offset: c1.offset, area: c1.area };
        for (const n2 of dirs) {
          const p2 = profile(ctx, n2, [rest]);
          if (!p2) continue;
          const c2 = bestCut(ctx, p2, [rest]);
          if (!c2) continue;
          // The rest is piece 1 (above) when the side below is kept, else piece 0.
          const second: Cut = {
            piece: keepBelow ? 1 : 0,
            normal: n2,
            offset: c2.offset,
            area: c2.area,
          };
          threes.push({
            plan: { reason: 'bed', cuts: [first, second] },
            score: c1.score + c2.score,
          });
        }
      }
    }
  }
  threes.sort((x, y) => x.score - y.score);
  for (const { plan } of threes) if (confirmed(exact, plan)) return plan;
  return null;
}

/**
 * Single cuts through real narrowings of the part, best first: candidates for the split that
 * saves support. Whether one does save half of it is for the search per piece to say.
 */
export function neckCuts(a: Analysis, opts: SplitOptions = {}, max = 3): SplitPlan[] {
  const ctx = context(a, opts, null);
  const found: { cut: Cut; score: number }[] = [];
  for (const n of cutDirections(a)) {
    const p = profile(ctx, n, []);
    if (!p) continue;
    const count = p.t.length;
    const left = new Float64Array(count);
    const right = new Float64Array(count);
    for (let k = 1; k < count; k++) left[k] = Math.max(left[k - 1], p.area[k - 1]);
    for (let k = count - 2; k >= 0; k--) right[k] = Math.max(right[k + 1], p.area[k + 1]);
    const isNeck = (k: number) => {
      const ref = Math.min(left[k], right[k]);
      return p.allowed[k] === 1 && ref > 0 && p.area[k] <= NECK * ref;
    };
    // A neck usually runs over several places: one cut, in the middle of its narrowest run.
    for (let k = 0; k < count; k++) {
      if (!isNeck(k)) continue;
      let end = k;
      while (end + 1 < count && isNeck(end + 1)) end++;
      let least = Infinity;
      for (let j = k; j <= end; j++) least = Math.min(least, p.area[j]);
      const run: number[] = [];
      for (let j = k; j <= end; j++) if (p.area[j] <= least * 1.02 + 1e-9) run.push(j);
      const at = run[run.length >> 1];
      const ref = Math.min(left[at], right[at]);
      found.push({
        cut: { piece: 0, normal: n, offset: p.t[at], area: p.area[at] },
        score: p.area[at] / ref,
      });
      k = end;
    }
  }
  found.sort((x, y) => x.score - y.score);
  return found.slice(0, max).map((f) => ({ reason: 'support', cuts: [f.cut] }));
}
