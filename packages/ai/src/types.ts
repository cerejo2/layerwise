/**
 * The AI layer's vocabulary (WORKFLOW §3). Kept free of zod so the app can import it without
 * pulling the schema or any provider into the first load.
 */
import type { Goal, Side, Vec3, ViewName } from '@layerwise/core';
import type { Environment, MaterialId } from '@layerwise/materials';

/** Where it lives and the filament ids belong to the material table; re-exported here. */
export {
  ENVIRONMENTS,
  MATERIAL_IDS,
  type Environment,
  type MaterialId,
} from '@layerwise/materials';

export const LOAD_TYPES = [
  'bending',
  'compression',
  'tension',
  'shear',
  'torsion',
  'impact',
] as const;
export type LoadType = (typeof LOAD_TYPES)[number];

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

/**
 * The seven views on one image, for models that take fewer images per request (the free AI's
 * fallbacks). Each view keeps its own label, drawn in its top-left corner.
 */
export interface RenderedImage {
  mediaType: RenderedView['mediaType'];
  base64: string;
  width: number;
  height: number;
}

/** Where each view sits on the sheet, row by row. */
export const SHEET_LAYOUT: readonly (readonly ViewName[])[] = [
  ['front', 'back', 'left', 'right'],
  ['top', 'bottom', 'iso'],
];
/** One view on the sheet, px: four across, two down, with a thin gap. */
export const SHEET_CELL = 384;

export interface RecogniseInput {
  views: readonly RenderedView[];
  /** The same views on one image; only the free AI sends it. */
  sheet?: RenderedImage;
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

/** In the order the settings list them: the free one first, nothing last. */
export const PROVIDER_IDS = ['free', 'claude', 'gemini', 'ollama', 'none'] as const;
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

/** Free analyses per account per day (UTC), so one person can't use up everyone's quota. */
export const FREE_DAILY_LIMIT = 20;

/** Where the account stands today with the free AI. */
export interface FreeQuota {
  used: number;
  limit: number;
  /** ISO time of the next reset (midnight UTC). */
  resetsAt: string;
}

/** What the settings screen stores. The key never leaves the browser except to its provider. */
export type ProviderConfig =
  | { id: 'none' }
  | {
      id: 'free';
      /** The free AI's Edge Function. */
      endpoint: string;
      /** The signed-in person's access token, fresh; null when signed out. */
      token: () => Promise<string | null>;
      /** Told the account's usage after each answer (and when the day's analyses run out). */
      onQuota?: (quota: FreeQuota) => void;
    }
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
