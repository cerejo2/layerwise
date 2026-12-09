/**
 * The free AI over HTTP (WORKFLOW §3.2, D17): the Edge Function `ai`. Web-standard Request →
 * Response, so it runs on Supabase (Deno) and in Node tests alike.
 *
 * Only a signed-in person may use it, and only FREE_DAILY_LIMIT times a day, so nobody can use
 * up the free quota that everyone shares. An analysis is counted before the providers are
 * asked (so parallel requests can't slip past the limit) and given back if all of them fail.
 *
 * GET  → { quota, available }: where the account stands today, for the usage bar.
 * POST → { answer, provider, providerName, model, usage, quota }: the views and numbers in, the
 *        model's answer out, already read once. The app reads it again with the same schema.
 */
import { FREE_DAILY_LIMIT, type FreeQuota } from '../types';
import { MAX_BODY_BYTES, readFreeRequest } from './request';
import { askFree, FreeUnavailable, type CooldownStore, type FreeSpec } from './router';

/** Each account's analyses per day (UTC). */
export interface UsageStore {
  read(userId: string, day: string): Promise<number>;
  /** Counts one if under the limit: the new count, or null when the day's are used up. */
  take(userId: string, day: string, limit: number): Promise<number | null>;
  /** Gives one back, after every provider failed. */
  refund(userId: string, day: string): Promise<void>;
}

export interface FreeHandlerOptions {
  specs: readonly FreeSpec[];
  /** Analyses per account per day. */
  limit?: number;
  /** The account a token belongs to, or null when it isn't valid. */
  verify(token: string): Promise<string | null>;
  usage: UsageStore;
  cooldowns: CooldownStore;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  /** One line per request: who, which providers, how it went. Never the views. */
  log?: (entry: Record<string, unknown>) => void;
}

/** Counts in memory: tests and the edge check. */
export function memoryUsage(): UsageStore {
  const used = new Map<string, number>();
  const k = (u: string, d: string) => `${u}/${d}`;
  return {
    async read(u, d) {
      return used.get(k(u, d)) ?? 0;
    },
    async take(u, d, limit) {
      const n = used.get(k(u, d)) ?? 0;
      if (n >= limit) return null;
      used.set(k(u, d), n + 1);
      return n + 1;
    },
    async refund(u, d) {
      used.set(k(u, d), Math.max(0, (used.get(k(u, d)) ?? 0) - 1));
    },
  };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey, x-client-info',
  'Access-Control-Max-Age': '86400',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });

/** "2026-12-09": the day the count belongs to, in UTC. */
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const nextMidnight = (ms: number) => {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
};

export function createFreeHandler(o: FreeHandlerOptions): (request: Request) => Promise<Response> {
  const limit = o.limit ?? FREE_DAILY_LIMIT;
  const now = o.now ?? Date.now;
  const log = o.log ?? (() => {});
  const available = () => o.specs.some((s) => s.key !== '');
  const quota = (used: number): FreeQuota => ({
    used: Math.min(used, limit),
    limit,
    resetsAt: nextMidnight(now()),
  });

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'POST')
      return json({ error: 'method' }, 405);

    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]?.trim();
    const userId = token ? await o.verify(token).catch(() => null) : null;
    if (!userId) return json({ error: 'signin' }, 401);
    const day = utcDay(now());

    if (request.method === 'GET') {
      const used = await o.usage.read(userId, day);
      return json({ quota: quota(used), available: available() });
    }

    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES)
      return json({ error: 'too_big' }, 413);
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: 'too_big' }, 413);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return json({ error: 'bad_request' }, 400);
    }
    const input = readFreeRequest(raw);
    if (!input) return json({ error: 'bad_request' }, 400);

    if (!available())
      return json({ error: 'not_configured', quota: quota(await o.usage.read(userId, day)) }, 503);

    const used = await o.usage.take(userId, day, limit);
    if (used === null) return json({ error: 'daily_limit', quota: quota(limit) }, 429);

    try {
      const r = await askFree({
        specs: o.specs,
        input,
        cooldowns: o.cooldowns,
        fetch: o.fetch,
        now,
        timeoutMs: o.timeoutMs,
        signal: request.signal,
      });
      log({ user: userId, ok: true, provider: r.provider, attempts: r.attempts });
      return json({
        answer: r.answer,
        provider: r.provider,
        providerName: o.specs.find((s) => s.id === r.provider)?.name ?? r.provider,
        model: r.model,
        usage: r.usage,
        quota: quota(used),
      });
    } catch (e) {
      await o.usage.refund(userId, day).catch(() => {});
      const back = quota(Math.max(0, used - 1));
      if (e instanceof FreeUnavailable) {
        log({ user: userId, ok: false, attempts: e.attempts });
        return json({ error: 'unavailable', allPaused: e.allPaused, quota: back }, 503);
      }
      log({ user: userId, ok: false, error: e instanceof Error ? e.message : String(e) });
      return json({ error: 'failed', quota: back }, 500);
    }
  };
}
