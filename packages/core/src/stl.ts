import type { Mesh } from './mesh';
import { triangleCount } from './mesh';

const HEADER_BYTES = 80;
const RECORD_BYTES = 50;

function bytesOf(input: ArrayBuffer | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

/** Does the file start (after whitespace) with the word "solid"? */
function startsWithSolid(bytes: Uint8Array): boolean {
  let i = 0;
  while (
    i < bytes.length &&
    (bytes[i] === 32 || bytes[i] === 9 || bytes[i] === 10 || bytes[i] === 13)
  )
    i++;
  const word = 'solid';
  for (let k = 0; k < word.length; k++) {
    const c = bytes[i + k];
    if (c === undefined || (c | 0x20) !== word.charCodeAt(k)) return false;
  }
  return true;
}

function parseBinary(bytes: Uint8Array, count: number): Mesh {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(count * 9);
  let kept = 0;
  for (let t = 0; t < count; t++) {
    // Skip the stored normal (12 bytes): we recompute it from the winding.
    const base = HEADER_BYTES + 4 + t * RECORD_BYTES + 12;
    let finite = true;
    for (let k = 0; k < 9; k++) {
      const value = view.getFloat32(base + k * 4, true);
      if (!Number.isFinite(value)) finite = false;
      out[kept * 9 + k] = value;
    }
    if (finite) kept++;
  }
  return { positions: kept === count ? out : out.slice(0, kept * 9) };
}

function parseAscii(bytes: Uint8Array): Mesh {
  // STL ASCII is plain 7-bit text; decoding by hand keeps core free of TextDecoder.
  let text = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    text += String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  const values: number[] = [];
  const vertex = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi;
  for (let m = vertex.exec(text); m; m = vertex.exec(text)) {
    for (let k = 1; k <= 3; k++) {
      const v = Number(m[k]);
      if (!Number.isFinite(v)) throw new Error(`Invalid vertex coordinate "${m[k]}" in ASCII STL.`);
      values.push(v);
    }
  }
  if (values.length === 0 || values.length % 9 !== 0) {
    throw new Error('The ASCII STL has no complete triangles.');
  }
  return { positions: Float32Array.from(values) };
}

/** Reads a binary or ASCII STL. Throws if the bytes are neither. */
export function parseStl(input: ArrayBuffer | Uint8Array): Mesh {
  const bytes = bytesOf(input);
  if (bytes.byteLength >= HEADER_BYTES + 4) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(HEADER_BYTES, true);
    const expected = HEADER_BYTES + 4 + count * RECORD_BYTES;
    // An exact size match wins even if the header says "solid" (many CAD tools write that).
    if (count > 0 && expected === bytes.byteLength) return parseBinary(bytes, count);
    if (!startsWithSolid(bytes) && count > 0 && expected <= bytes.byteLength) {
      return parseBinary(bytes, count); // trailing padding after the records
    }
  }
  if (startsWithSolid(bytes)) return parseAscii(bytes);
  throw new Error('Not an STL file (neither binary nor ASCII).');
}

/** Writes a binary STL with normals computed from the winding. */
export function writeStlBinary(mesh: Mesh, header = 'Layerwise binary STL'): ArrayBuffer {
  const T = triangleCount(mesh);
  const buffer = new ArrayBuffer(HEADER_BYTES + 4 + T * RECORD_BYTES);
  const view = new DataView(buffer);
  for (let i = 0; i < Math.min(header.length, HEADER_BYTES); i++) {
    view.setUint8(i, header.charCodeAt(i) & 0x7f);
  }
  view.setUint32(HEADER_BYTES, T, true);
  const p = mesh.positions;
  for (let t = 0; t < T; t++) {
    const i = t * 9;
    const ux = p[i + 3] - p[i];
    const uy = p[i + 4] - p[i + 1];
    const uz = p[i + 5] - p[i + 2];
    const wx = p[i + 6] - p[i];
    const wy = p[i + 7] - p[i + 1];
    const wz = p[i + 8] - p[i + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const base = HEADER_BYTES + 4 + t * RECORD_BYTES;
    view.setFloat32(base, nx / l, true);
    view.setFloat32(base + 4, ny / l, true);
    view.setFloat32(base + 8, nz / l, true);
    for (let k = 0; k < 9; k++) view.setFloat32(base + 12 + k * 4, p[i + k], true);
    // The 2 attribute bytes stay zero.
  }
  return buffer;
}
