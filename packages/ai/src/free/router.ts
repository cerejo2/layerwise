/**
 * The free AI's router (WORKFLOW §3.2, D17). Runs on the server, never in the browser: it holds
 * the owner's free-tier keys. It asks each provider in turn, in the OpenAI chat format most of
 * them accept, and moves on when one is out of quota (429), broken (5xx), slow, or answers
 * something that doesn't read as a PartInsight. A provider that hit its quota is paused, so
 * the next requests skip it straight away.
 */
import { describeView, buildPrompt } from '../prompt';
import { fromText, parseInsight, wireInsightJsonSchema } from '../schema';
import { SHEET_LAYOUT, type RecogniseInput, type RenderedImage } from '../types';

export interface FreeSpec {
  /** Short id, used for pauses and logs: gemini, groq, openrouter. */
  id: string;
  /** Shown to the person: "Gemini". */
  name: string;
  /** OpenAI-compatible base, without /chat/completions. */
  baseUrl: string;
  model: string;
  /** Empty: the provider is left out. */
  key: string;
  /** All seven views, or the one sheet for models that take fewer images. */
  images: 'views' | 'sheet';
  /** How the JSON is asked for: a schema, plain JSON mode, or the prompt alone. */
  json: 'schema' | 'object' | 'prompt';
  headers?: Record<string, string>;
  /** Overrides the call's timeout: some free routers take longer to answer. */
  timeoutMs?: number;
  /** After a 503 (the model is overloaded), wait this long and ask once more. */
  retryMs?: number;
}

export type FreeInput = RecogniseInput;

/** Providers paused until a time (ms since the epoch). */
export interface CooldownStore {
  active(now: number): Promise<Map<string, number>>;
  pause(id: string, until: number): Promise<void>;
}

export type AttemptOutcome =
  'ok' | 'paused' | 'rate_limit' | 'server' | 'timeout' | 'network' | 'auth' | 'model' | 'invalid';

export interface Attempt {
  provider: string;
  outcome: AttemptOutcome;
  status?: number;
  ms: number;
}

export interface FreeAnswer {
  /** The model's answer, already read once: parseInsight found a part in it. */
  answer: Record<string, unknown>;
  provider: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  attempts: Attempt[];
}

/** Every provider failed or was paused. */
export class FreeUnavailable extends Error {
  constructor(
    readonly attempts: Attempt[],
    /** True when each one was out of quota: it will come back by itself. */
    readonly allPaused: boolean,
  ) {
    super(
      attempts.length === 0
        ? 'No free provider is set up'
        : `Every free provider failed: ${attempts.map((a) => `${a.provider} ${a.outcome}`).join(', ')}`,
    );
    this.name = 'FreeUnavailable';
  }
}

export const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_TOKENS = 2048;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** A 429 that doesn't say for how long. */
const DEFAULT_PAUSE = 5 * MINUTE;
/** A bad key or a model that's gone won't mend itself soon. */
const BROKEN_PAUSE = HOUR;
const MAX_PAUSE = 24 * HOUR;

/** Pauses kept in this process; the Edge Function keeps them in a table instead. */
export function memoryCooldowns(): CooldownStore {
  const until = new Map<string, number>();
  return {
    async active(now) {
      return new Map([...until].filter(([, t]) => t > now));
    },
    async pause(id, t) {
      until.set(id, Math.max(t, until.get(id) ?? 0));
    },
  };
}

/** Retry-After in seconds or as an HTTP date; null when absent or unreadable. */
function retryAfter(header: string | null, now: number): number | null {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs) && secs >= 0) return secs * 1000;
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

const JSON_RULE = `\n\nAnswer with one JSON object and nothing else: no prose, no code fence. It follows this JSON Schema: ${JSON.stringify(
  wireInsightJsonSchema(),
)}`;

const sheetLayout = () =>
  SHEET_LAYOUT.map(
    (row, i) => `${i === 0 ? 'Top' : 'Bottom'} row, left to right: ${row.join(', ')}.`,
  ).join(' ');

type Content = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

const dataUrl = (img: RenderedImage) => `data:${img.mediaType};base64,${img.base64}`;

/** The user turn: the seven views one by one, or the sheet with the layout spelled out. */
function userContent(input: FreeInput, images: FreeSpec['images']): Content[] {
  if (images === 'views') {
    return buildPrompt(input).parts.map((p) =>
      p.type === 'text'
        ? { type: 'text', text: p.text }
        : { type: 'image_url', image_url: { url: dataUrl(p.view) } },
    );
  }
  const sheet = input.sheet as RenderedImage;
  const intro = buildPrompt({ ...input, views: [] }).parts[0];
  const names = SHEET_LAYOUT.flat();
  return [
    { type: 'text', text: intro.type === 'text' ? intro.text : '' },
    {
      type: 'text',
      text: `One image follows: the seven views on a grid, each labelled in its top-left corner. ${sheetLayout()}\n${names.map(describeView).join('\n')}`,
    },
    { type: 'image_url', image_url: { url: dataUrl(sheet) } },
  ];
}

