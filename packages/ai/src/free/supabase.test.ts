import { describe, expect, it } from 'vitest';
import { freeHandlerFromEnv } from './edge';
import { freeSpecsFromEnv } from './specs';
import { supabaseCooldowns, supabaseUsage, supabaseUser } from './supabase';

const URL_ = 'https://abc.supabase.co';

interface Seen {
  method: string;
  url: string;
  headers: Headers;
  body: unknown;
}

function fakeSupabase(routes: Record<string, () => Response>) {
  const seen: Seen[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const req = url instanceof Request ? url : new Request(url, init);
    const text = await req.clone().text();
    seen.push({
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: text ? JSON.parse(text) : null,
    });
    const path = new URL(req.url).pathname;
    const route = routes[`${req.method} ${path}`];
    return route ? route() : new Response('not here', { status: 404 });
  }) as typeof fetch;
  return { fetch: f, seen };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('the free AI and Supabase', () => {
  it('asks Auth who a token is, with the public key', async () => {
    const { fetch, seen } = fakeSupabase({ 'GET /auth/v1/user': () => json({ id: 'ana' }) });
    const verify = supabaseUser({
      url: URL_,
      publicKey: 'sb_publishable_x',
      secretKey: 's',
      fetch,
    });
    expect(await verify('tok')).toBe('ana');
    expect(seen[0].headers.get('apikey')).toBe('sb_publishable_x');
    expect(seen[0].headers.get('authorization')).toBe('Bearer tok');

    const refused = supabaseUser({
      url: URL_,
      publicKey: 'p',
      secretKey: 's',
      fetch: fakeSupabase({ 'GET /auth/v1/user': () => json({}, 401) }).fetch,
    });
    expect(await refused('tok')).toBeNull();

    const anonymous = supabaseUser({
      url: URL_,
      publicKey: 'p',
      secretKey: 's',
      fetch: fakeSupabase({
        'GET /auth/v1/user': () => json({ id: 'client', is_anonymous: true }),
      }).fetch,
    });
    expect(await anonymous('tok')).toBeNull();
  });

  it('counts through the functions, with the secret key in apikey only', async () => {
    const { fetch, seen } = fakeSupabase({
      'POST /rest/v1/rpc/ai_take': () => json(4),
      'POST /rest/v1/rpc/ai_refund': () => json(null),
      'GET /rest/v1/ai_usage': () => json([{ used: 4 }]),
    });
    const usage = supabaseUsage({ url: URL_, publicKey: 'p', secretKey: 'sb_secret_x', fetch });
    expect(await usage.take('ana', '2026-12-09', 20)).toBe(4);
    expect(seen[0].body).toEqual({ p_user: 'ana', p_day: '2026-12-09', p_limit: 20 });
    expect(seen[0].headers.get('apikey')).toBe('sb_secret_x');
    expect(seen[0].headers.get('authorization')).toBeNull();
    expect(await usage.read('ana', '2026-12-09')).toBe(4);
    expect(seen[1].url).toContain('user_id=eq.ana&day=eq.2026-12-09');
    await usage.refund('ana', '2026-12-09');
    expect(seen[2].url).toBe(`${URL_}/rest/v1/rpc/ai_refund`);
  });

  it('reads a full day as null', async () => {
    const { fetch } = fakeSupabase({ 'POST /rest/v1/rpc/ai_take': () => json(null) });
    const usage = supabaseUsage({ url: URL_, publicKey: 'p', secretKey: 'eyJlegacy', fetch });
    expect(await usage.take('ana', '2026-12-09', 20)).toBeNull();
  });

  it('sends a legacy service_role key as a bearer too', async () => {
    const { fetch, seen } = fakeSupabase({ 'POST /rest/v1/rpc/ai_take': () => json(1) });
    await supabaseUsage({ url: URL_, publicKey: 'p', secretKey: 'eyJlegacy', fetch }).take(
      'ana',
      '2026-12-09',
      20,
    );
    expect(seen[0].headers.get('authorization')).toBe('Bearer eyJlegacy');
  });

  it('keeps the pauses in the table', async () => {
    const { fetch, seen } = fakeSupabase({
      'GET /rest/v1/ai_cooldowns': () =>
        json([{ provider: 'gemini', until: '2026-12-09T10:05:00+00:00' }]),
      'POST /rest/v1/rpc/ai_pause': () => json(null),
    });
    const cooldowns = supabaseCooldowns({ url: URL_, publicKey: 'p', secretKey: 's', fetch });
    const now = Date.UTC(2026, 11, 9, 10, 0, 0);
    const active = await cooldowns.active(now);
    expect(active.get('gemini')).toBe(Date.UTC(2026, 11, 9, 10, 5, 0));
    expect(seen[0].url).toContain('until=gt.2026-12-09T10%3A00%3A00.000Z');
    await cooldowns.pause('groq', now + 60_000);
    expect(seen[1].body).toEqual({ p_provider: 'groq', p_until: '2026-12-09T10:01:00.000Z' });
  });
});

describe('the providers from the secrets', () => {
  it('keeps the default order, takes each key and lets a secret change the model', () => {
    const env: Record<string, string> = {
      GEMINI_API_KEY: 'g',
      GROQ_API_KEY: ' q ',
      GROQ_MODEL: 'meta-llama/some-vision',
    };
    const specs = freeSpecsFromEnv((n) => env[n]);
    expect(specs.map((s) => [s.id, s.key])).toEqual([
      ['gemini', 'g'],
      ['groq', 'q'],
      ['openrouter', ''],
    ]);
    expect(specs[1].model).toBe('meta-llama/some-vision');
    expect(specs[0].images).toBe('views');
    expect(specs[2].headers).toMatchObject({ 'X-Title': 'Layerwise' });
  });

  it('follows AI_ORDER and ignores names it does not know', () => {
    const specs = freeSpecsFromEnv((n) => ({ AI_ORDER: 'openrouter, nope, gemini' })[n]);
    expect(specs.map((s) => s.id)).toEqual(['openrouter', 'gemini']);
  });

  it('builds the handler from the environment Supabase gives a function', async () => {
    const handler = freeHandlerFromEnv(
      (n) =>
        ({
          SUPABASE_URL: URL_,
          SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_x' }),
          SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_x' }),
        })[n],
    );
    const res = await handler(new Request(`${URL_}/functions/v1/ai`, { method: 'OPTIONS' }));
    expect(res.status).toBe(204);
  });
});
