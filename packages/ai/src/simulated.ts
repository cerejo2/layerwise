/**
 * SIMULATED answers, written by hand in the exact shape a model returns (WireInsight). They are
 * not the output of any model. They test everything after the model (reading, snapping,
 * searching) and stand in for it until the live check (`pnpm ai:live`) has been run.
 */
import type { FixtureId } from '@layerwise/core';
import type { WireInsight } from './schema';

export const SIMULATED_ANSWERS = {
  shelfBracket: {
    object: 'wall shelf bracket',
    confidence: 0.82,
    loads: [
      {
        direction: { x: 0, y: 0, z: -1 },
        applied_at: { x: 0.5, y: 0.5, z: 1 },
        where: 'top of the arm, under the shelf',
        type: 'bending',
      },
    ],
    cosmetic_faces: ['front'],
    functional_features: ['flat back leg against the wall', 'gusset under the arm'],
    environment_guess: 'indoors',
    suggested_goal: 'strength',
    suggested_material: 'PETG',
    questions: ['Will the shelf hold more than 5 kg?'],
  },
  hook: {
    object: 'wall hook',
    confidence: 0.86,
    loads: [
      {
        direction: { x: 0, y: 0, z: -1 },
        applied_at: { x: 0.5, y: 0.5, z: 0.2 },
        where: 'inside the J, where the strap rests',
        type: 'bending',
      },
    ],
    cosmetic_faces: ['front'],
    functional_features: ['tall flat back for mounting', 'raised lip so things do not slide off'],
    environment_guess: 'indoors',
    suggested_goal: 'strength',
    suggested_material: 'PETG',
    questions: ['How heavy is what hangs on it?'],
  },
  phoneStand: {
    object: 'phone stand',
    confidence: 0.9,
    loads: [
      {
        direction: { x: 0.7, y: 0, z: -0.7 },
        applied_at: { x: 0.5, y: 0.5, z: 0.5 },
        where: 'backrest, where the phone leans',
        type: 'bending',
      },
    ],
    cosmetic_faces: ['front', 'top'],
    functional_features: ['front lip that holds the phone', 'backrest at about 28 degrees'],
    environment_guess: 'indoors',
    suggested_goal: 'balanced',
    suggested_material: 'PLA',
    questions: ['Is it for a phone or a tablet?'],
  },
} as const satisfies Partial<Record<FixtureId, WireInsight>>;

/** An unsure answer: should make the app ask, and Claude's auto mode escalate. */
export const SIMULATED_UNSURE = {
  object: 'bracket or clip',
  confidence: 0.35,
  loads: [],
  cosmetic_faces: [],
  functional_features: [],
  environment_guess: 'unknown',
  suggested_goal: 'balanced',
  suggested_material: 'unknown',
  questions: ['What does this part attach to?'],
} as const satisfies WireInsight;
