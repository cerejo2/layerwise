/**
 * What the page tells the scene every frame (written by the scroll and the pointer, read by
 * stage.ts), so neither re-renders React.
 */
export interface Director {
  /** The break's clock, physical seconds (intro.ts): run by the first screen, scrubbed back after. */
  s: number;
  /** 0 → 1 through each beat of the story under the first screen. */
  inspect: number;
  rewind: number;
  why: number;
  turn: number;
  print: number;
  back: number;
  /** How hard you're pulling the spool down (0..1), and its spring when you let go. */
  pull: number;
  /** 0 → 1 as your turn comes on screen, back to 0 as it leaves. */
  play: number;
  /** The pose your turn lays the hook in (an index into the film's poses). */
  choice: number;
  /** How far you've turned round the bed by dragging, radians (your turn). */
  orbit: number;
  /** 0 → 1 as the story ends and the page carries on: the scene steps back. */
  fade: number;
  /** Pointer, -1..1. */
  px: number;
  py: number;
  /** Motion allowed. */
  live: boolean;
  /** The layout: subject to the right of the words on a wide screen. */
  wide: boolean;
}

export const director: Director = {
  s: 0,
  inspect: 0,
  rewind: 0,
  why: 0,
  turn: 0,
  print: 0,
  back: 0,
  pull: 0,
  play: 0,
  choice: 0,
  orbit: 0,
  fade: 0,
  px: 0,
  py: 0,
  live: true,
  wide: true,
};
