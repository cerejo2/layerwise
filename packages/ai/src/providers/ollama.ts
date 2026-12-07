/**
 * Ollama on the user's own machine: nothing leaves it (WORKFLOW §3.2). The browser can only
 * reach it when Ollama allows this site, with OLLAMA_ORIGINS set to the site's address.
 */
import { AIError } from '../errors';
import { buildPrompt } from '../prompt';
import { parseInsight, wireInsightJsonSchema } from '../schema';
import type { AIProvider } from '../types';
import { OLLAMA_DEFAULT_URL } from './ollama-url';

export { OLLAMA_DEFAULT_URL };

export interface OllamaOptions {
  baseUrl?: string;
  model: string;
  fetch?: typeof fetch;
}

const trimSlash = (url: string) => url.replace(/\/+$/, '');

/**
 * A failed fetch to localhost means Ollama is not running or it refused this origin (CORS);
 * the browser does not say which, so both get the same message.
 */
async function call(f: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await f(url, init);
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError')
      throw new AIError('aborted', e.message, { cause: e });
    throw new AIError('unreachable', e instanceof Error ? e.message : String(e), { cause: e });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const detail = `${res.status} ${body}`.trim();
    if (res.status === 404) throw new AIError('model', detail);
    if (res.status === 403) throw new AIError('unreachable', detail);
    throw new AIError(res.status >= 500 ? 'server' : 'invalid', detail);
  }
  return res;
}

/** Models pulled into this Ollama. Vision models are the ones worth picking. */
export async function listOllamaModels(
  baseUrl = OLLAMA_DEFAULT_URL,
  f: typeof fetch = fetch,
): Promise<string[]> {
  const res = await call(f, `${trimSlash(baseUrl)}/api/tags`, { method: 'GET' });
  const body = (await res.json()) as { models?: { name?: string }[] };
  return (body.models ?? []).map((m) => m.name ?? '').filter((n) => n !== '');
}

export function createOllamaProvider(opts: OllamaOptions): AIProvider {
  const f = opts.fetch ?? fetch;
  const base = trimSlash(opts.baseUrl ?? OLLAMA_DEFAULT_URL);
  return {
    id: 'ollama',
    async recognise(input, signal) {
      const prompt = buildPrompt(input);
      // Ollama takes the images as a list beside the text, so the labels say the order.
      const text = prompt.parts
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
      const images = prompt.parts.flatMap((p) => (p.type === 'image' ? [p.view.base64] : []));
      const res = await call(f, `${base}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal,
        body: JSON.stringify({
          model: opts.model,
          stream: false,
          format: wireInsightJsonSchema(),
          options: { temperature: 0 },
          messages: [
            { role: 'system', content: prompt.system },
            {
              role: 'user',
              content: `${text}\n\nThe images are attached in the order of the view labels above.`,
              images,
            },
          ],
        }),
      });
      const body = (await res.json()) as {
        model?: string;
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      const { insight, dropped } = parseInsight(body.message?.content ?? '');
      return {
        insight,
        dropped,
        model: body.model ?? opts.model,
        escalated: false,
        usage: { inputTokens: body.prompt_eval_count ?? 0, outputTokens: body.eval_count ?? 0 },
      };
    },
  };
}
