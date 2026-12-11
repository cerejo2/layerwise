import { describe, expect, it } from 'vitest';
import { createPlay, standing } from './play';

describe('your turn on the landing page', () => {
  it('counts the poses yours beats, lower scores being better', () => {
    expect(standing([1, 2, 3, 1.5])).toEqual({ beats: 2, same: false });
    expect(standing([0.4, 2, 3, 1.5])).toEqual({ beats: 2, same: false });
  });

  it('says when yours is as good as my best', () => {
    expect(standing([1, 2, 0.5])).toEqual({ beats: 2, same: true });
    expect(standing([1, 2, 1])).toEqual({ beats: 1, same: true });
  });

  it('tells its listeners only when something changed', () => {
    const play = createPlay();
    let calls = 0;
    play.listen(() => (calls += 1));
    play.set({ hover: 'face' });
    play.set({ hover: 'face' });
    play.set({ hover: null, dragging: true });
    expect(calls).toBe(2);
    expect(play.get()).toMatchObject({ hover: null, dragging: true });
  });

  it('passes the page’s asks to the 3D once it has loaded', () => {
    const play = createPlay();
    play.search();
    let searched = 0;
    const off = play.handle({ search: () => (searched += 1), reset: () => {} });
    play.search();
    off();
    play.search();
    expect(searched).toBe(1);
  });
});
