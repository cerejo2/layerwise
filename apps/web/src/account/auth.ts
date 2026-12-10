/**
 * The one-click account (D11): Google, GitHub or a link by email, through Supabase Auth.
 * Plain fetch against the Auth API (no SDK), with PKCE, so the sign-in comes back as
 * `?code=` and never touches the hash the app routes on.
 *
 * Everything outside the browser is passed in (fetch, storage), so the tests run in Node.
 */

export type Provider = 'google' | 'github';

export interface Account {
  id: string;
  email: string | null;
  name: string | null;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Seconds since the epoch. */
  expiresAt: number;
  account: Account;
}

export interface AuthConfig {
  /** https://<ref>.supabase.co */
  url: string;
  /** The publishable key: public by design, it only names the project. */
  key: string;
  /** Where Supabase sends the person back: the app's own address, without a hash. */
  appUrl: string;
  fetch?: typeof fetch;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now?: () => number;
}

/** What went wrong, as a key the screens turn into words. */
export type AuthError =
  | 'network'
  | 'tooMany'
  | 'badEmail'
  | 'emailClosed'
  | 'linkOld'
  | 'otherBrowser'
  | 'captcha'
  | 'failed';

/** Supabase's place for a CAPTCHA token in an Auth request; nothing when there is none. */
const captcha = (token?: string) =>
  token ? { gotrue_meta_security: { captcha_token: token } } : {};

export class AuthFailure extends Error {
  constructor(readonly reason: AuthError) {
    super(reason);
  }
}

const SESSION = 'lw-session';
const VERIFIER = 'lw-pkce';
const RETURN = 'lw-return';

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(hash)) };
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at?: number;
  user?: {
    id: string;
    email?: string;
    user_metadata?: { full_name?: string; name?: string; user_name?: string };
  };
}

