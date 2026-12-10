import { describe, expect, it } from 'vitest';
import { AuthFailure, createAuth, pkcePair } from './auth';
import { answerAuthorization, deletePart, listParts, readAuthorization } from './connect';

const URL_ = 'https://abc.supabase.co';
const KEY = 'sb_publishable_test';
const APP = 'https://cerejo2.github.io/layerwise/';

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    map: m,
  };
}

interface Seen {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown> | null;
}

/** A Supabase that answers from a table of handlers, and remembers every call. */
function fakeSupabase(routes: Record<string, (s: Seen) => Response>) {
  const seen: Seen[] = [];
  const fakeFetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const s: Seen = {
      url,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    };
    seen.push(s);
    const path = url.slice(URL_.length).split('?')[0];
    const key = `${s.method} ${path}`;
    const handler = routes[key];
    if (!handler) return new Response('{}', { status: 404 });
    return handler(s);
  }) as typeof globalThis.fetch;
  return { fetch: fakeFetch, seen };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const token = (n: number) => ({
  access_token: `access-${n}`,
  refresh_token: `refresh-${n}`,
  expires_in: 3600,
  user: { id: 'user-ana', email: 'ana@example.com', user_metadata: { full_name: 'Ana' } },
});

describe('PKCE', () => {
  it('pairs a verifier with its SHA-256 challenge, URL-safe', async () => {
    const { verifier, challenge } = await pkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const again = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const b64 = btoa(String.fromCharCode(...new Uint8Array(again)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(challenge).toBe(b64);
  });
});

describe('signing in', () => {
  it('sends Google sign-in back to the app, and finishes with the code', async () => {
    const storage = memoryStorage();
    const { fetch, seen } = fakeSupabase({ 'POST /auth/v1/token': () => json(token(1)) });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage });

    const go = new URL(await auth.providerUrl('google', '#make=abc'));
    expect(go.origin + go.pathname).toBe(`${URL_}/auth/v1/authorize`);
    expect(go.searchParams.get('provider')).toBe('google');
    expect(go.searchParams.get('redirect_to')).toBe(APP);
    expect(go.searchParams.get('code_challenge_method')).toBe('s256');

    expect(await auth.finish('')).toBeNull();
    expect(await auth.finish('?code=xyz')).toBe('#make=abc');
    const call = seen.at(-1)!;
    expect(call.url).toBe(`${URL_}/auth/v1/token?grant_type=pkce`);
    expect(call.headers.get('apikey')).toBe(KEY);
    expect(call.body).toMatchObject({ auth_code: 'xyz' });
    // The first address carries only the challenge; the verifier that matches it comes now.
    const verifier = String(call.body?.code_verifier);
    expect(go.href).not.toContain(verifier);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(go.searchParams.get('code_challenge')).toBe(challenge);
    expect(auth.current()?.account).toEqual({
      id: 'user-ana',
      email: 'ana@example.com',
      name: 'Ana',
    });
    expect(storage.getItem('lw-pkce')).toBeNull();
  });

  it('sends the email link with PKCE, and names the errors', async () => {
    let status = 200;
    const { fetch, seen } = fakeSupabase({ 'POST /auth/v1/otp': () => json({}, status) });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage: memoryStorage() });

    await auth.emailLink('ana@example.com', '#ask');
    expect(seen[0].url).toBe(`${URL_}/auth/v1/otp?redirect_to=${encodeURIComponent(APP)}`);
    expect(seen[0].body).toMatchObject({
      email: 'ana@example.com',
      create_user: true,
      code_challenge_method: 's256',
    });

    status = 429;
    await expect(auth.emailLink('ana@example.com', '#ask')).rejects.toEqual(
      new AuthFailure('tooMany'),
    );
    status = 422;
    await expect(auth.emailLink('ana', '#ask')).rejects.toEqual(new AuthFailure('badEmail'));
  });

  it("says when the email link is closed to this address (Supabase's built-in mail)", async () => {
    const { fetch } = fakeSupabase({
      'POST /auth/v1/otp': () => json({ error_code: 'email_address_not_authorized' }, 400),
    });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage: memoryStorage() });
    await expect(auth.emailLink('rui@example.com', '#ask')).rejects.toEqual(
      new AuthFailure('emailClosed'),
    );
  });

  it('tells apart a link opened in another browser and an old one', async () => {
    const { fetch } = fakeSupabase({ 'POST /auth/v1/token': () => json({}, 400) });
    const storage = memoryStorage();
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage });

    await expect(auth.finish('?code=xyz')).rejects.toEqual(new AuthFailure('otherBrowser'));
    await auth.providerUrl('github', '#ask');
    await expect(auth.finish('?code=xyz')).rejects.toEqual(new AuthFailure('linkOld'));
    await expect(auth.finish('?error=access_denied&error_code=otp_expired')).rejects.toEqual(
      new AuthFailure('linkOld'),
    );
  });
});

