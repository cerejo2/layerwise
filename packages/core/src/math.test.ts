import { describe, expect, it } from 'vitest';
import {
  angleDeg,
  determinant3,
  fibonacciSphere,
  mulMat3Vec,
  normalize,
  perpendicularBasis,
  rotationToBed,
  symmetricEigen3,
  type Vec3,
} from './math';

const close = (a: Vec3, b: Vec3, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]!) < eps);

describe('rotationToBed', () => {
  it('maps any down direction onto -Z with a proper rotation', () => {
    const dirs: Vec3[] = [
      [0, 0, -1],
      [0, 0, 1],
      [1, 0, 0],
      [0, -1, 0],
      normalize([1, 2, 3]),
      normalize([-0.3, 0.1, 0.9]),
    ];
    for (const d of dirs) {
      const r = rotationToBed(d);
      expect(close(mulMat3Vec(r, d), [0, 0, -1])).toBe(true);
      expect(determinant3(r)).toBeCloseTo(1, 9);
    }
  });
});

describe('fibonacciSphere', () => {
  it('returns unit vectors spread evenly', () => {
    const pts = fibonacciSphere(200);
    expect(pts).toHaveLength(200);
    const mean = pts.reduce<[number, number, number]>(
      (m, p) => [m[0] + p[0] / 200, m[1] + p[1] / 200, m[2] + p[2] / 200],
      [0, 0, 0],
    );
    for (const p of pts) expect(Math.hypot(...p)).toBeCloseTo(1, 9);
    expect(Math.hypot(...mean)).toBeLessThan(0.02);
  });
});

describe('perpendicularBasis', () => {
  it('gives two unit vectors perpendicular to up and to each other', () => {
    for (const up of [[0, 0, 1], [1, 0, 0], normalize([0.2, -0.7, 0.4])] as Vec3[]) {
      const [e1, e2] = perpendicularBasis(up);
      expect(angleDeg(e1, up)).toBeCloseTo(90, 6);
      expect(angleDeg(e2, up)).toBeCloseTo(90, 6);
      expect(angleDeg(e1, e2)).toBeCloseTo(90, 6);
    }
  });
});

describe('symmetricEigen3', () => {
  it('sorts eigenvalues from largest to smallest', () => {
    const { values, vectors } = symmetricEigen3([1, 0, 0, 3, 0, 2]);
    expect(values[0]).toBeCloseTo(3);
    expect(values[1]).toBeCloseTo(2);
    expect(values[2]).toBeCloseTo(1);
    expect(Math.abs(vectors[0][1])).toBeCloseTo(1);
  });

  it('handles a rotated (non-diagonal) matrix', () => {
    // Variance 4 along (1,1,0)/√2, 1 along (1,-1,0)/√2, 0.5 along z.
    const { values, vectors } = symmetricEigen3([2.5, 1.5, 0, 2.5, 0, 0.5]);
    expect(values[0]).toBeCloseTo(4);
    expect(values[2]).toBeCloseTo(0.5);
    // Sign is arbitrary: the axis is (1,1,0)/√2 or its opposite.
    expect(
      Math.min(angleDeg(vectors[0], [1, 1, 0]), angleDeg(vectors[0], [-1, -1, 0])),
    ).toBeLessThan(1e-4);
  });
});
