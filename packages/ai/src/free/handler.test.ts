import { analyse, fixture, VIEW_NAMES } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { summariseGeometry } from '../geometry';
import { SIMULATED_ANSWERS } from '../simulated';
import { createFreeHandler, memoryUsage, type FreeHandlerOptions } from './handler';
import { memoryCooldowns, type FreeSpec } from './router';

const ENDPOINT = 'https://abc.supabase.co/functions/v1/ai';
const NOW = Date.UTC(2026, 11, 9, 22, 30, 0);

const body = {
  locale: 'en',
  geometry: summariseGeometry(analyse(fixture('hook').build()), { shells: 1, closed: true }),
  views: VIEW_NAMES.map((name) => ({
    name,
    mediaType: 'image/png',
    base64: 'iVBORw0KGgo=',
    width: 512,
    height: 512,
  })),
  sheet: { mediaType: 'image/jpeg', base64: '/9j/4AAQ', width: 1536, height: 768 },
};

const spec = (id: string, key = `key-${id}`): FreeSpec => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  baseUrl: `https://${id}.example/v1`,
  model: `${id}-model`,
  key,
  images: 'views',
  json: 'schema',
});

const chat = (answer: unknown) =>
  new Response(
    JSON.stringify({
      model: 'served',
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
    { status: 200 },
  );

function setup(
  answers: (() => Response)[] = [() => chat(SIMULATED_ANSWERS.hook)],
  over: Partial<FreeHandlerOptions> = {},
) {
  const usage = memoryUsage();
  let calls = 0;
  const handler = createFreeHandler({
    specs: [spec('gemini')],
    limit: 3,
    verify: async (t) => (t === 'token-ana' ? 'ana' : null),
    usage,
    cooldowns: memoryCooldowns(),
    fetch: (async () => {
      const next = answers[Math.min(calls++, answers.length - 1)];
      return next();
    }) as typeof fetch,
    now: () => NOW,
    ...over,
  });
  const call = (init: RequestInit & { token?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    if (init.token !== null) headers.set('Authorization', `Bearer ${init.token ?? 'token-ana'}`);
    return handler(new Request(ENDPOINT, { ...init, headers }));
  };
  const post = (b: unknown = body, token?: string | null) =>
    call({ method: 'POST', body: JSON.stringify(b), token });
  return { usage, call, post, calls: () => calls };
}

const RESETS = '2026-12-10T00:00:00.000Z';

describe('the free AI endpoint', () => {
  it('answers a signed-in person and counts the analysis', async () => {
    const { post, usage } = setup();
    const res = await post();
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const out = (await res.json()) as Record<string, unknown>;
    expect(out).toMatchObject({
      answer: SIMULATED_ANSWERS.hook,
      provider: 'gemini',
      providerName: 'Gemini',
      model: 'served',
      usage: { inputTokens: 10, outputTokens: 5 },
      quota: { used: 1, limit: 3, resetsAt: RESETS },
    });
    expect(await usage.read('ana', '2026-12-09')).toBe(1);
  });

  it('tells the app the day so far', async () => {
    const { call, post } = setup();
    await post();
    const res = await call({ method: 'GET' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      quota: { used: 1, limit: 3, resetsAt: RESETS },
      available: true,
    });
  });

  it('asks to sign in without a valid token, before anything else', async () => {
    const { post, calls } = setup();
    expect((await post(body, null)).status).toBe(401);
    const bad = await post(body, 'token-bob');
    expect(bad.status).toBe(401);
    expect(await bad.json()).toEqual({ error: 'signin' });
    expect(calls()).toBe(0);
  });

  it('stops at the daily limit and does not call a provider', async () => {
    const { post, calls } = setup();
    for (let i = 0; i < 3; i++) expect((await post()).status).toBe(200);
    const res = await post();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: 'daily_limit',
      quota: { used: 3, limit: 3, resetsAt: RESETS },
    });
    expect(calls()).toBe(3);
  });

  it('gives the analysis back when every provider failed', async () => {
    const { post, usage } = setup([() => new Response('{}', { status: 503 })]);
    const res = await post();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: 'unavailable',
      allPaused: false,
      quota: { used: 0, limit: 3, resetsAt: RESETS },
    });
    expect(await usage.read('ana', '2026-12-09')).toBe(0);
  });

  it('refuses a body that is not views and numbers', async () => {
    const { post, calls } = setup();
    expect((await post({ ...body, views: [{ name: 'front', base64: 'x' }] })).status).toBe(400);
    expect((await post({ ...body, locale: 'fr' })).status).toBe(400);
    expect((await post({ ...body, views: [...body.views, body.views[0]] })).status).toBe(400);
    expect(calls()).toBe(0);
  });

  it('says when no provider has a key yet, without using an analysis', async () => {
    const { post, call, usage } = setup(undefined, { specs: [spec('gemini', '')] });
    const res = await post();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: 'not_configured' });
    expect(await usage.read('ana', '2026-12-09')).toBe(0);
    expect(await (await call({ method: 'GET' })).json()).toMatchObject({ available: false });
  });

  it('answers the browser preflight', async () => {
    const { call } = setup();
    const res = await call({ method: 'OPTIONS', token: null });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toMatch(/authorization/i);
  });

  it('turns away a body that is too big before reading it', async () => {
    const { call } = setup();
    const res = await call({
      method: 'POST',
      body: '{}',
      headers: { 'content-length': String(50_000_000) },
    });
    expect(res.status).toBe(413);
  });
});
