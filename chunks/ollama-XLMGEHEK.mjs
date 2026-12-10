import { createRequire as __lwRequire } from 'node:module'; const require = (() => { try { return __lwRequire(import.meta.url); } catch { return __lwRequire('file:///layerwise-remote.mjs'); } })();
import {
  OLLAMA_DEFAULT_URL
} from "./chunk-5LTEDMFG.mjs";
import {
  buildPrompt
} from "./chunk-IZXE3LOB.mjs";
import {
  parseInsight,
  wireInsightJsonSchema
} from "./chunk-JRKOFLFD.mjs";
import {
  AIError
} from "./chunk-OXIK5EQQ.mjs";
import "./chunk-ZENIO2OS.mjs";

// ../ai/src/providers/ollama.ts
var trimSlash = (url) => url.replace(/\/+$/, "");
async function call(f, url, init) {
  let res;
  try {
    res = await f(url, init);
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError")
      throw new AIError("aborted", e.message, { cause: e });
    throw new AIError("unreachable", e instanceof Error ? e.message : String(e), { cause: e });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const detail = `${res.status} ${body}`.trim();
    if (res.status === 404) throw new AIError("model", detail);
    if (res.status === 403) throw new AIError("unreachable", detail);
    throw new AIError(res.status >= 500 ? "server" : "invalid", detail);
  }
  return res;
}
async function listOllamaModels(baseUrl = OLLAMA_DEFAULT_URL, f = fetch) {
  const res = await call(f, `${trimSlash(baseUrl)}/api/tags`, { method: "GET" });
  const body = await res.json();
  return (body.models ?? []).map((m) => m.name ?? "").filter((n) => n !== "");
}
function createOllamaProvider(opts) {
  const f = opts.fetch ?? fetch;
  const base = trimSlash(opts.baseUrl ?? OLLAMA_DEFAULT_URL);
  return {
    id: "ollama",
    async recognise(input, signal) {
      const prompt = buildPrompt(input);
      const text = prompt.parts.filter((p) => p.type === "text").map((p) => p.text).join("\n");
      const images = prompt.parts.flatMap((p) => p.type === "image" ? [p.view.base64] : []);
      const res = await call(f, `${base}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal,
        body: JSON.stringify({
          model: opts.model,
          stream: false,
          format: wireInsightJsonSchema(),
          options: { temperature: 0 },
          messages: [
            { role: "system", content: prompt.system },
            {
              role: "user",
              content: `${text}

The images are attached in the order of the view labels above.`,
              images
            }
          ]
        })
      });
      const body = await res.json();
      const { insight, dropped } = parseInsight(body.message?.content ?? "");
      return {
        insight,
        dropped,
        model: body.model ?? opts.model,
        escalated: false,
        usage: { inputTokens: body.prompt_eval_count ?? 0, outputTokens: body.eval_count ?? 0 }
      };
    }
  };
}
export {
  OLLAMA_DEFAULT_URL,
  createOllamaProvider,
  listOllamaModels
};
