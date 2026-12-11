/**
 * Builds the showpieces and studies one, in the engine worker: Manifold makes the solid from the
 * recipe, the engine tries every way up and ranks them for strength. Nothing here is a canned
 * number: it all runs on the visitor's computer, the way the tool runs on their own part.
 */
import type { Goal, Metrics, Reason, Vec3 } from '@layerwise/core';
import { recipeLink } from '@layerwise/cut';
import { appUrl } from '../account/index';
import { getEngine } from '../engine/client';
import { SHOWPIECE_LOADS, showpieceRecipe, type ShowpieceId } from './recipes';

export interface BuiltPiece {
  id: ShowpieceId;
  /** Triangle soup, mm, Z up, as drawn. */
  positions: Float32Array;
  size: Vec3;
  /** mm³ */
  volume: number;
  triangles: number;
}

export interface StudyPose {
  down: Vec3;
  metrics: Metrics;
}

export interface Study {
  id: ShowpieceId;
  /** Strength when the part carries a load (SHOWPIECE_LOADS), a balance otherwise. */
  goal: Goal;
  /** Ways up the engine tried, and how long it took here, ms. */
  tried: number;
  ms: number;
  asDrawn: StudyPose;
  /** The engine's pick for strength, then the runners-up. */
  pick: StudyPose & { reasons: Reason[] };
  others: StudyPose[];
  /** Every pose tried, in the order the engine tried them: down, and support in mm³. */
  poses: { down: Vec3; support: number }[];
}

const built = new Map<ShowpieceId, Promise<BuiltPiece>>();
let queue: Promise<unknown> = Promise.resolve();

/** One at a time: the worker holds a single current part. */
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

export function buildShowpiece(id: ShowpieceId): Promise<BuiltPiece> {
  const hit = built.get(id);
  if (hit) return hit;
  const job = inTurn(async () => {
    const part = await getEngine().loadRecipe(showpieceRecipe(id));
    return {
      id,
      positions: part.positions,
      size: part.size,
      volume: part.volume,
      triangles: part.triangles,
    };
  });
  built.set(id, job);
  return job;
}

const studies = new Map<ShowpieceId, Promise<Study>>();

/** Every way up, ranked in PETG: for strength with the part's load, for a balance without. */
export function studyShowpiece(id: ShowpieceId): Promise<Study> {
  const hit = studies.get(id);
  if (hit) return hit;
  const job = inTurn(async () => {
    const engine = getEngine();
    await engine.loadRecipe(showpieceRecipe(id));
    const load = SHOWPIECE_LOADS[id];
    const search = await engine.search(45, undefined, { loads: load ? [{ direction: load }] : [] });
    const goal: Goal = load ? 'strength' : 'balanced';
    const ranked = await engine.rank(goal, 'PETG');
    const base = search.evaluations[search.baselineIndex];
    const [first, ...rest] = ranked.options;
    return {
      id,
      goal,
      tried: search.evaluations.length,
      ms: search.elapsedMs,
      asDrawn: { down: base.down, metrics: base.metrics },
      pick: {
        down: first.evaluation.down,
        metrics: first.evaluation.metrics,
        reasons: first.reasons,
      },
      others: rest
        .slice(0, 3)
        .map((o) => ({ down: o.evaluation.down, metrics: o.evaluation.metrics })),
      poses: search.evaluations.map((e) => ({ down: e.down, support: e.metrics.supportVolume })),
    };
  });
  studies.set(id, job);
  return job;
}

/** The tool, with this showpiece open (the same link Claude gives in the chat). */
export const showpieceHref = (id: ShowpieceId) => recipeLink(appUrl, showpieceRecipe(id));
