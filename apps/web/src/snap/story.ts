/**
 * The story under the first screen, as windows of one scroll progress (0..1): each beat runs
 * 0 → 1 inside its window. Pure, so the page and the tests read the same map.
 */
import { smooth, T } from './clock';

export const BEATS = ['inspect', 'rewind', 'why', 'turn', 'print', 'back'] as const;
export type Beat = (typeof BEATS)[number];

const WINDOWS: Record<Beat, [number, number]> = {
  inspect: [0.0, 0.1],
  rewind: [0.12, 0.26],
  why: [0.28, 0.4],
  turn: [0.42, 0.6],
  print: [0.62, 0.78],
  back: [0.8, 0.93],
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function beatsAt(p: number, stepped = false): Record<Beat, number> {
  const out = {} as Record<Beat, number>;
  for (const b of BEATS) {
    const [a, z] = WINDOWS[b];
    const k = clamp01((p - a) / (z - a));
    // with reduced motion, each beat is a still: off, then on
    out[b] = stepped ? (k > 0.5 ? 1 : 0) : k;
  }
  return out;
}

/** The beat whose words are on screen at p: the last one that has started. */
export function beatIndex(p: number): number {
  let i = 0;
  BEATS.forEach((b, k) => {
    if (p >= WINDOWS[b][0] - 0.01) i = k;
  });
  return i;
}

/** The break's clock while the story rewinds it: from the end back to before the strain. */
export function rewoundClock(rewind: number): number {
  return T.end - (T.end - (T.stress - 0.4)) * smooth(rewind);
}
