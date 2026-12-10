/**
 * Farm mode's calls to Supabase (docs/phase7-plan.md), plain fetch as in src/account/connect.ts.
 * Row-level security decides who reads and changes what: a shop's owner their shop, anyone an
 * open shop, a client their own jobs.
 */
import { parseShop, type ShopSettings } from '@layerwise/farm';
import type { Auth, AuthError } from '../account/auth';

export type FarmError = AuthError | 'slugTaken';

export class FarmFailure extends Error {
  constructor(readonly reason: FarmError) {
    super(reason);
  }
}

export interface Shop extends ShopSettings {
  id: string;
}

export interface FarmConfig {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

const SHOP_COLUMNS = 'id,slug,name,note,currency,printer,prices,open';

async function rest(
  c: FarmConfig,
  auth: Auth | null,
  path: string,
  init: RequestInit & { prefer?: string } = {},
): Promise<Response> {
  let token = c.key;
  if (auth) {
    const s = await auth.session();
    if (!s) throw new FarmFailure('failed');
    token = s.accessToken;
  }
  const { prefer, ...rest } = init;
  const headers: Record<string, string> = { apikey: c.key, Authorization: `Bearer ${token}` };
  if (rest.body) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const f = c.fetch ?? fetch.bind(globalThis);
  try {
    return await f(`${c.url}/rest/v1/${path}`, { ...rest, headers });
  } catch {
    throw new FarmFailure('network');
  }
}

function toShop(raw: unknown): Shop | null {
  const s = parseShop(raw);
  const id = (raw as { id?: unknown } | null)?.id;
  return s && typeof id === 'string' ? { ...s, id } : null;
}

/** The signed-in person's shop, or null when they haven't opened one. */
export async function myShop(c: FarmConfig, auth: Auth): Promise<Shop | null> {
  const s = await auth.session();
  if (!s) throw new FarmFailure('failed');
  const r = await rest(
    c,
    auth,
    `shops?select=${SHOP_COLUMNS}&owner=eq.${encodeURIComponent(s.account.id)}`,
  );
  if (!r.ok) throw new FarmFailure('failed');
  const rows = (await r.json()) as unknown[];
  return rows.length ? toShop(rows[0]) : null;
}

/** Opens the shop, or saves its settings when it has an id. */
export async function saveShop(
  c: FarmConfig,
  auth: Auth,
  settings: ShopSettings,
  id?: string,
): Promise<Shop> {
  const row = {
    slug: settings.slug,
    name: settings.name.trim(),
    note: settings.note,
    currency: settings.currency,
    printer: settings.printer,
    prices: settings.prices,
    open: settings.open,
  };
  const r = await rest(
    c,
    auth,
    id
      ? `shops?id=eq.${encodeURIComponent(id)}&select=${SHOP_COLUMNS}`
      : `shops?select=${SHOP_COLUMNS}`,
    {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(row),
      prefer: 'return=representation',
    },
  );
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { code?: string; message?: string };
    // Unique: the link (shops_slug_key). One shop per account is the other unique key, and the
    // page never inserts twice.
    if (body.code === '23505' && /slug/.test(body.message ?? ''))
      throw new FarmFailure('slugTaken');
    if (r.status === 429) throw new FarmFailure('tooMany');
    throw new FarmFailure('failed');
  }
  const rows = (await r.json()) as unknown[];
  const shop = rows.length ? toShop(rows[0]) : null;
  if (!shop) throw new FarmFailure('failed');
  return shop;
}

/**
 * A shop by its link, for its clients. Without a session only an open shop reads; with one, also
 * a closed shop the person owns or has sent a job to.
 */
export async function shopBySlug(
  c: FarmConfig,
  auth: Auth | null,
  slug: string,
): Promise<Shop | null> {
  const r = await rest(c, auth, `shops?select=${SHOP_COLUMNS}&slug=eq.${encodeURIComponent(slug)}`);
  if (!r.ok) throw new FarmFailure('failed');
  const rows = (await r.json()) as unknown[];
  return rows.length ? toShop(rows[0]) : null;
}

/** The shop's link, as clients open it. */
export const shopLink = (appUrl: string, slug: string) => `${appUrl}#s=${slug}`;
