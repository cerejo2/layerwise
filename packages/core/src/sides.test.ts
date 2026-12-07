import { describe, expect, it } from 'vitest';
import { cross, dot } from './math';
import { SIDE_DIRECTIONS, SIDES, VIEW_NAMES, viewBasis } from './sides';

const close = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

describe('views', () => {
  it('gives every view an orthonormal, right-handed screen', () => {
    for (const name of VIEW_NAMES) {
      const { from, up, right } = viewBasis(name);
      expect(dot(up, right)).toBeCloseTo(0, 9);
      expect(dot(up, from)).toBeCloseTo(0, 9);
      expect(dot(right, from)).toBeCloseTo(0, 9);
      // right × up points at the camera, as on any screen.
      close(cross(right, up), from);
    }
  });

  it('shows the front with +X to the right and +Z up, like a slicer', () => {
    const front = viewBasis('front');
    close(front.right, [1, 0, 0]);
    close(front.up, [0, 0, 1]);
    close(viewBasis('right').right, [0, 1, 0]);
    close(viewBasis('top').up, [0, 1, 0]);
    close(viewBasis('bottom').right, [-1, 0, 0]);
  });

  it('looks at each side from that side', () => {
    for (const side of SIDES) close(viewBasis(side).from, SIDE_DIRECTIONS[side]);
    const iso = viewBasis('iso').from;
    expect(iso[0]).toBeGreaterThan(0);
    expect(iso[1]).toBeLessThan(0);
    expect(iso[2]).toBeGreaterThan(0);
  });
});
