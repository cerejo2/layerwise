import { describe, expect, it } from 'vitest';
import { T } from './clock';
import { beatIndex, beatsAt, BEATS, rewoundClock } from './story';

describe('the story map', () => {
  it('runs every beat from 0 to 1, in order', () => {
    expect(Object.values(beatsAt(0))).toEqual(BEATS.map(() => 0));
    expect(Object.values(beatsAt(1))).toEqual(BEATS.map(() => 1));
    const mid = beatsAt(0.5);
    expect(mid.why).toBe(1);
    expect(mid.turn).toBeGreaterThan(0);
    expect(mid.print).toBe(0);
  });

  it('shows the words of the beat that has started', () => {
    expect(beatIndex(0)).toBe(0);
    expect(beatIndex(0.3)).toBe(2);
    expect(beatIndex(1)).toBe(BEATS.length - 1);
  });

  it('rewinds the break to before the strain', () => {
    expect(rewoundClock(0)).toBe(T.end);
    expect(rewoundClock(1)).toBeLessThan(T.stress);
  });

  it('turns each beat into a still with reduced motion', () => {
    for (const v of Object.values(beatsAt(0.33, true))) expect([0, 1]).toContain(v);
  });
});
