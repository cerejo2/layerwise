import { describe, expect, it } from 'vitest';
import { FILM } from './filmData';
import { byRank, presets, pullOf, verdict } from './yours';

describe('your turn', () => {
  it('ranks every way up I tried, best first, my pick at the top', () => {
    const order = byRank(FILM);
    expect(order).toHaveLength(FILM.poses.length);
    expect(new Set(order).size).toBe(FILM.poses.length);
    expect(FILM.poses[order[0]].rating).toBe(1);
    for (let i = 1; i < order.length; i++)
      expect(FILM.poses[order[i - 1]].rating).toBeGreaterThanOrEqual(FILM.poses[order[i]].rating);
    // ties keep the engine's order, so my pick (the first of the best) leads
    expect(order[0]).toBe(FILM.pick);
  });

  it('offers as drawn, leaning ("de bico") and my pick, in that order', () => {
    const p = presets(FILM);
    expect(p.map((x) => x.key)).toEqual(['asDrawn', 'tilted', 'pick']);
    expect(p.map((x) => x.index)).toEqual([FILM.asDrawn, FILM.tilted, FILM.pick]);
  });

  it('says whether it holds, and with how much to spare', () => {
    const drawn = verdict(FILM.poses[FILM.asDrawn], FILM.stress);
    expect(drawn.holds).toBe(false);
    expect(drawn.margin).toBeLessThan(1);
    const pick = verdict(FILM.poses[FILM.pick], FILM.stress);
    expect(pick.holds).toBe(true);
    expect(pick.margin).toBeCloseTo(50 / FILM.stress, 5);
    expect(verdict({ strength: 30 }, 30).holds).toBe(false);
  });

  it('puts the pull in words: across, along, or at an angle to the layers', () => {
    expect(pullOf(1)).toBe('across');
    expect(pullOf(0.92)).toBe('across');
    expect(pullOf(0.05)).toBe('along');
    expect(pullOf(0.67)).toBe('angle');
  });
});
