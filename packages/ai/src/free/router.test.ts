import { analyse, fixture, VIEW_NAMES } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { summariseGeometry } from '../geometry';
import { SIMULATED_ANSWERS } from '../simulated';
import { askFree, FreeUnavailable, memoryCooldowns, type FreeInput, type FreeSpec } from './router';

const input: FreeInput = {
  views: VIEW_NAMES.map((name) => ({
    name,
    mediaType: 'image/png',
    base64: 'iVBORw0KGgo=',
    width: 512,
    height: 512,
  })),
  sheet: { mediaType: 'image/jpeg', base64: '/9j/4AAQ', width: 1536, height: 768 },
  geometry: summariseGeometry(analyse(fixture('hook').build()), { shells: 1, closed: true }),
  locale: 'pt',
};

const spec = (id: string, over: Partial<FreeSpec> = {}): FreeSpec => ({
  id,
  name: id,
  baseUrl: `https://${id}.example/v1`,
  model: `${id}-model`,
  key: `key-${id}`,
  images: 'views',
  json: 'schema',
  ...over,
});

const chat = (answer: unknown, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      model: 'served-model',
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: typeof answer === 'string' ? answer : JSON.stringify(answer),
          },
        },
      ],
      usage: { prompt_tokens: 2100, completion_tokens: 300 },
      ...extra,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

const status = (code: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { message: `status ${code}` } }), {
    status: code,
    headers,
  });

interface Seen {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** One answer per provider host, in call order; a function may hang to test the timeout. */
function fakeFetch(answers: Record<string, (() => Response | Promise<Response>)[]>) {
  const seen: Seen[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const req = url instanceof Request ? url : new Request(url, init);
    seen.push({ url: req.url, headers: req.headers, body: await req.clone().json() });
    const host = new URL(req.url).host.split('.')[0];
    const next = answers[host]?.shift();
    if (!next) throw new Error(`no answer for ${host}`);
    if (init?.signal) {
      return Promise.race([
        next(),
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('timed out', 'TimeoutError')),
          ),
        ),
      ]);
    }
    return next();
  }) as typeof fetch;
  return { fetch: f, seen };
}

const NOW = Date.UTC(2026, 11, 9, 10, 0, 0);

