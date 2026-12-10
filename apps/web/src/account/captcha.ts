/**
 * Cloudflare Turnstile, for Supabase's CAPTCHA protection (docs/phase7-plan.md: before a shop's
 * link is shared in public). Off unless VITE_TURNSTILE_SITE_KEY is set at build time; then
 * Supabase asks for a token on the email link and on a shop client's anonymous session, and
 * Cloudflare's script loads only at that moment, never on opening the app.
 */

interface Turnstile {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'error-callback': () => void;
      'expired-callback': () => void;
      'timeout-callback': () => void;
      appearance: 'interaction-only';
      theme: 'light' | 'dark';
      language: string;
    },
  ): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const key = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
export const captchaSiteKey: string | null = key ? key : null;

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<Turnstile> | null = null;

function load(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const tag = document.createElement('script');
    tag.src = SCRIPT;
    tag.async = true;
    tag.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile'));
    tag.onerror = () => reject(new Error('turnstile'));
    document.head.appendChild(tag);
  }).catch((err: unknown) => {
    loading = null; // A later try loads it again.
    throw err;
  });
  return loading;
}

/**
 * A token from Turnstile, drawn in `container`. Most people see nothing: the check runs on its
 * own, and the box appears only when Cloudflare wants a click.
 */
export async function captchaToken(container: HTMLElement, language: string): Promise<string> {
  if (!captchaSiteKey) throw new Error('No CAPTCHA site key');
  const turnstile = await load();
  return new Promise<string>((resolve, reject) => {
    let id = '';
    const done = (fn: () => void) => {
      fn();
      // Removed after this tick: Turnstile is still inside its own callback.
      setTimeout(() => turnstile.remove(id), 0);
    };
    const fail = () => done(() => reject(new Error('captcha')));
    id = turnstile.render(container, {
      sitekey: captchaSiteKey,
      callback: (token) => done(() => resolve(token)),
      'error-callback': fail,
      'expired-callback': fail,
      'timeout-callback': fail,
      appearance: 'interaction-only',
      theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      language,
    });
  });
}
