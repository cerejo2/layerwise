/**
 * The free AI, from the browser (D17): no key here. The views, the sheet and the numbers go to
 * Layerwise's Edge Function with the person's own sign-in, and it asks the free providers in
 * turn. The answer is read again with the same schema as every other provider.
 */
import { AIError } from '../errors';
import { parseInsight } from '../schema';
import type { AIProvider, FreeQuota } from '../types';

export interface FreeClientOptions {
  endpoint: string;
  token: () => Promise<string | null>;
  onQuota?: (quota: FreeQuota) => void;
  fetch?: typeof fetch;
}

interface Reply {
  error?: string;
  answer?: unknown;
  providerName?: string;
  model?: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  quota?: FreeQuota;
}

export function createFreeProvider(o: FreeClientOptions): AIProvider {
  const f = o.fetch ?? fetch;
  return {
    id: 'free',
    async recognise(input, signal) {
      const token = await o.token();
      if (!token) throw new AIError('auth', 'Not signed in');
      let res: Response;
      try {
        res = await f(o.endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            locale: input.locale,
            geometry: input.geometry,
            views: input.views,
            ...(input.sheet ? { sheet: input.sheet } : {}),
          }),
          signal,
        });
      } catch (e) {
        if (signal?.aborted) throw new AIError('aborted', 'Cancelled', { cause: e });
        throw new AIError('network', e instanceof Error ? e.message : String(e), { cause: e });
      }
      const body = (await res.json().catch(() => ({}))) as Reply;
      if (body.quota) o.onQuota?.(body.quota);
      const detail = `${res.status} ${body.error ?? ''}`.trim();
      if (res.status === 401) throw new AIError('auth', detail);
      if (res.status === 429)
        throw new AIError(body.error === 'daily_limit' ? 'quota' : 'rate_limit', detail);
      if (res.status === 400 || res.status === 413) throw new AIError('invalid', detail);
      if (!res.ok) throw new AIError('server', detail);

      const { insight, dropped } = parseInsight(body.answer);
      return {
        insight,
        dropped,
        model: [body.providerName, body.model].filter(Boolean).join(' · ') || 'free',
        escalated: false,
        usage: {
          inputTokens: body.usage?.inputTokens ?? 0,
          outputTokens: body.usage?.outputTokens ?? 0,
        },
      };
    },
  };
}
