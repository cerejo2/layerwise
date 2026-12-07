/**
 * A small modelling kit for building test parts in code: polygons with holes, extrusions,
 * solids of revolution and an open box. Every builder returns a closed, consistently wound
 * triangle soup (outward normals), so the parts behave like clean CAD exports.
 * Units are mm; Z is up.
 */
import type { Mat3, Vec3 } from './math';
import { mulMat3Vec, DEG } from './math';
import type { Mesh } from './mesh';

/** A 2D point. In `extrudeZ` it is (x, y); in `revolve` it is (r, z). */
export type Pt = readonly [number, number];
type P3 = readonly [number, number, number];

function pushTri(out: number[], a: P3, b: P3, c: P3): void {
  out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

// ---------------------------------------------------------------------------------------------
// Polygons

/** Twice the signed area: positive when the polygon runs counter-clockwise. */
export function signedArea2(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s;
}

export const ccw = (poly: readonly Pt[]): Pt[] =>
  signedArea2(poly) >= 0 ? [...poly] : [...poly].reverse();
export const cw = (poly: readonly Pt[]): Pt[] =>
  signedArea2(poly) <= 0 ? [...poly] : [...poly].reverse();

/** A circle as an n-gon, counter-clockwise. */
export function circle(r: number, n: number, cx = 0, cy = 0, phaseDeg = 0): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = phaseDeg * DEG + (2 * Math.PI * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

export function rect(x0: number, y0: number, x1: number, y1: number): Pt[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** A rectangle with rounded corners (r ≤ half the short side), counter-clockwise. */
export function roundedRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  segments = 6,
): Pt[] {
  const corners: [number, number, number][] = [
    [x1 - r, y0 + r, -90],
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 90],
    [x0 + r, y0 + r, 180],
  ];
  const out: Pt[] = [];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= segments; i++) {
      const a = (start + (90 * i) / segments) * DEG;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return dedupe(out);
}

/** A slot (stadium) from (x0, y) to (x1, y), width 2r. */
export function slot(x0: number, x1: number, y: number, r: number, segments = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= segments; i++) out.push(polar(x1, y, r, -90 + (180 * i) / segments));
  for (let i = 0; i <= segments; i++) out.push(polar(x0, y, r, 90 + (180 * i) / segments));
  return out;
}

/** A regular polygon given the distance across flats (a hex nut is 6 sides). */
export function regularPolygon(sides: number, acrossFlats: number, cx = 0, cy = 0): Pt[] {
  const R = acrossFlats / 2 / Math.cos(Math.PI / sides);
  return circle(R, sides, cx, cy, 180 / sides);
}

export function arc(
  cx: number,
  cy: number,
  r: number,
  fromDeg: number,
  toDeg: number,
  steps: number,
): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++)
    out.push(polar(cx, cy, r, fromDeg + ((toDeg - fromDeg) * i) / steps));
  return out;
}

const polar = (cx: number, cy: number, r: number, deg: number): Pt => [
  cx + r * Math.cos(deg * DEG),
  cy + r * Math.sin(deg * DEG),
];

function dedupe(poly: Pt[]): Pt[] {
  return poly.filter((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9;
  });
}

/** Mirror a profile top-to-bottom inside height h, keeping it counter-clockwise. */
export function flipVertical(poly: readonly Pt[], h: number): Pt[] {
  return poly.map((p): Pt => [p[0], h - p[1]]).reverse();
}

// ---------------------------------------------------------------------------------------------
// Triangulation (ear clipping, holes joined to the outline by bridges)

const cross2 = (o: Pt, a: Pt, b: Pt): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function inTriangle(p: Pt, a: Pt, b: Pt, c: Pt): boolean {
  return cross2(a, b, p) >= 0 && cross2(b, c, p) >= 0 && cross2(c, a, p) >= 0;
}

const same = (p: Pt, q: Pt): boolean => p[0] === q[0] && p[1] === q[1];

/**
 * Triangulates a polygon with holes. The outline may run either way, as may the holes.
 * Returns the points (outline first, then each hole) and counter-clockwise index triples.
 */
export function triangulatePolygon(
  outline: readonly Pt[],
  holes: readonly (readonly Pt[])[] = [],
): { points: Pt[]; triangles: [number, number, number][] } {
  const outer = ccw(outline);
  const points: Pt[] = [...outer];
  let ring = outer.map((_, i) => i);

  // Join holes from the right-most one inwards (Eberly, "Triangulation by ear clipping").
  const hs = holes.map((h) => {
    const start = points.length;
    const poly = cw(h);
    points.push(...poly);
    return poly.map((_, i) => start + i);
  });
  hs.sort((a, b) => maxX(points, b) - maxX(points, a));
  for (const hole of hs) ring = bridge(points, ring, hole);

  return { points, triangles: earClip(points, ring) };
}

