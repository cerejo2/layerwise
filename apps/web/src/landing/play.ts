/**
 * Your turn, on a computer (landing v2): you turn the shelf bracket yourself in the story's first
 * screen and the engine measures your pose as you go; then I run my search on your computer and
 * show you mine. The 3D (StoryScene) writes here; the page's panel and the pointer's label read
 * it. Plain listeners, like progress.ts: nothing here touches React or three.js.
 */

/** What the engine measured for one pose, as the story's readouts show it. */
export interface PoseReadout {
  /** mm³ of support. */
  support: number;
  /** mm. */
  height: number;
  /** The shelf's weight runs along the layers. */
  along: boolean;
}

export interface SearchResult {
  /** Poses tried, and how long the search took here, in ms. */
  tried: number;
  ms: number;
  mine: PoseReadout;
  /** Your pose, if you had turned the part: how many of the tried poses it beats. */
  yours: { beats: number; same: boolean } | null;
}

/** What the pointer is over, for its label. */
export type Hover = 'face' | 'support' | 'arrow' | null;

export interface PlayState {
  /** You have turned the part (by dragging or by laying it on a face). */
  touched: boolean;
  /** The pose you left it in, measured. */
  yours: PoseReadout | null;
  hover: Hover;
  dragging: boolean;
  /** My search: running, done, or not asked for yet. */
  searching: boolean;
  result: SearchResult | null;
}

export interface Play {
  get(): PlayState;
  set(next: Partial<PlayState>): void;
  listen(fn: () => void): () => void;
  /** The page asks; the 3D answers (it registers these once it has loaded). */
  search(): void;
  reset(): void;
  handle(handlers: { search: () => void; reset: () => void }): () => void;
}

export const INITIAL_PLAY: PlayState = {
  touched: false,
  yours: null,
  hover: null,
  dragging: false,
  searching: false,
  result: null,
};

export function createPlay(): Play {
  let state = INITIAL_PLAY;
  const fns = new Set<() => void>();
  let handlers: { search: () => void; reset: () => void } | null = null;
  return {
    get: () => state,
    set(next) {
      const changed = (Object.keys(next) as (keyof PlayState)[]).some((k) => next[k] !== state[k]);
      if (!changed) return;
      state = { ...state, ...next };
      for (const f of fns) f();
    },
    listen(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
    search: () => handlers?.search(),
    reset: () => handlers?.reset(),
    handle(h) {
      handlers = h;
      return () => {
        if (handlers === h) handlers = null;
      };
    },
  };
}

/**
 * Where your pose stands among the ones I tried: how many it beats (lower scores are better).
 * `scores` holds my poses' scores followed by yours, all scored together.
 */
export function standing(scores: ArrayLike<number>, tie = 1e-6): { beats: number; same: boolean } {
  const n = scores.length - 1;
  const yours = scores[n];
  let beats = 0;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    if (scores[i] > yours + tie) beats += 1;
    if (scores[i] < best) best = scores[i];
  }
  return { beats, same: yours <= best + tie };
}
