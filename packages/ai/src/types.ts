/**
 * The AI layer's vocabulary (WORKFLOW §3). Kept free of zod so the app can import it without
 * pulling the schema or any provider into the first load.
 */
import type { Goal, Side, Vec3, ViewName } from '@layerwise/core';

export const LOAD_TYPES = [
  'bending',
  'compression',
  'tension',
  'shear',
  'torsion',
  'impact',
] as const;
export type LoadType = (typeof LOAD_TYPES)[number];

/** "Where will it live?" on the objective screen. */
export const ENVIRONMENTS = ['indoors', 'outdoors', 'hot', 'flexes'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

/** Filament families the objective screen offers. Moves to packages/materials in Phase 3. */
export const MATERIAL_IDS = ['PLA', 'PETG', 'ASA', 'ABS', 'TPU', 'PA', 'PC'] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

/** Below this the app asks instead of pre-filling (WORKFLOW §3.4). */
export const CONFIDENCE_ASK = 0.6;
export const MAX_LOADS = 3;
export const MAX_QUESTIONS = 3;
export const MAX_FEATURES = 6;

export interface InsightLoad {
  /** Unit direction of the force acting on the part, in the part's frame. */
  direction: Vec3;
  /**
   * Where the force is applied, as fractions of the bounding box (0 = min, 1 = max on each
   * axis). Null when the model gave nothing usable; snapping then goes by direction alone.
   */
  at: Vec3 | null;
  /** Short description in the user's language ("inside the hook"). */
  where: string;
  type: LoadType | null;
}

/** What the model thinks the part is. Always confirmed or edited by the user. */
export interface PartInsight {
  object: string;
  /** 0–1. Below CONFIDENCE_ASK nothing is pre-filled. */
  confidence: number;
  loads: InsightLoad[];
  cosmeticSides: Side[];
  features: string[];
  environment: Environment | null;
  goal: Goal | null;
  material: MaterialId | null;
  /** Questions for the user, in their language. */
  questions: string[];
}

/** One rendered view of the part, ready to send (WORKFLOW §1.1 step 3). */
export interface RenderedView {
  name: ViewName;
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp';
  /** Base64 without the data: prefix. */
  base64: string;
  width: number;
  height: number;
}

/** The numbers that go with the views. No mesh, no file name. */
export interface GeometrySummary {
  /** Bounding box size, mm, in the part's frame. */
  sizeMm: Vec3;
  volumeCm3: number;
  surfaceAreaCm2: number;
  triangles: number;
  /** Separate solid bodies in the file. */
  shells: number;
  /** True when the mesh is closed (watertight), so the volume is real. */
  closed: boolean;
  /** Centre of mass as bounding-box fractions. */
  centerOfMass: Vec3;
  /** The largest flat faces: outward normal and area. */
  flatFaces: { normal: Vec3; areaMm2: number }[];
}

export type Locale = 'en' | 'pt';

export interface RecogniseInput {
  views: readonly RenderedView[];
  geometry: GeometrySummary;
  /** Language for `object`, `where` and `questions`. */
  locale: Locale;
}

export interface RecogniseResult {
  insight: PartInsight | null;
  /** Fields the model returned that did not validate (ignored, asked by hand instead). */
  dropped: string[];
  /** The model that gave the answer (after any escalation or fallback). */
  model: string;
  /** True when the fast model was unsure and the bigger one was asked. */
  escalated: boolean;
  usage: { inputTokens: number; outputTokens: number };
}

export const PROVIDER_IDS = ['none', 'claude', 'gemini', 'ollama'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const CLAUDE_MODELS = {
  /** Recognition, first try. */
  fast: 'claude-haiku-5-5',
  /** Hard parts: asked when the fast model is unsure (WORKFLOW §3.2). */
  best: 'claude-opus-5-5',
} as const;

/** auto: the fast model, then the bigger one when unsure. fast / best: that model only. */
export const CLAUDE_MODES = ['auto', 'fast', 'best'] as const;
export type ClaudeMode = (typeof CLAUDE_MODES)[number];

/** What the settings screen stores. The key never leaves the browser except to its provider. */
export type ProviderConfig =
  | { id: 'none' }
  | { id: 'claude'; apiKey: string; mode: ClaudeMode }
  | { id: 'gemini'; apiKey: string; model: string }
  | { id: 'ollama'; baseUrl: string; model: string };

/** One interface, so adding a provider is one file (WORKFLOW §3.2). */
export interface AIProvider {
  readonly id: ProviderId;
  recognise(input: RecogniseInput, signal?: AbortSignal): Promise<RecogniseResult>;
}

/** The questions do not depend on the AI being there. */
export const NO_INSIGHT: PartInsight = {
  object: '',
  confidence: 0,
  loads: [],
  cosmeticSides: [],
  features: [],
  environment: null,
  goal: null,
  material: null,
  questions: [],
};
