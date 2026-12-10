// The card in the chat (an MCP App, docs/WORKFLOW.md §3.5): what make_part and orient hand it,
// and the part's triangles, which it asks for with part_mesh so they never reach the model.
// Shared by the server and the card's own page (src/card/main.ts), so no Node and no DOM here.
import type { Mat3 } from '@layerwise/core';

export const CARD_URI = 'ui://layerwise/part.html';

/** Past this the part is simplified for the card; the app still gets every triangle. */
export const CARD_MAX_TRIANGLES = 60_000;

export type CardLang = 'en' | 'pt';

/** One of the three best poses, in words the server already translated. */
export interface CardOption {
  /** 1 is the best. */
  option: number;
  /** The pose, e.g. "Lying on its back". */
  title: string;
  /** Support, height and bed contact. */
  figures: string;
  reasons: string[];
  /** Filament, time and cost. */
  estimate: string;
  fits: boolean;
  /** Turns the part from its own frame onto the bed (its `down` goes to -Z). Row-major. */
  rotation: Mat3;
}

/** The `card` field of make_part's and orient's structured result. */
export interface CardData {
  lang: CardLang;
  name: string;
  /** Millimetres, as built. */
  size?: number[];
  /** orient only: the best three, best first. */
  options?: CardOption[];
  /** orient only: false when no pose fits the bed. */
  fits?: boolean;
}

/** The triangles, 9 numbers each, packed as 16-bit steps across the part's box. */
export interface CardMesh {
  triangles: number;
  min: [number, number, number];
  max: [number, number, number];
  /** Base64 of an Int16Array, little-endian. */
  data: string;
}

const STEPS = 65535;

export function encodeMesh(positions: Float32Array): CardMesh {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const a = i % 3;
    const v = positions[i];
    if (v < min[a]) min[a] = v;
    if (v > max[a]) max[a] = v;
  }
  if (positions.length === 0) {
    min.fill(0);
    max.fill(0);
  }
  const span = [0, 1, 2].map((a) => max[a] - min[a] || 1);
  const q = new Int16Array(positions.length);
  for (let i = 0; i < positions.length; i++) {
    const a = i % 3;
    q[i] = Math.round(((positions[i] - min[a]) / span[a]) * STEPS) - 32768;
  }
  return {
    triangles: Math.floor(positions.length / 9),
    min,
    max,
    data: toBase64(new Uint8Array(q.buffer)),
  };
}

export function decodeMesh(m: CardMesh): Float32Array {
  const bytes = fromBase64(m.data);
  const q = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const span = [0, 1, 2].map((a) => m.max[a] - m.min[a] || 1);
  const out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) {
    const a = i % 3;
    out[i] = m.min[a] + ((q[i] + 32768) / STEPS) * span[a];
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
