/**
 * Built-in sample parts: the Showroom's "try it without a file" set, and the engine's test
 * fixtures. Each one shows a classic orientation lesson. Units are mm; the bed is z = 0.
 */
import type { Mesh } from './mesh';
import type { Load } from './metrics';

type P3 = readonly [number, number, number];
/** A profile point in the x–z plane. */
export type P2 = readonly [number, number];

function pushTri(out: number[], a: P3, b: P3, c: P3): void {
  out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

/** Quad a-b-c-d, counter-clockwise seen from outside. */
function pushQuad(out: number[], a: P3, b: P3, c: P3, d: P3): void {
  pushTri(out, a, b, c);
  pushTri(out, a, c, d);
}

/** An axis-aligned box from (0, 0, 0) to (w, d, h). */
export function box(w: number, d: number, h: number): Mesh {
  const out: number[] = [];
  pushQuad(out, [0, 0, 0], [0, d, 0], [w, d, 0], [w, 0, 0]); // bottom, −z
  pushQuad(out, [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]); // top, +z
  pushQuad(out, [0, 0, 0], [w, 0, 0], [w, 0, h], [0, 0, h]); // front, −y
  pushQuad(out, [0, d, 0], [0, d, h], [w, d, h], [w, d, 0]); // back, +y
  pushQuad(out, [0, 0, 0], [0, 0, h], [0, d, h], [0, d, 0]); // left, −x
  pushQuad(out, [w, 0, 0], [w, d, 0], [w, d, h], [w, 0, h]); // right, +x
  return { positions: Float32Array.from(out) };
}

const cross2 = (o: P2, a: P2, b: P2): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function inTriangle(p: P2, a: P2, b: P2, c: P2): boolean {
  return cross2(a, b, p) >= 0 && cross2(b, c, p) >= 0 && cross2(c, a, p) >= 0;
}

/** Ear clipping for a simple counter-clockwise polygon. Returns index triples. */
export function triangulate(poly: readonly P2[]): [number, number, number][] {
  const idx = poly.map((_, i) => i);
  const out: [number, number, number][] = [];
  while (idx.length > 3) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length];
      const i1 = idx[k];
      const i2 = idx[(k + 1) % idx.length];
      const a = poly[i0];
      const b = poly[i1];
      const c = poly[i2];
      if (cross2(a, b, c) <= 1e-12) continue; // reflex or collinear corner
      if (idx.some((j) => j !== i0 && j !== i1 && j !== i2 && inTriangle(poly[j], a, b, c)))
        continue;
      out.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error('The profile is not a simple counter-clockwise polygon.');
  }
  out.push([idx[0], idx[1], idx[2]]);
  return out;
}

/**
 * Extrudes a profile drawn in the x–z plane (counter-clockwise, x right, z up) along +y.
 * The result is a closed solid with outward normals.
 */
export function extrudeProfile(profile: readonly P2[], depth: number): Mesh {
  const out: number[] = [];
  const at = (p: P2, y: number): P3 => [p[0], y, p[1]];
  for (const [i0, i1, i2] of triangulate(profile)) {
    pushTri(out, at(profile[i0], 0), at(profile[i1], 0), at(profile[i2], 0)); // faces −y
    pushTri(out, at(profile[i0], depth), at(profile[i2], depth), at(profile[i1], depth)); // faces +y
  }
  for (let i = 0; i < profile.length; i++) {
    const p = profile[i];
    const q = profile[(i + 1) % profile.length];
    pushQuad(out, at(p, 0), at(p, depth), at(q, depth), at(q, 0));
  }
  return { positions: Float32Array.from(out) };
}

/** A T: a 10 mm stem under a 30 mm bar. Upright, both wings overhang the bed. */
export const T_PROFILE: readonly P2[] = [
  [10, 0],
  [20, 0],
  [20, 20],
  [30, 20],
  [30, 30],
  [0, 30],
  [0, 20],
  [10, 20],
];

/** A J-hook: a tall stem, a foot and a lip. Whatever hangs on it pulls along −z. */
export const HOOK_PROFILE: readonly P2[] = [
  [0, 0],
  [30, 0],
  [30, 25],
  [20, 25],
  [20, 10],
  [10, 10],
  [10, 60],
  [0, 60],
];

/** An L-bracket, 8 mm thick. */
export const BRACKET_PROFILE: readonly P2[] = [
  [0, 0],
  [40, 0],
  [40, 8],
  [8, 8],
  [8, 40],
  [0, 40],
];

/** A bridge: two legs and a deck. Upright, the deck's underside is a 20 mm flat overhang. */
export const BRIDGE_PROFILE: readonly P2[] = [
  [0, 0],
  [10, 0],
  [10, 15],
  [30, 15],
  [30, 0],
  [40, 0],
  [40, 25],
  [0, 25],
];

export type SamplePartId = 'tbar' | 'hook' | 'bracket' | 'bridge' | 'rod';

export interface SamplePart {
  id: SamplePartId;
  build: () => Mesh;
  /** Loads the part is designed for, in its own frame. */
  loads?: Load[];
}

export const SAMPLE_PARTS: readonly SamplePart[] = [
  { id: 'tbar', build: () => extrudeProfile(T_PROFILE, 10) },
  { id: 'hook', build: () => extrudeProfile(HOOK_PROFILE, 12), loads: [{ direction: [0, 0, -1] }] },
  { id: 'bracket', build: () => extrudeProfile(BRACKET_PROFILE, 20) },
  { id: 'bridge', build: () => extrudeProfile(BRIDGE_PROFILE, 15) },
  { id: 'rod', build: () => box(10, 10, 80) },
];
