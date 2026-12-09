import { createRequire as __lwRequire } from 'node:module'; const require = (() => { try { return __lwRequire(import.meta.url); } catch { return __lwRequire('file:///layerwise-remote.mjs'); } })();
import {
  parseInsight
} from "./chunk-CYEAEV2Q.mjs";
import {
  AIError
} from "./chunk-W6AEYTMU.mjs";
import "./chunk-ZENIO2OS.mjs";

// ../ai/src/providers/free.ts
function createFreeProvider(o) {
  const f = o.fetch ?? fetch;
  return {
    id: "free",
    async recognise(input, signal) {
      const token = await o.token();
      if (!token) throw new AIError("auth", "Not signed in");
      let res;
      try {
        res = await f(o.endpoint, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            locale: input.locale,
            geometry: input.geometry,
            views: input.views,
            ...input.sheet ? { sheet: input.sheet } : {}
          }),
          signal
        });
      } catch (e) {
        if (signal?.aborted) throw new AIError("aborted", "Cancelled", { cause: e });
        throw new AIError("network", e instanceof Error ? e.message : String(e), { cause: e });
      }
      const body = await res.json().catch(() => ({}));
      if (body.quota) o.onQuota?.(body.quota);
      const detail = `${res.status} ${body.error ?? ""}`.trim();
      if (res.status === 401) throw new AIError("auth", detail);
      if (res.status === 429)
        throw new AIError(body.error === "daily_limit" ? "quota" : "rate_limit", detail);
      if (res.status === 400 || res.status === 413) throw new AIError("invalid", detail);
      if (!res.ok) throw new AIError("server", detail);
      const { insight, dropped } = parseInsight(body.answer);
      return {
        insight,
        dropped,
        model: [body.providerName, body.model].filter(Boolean).join(" \xB7 ") || "free",
        escalated: false,
        usage: {
          inputTokens: body.usage?.inputTokens ?? 0,
          outputTokens: body.usage?.outputTokens ?? 0
        }
      };
    }
  };
}
export {
  createFreeProvider
};
