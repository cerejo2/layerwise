import { analyse, fixture, VIEW_NAMES } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { AIError } from '../errors';
import { readFreeStatus } from '../free/quota';
import { summariseGeometry } from '../geometry';
import { SIMULATED_ANSWERS } from '../simulated';
import type { FreeQuota, RecogniseInput } from '../types';
import { createFreeProvider } from './free';

const ENDPOINT = 'https://abc.supabase.co/functions/v1/ai';
const input: RecogniseInput = {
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
const quota: FreeQuota = { used: 4, limit: 20, resetsAt: '2026-12-10T00:00:00.000Z' };

function reply(body: unknown, status = 200) {
  const seen: { url: string; headers: Headers; body: Record<string, unknown> | null }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const req = url instanceof Request ? url : new Request(url, init);
    const text = await req.clone().text();
    seen.push({ url: req.url, headers: req.headers, body: text ? JSON.parse(text) : null });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fetch: f, seen };
}

const provider = (f: typeof fetch, onQuota?: (q: FreeQuota) => void, token = 'tok') =>
  createFreeProvider({ endpoint: ENDPOINT, token: async () => token || null, onQuota, fetch: f });

describe('the free AI, from the browser', () => {
  it('sends the views, the sheet and the numbers with the sign-in, and reads the answer', async () => {
    const { fetch, seen } = reply({
      answer: SIMULATED_ANSWERS.hook,
      providerName: 'Gemini',
      model: 'gemini-flash-latest',
      usage: { inputTokens: 2000, outputTokens: 300 },
      quota,
    });
    const quotas: FreeQuota[] = [];
    const r = await provider(fetch, (q) => quotas.push(q)).recognise(input);

    expect(seen[0].url).toBe(ENDPOINT);
    expect(seen[0].headers.get('authorization')).toBe('Bearer tok');
    expect(seen[0].body).toMatchObject({ locale: 'pt', sheet: input.sheet });
    expect((seen[0].body?.views as unknown[]).length).toBe(7);
    expect(r.insight?.object).toBe('wall hook');
    expect(r.model).toBe('Gemini · gemini-flash-latest');
    expect(r.usage).toEqual({ inputTokens: 2000, outputTokens: 300 });
    expect(quotas).toEqual([quota]);
  });

  it('names each failure the way the app explains it', async () => {
    const cases: [number, unknown, string][] = [
      [401, { error: 'signin' }, 'auth'],
      [429, { error: 'daily_limit', quota }, 'quota'],
      [503, { error: 'unavailable', quota }, 'server'],
      [503, { error: 'not_configured' }, 'server'],
      [400, { error: 'bad_request' }, 'invalid'],
    ];
    for (const [status, body, code] of cases) {
      const err = await provider(reply(body, status).fetch)
        .recognise(input)
        .catch((e: unknown) => e);
      expect(err, `${status}`).toBeInstanceOf(AIError);
      expect((err as AIError).code, `${status}`).toBe(code);
    }
  });

  it('passes the quota on even when the day is used up', async () => {
    const quotas: FreeQuota[] = [];
    await provider(reply({ error: 'daily_limit', quota: { ...quota, used: 20 } }, 429).fetch, (q) =>
      quotas.push(q),
    )
      .recognise(input)
      .catch(() => {});
    expect(quotas[0].used).toBe(20);
  });

  it('asks for a sign-in before sending anything', async () => {
    const { fetch, seen } = reply({});
    const err = await provider(fetch, undefined, '')
      .recognise(input)
      .catch((e: unknown) => e);
    expect((err as AIError).code).toBe('auth');
    expect(seen).toHaveLength(0);
  });

  it('reads the day so far for the bar, and stays quiet when it cannot', async () => {
    const { fetch, seen } = reply({ quota, available: true });
    expect(await readFreeStatus({ endpoint: ENDPOINT, token: 'tok', fetch })).toEqual({
      quota,
      available: true,
    });
    expect(seen[0].headers.get('authorization')).toBe('Bearer tok');
    expect(
      await readFreeStatus({ endpoint: ENDPOINT, token: 'tok', fetch: reply({}, 401).fetch }),
    ).toBeNull();
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await readFreeStatus({ endpoint: ENDPOINT, token: 'tok', fetch: offline })).toBeNull();
  });
});
