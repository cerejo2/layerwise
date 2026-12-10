import { describe, expect, it } from 'vitest';
import { computeShelf, type ShelfEntry } from './shelf';
import saved from './shelf.json';

describe('the Showroom shelf', () => {
  it('shows the poses the engine picks today (run `pnpm showroom` when this fails)', () => {
    expect(saved as unknown as ShelfEntry[]).toEqual(computeShelf());
  });

  it('has a lesson on every shelf: support gone, a flip, and one already right', () => {
    const shelf = saved as unknown as ShelfEntry[];
    expect(shelf.some((e) => e.supportBefore > 0 && e.supportAfter === 0)).toBe(true);
    expect(shelf.some((e) => e.pose === 'upsideDown')).toBe(true);
    expect(shelf.some((e) => e.pose === 'same')).toBe(true);
  });
});
