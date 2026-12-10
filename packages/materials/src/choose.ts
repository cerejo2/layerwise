/**
 * "Choose for me" (WORKFLOW §2.5): where the part lives, the goal and the printer → a filament,
 * the reasons, and up to two alternatives. Plain rules with visible costs, so every pick can
 * be explained in a sentence and checked by hand.
 */
import type { Goal } from '@layerwise/core';
import {
  MATERIAL_IDS,
  MATERIALS,
  type Environment,
  type Material,
  type MaterialId,
} from './materials';
import { blocks, printerIssues, type Printer, type PrinterIssue } from './printer';

/** Every reason a choice can give. The app translates each one (locales test). */
export const CHOICE_REASONS = [
  'easiest',
  'easy',
  'uv',
  'uvLimit',
  'heat',
  'heatLimit',
  'flex',
  'tough',
  'brittle',
  'betterNeedsEnclosure',
] as const;
export type ChoiceReasonCode = (typeof CHOICE_REASONS)[number];

export interface ChoiceReason {
  code: ChoiceReasonCode;
  /** c: °C. other: a material id. */
  params?: Record<string, number | string>;
}

export interface MaterialOption {
  id: MaterialId;
  reasons: ChoiceReason[];
  /** What the user's printer lacks for it (never a blocking issue). */
  issues: PrinterIssue[];
}

export interface MaterialChoice extends MaterialOption {
  pick: MaterialId;
  alternatives: MaterialOption[];
}

export interface ChooseInput {
  goal: Goal;
  environment: Environment | null;
  printer: Printer;
  /** A shop's filaments: I pick only from these. Every filament when absent. */
  offered?: readonly MaterialId[];
}

interface Needs {
  /** It must not soften below this, °C. */
  minHeatC: number | null;
  uv: boolean;
  /** The part bends in use: the whole of it (flex), or a clip or hinge (tough). */
  bend: 'flex' | 'tough' | null;
  /** Strength: bending before breaking beats snapping. */
  tough: boolean;
  /** How much an easier filament counts. */
  ease: number;
}

/** A car in the sun, a shelf near a motor. */
const HOT_C = 80;
/** A dark part in the summer sun. */
const SUN_C = 60;
const HEAT_COST_PER_20C = 3;
const UV_COST = { poor: 2, fair: 0.5, good: 0 } as const;
const BEND_COST = { right: 0, close: 1.5, wrong: 3 } as const;
const BRITTLE_COST = 1;
const DIFFICULTY_COST = 0.1;
const ENCLOSURE_COST = 4;
const ENCLOSURE_HELPS_COST = 1;
/** No question asks for stiffness yet, so fibre is never the default. */
const FIBRE_COST = 0.5;
/** An alternative must be nearly as good overall, or better at the job itself. */
const ALT_MARGIN = 2;
const MAX_ALTERNATIVES = 2;

function needsOf(goal: Goal, environment: Environment | null): Needs {
  const flexes = environment === 'flexes';
  return {
    minHeatC: environment === 'hot' ? HOT_C : environment === 'outdoors' ? SUN_C : null,
    uv: environment === 'outdoors',
    bend: flexes ? (goal === 'strength' ? 'tough' : 'flex') : null,
    tough: !flexes && goal === 'strength',
    ease: goal === 'strength' ? 0.5 : 1,
  };
}

/** How badly the filament fits the job, before the printer and the effort. */
function jobCost(m: Material, n: Needs): number {
  let p = 0;
  if (n.minHeatC !== null && m.heatC < n.minHeatC) {
    p += (HEAT_COST_PER_20C * (n.minHeatC - m.heatC)) / 20;
  }
  if (n.uv) p += UV_COST[m.uv];
  if (n.bend === 'flex') {
    p += m.flexible ? BEND_COST.right : m.tough ? BEND_COST.close : BEND_COST.wrong;
  }
  if (n.bend === 'tough') {
    p += m.tough ? BEND_COST.right : m.flexible ? BEND_COST.close : BEND_COST.wrong;
  }
  if (n.tough && !m.tough) p += BRITTLE_COST;
  return p;
}

function reasonsFor(m: Material, n: Needs): ChoiceReason[] {
  const r: ChoiceReason[] = [];
  if (n.uv && m.uv === 'good') r.push({ code: 'uv' });
  if (n.uv && m.uv === 'poor') r.push({ code: 'uvLimit' });
  if (n.minHeatC !== null) {
    r.push({ code: m.heatC >= n.minHeatC ? 'heat' : 'heatLimit', params: { c: m.heatC } });
  }
  if (n.bend && m.flexible) r.push({ code: 'flex' });
  if ((n.bend || n.tough) && m.tough) r.push({ code: 'tough' });
  if ((n.bend || n.tough) && !m.tough && !m.flexible) r.push({ code: 'brittle' });
  if (m.difficulty === 0) r.push({ code: 'easiest' });
  else if (m.difficulty <= 1) r.push({ code: 'easy' });
  return r;
}

export function chooseMaterial({
  goal,
  environment,
  printer,
  offered,
}: ChooseInput): MaterialChoice {
  const n = needsOf(goal, environment);
  const ids = offered ? MATERIAL_IDS.filter((id) => offered.includes(id)) : MATERIAL_IDS;
  // Out: what this printer can't print, and a flexible filament for a rigid part, unless a
  // shop offers nothing else.
  const rigidOnly = environment !== 'flexes' && ids.some((id) => !MATERIALS[id].flexible);
  const scored = ids.flatMap((id) => {
    const m = MATERIALS[id];
    const issues = printerIssues(m, printer);
    if (issues.some(blocks) || (m.flexible && rigidOnly)) return [];
    const job = jobCost(m, n);
    let total = job + m.difficulty * DIFFICULTY_COST * n.ease;
    if (m.stiff) total += FIBRE_COST;
    if (issues.includes('needsEnclosure')) total += ENCLOSURE_COST;
    if (issues.includes('enclosureHelps')) total += ENCLOSURE_HELPS_COST;
    return [{ m, issues, job, total }];
  });
  // Stable: ties keep MATERIAL_IDS order, easier and more common first.
  scored.sort((a, b) => a.total - b.total);
  const [best, ...rest] = scored;

  const option = (s: (typeof scored)[number]): MaterialOption => ({
    id: s.m.id,
    reasons: reasonsFor(s.m, n),
    issues: s.issues,
  });

  const reasons = reasonsFor(best.m, n);
  // Say so when the printer, not the job, decided.
  const bestAtJob = [...scored].sort((a, b) => a.job - b.job || a.total - b.total)[0];
  if (bestAtJob.job < best.job - 1e-9 && bestAtJob.issues.includes('needsEnclosure')) {
    reasons.push({ code: 'betterNeedsEnclosure', params: { other: bestAtJob.m.id } });
  }

  const alternatives = rest
    .filter((s) => s.job < best.job - 1e-9 || s.total <= best.total + ALT_MARGIN)
    .slice(0, MAX_ALTERNATIVES)
    .map(option);

  return { id: best.m.id, pick: best.m.id, reasons, issues: best.issues, alternatives };
}