describe('the session', () => {
  it('refreshes once when it is about to run out, and survives a reload', async () => {
    let n = 1;
    const { fetch, seen } = fakeSupabase({
      'POST /auth/v1/token': (s) => json(token(s.url.includes('pkce') ? 1 : ++n)),
    });
    const storage = memoryStorage();
    let clock = 1_000_000_000_000;
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage, now: () => clock });
    // A tab left open on the sign-in page, as when the email link opens a new one.
    const waiting = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage });
    let heard = 0;
    waiting.subscribe(() => (heard += 1));
    await auth.providerUrl('google', '');
    await auth.finish('?code=xyz');
    waiting.reload();
    waiting.reload();
    expect(waiting.current()?.account.name).toBe('Ana');
    expect(heard).toBe(1);

    expect((await auth.session())?.accessToken).toBe('access-1');
    clock += 3590 * 1000;
    const [a, b] = await Promise.all([auth.session(), auth.session()]);
    expect(a?.accessToken).toBe('access-2');
    expect(b?.accessToken).toBe('access-2');
    expect(seen.filter((s) => s.url.includes('refresh_token'))).toHaveLength(1);
    expect(seen.at(-1)?.body).toEqual({ refresh_token: 'refresh-1' });

    const reloaded = createAuth({
      url: URL_,
      key: KEY,
      appUrl: APP,
      fetch,
      storage,
      now: () => clock,
    });
    expect(reloaded.current()?.account.name).toBe('Ana');
  });

  it('signs out when the refresh token is refused', async () => {
    const { fetch } = fakeSupabase({
      'POST /auth/v1/token': (s) => (s.url.includes('pkce') ? json(token(1)) : json({}, 400)),
    });
    let clock = 0;
    const auth = createAuth({
      url: URL_,
      key: KEY,
      appUrl: APP,
      fetch,
      storage: memoryStorage(),
      now: () => clock,
    });
    await auth.providerUrl('google', '');
    await auth.finish('?code=xyz');
    clock = 10_000_000;
    expect(await auth.session()).toBeNull();
    expect(auth.current()).toBeNull();
  });
});

