import { analyse, fixture, VIEW_NAMES } from '@layerwise/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIError } from '../errors';
import { summariseGeometry } from '../geometry';
import { SIMULATED_ANSWERS, SIMULATED_UNSURE } from '../simulated';
import type { RecogniseInput } from '../types';
import Anthropic from '@anthropic-ai/sdk';
import { createClaudeProvider, toAIError } from './claude';
import { createGeminiProvider } from './gemini';
import { createOllamaProvider, listOllamaModels } from './ollama';

const input: RecogniseInput = {
  views: VIEW_NAMES.map((name) => ({
    name,
    mediaType: 'image/png',
    base64: 'iVBORw0KGgo=',
    width: 512,
    height: 512,
  })),
  geometry: summariseGeometry(analyse(fixture('hook').build()), { shells: 1, closed: true }),
  locale: 'en',
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** A Messages API response, in the API's shape, carrying a SIMULATED answer. */
const claudeMessage = (model: string, answer: unknown, stop = 'end_turn') => ({
  id: 'msg_simulated',
  type: 'message',
  role: 'assistant',
  model,
  content: [{ type: 'text', text: JSON.stringify(answer) }],
  stop_reason: stop,
  stop_sequence: null,
  stop_details:
    stop === 'refusal' ? { type: 'refusal', category: null, explanation: 'declined' } : null,
  usage: { input_tokens: 3000, output_tokens: 400 },
});

interface Seen {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

function fakeFetch(responses: (() => Response)[]): { fetch: typeof fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  let i = 0;
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const req = url instanceof Request ? url : new Request(url, init);
    const text = await req.clone().text();
    seen.push({ url: req.url, headers: req.headers, body: text ? JSON.parse(text) : {} });
    const next = responses[Math.min(i++, responses.length - 1)];
    return next();
  }) as typeof fetch;
  return { fetch: f, seen };
}

