/**
 * The hook, built in the engine worker from its recipe: whole, and in the two pieces it breaks
 * into; then the engine's study of it, for the load the spool puts on it. All on this computer.
 */
import type { Metrics, Reason, Vec3 } from '@layerwise/core';
import { recipeLink } from '@layerwise/cut';
import { appUrl } from '../account/index';
import { getEngine } from '../engine/client';
import { inTurn } from '../showpieces/load';
import { hookPiece, hookRecipe, LOAD } from './hook';

export interface HookParts {
  whole: Float32Array;
  top: Float32Array;
  bottom: Float32Array;
}

export interface HookStudy {
  tried: number;
  ms: number;
  asDrawn: { down: Vec3; metrics: Metrics };
  pick: { down: Vec3; metrics: Metrics; reasons: Reason[] };
  /** Every pose tried: its down direction and where it stands for strength, 0 (worst) to 1 (best). */
  poses: { down: Vec3; score: number }[];
}

let parts: Promise<HookParts> | null = null;

export function buildHook(): Promise<HookParts> {
  parts ??= inTurn(async () => {
    const engine = getEngine();
    const whole = (await engine.loadRecipe(hookRecipe())).positions;
    const top = (await engine.loadRecipe(hookPiece('top'))).positions;
    const bottom = (await engine.loadRecipe(hookPiece('bottom'))).positions;
    return { whole, top, bottom };
  });
  return parts;
}

let study: Promise<HookStudy> | null = null;

export function studyHook(): Promise<HookStudy> {
  study ??= inTurn(async () => {
    const engine = getEngine();
    await engine.loadRecipe(hookRecipe());
    const search = await engine.search(45, undefined, { loads: [{ direction: LOAD }] });
    const ranked = await engine.rank('strength', 'PLA');
    const base = search.evaluations[search.baselineIndex];
    const first = ranked.options[0];
    return {
      tried: search.evaluations.length,
      ms: search.elapsedMs,
      asDrawn: { down: base.down, metrics: base.metrics },
      pick: {
        down: first.evaluation.down,
        metrics: first.evaluation.metrics,
        reasons: first.reasons,
      },
      poses: search.evaluations.map((e, i) => ({
        down: e.down,
        score: ranked.ratings.strength[i] / 100,
      })),
    };
  });
  return study;
}

/** The tool, with the hook open in it (the same link Claude gives in the chat). */
export const hookHref = () => recipeLink(appUrl, hookRecipe());