function requestBody(spec: FreeSpec, input: FreeInput): Record<string, unknown> {
  const system = buildPrompt({ ...input, views: [] }).system + JSON_RULE;
  return {
    model: spec.model,
    temperature: 0,
    max_tokens: MAX_TOKENS,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent(input, spec.images) },
    ],
    ...(spec.json === 'schema'
      ? {
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'part_insight', schema: wireInsightJsonSchema() },
          },
        }
      : spec.json === 'object'
        ? { response_format: { type: 'json_object' } }
        : {}),
  };
}

interface ChatBody {
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface AskFreeOptions {
  specs: readonly FreeSpec[];
  input: FreeInput;
  cooldowns: CooldownStore;
  fetch?: typeof fetch;
  now?: () => number;
  /** Per provider. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function askFree(o: AskFreeOptions): Promise<FreeAnswer> {
  const f = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  const timeoutMs = o.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const paused = await o.cooldowns.active(now()).catch(() => new Map<string, number>());
  const usable = o.specs.filter(
    (s) => s.key !== '' && (s.images === 'views' ? o.input.views.length > 0 : !!o.input.sheet),
  );
  const attempts: Attempt[] = [];

  for (const spec of usable) {
    const started = now();
    const note = (outcome: AttemptOutcome, status?: number) =>
      attempts.push({
        provider: spec.id,
        outcome,
        ...(status !== undefined ? { status } : {}),
        ms: now() - started,
      });
    const pause = (ms: number) =>
      o.cooldowns.pause(spec.id, now() + Math.min(ms, MAX_PAUSE)).catch(() => {});

    if ((paused.get(spec.id) ?? 0) > now()) {
      note('paused');
      continue;
    }

    let timeout = AbortSignal.timeout(spec.timeoutMs ?? timeoutMs);
    const call = async (): Promise<Response | null> => {
      timeout = AbortSignal.timeout(spec.timeoutMs ?? timeoutMs);
      try {
        return await f(`${spec.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${spec.key}`,
            ...spec.headers,
          },
          body: JSON.stringify(requestBody(spec, o.input)),
          signal: o.signal ? AbortSignal.any([o.signal, timeout]) : timeout,
        });
      } catch (e) {
        if (o.signal?.aborted) throw e;
        const name = e instanceof Error || e instanceof DOMException ? e.name : '';
        note(timeout.aborted || name === 'TimeoutError' ? 'timeout' : 'network');
        return null;
      }
    };
    let res = await call();
    // An overloaded model often answers a moment later.
    if (res?.status === 503 && spec.retryMs !== undefined) {
      await new Promise((r) => setTimeout(r, spec.retryMs));
      res = await call();
    }
    if (!res) continue;

    if (res.status === 429) {
      await pause(retryAfter(res.headers.get('retry-after'), now()) ?? DEFAULT_PAUSE);
      note('rate_limit', 429);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      await pause(BROKEN_PAUSE);
      note('auth', res.status);
      continue;
    }
    if (res.status === 404) {
      await pause(BROKEN_PAUSE);
      note('model', 404);
      continue;
    }
    if (!res.ok) {
      note(res.status >= 500 ? 'server' : 'invalid', res.status);
      continue;
    }

    let body: ChatBody;
    try {
      body = (await res.json()) as ChatBody;
    } catch (e) {
      if (o.signal?.aborted) throw e;
      // Cut off while the answer was still arriving.
      note(timeout.aborted ? 'timeout' : 'invalid', res.status);
      continue;
    }
    const choice = body.choices?.[0];
    const text = choice?.message?.content ?? '';
    const parsed = choice?.finish_reason === 'length' ? null : parseInsight(text);
    if (!parsed?.insight) {
      note('invalid', res.status);
      continue;
    }
    note('ok', res.status);
    return {
      answer: fromText(text) as Record<string, unknown>,
      provider: spec.id,
      model: body.model ?? spec.model,
      usage: {
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
      },
      attempts,
    };
  }

  throw new FreeUnavailable(
    attempts,
    attempts.length > 0 &&
      attempts.every((a) => a.outcome === 'paused' || a.outcome === 'rate_limit'),
  );
}
