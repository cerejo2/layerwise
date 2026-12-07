/**
 * Claude, called straight from the browser with the user's own key (WORKFLOW §3.2). The key
 * goes from this page to api.anthropic.com and nowhere else. The fast model answers first; when
 * it is unsure, the bigger model gets the same question.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AIError } from '../errors';
import { buildPrompt } from '../prompt';
import { WireInsight, parseInsight } from '../schema';
import {
  CLAUDE_MODELS,
  CONFIDENCE_ASK,
  type AIProvider,
  type ClaudeMode,
  type RecogniseInput,
  type RecogniseResult,
} from '../types';

export interface ClaudeOptions {
  /**
   * The user's key. Left out (Node scripts only), the SDK finds credentials itself:
   * `ant auth login` or ANTHROPIC_API_KEY.
   */
  apiKey?: string;
  mode?: ClaudeMode;
  /** Tests pass a fake; the browser uses its own. */
  fetch?: typeof fetch;
  /** The SDK retries rate limits and overloads twice by default. */
  maxRetries?: number;
}

const MAX_TOKENS = 16000;

/**
 * The contract as the API's JSON-schema subset, built by the SDK's own zod helper. The answer is
 * read with parseInsight rather than the SDK's parse(), so a refusal or a cut-off answer is
 * seen for what it is before anything tries to validate it.
 */
const { type: FORMAT_TYPE, schema: FORMAT_SCHEMA } = betaZodOutputFormat(WireInsight);
const OUTPUT_FORMAT = { type: FORMAT_TYPE, schema: FORMAT_SCHEMA };

/** Exported for the tests. */
export function toAIError(e: unknown): AIError {
  if (e instanceof AIError) return e;
  const detail = e instanceof Error ? e.message : String(e);
  if (e instanceof Anthropic.APIUserAbortError) return new AIError('aborted', detail, { cause: e });
  // CredentialsError: no key passed and no `ant auth login` profile found, before any request.
  if (
    e instanceof Anthropic.CredentialsError ||
    e instanceof Anthropic.AuthenticationError ||
    e instanceof Anthropic.PermissionDeniedError
  ) {
    return new AIError('auth', detail, { cause: e });
  }
  if (e instanceof Anthropic.RateLimitError) return new AIError('rate_limit', detail, { cause: e });
  if (e instanceof Anthropic.NotFoundError) return new AIError('model', detail, { cause: e });
  if (e instanceof Anthropic.APIConnectionError)
    return new AIError('network', detail, { cause: e });
  if (e instanceof Anthropic.APIError) {
    // 400 covers an empty credit balance as well as a bad request; the detail says which.
    return new AIError(e.status !== undefined && e.status >= 500 ? 'server' : 'invalid', detail, {
      cause: e,
    });
  }
  return new AIError('network', detail, { cause: e });
}

export function createClaudeProvider(opts: ClaudeOptions): AIProvider {
  const client = new Anthropic({
    ...(opts.apiKey ? { apiKey: opts.apiKey } : {}),
    // Sends anthropic-dangerous-direct-browser-access: the user's own key, in the user's own
    // browser, is the whole point of bring-your-own-key.
    dangerouslyAllowBrowser: true,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.maxRetries !== undefined ? { maxRetries: opts.maxRetries } : {}),
  });
  const mode = opts.mode ?? 'auto';

  async function ask(
    model: string,
    input: RecogniseInput,
    signal?: AbortSignal,
  ): Promise<Omit<RecogniseResult, 'escalated'>> {
    const prompt = buildPrompt(input);
    const content: Anthropic.Beta.BetaContentBlockParam[] = prompt.parts.map((p) =>
      p.type === 'text'
        ? { type: 'text', text: p.text }
        : {
            type: 'image',
            source: { type: 'base64', media_type: p.view.mediaType, data: p.view.base64 },
          },
    );
    // The bigger model may decline on a safety classifier; the server then retries on the
    // model it routes that category to, inside the same call.
    const fallback =
      model === CLAUDE_MODELS.best
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
        : {};
    let message;
    try {
      message = await client.beta.messages.create(
        {
          model,
          max_tokens: MAX_TOKENS,
          system: prompt.system,
          messages: [{ role: 'user', content }],
          output_config: { format: OUTPUT_FORMAT },
          ...fallback,
        },
        { signal },
      );
    } catch (e) {
      throw toAIError(e);
    }
    if (message.stop_reason === 'refusal') {
      throw new AIError('refused', message.stop_details?.explanation ?? 'refusal');
    }
    if (message.stop_reason === 'max_tokens') {
      throw new AIError('invalid', 'The answer was cut off before it finished.');
    }
    const text = message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('');
    const { insight, dropped } = parseInsight(text);
    return {
      insight,
      dropped,
      model: message.model,
      usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
    };
  }

  return {
    id: 'claude',
    async recognise(input, signal) {
      if (mode !== 'auto') {
        const only = await ask(CLAUDE_MODELS[mode], input, signal);
        return { ...only, escalated: false };
      }
      const first = await ask(CLAUDE_MODELS.fast, input, signal);
      if (first.insight && first.insight.confidence >= CONFIDENCE_ASK) {
        return { ...first, escalated: false };
      }
      let second;
      try {
        second = await ask(CLAUDE_MODELS.best, input, signal);
      } catch (e) {
        // A cancel is a cancel; any other failure keeps the first answer, unsure as it is.
        if (e instanceof AIError && e.code === 'aborted') throw e;
        return { ...first, escalated: false };
      }
      return {
        ...second,
        escalated: true,
        usage: {
          inputTokens: first.usage.inputTokens + second.usage.inputTokens,
          outputTokens: first.usage.outputTokens + second.usage.outputTokens,
        },
      };
    },
  };
}
