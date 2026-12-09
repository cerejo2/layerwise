/**
 * Where the account stands today with the free AI, for the usage bar. Plain fetch, no zod: the
 * app calls it up front, before any provider loads.
 */
import type { FreeQuota } from '../types';

export interface FreeStatus {
  quota: FreeQuota;
  /** False until the owner has set at least one provider's key. */
  available: boolean;
}

const isQuota = (q: unknown): q is FreeQuota =>
  typeof q === 'object' &&
  q !== null &&
  typeof (q as FreeQuota).used === 'number' &&
  typeof (q as FreeQuota).limit === 'number' &&
  typeof (q as FreeQuota).resetsAt === 'string';

/** Null when signed out, offline, or the function isn't there yet. */
export async function readFreeStatus(o: {
  endpoint: string;
  token: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}): Promise<FreeStatus | null> {
  try {
    const res = await (o.fetch ?? fetch)(o.endpoint, {
      headers: { Authorization: `Bearer ${o.token}` },
      signal: o.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { quota?: unknown; available?: unknown };
    return isQuota(body.quota) ? { quota: body.quota, available: body.available === true } : null;
  } catch {
    return null;
  }
}
