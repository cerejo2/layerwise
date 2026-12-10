/**
 * The free providers, in order, from the Edge Function's secrets. A provider without its key
 * is left out. Free tiers and model names change often, so each model can be set in a secret
 * too, without a new deploy: GEMINI_MODEL, GROQ_MODEL, OPENROUTER_MODEL. AI_ORDER changes the
 * order ("groq,gemini,openrouter").
 */
import type { FreeSpec } from './router';

type Env = (name: string) => string | undefined;

/** Defaults checked in December 2026; the owner confirms them in each provider's console. */
export const FREE_DEFAULTS = {
  gemini: {
    name: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-3.8-flash',
    // Takes all seven views and a JSON Schema.
    images: 'views',
    json: 'schema',
    timeoutMs: 25_000,
    // Its free tier is often busy for a second or two.
    retryMs: 1500,
  },
  groq: {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'qwen/qwen3.8-27b',
    // Vision models there take a few images per request: the sheet.
    images: 'sheet',
    json: 'object',
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    // Its free router picks a free model that can read images.
    model: 'openrouter/free',
    images: 'sheet',
    json: 'prompt',
    // The free models behind it are slower: 20 s cut answers off as they arrived.
    timeoutMs: 45_000,
  },
} as const satisfies Record<string, Omit<FreeSpec, 'id' | 'key'>>;

export type FreeProviderId = keyof typeof FREE_DEFAULTS;
const IDS = Object.keys(FREE_DEFAULTS) as FreeProviderId[];

export function freeSpecsFromEnv(
  env: Env,
  appUrl = 'https://cerejo2.github.io/layerwise/',
): FreeSpec[] {
  const order = (env('AI_ORDER') ?? IDS.join(','))
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is FreeProviderId => (IDS as string[]).includes(s));
  return [...new Set(order)].map((id) => {
    const d = FREE_DEFAULTS[id];
    const upper = id.toUpperCase();
    return {
      id,
      ...d,
      model: env(`${upper}_MODEL`)?.trim() || d.model,
      key: env(`${upper}_API_KEY`)?.trim() ?? '',
      // OpenRouter asks apps to name themselves.
      ...(id === 'openrouter'
        ? { headers: { 'HTTP-Referer': appUrl, 'X-Title': 'Layerwise' } }
        : {}),
    };
  });
}
