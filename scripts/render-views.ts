/**
 * The seven views an AI looks at, drawn without a GPU, for Node scripts (`pnpm ai:live`). Same
 * framing, colours and light as the browser's renderer (apps/web/src/tool/capture.ts); no edge
 * lines and no label in the image (the prompt names each view in text right before it).
 */
import { deflateSync } from 'node:zlib';
import { VIEW_NAMES, viewBasis, type Vec3, type ViewName } from '../packages/core/src/index';

const SIZE = 512;
const SUPERSAMPLE = 2;
const MARGIN = 1.15;
const PAPER: Vec3 = [244, 243, 240];
const PART: Vec3 = [185, 181, 174];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export interface NodeView {
  name: ViewName;
  mediaType: 'image/png';
  base64: string;
  width: number;
  height: number;
}

/** Triangle soup (9 floats per triangle, outward winding), mm, the part's frame. */
export function renderViewsNode(positions: Float32Array): NodeView[] {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const corners: Vec3[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
    i & 1 ? max[0] : min[0],
    i & 2 ? max[1] : min[1],
    i & 4 ? max[2] : min[2],
  ]);

  return VIEW_NAMES.map((name) => {
    const { from, up, right } = viewBasis(name);
    let half = 0;
    for (const c of corners) {
      const d = sub(c, center);
      half = Math.max(half, Math.abs(dot(d, right)), Math.abs(dot(d, up)));
    }
    half = Math.max(half, 1e-3) * MARGIN;
    // Light from over the viewer's shoulder, as in the browser.
    const light = unit([
      from[0] + 0.6 * up[0] + 0.35 * right[0],
      from[1] + 0.6 * up[1] + 0.35 * right[1],
      from[2] + 0.6 * up[2] + 0.35 * right[2],
    ]);
    const big = rasterise(positions, center, { from, up, right }, half, light, SIZE * SUPERSAMPLE);
    const rgb = downsample(big, SIZE * SUPERSAMPLE, SUPERSAMPLE);
    return {
      name,
      mediaType: 'image/png',
      base64: encodePng(rgb, SIZE, SIZE).toString('base64'),
      width: SIZE,
      height: SIZE,
    };
  });
}

/** Flat-shaded orthographic rasteriser with a depth buffer. */
function rasterise(
  P: Float32Array,
  center: Vec3,
  basis: { from: Vec3; up: Vec3; right: Vec3 },
  half: number,
  light: Vec3,
  W: number,
): Float32Array {
  const img = new Float32Array(W * W * 3);
  for (let i = 0; i < W * W; i++) img.set(PAPER, i * 3);
  const depth = new Float32Array(W * W).fill(-Infinity);
  const toScreen = (p: Vec3): Vec3 => {
    const d = sub(p, center);
    return [
      ((dot(d, basis.right) / half + 1) / 2) * W,
      ((1 - dot(d, basis.up) / half) / 2) * W,
      dot(d, basis.from), // larger = closer to the viewer
    ];
  };
  for (let t = 0; t < P.length / 9; t++) {
    const a: Vec3 = [P[t * 9], P[t * 9 + 1], P[t * 9 + 2]];
    const b: Vec3 = [P[t * 9 + 3], P[t * 9 + 4], P[t * 9 + 5]];
    const c: Vec3 = [P[t * 9 + 6], P[t * 9 + 7], P[t * 9 + 8]];
    const n = unit(cross(sub(b, a), sub(c, a)));
    if (dot(n, basis.from) <= 1e-6) continue; // facing away
    // Ambient plus key light, roughly what the browser's two lights give.
    const shade = 0.55 + 0.45 * Math.max(0, dot(n, light));
    const colour: Vec3 = [PART[0] * shade, PART[1] * shade, PART[2] * shade];
    const A = toScreen(a);
    const B = toScreen(b);
    const C = toScreen(c);
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0])));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
    const y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1])));
    const y1 = Math.min(W - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((B[0] - px) * (C[1] - py) - (B[1] - py) * (C[0] - px)) / area;
        const w1 = ((C[0] - px) * (A[1] - py) - (C[1] - py) * (A[0] - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * A[2] + w1 * B[2] + w2 * C[2];
        const i = y * W + x;
        if (z <= depth[i]) continue;
        depth[i] = z;
        img.set(colour, i * 3);
      }
    }
  }
  return img;
}

function downsample(img: Float32Array, W: number, k: number): Uint8Array {
  const w = W / k;
  const out = new Uint8Array(w * w * 3);
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      for (let ch = 0; ch < 3; ch++) {
        let s = 0;
        for (let dy = 0; dy < k; dy++) {
          for (let dx = 0; dx < k; dx++) s += img[((y * k + dy) * W + x * k + dx) * 3 + ch];
        }
        out[(y * w + x) * 3 + ch] = Math.round(s / (k * k));
      }
    }
  }
  return out;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** 8-bit RGB PNG, no filtering. */
export function encodePng(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0; // filter: none
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
