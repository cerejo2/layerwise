import { createRequire as __lwRequire } from 'node:module'; const require = (() => { try { return __lwRequire(import.meta.url); } catch { return __lwRequire('file:///layerwise-remote.mjs'); } })();
import {
  ENVIRONMENTS,
  GOALS,
  LOAD_TYPES,
  MATERIAL_IDS,
  MAX_FEATURES,
  MAX_LOADS,
  MAX_QUESTIONS,
  SIDES,
  external_exports,
  normalize
} from "./chunk-I35CBXOJ.mjs";

// ../ai/src/schema.ts
var WireVec = external_exports.object({ x: external_exports.number(), y: external_exports.number(), z: external_exports.number() });
var WireInsight = external_exports.object({
  object: external_exports.string(),
  confidence: external_exports.number(),
  loads: external_exports.array(
    external_exports.object({
      direction: WireVec,
      applied_at: WireVec,
      where: external_exports.string(),
      type: external_exports.enum(LOAD_TYPES)
    })
  ),
  cosmetic_faces: external_exports.array(external_exports.enum(SIDES)),
  functional_features: external_exports.array(external_exports.string()),
  environment_guess: external_exports.enum([...ENVIRONMENTS, "unknown"]),
  suggested_goal: external_exports.enum(GOALS),
  suggested_material: external_exports.enum([...MATERIAL_IDS, "unknown"]),
  questions: external_exports.array(external_exports.string())
});
function wireInsightJsonSchema() {
  const schema = { ...external_exports.toJSONSchema(WireInsight, { target: "draft-7" }) };
  delete schema.$schema;
  return schema;
}
var MAX_OBJECT = 120;
var MAX_TEXT = 200;
var AT_SLACK = 0.25;
var finite = external_exports.number().refine(Number.isFinite);
var vec = external_exports.object({ x: finite, y: finite, z: finite });
var text = external_exports.string().transform((s) => s.trim().replace(/\s+/g, " "));
var clamp01 = (v) => Math.min(1, Math.max(0, v));
var cut = (s, max) => s.length > max ? `${s.slice(0, max - 1)}\u2026` : s;
var MATERIAL_ALIASES = {
  NYLON: "PA",
  PA6: "PA",
  PA12: "PA",
  "NYLON-CF": "PA-CF",
  "PA6-CF": "PA-CF",
  "PA12-CF": "PA-CF",
  "PLA+": "PLA",
  "ABS+": "ABS",
  TPE: "TPU",
  POLYCARBONATE: "PC"
};
function material(v) {
  if (typeof v !== "string") return null;
  const key = v.trim().toUpperCase();
  const direct = MATERIAL_IDS.find((m) => m === key);
  return direct ?? MATERIAL_ALIASES[key] ?? null;
}
function strings(v, max, maxLength) {
  if (!Array.isArray(v)) return { out: [], bad: v === void 0 ? 0 : 1 };
  const out = [];
  let bad = 0;
  for (const item of v) {
    const r = text.safeParse(item);
    if (!r.success || r.data === "") bad++;
    else if (out.length < max && !out.includes(r.data)) out.push(cut(r.data, maxLength));
  }
  return { out, bad };
}
function parseLoad(v, i, dropped) {
  if (typeof v !== "object" || v === null) {
    dropped.push(`loads[${i}]`);
    return null;
  }
  const o = v;
  const d = vec.safeParse(o.direction);
  if (!d.success || Math.hypot(d.data.x, d.data.y, d.data.z) < 1e-6) {
    dropped.push(`loads[${i}]`);
    return null;
  }
  const direction = normalize([d.data.x, d.data.y, d.data.z]);
  let at = null;
  const a = vec.safeParse(o.applied_at);
  const inBox = (c) => c >= -AT_SLACK && c <= 1 + AT_SLACK;
  if (a.success && inBox(a.data.x) && inBox(a.data.y) && inBox(a.data.z)) {
    at = [clamp01(a.data.x), clamp01(a.data.y), clamp01(a.data.z)];
  } else if (o.applied_at !== void 0) {
    dropped.push(`loads[${i}].applied_at`);
  }
  const w = text.safeParse(o.where);
  const type = external_exports.enum(LOAD_TYPES).safeParse(o.type);
  if (o.type !== void 0 && !type.success) dropped.push(`loads[${i}].type`);
  return {
    direction,
    at,
    where: w.success ? cut(w.data, MAX_TEXT) : "",
    type: type.success ? type.data : null
  };
}
function fromText(raw) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const body = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        return void 0;
      }
    }
    return void 0;
  }
}
function parseInsight(raw) {
  const value = typeof raw === "string" ? fromText(raw) : raw;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { insight: null, dropped: ["*"] };
  }
  const o = value;
  const dropped = [];
  const obj = text.safeParse(o.object);
  const object = obj.success ? cut(obj.data, MAX_OBJECT) : "";
  if (!obj.success || object === "") dropped.push("object");
  const conf = finite.safeParse(o.confidence);
  if (!conf.success) dropped.push("confidence");
  const confidence = conf.success && object !== "" ? clamp01(conf.data) : 0;
  const loads = [];
  if (Array.isArray(o.loads)) {
    o.loads.forEach((l, i) => {
      if (i >= MAX_LOADS) {
        dropped.push(`loads[${i}]`);
        return;
      }
      const load = parseLoad(l, i, dropped);
      if (load) loads.push(load);
    });
  } else if (o.loads !== void 0) {
    dropped.push("loads");
  }
  const cosmeticSides = [];
  if (Array.isArray(o.cosmetic_faces)) {
    for (const s of o.cosmetic_faces) {
      const side = typeof s === "string" ? s.trim().toLowerCase() : "";
      if (SIDES.includes(side)) {
        if (!cosmeticSides.includes(side)) cosmeticSides.push(side);
      } else {
        dropped.push("cosmetic_faces");
      }
    }
  } else if (o.cosmetic_faces !== void 0) {
    dropped.push("cosmetic_faces");
  }
  const features = strings(o.functional_features, MAX_FEATURES, MAX_TEXT);
  if (features.bad > 0) dropped.push("functional_features");
  const questions = strings(o.questions, MAX_QUESTIONS, MAX_TEXT);
  if (questions.bad > 0) dropped.push("questions");
  const env = external_exports.enum(ENVIRONMENTS).safeParse(o.environment_guess);
  const environment = env.success ? env.data : null;
  if (!env.success && o.environment_guess !== "unknown" && o.environment_guess !== void 0) {
    dropped.push("environment_guess");
  }
  const g = external_exports.enum(GOALS).safeParse(o.suggested_goal);
  const goal = g.success ? g.data : null;
  if (!g.success && o.suggested_goal !== void 0) dropped.push("suggested_goal");
  const mat = material(o.suggested_material);
  if (mat === null && o.suggested_material !== "unknown" && o.suggested_material !== void 0) {
    dropped.push("suggested_material");
  }
  if (object === "" && loads.length === 0 && goal === null) {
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
      questions: questions.out
    },
    dropped: [...new Set(dropped)]
  };
}

export {
  WireInsight,
  wireInsightJsonSchema,
  parseInsight
};
