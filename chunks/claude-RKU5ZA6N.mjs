import { createRequire as __lwRequire } from 'node:module'; const require = (() => { try { return __lwRequire(import.meta.url); } catch { return __lwRequire('file:///layerwise-remote.mjs'); } })();
import {
  buildPrompt
} from "./chunk-IZXE3LOB.mjs";
import {
  WireInsight,
  parseInsight
} from "./chunk-JRKOFLFD.mjs";
import {
  AIError,
  CLAUDE_MODELS,
  CONFIDENCE_ASK
} from "./chunk-OXIK5EQQ.mjs";
import "./chunk-ZENIO2OS.mjs";

// no-provider:@anthropic-ai/sdk
var no = () => {
  throw new Error("The connector never calls an AI provider");
};
var sdk_default = class {
  constructor() {
    no();
  }
};

// no-provider:@anthropic-ai/sdk/helpers/beta/zod
var no2 = () => {
  throw new Error("The connector never calls an AI provider");
};
var betaZodOutputFormat = no2;

// ../ai/src/providers/claude.ts
var MAX_TOKENS = 16e3;
var { type: FORMAT_TYPE, schema: FORMAT_SCHEMA } = betaZodOutputFormat(WireInsight);
var OUTPUT_FORMAT = { type: FORMAT_TYPE, schema: FORMAT_SCHEMA };
function toAIError(e) {
  if (e instanceof AIError) return e;
  const detail = e instanceof Error ? e.message : String(e);
  if (e instanceof sdk_default.APIUserAbortError) return new AIError("aborted", detail, { cause: e });
  if (e instanceof sdk_default.CredentialsError || e instanceof sdk_default.AuthenticationError || e instanceof sdk_default.PermissionDeniedError) {
    return new AIError("auth", detail, { cause: e });
  }
  if (e instanceof sdk_default.RateLimitError) return new AIError("rate_limit", detail, { cause: e });
  if (e instanceof sdk_default.NotFoundError) return new AIError("model", detail, { cause: e });
  if (e instanceof sdk_default.APIConnectionError)
    return new AIError("network", detail, { cause: e });
  if (e instanceof sdk_default.APIError) {
    return new AIError(e.status !== void 0 && e.status >= 500 ? "server" : "invalid", detail, {
      cause: e
    });
  }
  return new AIError("network", detail, { cause: e });
}
function createClaudeProvider(opts) {
  const client = new sdk_default({
    ...opts.apiKey ? { apiKey: opts.apiKey } : {},
    // Sends anthropic-dangerous-direct-browser-access: the user's own key, in the user's own
    // browser, is the whole point of bring-your-own-key.
    dangerouslyAllowBrowser: true,
    ...opts.fetch ? { fetch: opts.fetch } : {},
    ...opts.maxRetries !== void 0 ? { maxRetries: opts.maxRetries } : {}
  });
  const mode = opts.mode ?? "auto";
  async function ask(model, input, signal) {
    const prompt = buildPrompt(input);
    const content = prompt.parts.map(
      (p) => p.type === "text" ? { type: "text", text: p.text } : {
        type: "image",
        source: { type: "base64", media_type: p.view.mediaType, data: p.view.base64 }
      }
    );
    const fallback = model === CLAUDE_MODELS.best ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {};
    let message;
    try {
      message = await client.beta.messages.create(
        {
          model,
          max_tokens: MAX_TOKENS,
          system: prompt.system,
          messages: [{ role: "user", content }],
          output_config: { format: OUTPUT_FORMAT },
          ...fallback
        },
        { signal }
      );
    } catch (e) {
      throw toAIError(e);
    }
    if (message.stop_reason === "refusal") {
      throw new AIError("refused", message.stop_details?.explanation ?? "refusal");
    }
    if (message.stop_reason === "max_tokens") {
      throw new AIError("invalid", "The answer was cut off before it finished.");
    }
    const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const { insight, dropped } = parseInsight(text);
    return {
      insight,
      dropped,
      model: message.model,
      usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens }
    };
  }
  return {
    id: "claude",
    async recognise(input, signal) {
      if (mode !== "auto") {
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
        if (e instanceof AIError && e.code === "aborted") throw e;
        return { ...first, escalated: false };
      }
      return {
        ...second,
        escalated: true,
        usage: {
          inputTokens: first.usage.inputTokens + second.usage.inputTokens,
          outputTokens: first.usage.outputTokens + second.usage.outputTokens
        }
      };
    }
  };
}
export {
  createClaudeProvider,
  toAIError
};