function maxX(points: Pt[], idx: number[]): number {
  return Math.max(...idx.map((i) => points[i][0]));
}

/**
 * Splices `hole` into `ring` through a bridge from the hole's right-most vertex M to the
 * closest ring vertex it can see. Holes go in from right to left, so a bridge that runs to the
 * right of M can't cross a hole that isn't joined yet. Bridge seams repeat vertices; the wedge
 * test picks the copy whose corner actually opens towards M.
 */
function bridge(points: Pt[], ring: number[], hole: number[]): number[] {
  let hm = 0;
  for (let k = 1; k < hole.length; k++) if (points[hole[k]][0] > points[hole[hm]][0]) hm = k;
  const M = points[hole[hm]];

  const order = ring
    .map((_, k) => k)
    .filter((k) => points[ring[k]][0] >= M[0])
    .sort((a, b) => dist2(points[ring[a]], M) - dist2(points[ring[b]], M));

  for (const k of order) {
    const v = points[ring[k]];
    const prev = points[ring[(k + ring.length - 1) % ring.length]];
    const next = points[ring[(k + 1) % ring.length]];
    if (!opensTowards(prev, v, next, M)) continue;
    if (crossesRing(points, ring, M, v)) continue;
    const rotated = [...hole.slice(hm), ...hole.slice(0, hm)];
    return [...ring.slice(0, k + 1), ...rotated, rotated[0], ring[k], ...ring.slice(k + 1)];
  }
  throw new Error('A hole is not inside the outline.');
}

const dist2 = (a: Pt, b: Pt): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** Does the corner prev → v → next (inside on the left) open towards m? */
function opensTowards(prev: Pt, v: Pt, next: Pt, m: Pt): boolean {
  const leftOfIn = cross2(prev, v, m) > 0;
  const leftOfOut = cross2(v, next, m) > 0;
  return cross2(prev, v, next) > 0 ? leftOfIn && leftOfOut : leftOfIn || leftOfOut;
}

/** Does segment m–v cross any ring edge that doesn't touch either end? */
function crossesRing(points: Pt[], ring: number[], m: Pt, v: Pt): boolean {
  for (let k = 0; k < ring.length; k++) {
    const a = points[ring[k]];
    const b = points[ring[(k + 1) % ring.length]];
    if (same(a, v) || same(b, v) || same(a, m) || same(b, m)) continue;
    const d1 = cross2(m, v, a);
    const d2 = cross2(m, v, b);
    const d3 = cross2(a, b, m);
    const d4 = cross2(a, b, v);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)))
      return true;
    // An edge end point lying on the bridge blocks it too.
    if (d1 === 0 && onSegment(m, v, a)) return true;
    if (d2 === 0 && onSegment(m, v, b)) return true;
  }
  return false;
}

function onSegment(p: Pt, q: Pt, r: Pt): boolean {
  return (
    Math.min(p[0], q[0]) <= r[0] &&
    r[0] <= Math.max(p[0], q[0]) &&
    Math.min(p[1], q[1]) <= r[1] &&
    r[1] <= Math.max(p[1], q[1])
  );
}

