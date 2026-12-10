import { describe, expect, it } from 'vitest';
import { JOB_STATUSES, canMove, isClosed, nextMoves } from './status';

describe('job statuses', () => {
  it('lets the shop take a job from new to collected', () => {
    const path = ['new', 'accepted', 'printing', 'done', 'collected'] as const;
    for (let i = 1; i < path.length; i++) expect(canMove(path[i - 1], path[i], 'shop')).toBe(true);
  });

  it('lets the shop decline before printing, and go back a step when a print fails', () => {
    expect(canMove('new', 'declined', 'shop')).toBe(true);
    expect(canMove('accepted', 'declined', 'shop')).toBe(true);
    expect(canMove('printing', 'accepted', 'shop')).toBe(true);
    expect(canMove('done', 'printing', 'shop')).toBe(true);
    expect(canMove('printing', 'declined', 'shop')).toBe(false);
  });

  it('lets the client withdraw a job only while it is new', () => {
    expect(canMove('new', 'withdrawn', 'client')).toBe(true);
    expect(canMove('accepted', 'withdrawn', 'client')).toBe(false);
    expect(canMove('new', 'accepted', 'client')).toBe(false);
    expect(canMove('new', 'withdrawn', 'shop')).toBe(false);
  });

  it('closes collected, declined and withdrawn jobs for good', () => {
    for (const s of ['collected', 'declined', 'withdrawn'] as const) {
      expect(isClosed(s)).toBe(true);
      for (const to of JOB_STATUSES) {
        expect(canMove(s, to, 'shop')).toBe(false);
        expect(canMove(s, to, 'client')).toBe(false);
      }
    }
    expect(isClosed('done')).toBe(false);
  });

  it('lists the moves a shop has from each status, forward first', () => {
    expect(nextMoves('new', 'shop')).toEqual(['accepted', 'declined']);
    expect(nextMoves('collected', 'shop')).toEqual([]);
  });
});
