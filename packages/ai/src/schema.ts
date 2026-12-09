/**
 * The PartInsight contract (WORKFLOW §3.3) in zod. `WireInsight` is what the model is asked to
 * return; `parseInsight` reads whatever came back field by field, keeps what validates and
 * lists the rest, so a half-good answer still pre-fills what it can and the app asks the rest.
 */
import { GOALS, SIDES, normalize, type Goal, type Side, type Vec3 } from '@layerwise/core';
import { z } from 'zod';
import {
  ENVIRONMENTS,
  LOAD_TYPES,
  MATERIAL_IDS,
  MAX_FEATURES,
  MAX_LOADS,
  MAX_QUESTIONS,
  type Environment,
  type InsightLoad,
  type MaterialId,
  type PartInsight,
} from './types';

const WireVec = z.object({ x: z.number(), y: z.number(), z: z.number() });

/** What the model must return. No numeric bounds: structured outputs ignore them anyway. */
export const WireInsight = z.object({
  object: z.string(),
  confidence: z.number(),
  loads: z.array(
    z.object({
      direction: WireVec,
      applied_at: WireVec,
      where: z.string(),
      type: z.enum(LOAD_TYPES),
    }),
  ),
  cosmetic_faces: z.array(z.enum(SIDES)),
  functional_features: z.array(z.string()),
  environment_guess: z.enum([...ENVIRONMENTS, 'unknown']),
  suggested_goal: z.enum(GOALS),
  suggested_material: z.enum([...MATERIAL_IDS, 'unknown']),
  questions: z.array(z.string()),
});
export type WireInsight = z.infer<typeof WireInsight>;

/** The same contract as JSON Schema, for providers that take one (Gemini, Ollama). */
export function wireInsightJsonSchema(): Record<string, unknown> {
  const schema = { ...z.toJSONSchema(WireInsight, { target: 'draft-7' }) } as Record<
    string,
    unknown
  >;
  // Gemini refuses keys outside its subset, and $schema is one of them.
  delete schema.$schema;
  return schema;
}

const MAX_OBJECT = 120;
const MAX_TEXT = 200;
/** applied_at a little outside the box is a rounding slip; much further out is nonsense. */
const AT_SLACK = 0.25;

const finite = z.number().refine(Number.isFinite);
const vec = z.object({ x: finite, y: finite, z: finite });
const text = z.string().transform((s) => s.trim().replace(/\s+/g, ' '));

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

const MATERIAL_ALIASES: Record<string, MaterialId> = {
  NYLON: 'PA',
  PA6: 'PA',
  PA12: 'PA',
  'NYLON-CF': 'PA-CF',
  'PA6-CF': 'PA-CF',
  'PA12-CF': 'PA-CF',
  'PLA+': 'PLA',
  'ABS+': 'ABS',
  TPE: 'TPU',
  POLYCARBONATE: 'PC',
};

function material(v: unknown): MaterialId | null {
  if (typeof v !== 'string') return null;
  const key = v.trim().toUpperCase();
  const direct = MATERIAL_IDS.find((m) => m === key);
  return direct ?? MATERIAL_ALIASES[key] ?? null;
}

function strings(v: unknown, max: number, maxLength: number): { out: string[]; bad: number } {
  if (!Array.isArray(v)) return { out: [], bad: v === undefined ? 0 : 1 };
  const out: string[] = [];
  let bad = 0;
  for (const item of v) {
    const r = text.safeParse(item);
    if (!r.success || r.data === '') bad++;
    else if (out.length < max && !out.includes(r.data)) out.push(cut(r.data, maxLength));
  }
  return { out, bad };
}

