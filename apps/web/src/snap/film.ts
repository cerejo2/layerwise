/**
 * Works out the film's data with the real engine (for `pnpm showroom` and film.test.ts): builds
 * the hook with Manifold, whole and in its two pieces, and runs the same study the tool would for
 * a hook the spool pulls down, ranked for strength in PLA.
 */
import {
  analyse,
  describePose,
  orient,
  PLA,
  rank,
  ratePoses,
  repairMesh,
  scoreAll,
  tsaiHill,
  type Vec3,
} from '@layerwise/core';
import { buildRecipe, loadManifold } from '@layerwise/cut';
import { goalWeights } from '@layerwise/materials';
import type { Film, Meshes, PackedMesh } from './filmData';
import { hookPiece, hookRecipe, LOAD, stressEstimate } from './hook';

/** Rounded, and never -0 (JSON can't keep the sign of zero, so the saved file couldn't match). */
const round = (v: number, places: number) => {
  const k = 10 ** places;
  const r = Math.round(v * k) / k;
  return r === 0 ? 0 : r;
};

function base64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000)
    s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Shares the corners triangles have in common, on a grid of a hundredth of a millimetre. */
export function pack(soup: Float32Array): PackedMesh {
  const corners = new Map<string, number>();
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < soup.length; i += 3) {
    const q = [0, 1, 2].map((k) => Math.round(soup[i + k] * 100));
    const key = q.join(',');
    let at = corners.get(key);
    if (at === undefined) {
      at = positions.length / 3;
      corners.set(key, at);
      positions.push(...q);
    }
    index.push(at);
  }
  if (positions.some((v) => Math.abs(v) > 32767)) throw new Error('Mesh too big to pack in Int16');
  if (positions.length / 3 > 65535) throw new Error('Too many corners for a Uint16 index');
  return {
    positions: base64(new Uint8Array(Int16Array.from(positions).buffer)),
    index: base64(new Uint8Array(Uint16Array.from(index).buffer)),
  };
}

export async function computeFilm(): Promise<{ film: Film; meshes: Meshes }> {
  const wasm = await loadManifold();
  const whole = buildRecipe(wasm, hookRecipe()).positions;
  const top = buildRecipe(wasm, hookPiece('top')).positions;
  const bottom = buildRecipe(wasm, hookPiece('bottom')).positions;

  const analysis = analyse(repairMesh({ positions: whole }).mesh);
  const result = orient(analysis, { overhangAngleDeg: 45, loads: [{ direction: LOAD }] });
  const weights = goalWeights('strength', 'PLA');
  const ranked = rank(result, 'strength', { weights });
  const ratings = ratePoses(scoreAll(result, 'strength', weights));
  const base = result.evaluations[result.baselineIndex];
  const pick = ranked.options[0];

  const poses = result.evaluations.map((e, i) => {
    const p = describePose(e.down, base.down);
    const up: Vec3 = [-e.down[0], -e.down[1], -e.down[2]];
    return {
      down: [round(e.down[0], 4), round(e.down[1], 4), round(e.down[2], 4)] as Vec3,
      rating: round(ratings[i] / 100, 3),
      support: Math.round(e.metrics.supportVolume),
      height: round(e.metrics.buildHeight, 1),
      across: round(e.metrics.loadAcrossLayers, 3),
      // the shank's stress runs along z, where it broke
      strength: round(tsaiHill([0, 0, 1], up, PLA), 1),
      kind: p.kind,
      deg: Math.round(p.angleDeg),
    };
  });
  // "de bico": the best way up that leans it between 40° and 50° from the way it was drawn
  let tilted = -1;
  poses.forEach((p, i) => {
    if (p.kind !== 'tilted' || p.deg < 40 || p.deg > 50) return;
    if (tilted < 0 || p.rating > poses[tilted].rating) tilted = i;
  });

  const film: Film = {
    asDrawn: result.baselineIndex,
    pick: pick.index,
    tilted,
    reasons: pick.reasons,
    stress: round(stressEstimate().stress, 1),
    poses,
  };
  return { film, meshes: { whole: pack(whole), top: pack(top), bottom: pack(bottom) } };
}
