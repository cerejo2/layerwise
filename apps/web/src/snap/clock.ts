/**
 * The film's clock: when each thing happens, how fast the story runs against real time (slow
 * motion around the break), and when the falling spool reaches the bench.
 */
import { FLOOR_Y, G, HALF_W, R, SPOOL_CENTRE_Y } from './dims';

export const T = {
  /** the layer starts to whiten */
  stress: 2.3,
  /** the crack starts across the shank */
  crack: 3.45,
  snap: 3.95,
  end: 8.8,
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));

/** How fast the story runs at `s` against real time: slow motion around the break. */
export function rate(s: number): number {
  const into = span(s, T.snap - 0.12, T.snap);
  const out = span(s, T.snap + 0.38, T.snap + 0.62);
  return 1 - 0.84 * smooth(into) * (1 - smooth(out));
}

/** The fall turns the spool and the bottom piece a little about the side that broke last. */
export const SPIN = -1.7;
function lowestPoint(tau: number) {
  const drop = 0.5 * G * tau * tau;
  const th = SPIN * tau;
  return SPOOL_CENTRE_Y - drop - (R * Math.cos(th) + HALF_W * Math.abs(Math.sin(th)));
}

/** Seconds from the break to the first moment the spool's rim touches the bench. */
export const IMPACT = (() => {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (lowestPoint(mid) > FLOOR_Y) lo = mid;
    else hi = mid;
  }
  return hi;
})();
