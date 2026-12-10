import { createRequire as __lwRequire } from 'node:module'; const require = (() => { try { return __lwRequire(import.meta.url); } catch { return __lwRequire('file:///layerwise-remote.mjs'); } })();
import {
  buildPrompt
} from "./chunk-AGLBHMXI.mjs";
import {
  parseInsight,
  wireInsightJsonSchema
} from "./chunk-5L6K7BTE.mjs";
import {
  AIError
} from "./chunk-I35CBXOJ.mjs";
import "./chunk-ZENIO2OS.mjs";

// no-provider:@google/genai
var no = () => {
  throw new Error("The connector never calls an AI provider");
};
var GoogleGenAI = class {
  constructor() {
    no();
  }
};
var ApiError = class extends Error {
};

// ../ai/src/providers/gemini.ts
var MAX_TOKENS = 8192;
function toAIError(e) {
  if (e instanceof AIError) return e;
  const detail = e instanceof Error ? e.message : String(e);
  if (e instanceof Error && e.name === "AbortError")
    return new AIError("aborted", detail, { cause: e });
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403 || /api key/i.test(detail)) {
      return new AIError("auth", detail, { cause: e });
    }
    if (e.status === 429) return new AIError("rate_limit", detail, { cause: e });
    if (e.status === 404) return new AIError("model", detail, { cause: e });
    if (e.status >= 500) return new AIError("server", detail, { cause: e });
    return new AIError("invalid", detail, { cause: e });
  }
  return new AIError("network", detail, { cause: e });
}
async function listGeminiModels(apiKey) {
  const ai = new GoogleGenAI({ apiKey });
  const names = [];
  try {
    const pager = await ai.models.list();
    for await (const m of pager) {
      if (!m.name || !m.supportedActions?.includes("generateContent")) continue;
      const name = m.name.replace(/^models\//, "");
      if (/gemini/i.test(name) && !/(embedding|image|tts|audio|live)/i.test(name)) names.push(name);
    }
  } catch (e) {
    throw toAIError(e);
  }
  return names.sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}
function createGeminiProvider(opts) {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey });
  return {
    id: "gemini",
    async recognise(input, signal) {
      const prompt = buildPrompt(input);
      let res;
      try {
        res = await ai.models.generateContent({
          model: opts.model,
          contents: [
            {
              role: "user",
              parts: prompt.parts.map(
                (p) => p.type === "text" ? { text: p.text } : { inlineData: { mimeType: p.view.mediaType, data: p.view.base64 } }
              )
            }
          ],
          config: {
            systemInstruction: prompt.system,
            responseMimeType: "application/json",
            responseJsonSchema: wireInsightJsonSchema(),
            maxOutputTokens: MAX_TOKENS,
            abortSignal: signal
          }
        });
      } catch (e) {
        throw toAIError(e);
      }
      if (res.promptFeedback?.blockReason) {
        throw new AIError(
          "refused",
          res.promptFeedback.blockReasonMessage ?? res.promptFeedback.blockReason
        );
      }
      const finish = res.candidates?.[0]?.finishReason;
      if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT")
        throw new AIError("refused", finish);
      if (finish === "MAX_TOKENS")
        throw new AIError("invalid", "The answer was cut off before it finished.");
      const { insight, dropped } = parseInsight(res.text ?? "");
      return {
        insight,
        dropped,
        model: res.modelVersion ?? opts.model,
        escalated: false,
        usage: {
          inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0
        }
      };
    }
  };
}
export {
  createGeminiProvider,
  listGeminiModels
};
