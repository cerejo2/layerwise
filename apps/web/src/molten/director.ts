/**
 * What the page tells the 3D scene, frame by frame: how far each part of the story has been
 * scrolled, where the pointer is, how the ring has been dragged. A plain object the scroll code
 * writes and the scene reads in its frame loop, so neither re-renders React.
 */
export interface Director {
  /** 0 → 1 as the first screen scrolls away. */
  hero: number;
  /** 0 → 1 through the pinned study of the motor mount. */
  study: number;
  /** 0 → 1 as the ring of showpieces comes in, then 1 → 2 as it leaves. */
  ring: number;
  /** 0 → 1 through the last screen: the lamp shade prints. */
  final: number;
  /** Pointer, -1..1 on both axes (y up). */
  px: number;
  py: number;
  /** Turns the visitor gave the parts by dragging, radians, and how fast they still spin. */
  spin: number;
  spinVelocity: number;
  /** The ring piece facing the viewer (index), for the page's caption. */
  front: number;
  onFront: ((i: number) => void) | null;
  /** The hero's print as it goes: height reached and total, mm. */
  printZ: number;
  printHeight: number;
  /** Motion allowed (reduced motion: every print is finished, nothing moves by itself). */
  live: boolean;
}

export const director: Director = {
  hero: 0,
  study: 0,
  ring: 0,
  final: 0,
  px: 0.3,
  py: 0.2,
  spin: 0,
  spinVelocity: 0,
  front: 0,
  onFront: null,
  printZ: 0,
  printHeight: 0,
  live: true,
};
