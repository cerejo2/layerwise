import { DEFAULT_SHOP } from '@layerwise/farm';
import { describe, expect, it } from 'vitest';
import { createAuth } from '../account/auth';
import { FarmFailure, myShop, saveShop, shopBySlug, shopLink } from './api';

const URL_ = 'https://abc.supabase.co';
const KEY = 'sb_publishable_test';

interface Seen {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function fake(answer: (s: Seen) => Response) {
  const seen: Seen[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const s: Seen = {
      url: String(input),
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(String(init.body)) : null,
    };
    seen.push(s);
    return answer(s);
  }) as typeof fetch;
  return { f, seen };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function signedIn(f: typeof fetch) {
  const m = new Map<string, string>();
  m.set(
    'lw-session',
    JSON.stringify({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      account: { id: 'user-ana', email: null, name: 'Ana' },
    }),
  );
  return createAuth({
    url: URL_,
    key: KEY,
    appUrl: 'https://example.com/',
    fetch: f,
    storage: {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    },
  });
}

const row = { id: 'shop-1', ...DEFAULT_SHOP, slug: 'ana-prints', name: 'Ana Prints' };

describe('the shop', () => {
  it("reads the owner's shop, or none", async () => {
    const { f, seen } = fake(() => json([row]));
    const auth = signedIn(f);
    const c = { url: URL_, key: KEY, fetch: f };
    expect(await myShop(c, auth)).toEqual(row);
    expect(seen[0].url).toContain('/rest/v1/shops?select=');
    expect(seen[0].url).toContain('owner=eq.user-ana');
    expect(seen[0].headers.get('Authorization')).toBe('Bearer access-1');

    const none = fake(() => json([]));
    expect(await myShop({ ...c, fetch: none.f }, signedIn(none.f))).toBeNull();
  });

  it('opens a shop with a POST, and saves it with a PATCH on its id', async () => {
    const { f, seen } = fake(() => json([row], 201));
    const auth = signedIn(f);
    const c = { url: URL_, key: KEY, fetch: f };
    const settings = { ...DEFAULT_SHOP, slug: 'ana-prints', name: '  Ana Prints ' };
    expect(await saveShop(c, auth, settings)).toEqual(row);
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers.get('Prefer')).toBe('return=representation');
    expect(seen[0].body).toMatchObject({ slug: 'ana-prints', name: 'Ana Prints' });
    expect(seen[0].body).not.toHaveProperty('owner');

    await saveShop(c, auth, settings, 'shop-1');
    expect(seen[1].method).toBe('PATCH');
    expect(seen[1].url).toContain('shops?id=eq.shop-1');
  });

  it('says when the link is taken', async () => {
    const { f } = fake(() =>
      json(
        {
          code: '23505',
          message: 'duplicate key value violates unique constraint "shops_slug_key"',
        },
        409,
      ),
    );
    const c = { url: URL_, key: KEY, fetch: f };
    await expect(saveShop(c, signedIn(f), DEFAULT_SHOP)).rejects.toEqual(
      new FarmFailure('slugTaken'),
    );
  });

  it('finds an open shop by its link without a session', async () => {
    const { f, seen } = fake(() => json([row]));
    expect(await shopBySlug({ url: URL_, key: KEY, fetch: f }, null, 'ana-prints')).toEqual(row);
    expect(seen[0].url).toContain('slug=eq.ana-prints');
    expect(seen[0].headers.get('Authorization')).toBe(`Bearer ${KEY}`);
    expect(shopLink('https://example.com/app/', 'ana-prints')).toBe(
      'https://example.com/app/#s=ana-prints',
    );
  });
});