function earClip(points: Pt[], ring: number[]): [number, number, number][] {
  const idx = [...ring];
  const out: [number, number, number][] = [];
  const eps = 1e-12;
  while (idx.length > 3) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length];
      const i1 = idx[k];
      const i2 = idx[(k + 1) % idx.length];
      const a = points[i0];
      const b = points[i1];
      const c = points[i2];
      if (cross2(a, b, c) <= eps) continue; // reflex or flat corner
      let blocked = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        const p = points[j];
        if (same(p, a) || same(p, b) || same(p, c)) continue;
        if (inTriangle(p, a, b, c)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      out.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // Only zero-area corners left (bridge seams, collinear points): drop one and go on.
      const k = idx.findIndex((_, k2) => {
        const a = points[idx[(k2 + idx.length - 1) % idx.length]];
        const b = points[idx[k2]];
        const c = points[idx[(k2 + 1) % idx.length]];
        return Math.abs(cross2(a, b, c)) <= 1e-9;
      });
      if (k < 0) throw new Error('Could not triangulate the polygon (is it self-intersecting?).');
      idx.splice(k, 1);
    }
  }
  const [i0, i1, i2] = idx;
  if (cross2(points[i0], points[i1], points[i2]) > eps) out.push([i0, i1, i2]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Solids

/** Side walls of one ring between z0 and z1. Outline counter-clockwise, holes clockwise. */
function walls(out: number[], ring: readonly Pt[], z0: number, z1: number): void {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    pushTri(out, [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1]);
    pushTri(out, [p[0], p[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
  }
}

/** A flat face at height z, facing +z (`up`) or −z. */
function cap(
  out: number[],
  outline: readonly Pt[],
  holes: readonly (readonly Pt[])[],
  z: number,
  up: boolean,
): void {
  const { points, triangles } = triangulatePolygon(outline, holes);
  for (const [a, b, c] of triangles) {
    const pa: P3 = [points[a][0], points[a][1], z];
    const pb: P3 = [points[b][0], points[b][1], z];
    const pc: P3 = [points[c][0], points[c][1], z];
    if (up) pushTri(out, pa, pb, pc);
    else pushTri(out, pa, pc, pb);
  }
}

/** Extrudes an x–y outline (with optional holes) from z0 up to z0 + height. */
export function extrudeZ(
  outline: readonly Pt[],
  holes: readonly (readonly Pt[])[],
  height: number,
  z0 = 0,
): Mesh {
  const out: number[] = [];
  const o = ccw(outline);
  const hs = holes.map((h) => cw(h));
  cap(out, o, hs, z0, false);
  cap(out, o, hs, z0 + height, true);
  walls(out, o, z0, z0 + height);
  for (const h of hs) walls(out, h, z0, z0 + height);
  return { positions: Float32Array.from(out) };
}

/**
 * Spins an (r, z) profile around the z axis. The profile is a closed polygon in the r ≥ 0
 * half-plane, counter-clockwise; points on the axis (r = 0) close the solid there.
 */
export function revolve(profile: readonly Pt[], segments: number): Mesh {
  // Snap points that are on the axis up to rounding (cos 90° ≠ 0 in floating point).
  const prof = ccw(profile.map((p): Pt => [Math.abs(p[0]) < 1e-9 ? 0 : p[0], p[1]]));
  const out: number[] = [];
  const at = (p: Pt, k: number): P3 => {
    // k % segments: the last seam reuses the first column exactly, so the solid closes.
    const a = (2 * Math.PI * (k % segments)) / segments;
    return [p[0] * Math.cos(a), p[0] * Math.sin(a), p[1]];
  };
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i];
    const b = prof[(i + 1) % prof.length];
    if (a[0] === 0 && b[0] === 0) continue; // along the axis: no surface
    for (let k = 0; k < segments; k++) {
      if (a[0] !== 0) pushTri(out, at(a, k), at(a, k + 1), at(b, k + 1));
      if (b[0] !== 0) pushTri(out, at(a, k), at(b, k + 1), at(b, k));
    }
  }
  return { positions: Float32Array.from(out) };
}

/**
 * A box open at the top: outside w × d × h, walls `wall` thick, a floor `floor` thick.
 * One closed surface (outside, rim, inside), like a CAD enclosure.
 */
export function openBox(w: number, d: number, h: number, wall: number, floor: number): Mesh {
  const outer = rect(0, 0, w, d);
  const inner = rect(wall, wall, w - wall, d - wall);
  const out: number[] = [];
  cap(out, outer, [], 0, false); // bottom
  walls(out, outer, 0, h); // outside
  cap(out, outer, [inner], h, true); // rim
  walls(out, cw(inner), floor, h); // inside walls, facing the pocket
  cap(out, inner, [], floor, true); // inside floor
  return { positions: Float32Array.from(out) };
}

// ---------------------------------------------------------------------------------------------
// Placing parts

export function rotationX(deg: number): Mat3 {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

export function rotationY(deg: number): Mat3 {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

export function rotationZ(deg: number): Mat3 {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

/** p ↦ R·p + t. R must be a rotation (a reflection would turn the part inside out). */
export function transformMesh(mesh: Mesh, R: Mat3, t: Vec3 = [0, 0, 0]): Mesh {
  const src = mesh.positions;
  const dst = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const p = mulMat3Vec(R, [src[i], src[i + 1], src[i + 2]]);
    dst[i] = p[0] + t[0];
    dst[i + 1] = p[1] + t[1];
    dst[i + 2] = p[2] + t[2];
  }
  return { positions: dst };
}

/** Joins separate shells into one file (like an STL with several bodies). */
export function mergeMeshes(...meshes: Mesh[]): Mesh {
  const total = meshes.reduce((n, m) => n + m.positions.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const m of meshes) {
    out.set(m.positions, o);
    o += m.positions.length;
  }
  return { positions: out };
}
