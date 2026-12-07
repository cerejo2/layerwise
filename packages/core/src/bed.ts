/**
 * Does a pose fit the printer? The part's shadow on the bed is boxed in its smallest rectangle
 * (metrics.ts: bedLong × bedShort), which may sit at any angle on the bed. Carver's condition
 * says when one rectangle fits inside another, turned or not.
 */

/** Build volume, mm: x × y on the bed, z up. */
export interface Bed {
  x: number;
  y: number;
  z: number;
}

/** mm kept free on every side of the bed: skirt, purge line, a brim's first loops. */
export const BED_MARGIN = 3;

/** Can a p × q rectangle sit inside an a × b one, turned at any angle? */
export function rectFits(p: number, q: number, a: number, b: number): boolean {
  if (p < q) [p, q] = [q, p];
  if (a < b) [a, b] = [b, a];
  if (q > b) return false;
  if (p <= a) return true;
  // Too long to fit straight: on a slant it needs room across as well (Carver, 1956).
  const s = p * p + q * q;
  return b >= (2 * p * q * a + (p * p - q * q) * Math.sqrt(s - a * a)) / s;
}

/** Does a pose fit, with BED_MARGIN all round? Height has no margin: the nozzle can reach z. */
export function fitsBed(
  m: { bedLong: number; bedShort: number; buildHeight: number },
  bed: Bed,
  margin = BED_MARGIN,
): boolean {
  if (m.buildHeight > bed.z + 1e-6) return false;
  return rectFits(m.bedLong, m.bedShort, bed.x - 2 * margin + 1e-6, bed.y - 2 * margin + 1e-6);
}