describe('askFree: the free AI tries each provider in turn', () => {
  it('sends the seven views in the OpenAI format and returns the first valid answer', async () => {
    const { fetch, seen } = fakeFetch({ gemini: [() => chat(SIMULATED_ANSWERS.hook)] });
    const r = await askFree({
      specs: [spec('gemini'), spec('groq', { images: 'sheet' })],
      input,
      cooldowns: memoryCooldowns(),
      fetch,
      now: () => NOW,
    });

    expect(r.provider).toBe('gemini');
    expect(r.model).toBe('served-model');
    expect(r.answer).toEqual(SIMULATED_ANSWERS.hook);
    expect(r.usage).toEqual({ inputTokens: 2100, outputTokens: 300 });
    expect(seen).toHaveLength(1);

    const req = seen[0];
    expect(req.url).toBe('https://gemini.example/v1/chat/completions');
    expect(req.headers.get('authorization')).toBe('Bearer key-gemini');
    expect(req.body.model).toBe('gemini-model');
    expect(req.body.temperature).toBe(0);
    expect(req.body.response_format).toMatchObject({ type: 'json_schema' });
    const [system, user] = req.body.messages as {
      role: string;
      content: string | { type: string; text?: string; image_url?: { url: string } }[];
    }[];
    expect(system.role).toBe('system');
    expect(system.content).toMatch(/JSON/);
    const parts = user.content as { type: string; text?: string; image_url?: { url: string } }[];
    const images = parts.filter((p) => p.type === 'image_url');
    expect(images).toHaveLength(7);
    expect(images[0].image_url?.url).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(parts[0].text).toMatch(/European Portuguese/);
  });

  it('pauses a provider that hit its quota (Retry-After) and moves on', async () => {
    const cooldowns = memoryCooldowns();
    const { fetch, seen } = fakeFetch({
      gemini: [() => status(429, { 'retry-after': '120' })],
      groq: [() => chat(SIMULATED_ANSWERS.hook)],
    });
    const r = await askFree({
      specs: [spec('gemini'), spec('groq', { images: 'sheet', json: 'object' })],
      input,
      cooldowns,
      fetch,
      now: () => NOW,
    });

    expect(r.provider).toBe('groq');
    expect(r.attempts.map((a) => [a.provider, a.outcome])).toEqual([
      ['gemini', 'rate_limit'],
      ['groq', 'ok'],
    ]);
    expect((await cooldowns.active(NOW)).get('gemini')).toBe(NOW + 120_000);

    // The sheet: one image, and the text says where each view sits.
    const parts = seen[1].body.messages as { content: unknown }[];
    const user = parts[1].content as { type: string; text?: string }[];
    expect(user.filter((p) => p.type === 'image_url')).toHaveLength(1);
    expect(user.map((p) => p.text ?? '').join('\n')).toMatch(/front, back, left, right/);
    expect(seen[1].body.response_format).toEqual({ type: 'json_object' });
  });

  it('skips a paused provider without calling it', async () => {
    const cooldowns = memoryCooldowns();
    await cooldowns.pause('gemini', NOW + 60_000);
    const { fetch, seen } = fakeFetch({ groq: [() => chat(SIMULATED_ANSWERS.hook)] });
    const r = await askFree({
      specs: [spec('gemini'), spec('groq')],
      input,
      cooldowns,
      fetch,
      now: () => NOW,
    });
    expect(r.provider).toBe('groq');
    expect(seen.map((s) => new URL(s.url).host)).toEqual(['groq.example']);
    expect(r.attempts[0]).toMatchObject({ provider: 'gemini', outcome: 'paused' });
  });

  it('pauses for five minutes when the 429 gives no time', async () => {
    const cooldowns = memoryCooldowns();
    const { fetch } = fakeFetch({
      gemini: [() => status(429)],
      groq: [() => chat(SIMULATED_ANSWERS.hook)],
    });
    await askFree({
      specs: [spec('gemini'), spec('groq')],
      input,
      cooldowns,
      fetch,
      now: () => NOW,
    });
    expect((await cooldowns.active(NOW)).get('gemini')).toBe(NOW + 5 * 60_000);
  });

  it('moves on after a server error, a timeout and an answer it cannot read', async () => {
    const cooldowns = memoryCooldowns();
    const { fetch } = fakeFetch({
      a: [() => status(503)],
      b: [() => new Promise<Response>(() => {})],
      c: [() => chat('Sorry, I cannot help with that.')],
      d: [() => chat('```json\n' + JSON.stringify(SIMULATED_ANSWERS.hook) + '\n```')],
    });
    const r = await askFree({
      specs: [spec('a'), spec('b'), spec('c', { json: 'prompt' }), spec('d', { json: 'prompt' })],
      input,
      cooldowns,
      fetch,
      now: () => NOW,
      timeoutMs: 20,
    });
    expect(r.provider).toBe('d');
    expect(r.attempts.map((a) => a.outcome)).toEqual(['server', 'timeout', 'invalid', 'ok']);
    // Only a 429 pauses a provider.
    expect((await cooldowns.active(NOW)).size).toBe(0);
  });

  it('asks an overloaded model once more before moving on', async () => {
    const { fetch, seen } = fakeFetch({
      a: [() => status(503), () => chat(SIMULATED_ANSWERS.hook)],
      b: [() => status(503), () => chat(SIMULATED_ANSWERS.hook)],
    });
    const r = await askFree({
      specs: [spec('a', { retryMs: 1 }), spec('b')],
      input,
      cooldowns: memoryCooldowns(),
      fetch,
      now: () => NOW,
    });
    expect(r.provider).toBe('a');
    expect(r.attempts.map((a) => a.outcome)).toEqual(['ok']);
    expect(seen).toHaveLength(2);
  });

  it('leaves out providers with no key, and sheet providers when there is no sheet', async () => {
    const { fetch, seen } = fakeFetch({ c: [() => chat(SIMULATED_ANSWERS.hook)] });
    const r = await askFree({
      specs: [spec('a', { key: '' }), spec('b', { images: 'sheet' }), spec('c')],
      input: { ...input, sheet: undefined },
      cooldowns: memoryCooldowns(),
      fetch,
      now: () => NOW,
    });
    expect(r.provider).toBe('c');
    expect(seen).toHaveLength(1);
    expect(r.attempts.map((a) => a.provider)).toEqual(['c']);
  });

  it('a bad key or a missing model pauses that provider for an hour', async () => {
    const cooldowns = memoryCooldowns();
    const { fetch } = fakeFetch({
      a: [() => status(401)],
      b: [() => status(404)],
      c: [() => chat(SIMULATED_ANSWERS.hook)],
    });
    const r = await askFree({
      specs: [spec('a'), spec('b'), spec('c')],
      input,
      cooldowns,
      fetch,
      now: () => NOW,
    });
    expect(r.attempts.map((a) => a.outcome)).toEqual(['auth', 'model', 'ok']);
    const active = await cooldowns.active(NOW);
    expect(active.get('a')).toBe(NOW + 3_600_000);
    expect(active.get('b')).toBe(NOW + 3_600_000);
  });

  it('says so when every provider failed, and whether they were all out of quota', async () => {
    const { fetch } = fakeFetch({ a: [() => status(429)], b: [() => status(429)] });
    const err = await askFree({
      specs: [spec('a'), spec('b')],
      input,
      cooldowns: memoryCooldowns(),
      fetch,
      now: () => NOW,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FreeUnavailable);
    expect((err as FreeUnavailable).allPaused).toBe(true);
    expect((err as FreeUnavailable).attempts).toHaveLength(2);

    const none = await askFree({
      specs: [spec('a', { key: '' })],
      input,
      cooldowns: memoryCooldowns(),
      fetch,
      now: () => NOW,
    }).catch((e: unknown) => e);
    expect(none).toBeInstanceOf(FreeUnavailable);
    expect((none as FreeUnavailable).attempts).toHaveLength(0);
  });

  it('caps a long Retry-After at a day, and reads an HTTP date', async () => {
    const cooldowns = memoryCooldowns();
    const later = new Date(NOW + 90_000).toUTCString();
    const { fetch } = fakeFetch({
      a: [() => status(429, { 'retry-after': String(7 * 24 * 3600) })],
      b: [() => status(429, { 'retry-after': later })],
      c: [() => chat(SIMULATED_ANSWERS.hook)],
    });
    await askFree({
      specs: [spec('a'), spec('b'), spec('c')],
      input,
      cooldowns,
      fetch,
      now: () => NOW,
    });
    const active = await cooldowns.active(NOW);
    expect(active.get('a')).toBe(NOW + 24 * 3_600_000);
    expect(active.get('b')).toBe(NOW + 90_000);
  });
});
