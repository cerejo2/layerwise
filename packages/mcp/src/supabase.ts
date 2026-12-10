/**
 * The connector's two calls to Supabase, over plain fetch (no SDK, so the Edge Function stays
 * small): who a token belongs to (Auth), and the caller's parts (PostgREST, with the caller's
 * own token, so row-level security keeps each account to its own rows).
 */
import { checkRecipe, type Recipe } from '@layerwise/cut';
import type { Caller } from './http';
import type { PartStore } from './server';

export interface SupabaseConfig {
  /** https://<ref>.supabase.co */
  url: string;
  /** The project's publishable (anon) key: public, sent as `apikey`. */
  key: string;
  fetch?: typeof fetch;
}

interface Claims {
  sub?: string;
  client_id?: string;
  scope?: string;
  exp?: number;
}

/** The token's claims, unchecked: only read after Supabase Auth has accepted the token. */
function claimsOf(token: string): Claims {
  try {
    const body = token.split('.')[1] ?? '';
    const b64 = body.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as Claims;
  } catch {
    return {};
  }
}

/**
 * Asks Supabase Auth who the token is; null when it refuses it, and for an anonymous session
 * (a farm-mode client sending a job): the connector's parts are for accounts.
 */
export function supabaseVerify(c: SupabaseConfig): (token: string) => Promise<Caller | null> {
  const f = c.fetch ?? fetch;
  return async (token) => {
    const res = await f(`${c.url}/auth/v1/user`, {
      headers: { apikey: c.key, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string; is_anonymous?: boolean };
    if (!user.id || user.is_anonymous) return null;
    const claims = claimsOf(token);
    return {
      userId: user.id,
      ...(claims.client_id ? { clientId: claims.client_id } : {}),
      ...(claims.scope ? { scopes: claims.scope.split(' ') } : {}),
      ...(claims.exp ? { expiresAt: claims.exp } : {}),
    };
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The caller's parts table, through their own token. */
export function supabaseStore(c: SupabaseConfig, token: string, caller: Caller): PartStore {
  const f = c.fetch ?? fetch;
  const headers = {
    apikey: c.key,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  return {
    async save(recipe: Recipe) {
      const res = await f(`${c.url}/rest/v1/parts?select=id`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ user_id: caller.userId, name: recipe.name, recipe }),
      });
      if (!res.ok) throw new Error(`I couldn't keep the part in your account (${res.status})`);
      const rows = (await res.json()) as { id: string }[];
      return rows[0].id;
    },
    async get(id: string) {
      if (!UUID.test(id)) return null;
      const res = await f(`${c.url}/rest/v1/parts?id=eq.${id}&select=recipe`, { headers });
      if (!res.ok) return null;
      const rows = (await res.json()) as { recipe: unknown }[];
      if (rows.length === 0) return null;
      const check = checkRecipe(rows[0].recipe);
      return check.ok ? check.recipe : null;
    },
  };
}
