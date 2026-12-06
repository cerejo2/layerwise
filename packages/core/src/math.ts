/** Small, allocation-light vector maths for the engine. Z is up; the bed is the plane z = 0. */

export type Vec3 = readonly [number, number, number];
/** Row-major 3 × 3 matrix. */
export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const BED_DOWN: Vec3 = [0, 0, -1];
export const IDENTITY3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const DEG = Math.PI / 180;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);

export function normalize(a: Vec3): Vec3 {
  const l = length(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

/** Angle between two directions, in degrees (0–180). */
export function angleDeg(a: Vec3, b: Vec3): number {
  const c = dot(normalize(a), normalize(b));
  return Math.acos(Math.min(1, Math.max(-1, c))) / DEG;
}

export function mulMat3Vec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function determinant3(m: Mat3): number {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])
  );
}

/**
 * The rotation that puts `down` (a direction in the part's own frame) onto the bed, i.e. maps it
 * to -Z. Rodrigues' formula; the antiparallel case flips the part about X.
 */
export function rotationToBed(down: Vec3): Mat3 {
  const d = normalize(down);
  const k = cross(d, BED_DOWN);
  const s2 = dot(k, k);
  const c = dot(d, BED_DOWN);
  if (s2 < 1e-18) return c > 0 ? IDENTITY3 : [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const f = (1 - c) / s2;
  const [x, y, z] = k;
  // R = I + K + K²·f, with K² = k·kᵀ − |k|²·I
  return [
    1 + f * (x * x - s2),
    -z + f * x * y,
    y + f * x * z,
    z + f * x * y,
    1 + f * (y * y - s2),
    -x + f * y * z,
    -y + f * x * z,
    x + f * y * z,
    1 + f * (z * z - s2),
  ];
}

/** Two unit vectors that, with `up`, form a right-handed orthonormal frame. Deterministic. */
export function perpendicularBasis(up: Vec3): [Vec3, Vec3] {
  const ax = Math.abs(up[0]);
  const ay = Math.abs(up[1]);
  const az = Math.abs(up[2]);
  const helper: Vec3 = ax <= ay && ax <= az ? [1, 0, 0] : ay <= az ? [0, 1, 0] : [0, 0, 1];
  const e1 = normalize(cross(up, helper));
  return [e1, cross(up, e1)];
}

/** `n` unit vectors spread evenly over the sphere (golden-angle spiral). */
export function fibonacciSphere(n: number): Vec3[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    const phi = i * golden;
    out.push([Math.cos(phi) * r, Math.sin(phi) * r, z]);
  }
  return out;
}

/** Directions `angleDeg` away from `dir`, evenly around it. */
export function ringAround(dir: Vec3, angle: number, count: number): Vec3[] {
  const d = normalize(dir);
  const [e1, e2] = perpendicularBasis(d);
  const ca = Math.cos(angle * DEG);
  const sa = Math.sin(angle * DEG);
  const out: Vec3[] = [];
  for (let k = 0; k < count; k++) {
    const phi = (2 * Math.PI * k) / count;
    const side = add(scale(e1, Math.cos(phi)), scale(e2, Math.sin(phi)));
    out.push(normalize(add(scale(d, ca), scale(side, sa))));
  }
  return out;
}

/**
 * Eigen-decomposition of a symmetric 3 × 3 matrix given as [xx, xy, xz, yy, yz, zz]
 * (cyclic Jacobi). Eigenvalues come sorted from largest to smallest.
 */
export function symmetricEigen3(m: readonly number[]): {
  values: [number, number, number];
  vectors: [Vec3, Vec3, Vec3];
} {
  const a = [
    [m[0], m[1], m[2]],
    [m[1], m[3], m[4]],
    [m[2], m[4], m[5]],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const pairs: [number, number][] = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  for (let sweep = 0; sweep < 64; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-14 * (Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]) + 1e-300)) break;
    for (const [p, q] of pairs) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k];
        const aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p];
        const vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  const col = (i: number): Vec3 => normalize([v[0][i], v[1][i], v[2][i]]);
  return {
    values: [a[order[0]][order[0]], a[order[1]][order[1]], a[order[2]][order[2]]],
    vectors: [col(order[0]), col(order[1]), col(order[2])],
  };
}
