/**
 * The free AI's calls to Supabase, over plain fetch (no SDK): who a token belongs to (Auth), and
 * the day's counts and the providers' pauses (PostgREST, with the project's secret key, which
 * the browser never sees). Tables and functions: supabase/migrations/*_free_ai.sql.
 */
import type { UsageStore } from './handler';
import type { CooldownStore } from './router';

export interface FreeSupabaseConfig {
  /** https://<ref>.supabase.co */
  url: string;
  /** The publishable (anon) key: enough to ask Auth who a token is. */
  publicKey: string;
  /** The secret (service role) key: the counts and pauses, which no browser may touch. */
  secretKey: string;
  fetch?: typeof fetch;
}

/** New secret keys go in `apikey` only; a legacy service_role key is a JWT and goes in both. */
function adminHeaders(key: string): Record<string, string> {
  return {
    apikey: key,
    ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
    'Content-Type': 'application/json',
  };
}

/**
 * Who a token belongs to; null when Auth refuses it, and for an anonymous session (a farm-mode
 * client sending a job): the free AI's daily count is for accounts.
 */
export function supabaseUser(c: FreeSupabaseConfig): (token: string) => Promise<string | null> {
  const f = c.fetch ?? fetch;
  return async (token) => {
    const res = await f(`${c.url}/auth/v1/user`, {
      headers: { apikey: c.publicKey, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string; is_anonymous?: boolean };
    if (user.is_anonymous) return null;
    return user.id ?? null;
  };
}

async function rpc(c: FreeSupabaseConfig, name: string, args: Record<string, unknown>) {
  const f = c.fetch ?? fetch;
  const res = await f(`${c.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: adminHeaders(c.secretKey),
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text().catch(() => '')}`);
  return (await res.json()) as unknown;
}

export function supabaseUsage(c: FreeSupabaseConfig): UsageStore {
  const f = c.fetch ?? fetch;
  return {
    async read(userId, day) {
      const q = `user_id=eq.${encodeURIComponent(userId)}&day=eq.${day}&select=used`;
      const res = await f(`${c.url}/rest/v1/ai_usage?${q}`, {
        headers: adminHeaders(c.secretKey),
      });
      if (!res.ok) throw new Error(`ai_usage: ${res.status}`);
      const rows = (await res.json()) as { used: number }[];
      return rows[0]?.used ?? 0;
    },
    async take(userId, day, limit) {
      const n = await rpc(c, 'ai_take', { p_user: userId, p_day: day, p_limit: limit });
      return typeof n === 'number' ? n : null;
    },
    async refund(userId, day) {
      await rpc(c, 'ai_refund', { p_user: userId, p_day: day });
    },
  };
}

export function supabaseCooldowns(c: FreeSupabaseConfig): CooldownStore {
  const f = c.fetch ?? fetch;
  return {
    async active(now) {
      const since = encodeURIComponent(new Date(now).toISOString());
      const res = await f(`${c.url}/rest/v1/ai_cooldowns?until=gt.${since}&select=provider,until`, {
        headers: adminHeaders(c.secretKey),
      });
      if (!res.ok) throw new Error(`ai_cooldowns: ${res.status}`);
      const rows = (await res.json()) as { provider: string; until: string }[];
      return new Map(rows.map((r) => [r.provider, Date.parse(r.until)]));
    },
    async pause(id, until) {
      await rpc(c, 'ai_pause', { p_provider: id, p_until: new Date(until).toISOString() });
    },
  };
}
