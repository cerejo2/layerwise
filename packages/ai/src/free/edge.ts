/**
 * The free AI's entry, bundled for the Supabase Edge Function (supabase/functions/ai): the
 * handler built from the function's secrets. Built by packages/mcp/build.mjs into the same
 * folder as the connector, so the Pages workflow publishes both to the `connector` branch.
 */
import { createFreeHandler } from './handler';
import { freeSpecsFromEnv } from './specs';
import { supabaseCooldowns, supabaseUsage, supabaseUser } from './supabase';

export { createFreeHandler, memoryUsage, type UsageStore } from './handler';
export { askFree, memoryCooldowns, type CooldownStore, type FreeSpec } from './router';
export { freeSpecsFromEnv } from './specs';
export { supabaseCooldowns, supabaseUsage, supabaseUser } from './supabase';

type Env = (name: string) => string | undefined;

/** A key from Supabase's JSON dictionaries (SUPABASE_SECRET_KEYS), or the legacy one. */
function key(env: Env, dictionary: string, legacy: string): string {
  try {
    const keys = JSON.parse(env(dictionary) ?? '{}') as Record<string, string>;
    if (keys.default) return keys.default;
  } catch {
    // Not set, or not JSON: the legacy name below.
  }
  return env(legacy) ?? '';
}

/** Everything from the environment Supabase gives a function, plus the provider keys. */
export function freeHandlerFromEnv(env: Env): (request: Request) => Promise<Response> {
  const config = {
    url: env('SUPABASE_URL') ?? '',
    publicKey: key(env, 'SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
    secretKey: key(env, 'SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  };
  return createFreeHandler({
    specs: freeSpecsFromEnv(env, env('LAYERWISE_APP_URL') ?? undefined),
    verify: supabaseUser(config),
    usage: supabaseUsage(config),
    cooldowns: supabaseCooldowns(config),
    log: (entry) => console.log(JSON.stringify({ fn: 'ai', ...entry })),
  });
}
