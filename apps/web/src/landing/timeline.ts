/**
 * The landing page's story, as a function of how far it has been scrolled (p, 0 to 1): which
 * step is on, which pose the part is in or turning between, and what the readouts say. The DOM
 * (motion.ts) and the 3D (StoryScene.tsx) both read it, so they never drift apart.
 * No DOM here, no GSAP: plain numbers, tested in timeline.test.ts.
 */
import type { StoryPose } from './story';

/** The three steps, by scroll; before the first one the hero is on. */
export const STEPS = [
  { from: 0.1, to: 0.34 },
  { from: 0.34, to: 0.7 },
  { from: 0.7, to: 1 },
] as const;

/** The hero leaves over this stretch. */
export const HERO_OUT = { from: 0.04, to: 0.1 } as const;

/** Turns between the story's poses (indices into story.poses): upside down, on its back, the pick. */
export const TURNS = [
  { from: 0.38, to: 0.47, a: 0, b: 1 },
  { from: 0.53, to: 0.62, a: 1, b: 2 },
  { from: 0.7, to: 0.81, a: 2, b: 3 },
] as const;

/** The count of orientations tried runs over the search step. */
export const COUNT = { from: 0.36, to: 0.68 } as const;

/** The layers fade in on the pick. */
export const STRIPES = { from: 0.8, to: 0.88 } as const;

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 → 1 across [from, to]. */
export const span = (p: number, r: { from: number; to: number }) =>
  clamp01((p - r.from) / (r.to - r.from));
/** Lifted and set down: the part moves like the tool's (ease in-out cubic). */
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (t: number) => t * t * (3 - 2 * t);

/** -1 while the hero is on, then the step (0, 1, 2). */
export function stepAt(p: number): number {
  if (p < STEPS[0].from) return -1;
  for (let i = STEPS.length - 1; i >= 0; i--) if (p >= STEPS[i].from) return i;
  return -1;
}

/** The pose the part is in, or turning from `a` to `b` (k from 0 to 1, eased). */
export function poseAt(p: number): { a: number; b: number; k: number } {
  for (const t of TURNS) {
    if (p < t.from) return { a: t.a, b: t.a, k: 0 };
    if (p < t.to) return { a: t.a, b: t.b, k: easeInOut(span(p, t)) };
  }
  const last = TURNS[TURNS.length - 1];
  return { a: last.b, b: last.b, k: 0 };
}

export interface Readout {
  /** cm³ */
  support: number;
  /** mm */
  height: number;
  alongLoad: boolean;
  tried: number;
}

/** What the readouts say at p: the pose's numbers, carried across a turn as it happens. */
export function readoutAt(p: number, poses: readonly StoryPose[], tried: number): Readout {
  const { a, b, k } = poseAt(p);
  const from = poses[a];
  const to = poses[b];
  const mix = (x: number, y: number) => x + (y - x) * k;
  return {
    support: mix(from.support, to.support) / 1000,
    height: mix(from.height, to.height),
    alongLoad: k < 0.5 ? from.alongLoad : to.alongLoad,
    tried: Math.max(1, Math.round(1 + (tried - 1) * smooth(span(p, COUNT)))),
  };
}

/**
 * The camera: around the part, then up over it and closer as it lies down (angles in
 * radians, distance as a share of the one that fits the part standing).
 */
export function cameraAt(p: number): { azimuth: number; elevation: number; distance: number } {
  const pick = smooth(span(p, { from: 0.7, to: 0.86 }));
  return {
    azimuth: 0.55 + 0.45 * smooth(p),
    elevation: 0.4 + 0.08 * smooth(span(p, { from: 0, to: 0.7 })) + 0.3 * pick,
    distance: 1 - 0.2 * pick,
  };
}
