/**
 * Phase 2 "done when" (WORKFLOW §6): the shelf bracket, the hook and the phone stand recognised
 * with a correct load direction. One definition of "correct", shared by the simulated test
 * (doneWhen.test.ts) and the live check (`pnpm ai:live`).
 */
import {
  analyse,
  angleDeg,
  faceRegions,
  fixture,
  placeLoad,
  repairMesh,
  type Analysis,
  type FaceRegions,
  type PlacedLoad,
  type Region,
  type Vec3,
} from '@layerwise/core';
import { CONFIDENCE_ASK, type PartInsight } from './types';

export const DONE_WHEN_PARTS = ['shelfBracket', 'hook', 'phoneStand'] as const;
export type DoneWhenPart = (typeof DONE_WHEN_PARTS)[number];

/** A recognised direction this close to the right one counts (it snaps square below 20°). */
export const DIRECTION_TOLERANCE_DEG = 20;

/** What a correct recognition must lead to, from the parts' own geometry (fixtures.ts). */
export const EXPECTED: Record<
  DoneWhenPart,
  { direction: Vec3; face: (r: Region) => boolean; what: string }
> = {
  shelfBracket: {
    direction: [0, 0, -1],
    face: (r) => r.normal[2] > 0.99 && Math.abs(r.centroid[2] - 60) < 0.01,
    what: 'down, on top of the arm',
  },
  hook: {
    direction: [0, 0, -1],
    // The floor of the J: x 10–20, z = 10. Not the top of the stem, not the lip.
    face: (r) =>
      r.normal[2] > 0.99 &&
      Math.abs(r.centroid[0] - 15) < 0.5 &&
      Math.abs(r.centroid[2] - 10) < 0.5,
    what: 'down, inside the J',
  },
  phoneStand: {
    // Square into the 28° backrest.
    direction: [0.883, 0, -0.47],
    face: (r) => angleDeg(r.normal, [-0.883, 0, 0.47]) < 2,
    what: 'into the backrest',
  },
};

/** The part as the app's worker sees it: repaired, analysed, split into faces. */
export function loadPart(id: DoneWhenPart): { analysis: Analysis; regions: FaceRegions } {
  const analysis = analyse(repairMesh(fixture(id).build()).mesh);
  return { analysis, regions: faceRegions(analysis) };
}

export interface RecognitionCheck {
  /** Confident enough that the app pre-fills instead of asking. */
  sure: boolean;
  placed: PlacedLoad | null;
  /** Angle between the placed load and the right one, degrees; null without a load. */
  directionErrorDeg: number | null;
  rightFace: boolean;
  pass: boolean;
}

/** Puts the insight's first load on the part, the way the app does, and judges it. */
export function checkRecognition(id: DoneWhenPart, insight: PartInsight | null): RecognitionCheck {
  const expected = EXPECTED[id];
  const sure = insight !== null && insight.confidence >= CONFIDENCE_ASK;
  const hint = insight?.loads[0];
  if (!hint) return { sure, placed: null, directionErrorDeg: null, rightFace: false, pass: false };
  const { analysis, regions } = loadPart(id);
  const placed = placeLoad(analysis, regions, hint);
  const directionErrorDeg = placed ? angleDeg(placed.direction, expected.direction) : null;
  const rightFace = placed !== null && expected.face(regions.regions[placed.region]);
  const pass =
    sure && rightFace && directionErrorDeg !== null && directionErrorDeg <= DIRECTION_TOLERANCE_DEG;
  return { sure, placed, directionErrorDeg, rightFace, pass };
}
