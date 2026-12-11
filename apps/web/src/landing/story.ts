/**
 * The landing page's story (WORKFLOW §5.1): one part, the shelf bracket, taken through the search
 * the way the tool takes it, for the goal its job asks for (it holds a shelf: strength).
 * Worked out once with the real engine: `pnpm showroom` writes story.json next to this file, and
 * story.test.ts fails when it goes stale, so the landing page never loads the engine to tell it.
 *
 * Four poses: as drawn (the arm hangs in the air), upside down, on its back (the wall plate on
 * the bed) and the engine's pick. Each with what the engine measured there: the support, the
 * height, and whether the shelf's weight pulls along the layers or pries them apart.
 */
import {
  analyse,
  evaluate,
  faceRegions,
  fixture,
  orient,
  placeLoad,
  rank,
  repairMesh,
  type Reason,
  type Vec3,
} from '@layerwise/core';
import {
  DEFAULT_PRINTER,
  chooseMaterial,
  estimatePrint,
  goalWeights,
  overhangDegFor,
  parsePrices,
  recommendSettings,
  type MaterialId,
  type SettingKey,
} from '@layerwise/materials';

export const STORY_PART = 'shelfBracket' as const;
export const STORY_GOAL = 'strength' as const;

/** The poses the story stops at, in order; the last is the engine's pick. */
export const STORY_POSES = ['asDrawn', 'upsideDown', 'onBack', 'pick'] as const;
export type StoryPoseKey = (typeof STORY_POSES)[number];

/** Down directions in the part's own frame (Z up, the arm on top, the wall plate at x = 0). */
const DOWNS: Record<Exclude<StoryPoseKey, 'pick'>, Vec3> = {
  asDrawn: [0, 0, -1],
  upsideDown: [0, 0, 1],
  onBack: [-1, 0, 0],
};

export interface StoryPose {
  key: StoryPoseKey;
  down: Vec3;
  /** Support the engine measured, mm³. */
  support: number;
  /** Build height, mm. */
  height: number;
  /** The shelf's weight pulls along the layers (true) or pries them apart (false). */
  alongLoad: boolean;
}

/** The settings the page shows, in this order. */
export const STORY_SETTINGS = [
  'layerHeight',
  'walls',
  'infill',
  'infillPattern',
  'supports',
  'nozzleTemp',
  'bedTemp',
] as const satisfies readonly SettingKey[];

export interface Story {
  material: MaterialId;
  /** The shelf's weight, where the tool places it: the point it presses on and its direction. */
  load: { point: Vec3; direction: Vec3 };
  /** Orientations the engine scored. */
  tried: number;
  poses: StoryPose[];
  /** The engine's reasons for the pick, most important first. */
  reasons: Reason[];
  settings: { key: (typeof STORY_SETTINGS)[number]; value: number | string }[];
  /** Plastic and time for the pick, as ranges. */
  grams: [number, number];
  minutes: [number, number];
}

const round = (x: number, places: number): number => {
  const f = 10 ** places;
  const r = Math.round(x * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

/** Across the layers past this share of the load, the weight pries them apart. */
const ACROSS = 0.5;

export function computeStory(): Story {
  const goal = STORY_GOAL;
  const printer = DEFAULT_PRINTER;
  const material = chooseMaterial({ goal, environment: null, printer }).pick;
  const part = fixture(STORY_PART);
  const analysis = analyse(repairMesh(part.build()).mesh);
  const regions = faceRegions(analysis);
  const placed = (part.loads ?? []).flatMap((l) => {
    const p = placeLoad(analysis, regions, { direction: l.direction, at: null });
    return p ? [p] : [];
  });
  const loads = placed.map((p) => ({ direction: p.direction }));
  const settings = { overhangAngleDeg: overhangDegFor(material), loads };
  const found = orient(analysis, settings);
  const ranked = rank(found, goal, { weights: goalWeights(goal, material), bed: printer.bed });
  const best = ranked.options[0];

  const pose = (key: StoryPoseKey, down: Vec3): StoryPose => {
    const m = evaluate(analysis, down, settings);
    return {
      key,
      down: down.map((x) => round(x, 4)) as unknown as Vec3,
      support: round(m.supportVolume, 0),
      height: round(m.buildHeight, 1),
      alongLoad: m.loadAcrossLayers < ACROSS,
    };
  };
  const pick = best.evaluation.metrics;
  const advice = recommendSettings({
    goal,
    material,
    printer,
    environment: null,
    metrics: pick,
    partVolume: analysis.volume,
  });
  const estimate = estimatePrint({
    volume: analysis.volume,
    surfaceArea: analysis.surfaceArea,
    metrics: pick,
    advice,
    material,
    printer,
    pricePerKg: parsePrices(null)[material],
  });

  const vec = (v: Vec3) => v.map((x) => round(x, 2)) as unknown as Vec3;
  return {
    material,
    load: { point: vec(placed[0].point), direction: vec(placed[0].direction) },
    tried: found.evaluations.length,
    poses: [
      pose('asDrawn', DOWNS.asDrawn),
      pose('upsideDown', DOWNS.upsideDown),
      pose('onBack', DOWNS.onBack),
      pose('pick', best.evaluation.down),
    ],
    reasons: best.reasons.map(({ code, params }) =>
      params
        ? {
            code,
            params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, round(v, 1)])),
          }
        : { code },
    ),
    settings: STORY_SETTINGS.map((key) => {
      const s = advice.settings.find((x) => x.key === key);
      if (!s) throw new Error(`No ${key} in the advice`);
      return { key, value: s.value };
    }),
    grams: [round(estimate.grams[0], 0), round(estimate.grams[1], 0)],
    minutes: [round(estimate.minutes[0], 0), round(estimate.minutes[1], 0)],
  };
}
