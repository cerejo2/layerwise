/**
 * The Showroom's shelf (WORKFLOW §5.3): sample parts, each with the pose the engine picks for it.
 * The poses are worked out once with the real engine (`pnpm showroom` writes shelf.json) so the
 * first screen shows them without loading the engine; shelf.test.ts fails when they go stale.
 * Worked out as the questions screen does for a sample opened from the shelf: goal balanced,
 * the material I'd choose, the default printer, the forces the part was made for placed as the
 * tool places them (placeLoad, from their direction alone), nothing marked as visible.
 */
import {
  analyse,
  faceRegions,
  fixture,
  orient,
  placeLoad,
  rank,
  repairMesh,
  type FixtureId,
  type PoseKind,
  type Reason,
  type Vec3,
} from '@layerwise/core';
import { DEFAULT_PRINTER, chooseMaterial, goalWeights, overhangDegFor } from '@layerwise/materials';

/** Each one a lesson: support gone, flipped over, laid down, and one already right. */
export const SHELF_IDS = [
  'shelfBracket',
  'hook',
  'clip',
  'mushroom',
  'lid',
  'gear',
] as const satisfies readonly FixtureId[];

export type ShelfId = (typeof SHELF_IDS)[number];

export interface ShelfEntry {
  id: ShelfId;
  /** The direction that ends up facing the bed, in the part's own frame. */
  down: Vec3;
  pose: PoseKind;
  /** Support, mm³: as the part came, and in the chosen pose. */
  supportBefore: number;
  supportAfter: number;
  /** The engine's reasons for the pose, most important first, with their numbers. */
  reasons: Reason[];
}

const round = (x: number, places: number): number => {
  const f = 10 ** places;
  const r = Math.round(x * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

export function shelfEntry(id: ShelfId): ShelfEntry {
  const goal = 'balanced';
  const printer = DEFAULT_PRINTER;
  const material = chooseMaterial({ goal, environment: null, printer }).pick;
  const part = fixture(id);
  const analysis = analyse(repairMesh(part.build()).mesh);
  const regions = faceRegions(analysis);
  const loads = (part.loads ?? []).flatMap((l) => {
    const placed = placeLoad(analysis, regions, { direction: l.direction, at: null });
    return placed ? [{ direction: placed.direction }] : [];
  });
  const found = orient(analysis, { overhangAngleDeg: overhangDegFor(material), loads });
  const ranked = rank(found, goal, { weights: goalWeights(goal, material), bed: printer.bed });
  const best = ranked.options[0];
  const before = found.evaluations[found.baselineIndex].metrics.supportVolume;
  return {
    id,
    down: best.evaluation.down.map((x) => round(x, 4)) as unknown as Vec3,
    pose: best.pose.kind,
    supportBefore: round(before, 0),
    supportAfter: round(best.evaluation.metrics.supportVolume, 0),
    reasons: best.reasons.map(({ code, params }) =>
      params
        ? {
            code,
            params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, round(v, 1)])),
          }
        : { code },
    ),
  };
}

export const computeShelf = (): ShelfEntry[] => SHELF_IDS.map(shelfEntry);