function parseLoad(v: unknown, i: number, dropped: string[]): InsightLoad | null {
  if (typeof v !== 'object' || v === null) {
    dropped.push(`loads[${i}]`);
    return null;
  }
  const o = v as Record<string, unknown>;
  const d = vec.safeParse(o.direction);
  if (!d.success || Math.hypot(d.data.x, d.data.y, d.data.z) < 1e-6) {
    dropped.push(`loads[${i}]`);
    return null;
  }
  const direction = normalize([d.data.x, d.data.y, d.data.z]);

  let at: Vec3 | null = null;
  const a = vec.safeParse(o.applied_at);
  const inBox = (c: number) => c >= -AT_SLACK && c <= 1 + AT_SLACK;
  if (a.success && inBox(a.data.x) && inBox(a.data.y) && inBox(a.data.z)) {
    at = [clamp01(a.data.x), clamp01(a.data.y), clamp01(a.data.z)];
  } else if (o.applied_at !== undefined) {
    dropped.push(`loads[${i}].applied_at`);
  }

  const w = text.safeParse(o.where);
  const type = z.enum(LOAD_TYPES).safeParse(o.type);
  if (o.type !== undefined && !type.success) dropped.push(`loads[${i}].type`);
  return {
    direction,
    at,
    where: w.success ? cut(w.data, MAX_TEXT) : '',
    type: type.success ? type.data : null,
  };
}

export interface ParsedInsight {
  /** Null when nothing usable came back. */
  insight: PartInsight | null;
  /** Paths of the fields that were ignored. */
  dropped: string[];
}

/** Strips a ```json fence and parses, for providers that answer in free text. */
export function fromText(raw: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const body = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

export function parseInsight(raw: unknown): ParsedInsight {
  const value = typeof raw === 'string' ? fromText(raw) : raw;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { insight: null, dropped: ['*'] };
  }
  const o = value as Record<string, unknown>;
  const dropped: string[] = [];

  const obj = text.safeParse(o.object);
  const object = obj.success ? cut(obj.data, MAX_OBJECT) : '';
  if (!obj.success || object === '') dropped.push('object');

  const conf = finite.safeParse(o.confidence);
  if (!conf.success) dropped.push('confidence');
  // No name, no confidence: the app must ask.
  const confidence = conf.success && object !== '' ? clamp01(conf.data) : 0;

  const loads: InsightLoad[] = [];
  if (Array.isArray(o.loads)) {
    o.loads.forEach((l, i) => {
      if (i >= MAX_LOADS) {
        dropped.push(`loads[${i}]`);
        return;
      }
      const load = parseLoad(l, i, dropped);
      if (load) loads.push(load);
    });
  } else if (o.loads !== undefined) {
    dropped.push('loads');
  }

  const cosmeticSides: Side[] = [];
  if (Array.isArray(o.cosmetic_faces)) {
    for (const s of o.cosmetic_faces) {
      const side = typeof s === 'string' ? s.trim().toLowerCase() : '';
      if ((SIDES as readonly string[]).includes(side)) {
        if (!cosmeticSides.includes(side as Side)) cosmeticSides.push(side as Side);
      } else {
        dropped.push('cosmetic_faces');
      }
    }
  } else if (o.cosmetic_faces !== undefined) {
    dropped.push('cosmetic_faces');
  }

  const features = strings(o.functional_features, MAX_FEATURES, MAX_TEXT);
  if (features.bad > 0) dropped.push('functional_features');
  const questions = strings(o.questions, MAX_QUESTIONS, MAX_TEXT);
  if (questions.bad > 0) dropped.push('questions');

  const env = z.enum(ENVIRONMENTS).safeParse(o.environment_guess);
  const environment: Environment | null = env.success ? env.data : null;
  if (!env.success && o.environment_guess !== 'unknown' && o.environment_guess !== undefined) {
    dropped.push('environment_guess');
  }

  const g = z.enum(GOALS).safeParse(o.suggested_goal);
  const goal: Goal | null = g.success ? g.data : null;
  if (!g.success && o.suggested_goal !== undefined) dropped.push('suggested_goal');

  const mat = material(o.suggested_material);
  if (mat === null && o.suggested_material !== 'unknown' && o.suggested_material !== undefined) {
    dropped.push('suggested_material');
  }

  if (object === '' && loads.length === 0 && goal === null) {
    return { insight: null, dropped: [...new Set(dropped)] };
  }
  return {
    insight: {
      object,
      confidence,
      loads,
      cosmeticSides,
      features: features.out,
      environment,
      goal,
      material: mat,
      questions: questions.out,
    },
    dropped: [...new Set(dropped)],
  };
}