describe('the connector consent and the parts', () => {
  async function signedIn(routes: Record<string, (s: Seen) => Response>) {
    const fake = fakeSupabase({ 'POST /auth/v1/token': () => json(token(1)), ...routes });
    const auth = createAuth({
      url: URL_,
      key: KEY,
      appUrl: APP,
      fetch: fake.fetch,
      storage: memoryStorage(),
    });
    await auth.providerUrl('google', '');
    await auth.finish('?code=xyz');
    return { auth, ...fake };
  }

  it('shows who asks, and returns where the answer goes', async () => {
    const { auth, fetch, seen } = await signedIn({
      'GET /auth/v1/oauth/authorizations/az1': () =>
        json({
          client: { client_name: 'Claude', client_uri: 'https://claude.ai' },
          redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
          scope: 'openid email',
        }),
      'POST /auth/v1/oauth/authorizations/az1/consent': () =>
        json({ redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=c1' }),
      'GET /auth/v1/oauth/authorizations/az2': () =>
        json({ redirect_url: 'https://claude.ai/back' }),
    });
    void fetch;
    expect(await readAuthorization(auth, 'az1')).toEqual({
      kind: 'ask',
      client: 'Claude',
      site: 'https://claude.ai',
      returnsTo: 'claude.ai',
      scopes: ['openid', 'email'],
    });
    expect(seen.at(-1)?.headers.get('Authorization')).toBe('Bearer access-1');
    expect(await answerAuthorization(auth, 'az1', 'approve')).toBe(
      'https://claude.ai/api/mcp/auth_callback?code=c1',
    );
    expect(seen.at(-1)?.body).toEqual({ action: 'approve' });
    expect(await readAuthorization(auth, 'az2')).toEqual({
      kind: 'done',
      redirect: 'https://claude.ai/back',
    });
    await expect(readAuthorization(auth, 'gone')).rejects.toEqual(new AuthFailure('linkOld'));
  });

  it('lists and deletes the account’s parts with the person’s own token', async () => {
    const { auth, fetch, seen } = await signedIn({
      'GET /rest/v1/parts': () =>
        json([
          {
            id: 'p1',
            name: 'Spacer',
            recipe: { v: 1, name: 'Spacer', steps: [{ shape: 'sphere', diameter: 10 }] },
            created_at: '2026-12-08T18:00:00Z',
          },
        ]),
      'DELETE /rest/v1/parts': () => new Response(null, { status: 204 }),
    });
    const c = { url: URL_, key: KEY, fetch };
    const parts = await listParts(c, auth);
    expect(parts).toEqual([
      {
        id: 'p1',
        name: 'Spacer',
        recipe: { v: 1, name: 'Spacer', steps: [{ shape: 'sphere', diameter: 10 }] },
        createdAt: '2026-12-08T18:00:00Z',
      },
    ]);
    expect(seen.at(-1)?.headers.get('Authorization')).toBe('Bearer access-1');
    await deletePart(c, auth, 'p1');
    expect(seen.at(-1)?.url).toBe(`${URL_}/rest/v1/parts?id=eq.p1`);
    expect(seen.at(-1)?.method).toBe('DELETE');
  });
});

describe('an anonymous session', () => {
  it('signs up with an empty body and keeps the session', async () => {
    const storage = memoryStorage();
    const { fetch, seen } = fakeSupabase({
      'POST /auth/v1/signup': () =>
        json({ ...token(1), user: { id: 'anon-1', is_anonymous: true, user_metadata: {} } }),
    });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage });
    const s = await auth.anonymous();
    expect(seen[0].body).toEqual({});
    expect(seen[0].headers.get('apikey')).toBe(KEY);
    expect(s.account).toEqual({ id: 'anon-1', email: null, name: null });
    expect(auth.current()?.accessToken).toBe('access-1');
  });

  it('says so when there are too many', async () => {
    const { fetch } = fakeSupabase({ 'POST /auth/v1/signup': () => json({}, 429) });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage: memoryStorage() });
    await expect(auth.anonymous()).rejects.toEqual(new AuthFailure('tooMany'));
  });
});

describe('the CAPTCHA (Supabase with Turnstile)', () => {
  it('sends the token with the email link and the anonymous session', async () => {
    const { fetch, seen } = fakeSupabase({
      'POST /auth/v1/otp': () => json({}),
      'POST /auth/v1/signup': () =>
        json({ ...token(1), user: { id: 'anon-1', is_anonymous: true, user_metadata: {} } }),
    });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage: memoryStorage() });
    await auth.emailLink('ana@example.com', '#ask', 'tok-1');
    expect(seen[0].body).toMatchObject({ gotrue_meta_security: { captcha_token: 'tok-1' } });
    await auth.anonymous('tok-2');
    expect(seen[1].body).toEqual({ gotrue_meta_security: { captcha_token: 'tok-2' } });
  });

  it('says so when Supabase refuses the check', async () => {
    const refused = () => json({ error_code: 'captcha_failed', msg: 'captcha protection' }, 400);
    const { fetch } = fakeSupabase({
      'POST /auth/v1/otp': refused,
      'POST /auth/v1/signup': refused,
    });
    const auth = createAuth({ url: URL_, key: KEY, appUrl: APP, fetch, storage: memoryStorage() });
    await expect(auth.emailLink('ana@example.com', '#ask')).rejects.toEqual(
      new AuthFailure('captcha'),
    );
    await expect(auth.anonymous()).rejects.toEqual(new AuthFailure('captcha'));
  });
});
