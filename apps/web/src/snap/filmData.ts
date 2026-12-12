/**
 * What the film needs from the engine, worked out once by `pnpm showroom` (film.ts) so the page
 * never loads Manifold or the engine to tell it: the engine's study of the hook (film.json, every
 * pose it tried, measured: the page's words read it) and the hook whole and in its two pieces,
 * packed small (meshes.json: only the 3D scene loads it).
 */
import type { PoseKind, Reason, Vec3 } from '@layerwise/core';
import saved from './film.json';

/** A mesh with shared corners: positions in hundredths of a mm (Int16), corners (Uint16). */
export interface PackedMesh {
  positions: string;
  index: string;
}

export interface FilmPose {
  /** The face that goes on the bed, in the hook's frame. */
  down: Vec3;
  /** Where it stands for strength among all the poses tried, 0 (worst) to 1 (best). */
  rating: number;
  /** mm³ of support, mm tall, and how much of the spool's pull crosses the layers, 0..1. */
  support: number;
  height: number;
  across: number;
  /** My estimate of what the print takes where the shank bends, in typical PLA, MPa (Tsai-Hill). */
  strength: number;
  /** In words: as drawn, upside down, on its side, tilted by deg. */
  kind: PoseKind;
  deg: number;
}

export interface Meshes {
  whole: PackedMesh;
  top: PackedMesh;
  bottom: PackedMesh;
}

export interface Film {
  /** Indexes into poses: as drawn, my pick, and the best one leaning it 40–50° ("de bico"). */
  asDrawn: number;
  pick: number;
  tilted: number;
  reasons: Reason[];
  /** My estimate of the stress the spool puts where the shank bends, MPa (hook.ts). */
  stress: number;
  poses: FilmPose[];
}

function bytes(base64: string): Uint8Array {
  const s = atob(base64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Back to millimetres and a triangle index. */
export function unpack(m: PackedMesh): { positions: Float32Array; index: Uint16Array } {
  const q = new Int16Array(bytes(m.positions).buffer);
  const positions = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) positions[i] = q[i] / 100;
  return { positions, index: new Uint16Array(bytes(m.index).buffer) };
}

/** The study, as `pnpm showroom` saved it. */
export const FILM = saved as unknown as Film;
