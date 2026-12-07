/**
 * Gemini, called from the browser with the user's own key (WORKFLOW §3.2). The model list
 * comes from the API itself, so the app never ships a model name that has since been retired.
 */
import { ApiError, GoogleGenAI } from '@google/genai';
import { AIError } from '../errors';
import { buildPrompt } from '../prompt';
import { parseInsight, wireInsightJsonSchema } from '../schema';
import type { AIProvider } from '../types';

export interface GeminiOptions {
  apiKey: string;
  model: string;
}

const MAX_TOKENS = 8192;

function toAIError(e: unknown): AIError {
  if (e instanceof AIError) return e;
  const detail = e instanceof Error ? e.message : String(e);
  if (e instanceof Error && e.name === 'AbortError')
    return new AIError('aborted', detail, { cause: e });
  if (e instanceof ApiError) {
    // Gemini answers a bad key with 400 "API key not valid".
    if (e.status === 401 || e.status === 403 || /api key/i.test(detail)) {
      return new AIError('auth', detail, { cause: e });
    }
    if (e.status === 429) return new AIError('rate_limit', detail, { cause: e });
    if (e.status === 404) return new AIError('model', detail, { cause: e });
    if (e.status >= 500) return new AIError('server', detail, { cause: e });
    return new AIError('invalid', detail, { cause: e });
  }
  return new AIError('network', detail, { cause: e });
}

/** Models this key can call that take images and answer in text, newest names first. */
export async function listGeminiModels(apiKey: string): Promise<string[]> {
  const ai = new GoogleGenAI({ apiKey });
  const names: string[] = [];
  try {
    const pager = await ai.models.list();
    for await (const m of pager) {
      if (!m.name || !m.supportedActions?.includes('generateContent')) continue;
      const name = m.name.replace(/^models\//, '');
      if (/gemini/i.test(name) && !/(embedding|image|tts|audio|live)/i.test(name)) names.push(name);
    }
  } catch (e) {
    throw toAIError(e);
  }
  return names.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
}

export function createGeminiProvider(opts: GeminiOptions): AIProvider {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey });
  return {
    id: 'gemini',
    async recognise(input, signal) {
      const prompt = buildPrompt(input);
      let res;
      try {
        res = await ai.models.generateContent({
          model: opts.model,
          contents: [
            {
              role: 'user',
              parts: prompt.parts.map((p) =>
                p.type === 'text'
                  ? { text: p.text }
                  : { inlineData: { mimeType: p.view.mediaType, data: p.view.base64 } },
              ),
            },
          ],
          config: {
            systemInstruction: prompt.system,
            responseMimeType: 'application/json',
            responseJsonSchema: wireInsightJsonSchema(),
            maxOutputTokens: MAX_TOKENS,
            abortSignal: signal,
          },
        });
      } catch (e) {
        throw toAIError(e);
      }
      if (res.promptFeedback?.blockReason) {
        throw new AIError(
          'refused',
          res.promptFeedback.blockReasonMessage ?? res.promptFeedback.blockReason,
        );
      }
      const finish = res.candidates?.[0]?.finishReason;
      if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT')
        throw new AIError('refused', finish);
      if (finish === 'MAX_TOKENS')
        throw new AIError('invalid', 'The answer was cut off before it finished.');
      const { insight, dropped } = parseInsight(res.text ?? '');
      return {
        insight,
        dropped,
        model: res.modelVersion ?? opts.model,
        escalated: false,
        usage: {
          inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0,
        },
      };
    },
  };
}
