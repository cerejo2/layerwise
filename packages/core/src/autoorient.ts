/**
 * A stand-in for a slicer's "auto-orient" button, as the benchmark's opponent.
 *
 * Slicer auto-orient (PrusaSlicer, OrcaSlicer, Cura plugins) descends from Tweaker-3
 * (Schranz, 2016): try the part's flat faces and the axes, score each pose by how much area
 * overhangs against how much rests on the bed, keep the lowest. This module follows that
 * recipe. The target function has Tweaker-3's shape; the constants are ours. It knows nothing
 * about goals: it always minimises "unprintability", which is the point of the comparison.
 */
import { DEG, angleDeg, normalize, type Vec3 } from './math';
import type { Analysis } from './mesh';

export interface ReferenceOptions {
  /** Default 45°. */
  overhangAngleDeg?: number;
}

export interface ReferenceTerms {
  /** mm² on the bed. */
  bottom: number;
  /** mm², each overhanging triangle weighted by how squarely it faces down. */
  overhang: number;
  /** mm, outline of the bed contact (a longer outline peels more easily). */
  contour: number;
}

export interface ReferenceResult {
  down: Vec3;
  unprintability: number;
  terms: ReferenceTerms;
  /** Poses it tried. */
  tried: number;
}

const CONTACT_COS = -0.9999;
const CONTOUR_WEIGHT = 0.5;
const BOTTOM_FLOOR = 0.01; // × surface area, so a pose with no flat contact isn't infinitely bad
const SAME_DEG = 1;

export function referenceTerms(a: Analysis, down: Vec3, overhangDeg = 45): ReferenceTerms {
  const d = normalize(down);
  const up: Vec3 = [-d[0], -d[1], -d[2]];
  const P = a.positions;
  const N = a.normals;
  const T = a.triangles;
  const sinT = Math.sin(overhangDeg * DEG);
  const eps = Math.max(1e-3, 1e-4 * a.diagonal);

  let hmin = Infinity;
  for (let v = 0; v < T * 3; v++) {
    const h = P[v * 3] * up[0] + P[v * 3 + 1] * up[1] + P[v * 3 + 2] * up[2];
    if (h < hmin) hmin = h;
  }

  let bottom = 0;
  let overhang = 0;
  const contactEdges = new Map<string, number>();
  const key = (v: number) =>
    `${Math.round(P[v * 3] * 1e4)},${Math.round(P[v * 3 + 1] * 1e4)},${Math.round(P[v * 3 + 2] * 1e4)}`;
  for (let t = 0; t < T; t++) {
    const area = a.areas[t];
    if (area <= 0) continue;
    const f = N[t * 3] * up[0] + N[t * 3 + 1] * up[1] + N[t * 3 + 2] * up[2];
    let hmax = -Infinity;
    let hsum = 0;
    for (let k = 0; k < 3; k++) {
      const v = t * 3 + k;
      const h = P[v * 3] * up[0] + P[v * 3 + 1] * up[1] + P[v * 3 + 2] * up[2] - hmin;
      hsum += h;
      if (h > hmax) hmax = h;
    }
    if (f < CONTACT_COS && hmax < eps) {
      bottom += area;
      for (let k = 0; k < 3; k++) {
        const p = key(t * 3 + k);
        const q = key(t * 3 + ((k + 1) % 3));
        const e = p < q ? `${p}|${q}` : `${q}|${p}`;
        contactEdges.set(e, (contactEdges.get(e) ?? 0) + 1);
      }
    } else if (-f > sinT && hsum / 3 > eps) {
      overhang += area * -f;
    }
  }

  let contour = 0;
  for (const [e, n] of contactEdges) {
    if (n !== 1) continue;
    const [p, q] = e.split('|').map((s) => s.split(',').map((x) => Number(x) / 1e4));
    contour += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  }
  return { bottom, overhang, contour };
}

export function unprintability(terms: ReferenceTerms, surfaceArea: number): number {
  const { bottom, overhang, contour } = terms;
  return (
    (overhang + CONTOUR_WEIGHT * contour) / (bottom + BOTTOM_FLOOR * surfaceArea) +
    overhang / surfaceArea
  );
}

/** The pose a Tweaker-style auto-orient would pick. Ties keep the upload pose. */
export function slicerAutoOrient(a: Analysis, opts: ReferenceOptions = {}): ReferenceResult {
  const raw: Vec3[] = [
    [0, 0, -1], // as uploaded
    [0, 0, 1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    ...a.flatFaces.map((f) => f.normal),
  ];
  const poses: Vec3[] = [];
  for (const d of raw) {
    const n = normalize(d);
    if (!poses.some((p) => angleDeg(p, n) < SAME_DEG)) poses.push(n);
  }

  let best: ReferenceResult | null = null;
  for (const down of poses) {
    const terms = referenceTerms(a, down, opts.overhangAngleDeg);
    const u = unprintability(terms, a.surfaceArea);
    if (!best || u < best.unprintability - 1e-9) {
      best = { down, unprintability: u, terms, tried: poses.length };
    }
  }
  return best as ReferenceResult;
}