export function createAuth(c: AuthConfig) {
  const f = c.fetch ?? fetch.bind(globalThis);
  const now = c.now ?? (() => Date.now());
  const listeners = new Set<() => void>();
  let current: Session | null = read();
  let refreshing: Promise<Session | null> | null = null;

  function read(): Session | null {
    try {
      const raw = c.storage.getItem(SESSION);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }

  function save(s: Session | null) {
    current = s;
    if (s) c.storage.setItem(SESSION, JSON.stringify(s));
    else c.storage.removeItem(SESSION);
    for (const l of listeners) l();
  }

  function fromToken(t: TokenResponse, previous?: Account): Session {
    const m = t.user?.user_metadata ?? {};
    return {
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: t.expires_at ?? Math.floor(now() / 1000) + (t.expires_in ?? 3600),
      account: t.user
        ? {
            id: t.user.id,
            email: t.user.email ?? null,
            name: m.full_name ?? m.name ?? m.user_name ?? null,
          }
        : (previous ?? { id: '', email: null, name: null }),
    };
  }

  async function call(
    path: string,
    init: RequestInit & { token?: string } = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('apikey', c.key);
    if (init.body) headers.set('Content-Type', 'application/json');
    if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
    try {
      return await f(`${c.url}/auth/v1${path}`, { ...init, headers });
    } catch {
      throw new AuthFailure('network');
    }
  }

  async function remember(returnTo: string): Promise<string> {
    const { verifier, challenge } = await pkcePair();
    c.storage.setItem(VERIFIER, verifier);
    c.storage.setItem(RETURN, returnTo);
    return challenge;
  }

  return {
    current: () => current,
    /** Reads the session again: another tab signed in or out (the email link opens a new tab). */
    reload() {
      const next = read();
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      current = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },

    /** The address to send the browser to; it comes back to appUrl with `?code=`. */
    async providerUrl(provider: Provider, returnTo: string): Promise<string> {
      const challenge = await remember(returnTo);
      const q = new URLSearchParams({
        provider,
        redirect_to: c.appUrl,
        code_challenge: challenge,
        code_challenge_method: 's256',
      });
      return `${c.url}/auth/v1/authorize?${q}`;
    },

    /**
     * Sends the sign-in link. A new email gets an account on its first click. `captchaToken`
     * is Turnstile's, when the project asks for one (captcha.ts).
     */
    async emailLink(email: string, returnTo: string, captchaToken?: string): Promise<void> {
      const challenge = await remember(returnTo);
      const r = await call(`/otp?redirect_to=${encodeURIComponent(c.appUrl)}`, {
        method: 'POST',
        body: JSON.stringify({
          email,
          create_user: true,
          code_challenge: challenge,
          code_challenge_method: 's256',
          ...captcha(captchaToken),
        }),
      });
      if (r.ok) return;
      if (r.status === 429) throw new AuthFailure('tooMany');
      // Supabase's built-in mail only reaches the project's own team; anyone else gets this.
      const body = (await r.json().catch(() => ({}))) as { error_code?: string };
      if (body.error_code === 'email_address_not_authorized') throw new AuthFailure('emailClosed');
      if (body.error_code === 'captcha_failed') throw new AuthFailure('captcha');
      if (r.status === 400 || r.status === 422) throw new AuthFailure('badEmail');
      throw new AuthFailure('failed');
    },

    /**
     * Finishes a sign-in when the address carries `?code=` (or an error from the provider).
     * Returns where to go next, or null when the address is not a sign-in coming back.
     */
    async finish(search: string): Promise<string | null> {
      const q = new URLSearchParams(search);
      const code = q.get('code');
      const failed = q.get('error') ?? q.get('error_code');
      if (!code && !failed) return null;
      const returnTo = c.storage.getItem(RETURN) ?? '';
      if (failed) {
        throw new AuthFailure(
          /expired|otp/i.test(q.get('error_code') ?? '') ? 'linkOld' : 'failed',
        );
      }
      const verifier = c.storage.getItem(VERIFIER);
      if (!verifier) throw new AuthFailure('otherBrowser');
      const r = await call('/token?grant_type=pkce', {
        method: 'POST',
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      if (!r.ok) throw new AuthFailure(r.status === 429 ? 'tooMany' : 'linkOld');
      c.storage.removeItem(VERIFIER);
      c.storage.removeItem(RETURN);
      save(fromToken((await r.json()) as TokenResponse));
      return returnTo;
    },

    /** A session that is good for at least another minute, refreshed if needed. */
    async session(): Promise<Session | null> {
      const s = current;
      if (!s) return null;
      if (s.expiresAt - 60 > now() / 1000) return s;
      refreshing ??= (async () => {
        try {
          const r = await call('/token?grant_type=refresh_token', {
            method: 'POST',
            body: JSON.stringify({ refresh_token: s.refreshToken }),
          });
          if (r.status >= 400 && r.status < 500) {
            save(null); // revoked or used: sign in again
            return null;
          }
          if (!r.ok) return null;
          const next = fromToken((await r.json()) as TokenResponse, s.account);
          save(next);
          return next;
        } catch {
          return null; // offline: keep the session, try again later
        } finally {
          refreshing = null;
        }
      })();
      return refreshing;
    },

    async signOut(): Promise<void> {
      const s = current;
      save(null);
      if (s)
        await call('/logout?scope=local', { method: 'POST', token: s.accessToken }).catch(() => {});
    },

    /**
     * An anonymous session (a shop's client, docs/phase7-plan.md): no email and no form. Only
     * when the client sends a job, so opening a shop's link creates no user.
     */
    async anonymous(captchaToken?: string): Promise<Session> {
      const r = await call('/signup', {
        method: 'POST',
        body: JSON.stringify(captcha(captchaToken)),
      });
      if (r.status === 429) throw new AuthFailure('tooMany');
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { error_code?: string };
        throw new AuthFailure(body.error_code === 'captcha_failed' ? 'captcha' : 'failed');
      }
      const s = fromToken((await r.json()) as TokenResponse);
      save(s);
      return s;
    },

    /** Calls the Auth API as the signed-in person (the connector's consent step). */
    async asUser(path: string, init: RequestInit = {}): Promise<Response> {
      const s = await this.session();
      if (!s) throw new AuthFailure('failed');
      return call(path, { ...init, token: s.accessToken });
    },
  };
}

export type Auth = ReturnType<typeof createAuth>;
