/** How far the landing story has been scrolled (0 to 1), shared by the DOM and the 3D. */
export interface StoryProgress {
  readonly p: number;
  set(p: number): void;
  /** Called whenever p changes; returns the unsubscribe. */
  listen(fn: (p: number) => void): () => void;
}

export function createProgress(): StoryProgress {
  let p = 0;
  const listeners = new Set<(p: number) => void>();
  return {
    get p() {
      return p;
    },
    set(next) {
      if (next === p) return;
      p = next;
      for (const fn of listeners) fn(p);
    },
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