describe('Claude', () => {
  it('sends the views from the browser with the key and gets a structured answer', async () => {
    const { fetch, seen } = fakeFetch([
      () => json(claudeMessage('claude-haiku-5-5', SIMULATED_ANSWERS.hook)),
    ]);
    const p = createClaudeProvider({ apiKey: 'sk-ant-test', fetch });
    const r = await p.recognise(input);

    expect(r.insight?.object).toBe('wall hook');
    expect(r.escalated).toBe(false);
    expect(r.model).toBe('claude-haiku-5-5');
    expect(seen).toHaveLength(1);
    const req = seen[0];
    expect(req.url).toContain('/v1/messages');
    // SDK 1.x sends the key as a bearer token.
    const auth = req.headers.get('x-api-key') ?? req.headers.get('authorization');
    expect(auth).toContain('sk-ant-test');
    expect(req.headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(req.body.model).toBe('claude-haiku-5-5');
    const content = (req.body.messages as { content: { type: string }[] }[])[0].content;
    expect(content.filter((b) => b.type === 'image')).toHaveLength(VIEW_NAMES.length);
    expect((req.body.output_config as { format: { type: string } }).format.type).toBe(
      'json_schema',
    );
    expect(req.body.fallbacks).toBeUndefined();
  });

  it('asks the bigger model when the fast one is unsure, with refusal fallback on', async () => {
    const { fetch, seen } = fakeFetch([
      () => json(claudeMessage('claude-haiku-5-5', SIMULATED_UNSURE)),
      () => json(claudeMessage('claude-opus-5-5', SIMULATED_ANSWERS.hook)),
    ]);
    const r = await createClaudeProvider({ apiKey: 'k', fetch }).recognise(input);
    expect(r.escalated).toBe(true);
    expect(r.model).toBe('claude-opus-5-5');
    expect(r.insight?.confidence).toBeCloseTo(0.86);
    expect(r.usage).toEqual({ inputTokens: 6000, outputTokens: 800 });
    expect(seen[1].body.model).toBe('claude-opus-5-5');
    expect(seen[1].body.fallbacks).toBe('default');
    expect(seen[1].headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
  });

  it('keeps the unsure answer if the bigger model fails', async () => {
    const { fetch } = fakeFetch([
      () => json(claudeMessage('claude-haiku-5-5', SIMULATED_UNSURE)),
      () => json({ type: 'error', error: { type: 'not_found_error', message: 'no' } }, 404),
    ]);
    const r = await createClaudeProvider({ apiKey: 'k', fetch }).recognise(input);
    expect(r.escalated).toBe(false);
    expect(r.insight?.confidence).toBeCloseTo(0.35);
  });

  it('uses one model when told to', async () => {
    const { fetch, seen } = fakeFetch([
      () => json(claudeMessage('claude-opus-5-5', SIMULATED_UNSURE)),
    ]);
    const r = await createClaudeProvider({ apiKey: 'k', mode: 'best', fetch }).recognise(input);
    expect(seen).toHaveLength(1);
    expect(r.escalated).toBe(false);
  });

  it.each([
    [401, 'authentication_error', 'auth'],
    [429, 'rate_limit_error', 'rate_limit'],
    [404, 'not_found_error', 'model'],
    [400, 'invalid_request_error', 'invalid'],
    [500, 'api_error', 'server'],
  ])('turns HTTP %i into "%s" → %s', async (status, type, code) => {
    const { fetch } = fakeFetch([
      () => json({ type: 'error', error: { type, message: 'x' } }, status),
    ]);
    const p = createClaudeProvider({ apiKey: 'k', mode: 'fast', fetch, maxRetries: 0 });
    await expect(p.recognise(input)).rejects.toMatchObject({ name: 'AIError', code });
  });

  it('reports a refusal as one', async () => {
    const { fetch } = fakeFetch([() => json(claudeMessage('claude-haiku-5-5', {}, 'refusal'))]);
    const p = createClaudeProvider({ apiKey: 'k', mode: 'fast', fetch });
    await expect(p.recognise(input)).rejects.toMatchObject({ code: 'refused' });
  });

  it('reports a dropped connection as a network problem', async () => {
    const fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof globalThis.fetch;
    const p = createClaudeProvider({ apiKey: 'k', mode: 'fast', fetch, maxRetries: 0 });
    await expect(p.recognise(input)).rejects.toMatchObject({ code: 'network' });
  });

  it('calls missing credentials an auth problem, not a network one', () => {
    // What the SDK throws when there is no key and no `ant auth login` profile.
    const e = toAIError(new Anthropic.CredentialsError('Could not resolve authentication method.'));
    expect(e).toMatchObject({ name: 'AIError', code: 'auth' });
  });
});

describe('Gemini', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the views with the JSON schema and reads the answer', async () => {
    const { fetch, seen } = fakeFetch([
      () =>
        json({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ text: JSON.stringify(SIMULATED_ANSWERS.phoneStand) }],
              },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: { promptTokenCount: 2100, candidatesTokenCount: 300 },
          modelVersion: 'gemini-test-flash',
        }),
    ]);
    vi.stubGlobal('fetch', fetch);
    const r = await createGeminiProvider({ apiKey: 'g-key', model: 'gemini-test-flash' }).recognise(
      input,
    );
    expect(r.insight?.object).toBe('phone stand');
    expect(r.usage).toEqual({ inputTokens: 2100, outputTokens: 300 });
    const req = seen[0];
    expect(req.url).toContain('gemini-test-flash:generateContent');
    expect(req.headers.get('x-goog-api-key')).toBe('g-key');
    const cfg = req.body.generationConfig as Record<string, unknown>;
    expect(cfg.responseMimeType).toBe('application/json');
    expect((cfg.responseJsonSchema as Record<string, unknown>).$schema).toBeUndefined();
    const parts = (req.body.contents as { parts: Record<string, unknown>[] }[])[0].parts;
    expect(parts.filter((x) => 'inlineData' in x)).toHaveLength(VIEW_NAMES.length);
  });

  it('turns a bad key into "auth"', async () => {
    const { fetch } = fakeFetch([
      () =>
        json(
          {
            error: {
              code: 400,
              message: 'API key not valid. Please pass a valid API key.',
              status: 'INVALID_ARGUMENT',
            },
          },
          400,
        ),
    ]);
    vi.stubGlobal('fetch', fetch);
    const p = createGeminiProvider({ apiKey: 'bad', model: 'm' });
    await expect(p.recognise(input)).rejects.toMatchObject({ code: 'auth' });
  });
});

describe('Ollama', () => {
  it('sends the schema and the images, and reads the answer', async () => {
    const { fetch, seen } = fakeFetch([
      () =>
        json({
          model: 'qwen-vl-test',
          message: { role: 'assistant', content: JSON.stringify(SIMULATED_ANSWERS.shelfBracket) },
          prompt_eval_count: 1800,
          eval_count: 250,
        }),
    ]);
    const r = await createOllamaProvider({ model: 'qwen-vl-test', fetch }).recognise(input);
    expect(r.insight?.object).toBe('wall shelf bracket');
    expect(seen[0].url).toBe('http://localhost:11434/api/chat');
    const msgs = seen[0].body.messages as { role: string; images?: string[] }[];
    expect(msgs[1].images).toHaveLength(VIEW_NAMES.length);
    expect((seen[0].body.format as { type: string }).type).toBe('object');
    expect(seen[0].body.stream).toBe(false);
  });

  it('says Ollama is unreachable when the browser cannot get to it', async () => {
    const fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof globalThis.fetch;
    const p = createOllamaProvider({ model: 'm', fetch });
    const err = await p.recognise(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AIError);
    expect((err as AIError).code).toBe('unreachable');
  });

  it('lists the pulled models and flags a missing one', async () => {
    const { fetch } = fakeFetch([
      () => json({ models: [{ name: 'llava:13b' }, { name: 'qwen2.5vl:7b' }] }),
      () => new Response('model "nope" not found', { status: 404 }),
    ]);
    expect(await listOllamaModels('http://localhost:11434/', fetch)).toEqual([
      'llava:13b',
      'qwen2.5vl:7b',
    ]);
    const p = createOllamaProvider({ model: 'nope', fetch });
    await expect(p.recognise(input)).rejects.toMatchObject({ code: 'model' });
  });
});
