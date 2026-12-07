/**
 * Why a pose was picked, as codes + numbers. The app turns them into sentences (EN/PT), so the
 * engine never ships text.
 */
import type { Goal } from './goals';
import { angleDeg, type Vec3 } from './math';
import type { Analysis } from './mesh';
import { MAX_TIPPING, type EvaluateOptions, type Metrics } from './metrics';
import type { Weights } from './objectives';

export const POSE_KINDS = ['same', 'upsideDown', 'onSide', 'tilted'] as const;
export type PoseKind = (typeof POSE_KINDS)[number];

export interface PoseDescription {
  kind: PoseKind;
  /** Rotation from the upload pose, degrees. */
  angleDeg: number;
}

/** Names the move from the upload pose in words a person would use. */
export function describePose(down: Vec3, baselineDown: Vec3): PoseDescription {
  const angle = angleDeg(down, baselineDown);
  const kind: PoseKind =
    angle < 3
      ? 'same'
      : angle > 170
        ? 'upsideDown'
        : angle >= 80 && angle <= 100
          ? 'onSide'
          : 'tilted';
  return { kind, angleDeg: angle };
}

/** Every reason the engine can give. The app must translate each one (locales test). */
export const REASON_CODES = [
  'alreadyBest',
  'asUploaded',
  'supportsRemoved',
  'supportsReduced',
  'supportsTradeoff',
  'shorterFirstLayer',
  'heightReduced',
  'layersAlongLoad',
  'layersAlongLength',
  'largestFlatFaceOnBed',
  'moreBedContact',
  'fewerSupportMarks',
  'smootherSlopes',
  'steadier',
  'unstableBase',
  'bestTradeoff',
  'similarScore',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export interface Reason {
  code: ReasonCode;
  params?: Record<string, number>;
}

/** Which reasons matter most for each goal, most important first. */
const PRIORITY: Record<Goal, ReasonCode[]> = {
  strength: [
    'layersAlongLoad',
    'layersAlongLength',
    'supportsRemoved',
    'supportsReduced',
    'shorterFirstLayer',
    'steadier',
    'moreBedContact',
    'largestFlatFaceOnBed',
    'heightReduced',
    'fewerSupportMarks',
    'smootherSlopes',
  ],
  looks: [
    'fewerSupportMarks',
    'supportsRemoved',
    'supportsReduced',
    'shorterFirstLayer',
    'smootherSlopes',
    'largestFlatFaceOnBed',
    'steadier',
    'moreBedContact',
    'heightReduced',
    'layersAlongLoad',
    'layersAlongLength',
  ],
  speed: [
    'heightReduced',
    'supportsRemoved',
    'supportsReduced',
    'shorterFirstLayer',
    'steadier',
    'largestFlatFaceOnBed',
    'moreBedContact',
    'fewerSupportMarks',
    'smootherSlopes',
    'layersAlongLoad',
    'layersAlongLength',
  ],
  material: [
    'supportsRemoved',
    'supportsReduced',
    'shorterFirstLayer',
    'largestFlatFaceOnBed',
    'moreBedContact',
    'steadier',
    'heightReduced',
    'fewerSupportMarks',
    'smootherSlopes',
    'layersAlongLoad',
    'layersAlongLength',
  ],
  balanced: [
    'supportsRemoved',
    'supportsReduced',
    'shorterFirstLayer',
    'heightReduced',
    'layersAlongLoad',
    'layersAlongLength',
    'largestFlatFaceOnBed',
    'steadier',
    'moreBedContact',
    'fewerSupportMarks',
    'smootherSlopes',
  ],
};

export const MAX_REASONS = 3;

const lessBy = (from: number, to: number): number => Math.round((1 - to / from) * 100);

export interface ExplainInput {
  goal: Goal;
  analysis: Analysis;
  settings: EvaluateOptions;
  down: Vec3;
  metrics: Metrics;
  baselineDown: Vec3;
  baseline: Metrics;
  /** Is this the top pick (vs. an alternative)? */
  isBest: boolean;
  /** The weights the ranking used, when the material changed them. */
  weights?: Weights;
}

/** Up to three reasons, in the order that matters for the goal. Costs are never hidden. */
export function explain(x: ExplainInput): Reason[] {
  const pose = describePose(x.down, x.baselineDown);
  if (pose.kind === 'same') return [{ code: x.isBest ? 'alreadyBest' : 'asUploaded' }];

  const m = x.metrics;
  const b = x.baseline;
  const a = x.analysis;
  const found = new Map<ReasonCode, Reason>();
  const add = (code: ReasonCode, params?: Record<string, number>) =>
    found.set(code, params ? { code, params } : { code });

  const significant = Math.max(1, 0.002 * a.volume); // mm³ of support worth mentioning
  if (b.supportVolume > significant) {
    if (m.supportVolume <= Math.max(0.5, 0.03 * b.supportVolume)) add('supportsRemoved');
    else if (m.supportVolume < 0.85 * b.supportVolume)
      add('supportsReduced', { pct: lessBy(b.supportVolume, m.supportVolume) });
  }
  const tradeoff = m.supportVolume > significant && m.supportVolume > 1.15 * b.supportVolume;

  if (m.buildHeight < 0.9 * b.buildHeight)
    add('heightReduced', { pct: lessBy(b.buildHeight, m.buildHeight) });

  // With no load given, the metric falls back to the long axis: say so, don't claim a load.
  const loadsGiven = (x.settings.loads?.length ?? 0) > 0;
  if (
    (loadsGiven || x.goal === 'strength') &&
    m.loadAcrossLayers < 0.3 &&
    b.loadAcrossLayers - m.loadAcrossLayers >= 0.3
  ) {
    add(loadsGiven ? 'layersAlongLoad' : 'layersAlongLength');
  }

  const top = a.flatFaces[0];
  if (
    top &&
    angleDeg(x.down, top.normal) < 2 &&
    angleDeg(x.baselineDown, top.normal) >= 2 &&
    m.contactArea > 0.5 * top.area
  ) {
    add('largestFlatFaceOnBed');
  }

  if (
    m.contactArea > 1.25 * b.contactArea &&
    m.contactArea - b.contactArea > 0.01 * a.surfaceArea
  ) {
    add('moreBedContact', { cm2: Math.round(m.contactArea / 10) / 10 });
  }

  // Support marks: on the faces the user marked, or anywhere if none are marked.
  const cosmetic = x.settings.cosmeticMask !== undefined;
  const marksBefore = cosmetic ? b.cosmeticExposure : b.overhangArea;
  const marksAfter = cosmetic ? m.cosmeticExposure : m.overhangArea;
  if (
    marksBefore > 0.005 * a.surfaceArea &&
    marksAfter < 0.85 * marksBefore &&
    (cosmetic || !found.has('supportsRemoved'))
  ) {
    add('fewerSupportMarks', { pct: lessBy(marksBefore, marksAfter) });
  }

  if (b.stairStep > 0.01 * a.surfaceArea && m.stairStep < 0.8 * b.stairStep) {
    add('smootherSlopes', { pct: lessBy(b.stairStep, m.stairStep) });
  }

  if (b.tippingRisk >= 2 && m.tippingRisk < 0.7 * b.tippingRisk) add('steadier');

  // Only worth saying when the filament warps, which is when its weights count it.
  if (
    (x.weights?.footprintSpan ?? 0) > 0 &&
    m.footprintSpan > 0 &&
    m.footprintSpan < 0.85 * b.footprintSpan
  ) {
    add('shorterFirstLayer', { pct: lessBy(b.footprintSpan, m.footprintSpan) });
  }

  // Costs are always shown, even if that leaves room for fewer gains.
  const costs: Reason[] = [];
  if (tradeoff)
    costs.push({
      code: 'supportsTradeoff',
      params: { cm3: Math.round(m.supportVolume / 100) / 10 },
    });
  if (m.tippingRisk >= MAX_TIPPING && b.tippingRisk < MAX_TIPPING)
    costs.push({ code: 'unstableBase' });

  const gains = PRIORITY[x.goal].flatMap((code) => found.get(code) ?? []);
  const head: Reason[] =
    gains.length > 0 ? gains : [{ code: x.isBest ? 'bestTradeoff' : 'similarScore' }];
  return [...head.slice(0, Math.max(1, MAX_REASONS - costs.length)), ...costs].slice(
    0,
    MAX_REASONS,
  );
}
