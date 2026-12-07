import type { Analysis, Vec3 } from '@layerwise/core';
import type { GeometrySummary } from './types';

const FLAT_FACES_SENT = 6;

const round = (v: number, digits = 1): number => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};
const roundVec = (v: Vec3, digits: number): Vec3 => [
  round(v[0], digits),
  round(v[1], digits),
  round(v[2], digits),
];

/**
 * The numbers sent with the views. Rounded, so the prompt stays short and nothing beyond the
 * shape's size leaves the browser.
 */
export function summariseGeometry(
  a: Analysis,
  extra: { shells: number; closed: boolean },
): GeometrySummary {
  const frac = (i: 0 | 1 | 2) =>
    a.size[i] > 0 ? (a.centerOfMass[i] - a.bboxMin[i]) / a.size[i] : 0.5;
  return {
    sizeMm: roundVec(a.size, 1),
    volumeCm3: round(a.volume / 1000, 2),
    surfaceAreaCm2: round(a.surfaceArea / 100, 1),
    triangles: a.triangles,
    shells: extra.shells,
    closed: extra.closed,
    centerOfMass: [round(frac(0), 2), round(frac(1), 2), round(frac(2), 2)],
    flatFaces: a.flatFaces.slice(0, FLAT_FACES_SENT).map((f) => ({
      normal: roundVec(f.normal, 2),
      areaMm2: Math.round(f.area),
    })),
  };
}
