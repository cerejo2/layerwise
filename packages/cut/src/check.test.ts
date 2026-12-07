import { beforeAll, describe, expect, it } from 'vitest';
import { runSplitCheck, type SplitCheckRow } from './check';
import { loadManifold } from './cut';

let rows: SplitCheckRow[];

beforeAll(async () => {
  rows = runSplitCheck(await loadManifold());
}, 120_000);

describe('the split check (WORKFLOW §6, Phase 4)', () => {
  it('cuts every large part on every bed into 2 or 3 closed pieces that fit', () => {
    const wrong = rows
      .filter((r) => r.pieces < 2 || r.pieces > 3 || !r.closed || !r.fits)
      .map((r) => `${r.part} on ${r.bed}: ${r.pieces} pieces, closed ${r.closed}, fits ${r.fits}`);
    expect(wrong).toEqual([]);
  });

  it('stands every piece steady in the pose the search picks', () => {
    expect(rows.filter((r) => !r.steady).map((r) => `${r.part} on ${r.bed}`)).toEqual([]);
  });

  it('drills every hole as planned without breaking a wall', () => {
    expect(rows.filter((r) => !r.holes).map((r) => `${r.part} on ${r.bed}`)).toEqual([]);
  });

  it('keeps the volume: the pieces plus the holes are the part', () => {
    for (const r of rows)
      expect(Math.abs(r.volumeError), `${r.part} on ${r.bed}`).toBeLessThan(1e-3);
  });

  it('joins with dowels where the section has room, and glue where it has not', () => {
    // The rail's walls are 4–5 mm and the tube's 5: no dowel fits with WALL around it.
    const thin = rows.filter((r) => r.part !== 'square');
    expect(thin.every((r) => r.dowels === 0 && r.glueOnly > 0)).toBe(true);
    // The square is 10 mm thick: dowels in every joint.
    const square = rows.filter((r) => r.part === 'square');
    expect(square.every((r) => r.dowels > 0 && r.glueOnly === 0)).toBe(true);
  });

  it('passes on all nine', () => {
    expect(rows).toHaveLength(9);
    expect(rows.every((r) => r.passed)).toBe(true);
  });
});
