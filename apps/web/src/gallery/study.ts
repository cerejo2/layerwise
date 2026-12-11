/**
 * The engine's study of any piece in the collection, run when its plate opens: every way up,
 * ranked for the part's job (strength when it carries a load, a balance otherwise).
 */
import { fixture, type Goal, type Metrics, type Reason, type Vec3 } from '@layerwise/core';
import { getEngine } from '../engine/client';
import { buildShowpiece, inTurn, studyShowpiece } from '../showpieces/load';
import type { Item } from './items';

export interface PlateStudy {
  goal: Goal;
  tried: number;
  ms: number;
  asDrawn: { down: Vec3; metrics: Metrics };
  pick: { down: Vec3; metrics: Metrics; reasons: Reason[] };
}

const studies = new Map<string, Promise<PlateStudy>>();

export function studyItem(
  item: Extract<Item, { kind: 'fixture' | 'showpiece' }>,
): Promise<PlateStudy> {
  const key = `${item.kind}:${item.id}`;
  const hit = studies.get(key);
  if (hit) return hit;
  const job =
    item.kind === 'showpiece'
      ? studyShowpiece(item.id).then((s) => ({ goal: 'strength' as Goal, ...s }))
      : inTurn(async () => {
          const engine = getEngine();
          const part = await engine.loadFixture(item.id);
          const goal: Goal = part.loads && part.loads.length > 0 ? 'strength' : 'balanced';
          const search = await engine.search(45);
          const ranked = await engine.rank(goal, 'PLA');
          const base = search.evaluations[search.baselineIndex];
          const first = ranked.options[0];
          return {
            goal,
            tried: search.evaluations.length,
            ms: search.elapsedMs,
            asDrawn: { down: base.down, metrics: base.metrics },
            pick: {
              down: first.evaluation.down,
              metrics: first.evaluation.metrics,
              reasons: first.reasons,
            },
          };
        });
  studies.set(key, job);
  return job;
}

/** The piece's triangles: built here for a test part, in the worker for a showpiece. */
export async function positionsOf(
  item: Extract<Item, { kind: 'fixture' | 'showpiece' }>,
): Promise<Float32Array> {
  if (item.kind === 'fixture') return fixture(item.id).build().positions;
  return (await buildShowpiece(item.id)).positions;
}
