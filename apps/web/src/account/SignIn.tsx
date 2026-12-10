import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, SkipLink } from '../components/AppHeader';
import { Step, Steps } from '../components/Progress';
import { useSeconds } from '../lib/useSeconds';
import { Showcase } from '../showroom/Showcase';
import { AuthFailure, type AuthError, type Provider } from './auth';
import { captchaSiteKey, captchaToken } from './captcha';
import { appHref, auth } from './index';

export const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-on-accent transition-colors duration-150 ease-out hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50';
export const secondaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-strong px-4 text-sm font-medium text-fg transition-colors duration-150 ease-out hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50';
const textInput =
  'h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2';

/** A page of its own around the account screens: header, one column, the privacy link. */
export function AccountShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <AppHeader />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 sm:px-6 lg:py-16"
      >
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-5 text-xs text-fg-muted sm:px-6">
        <a href={appHref('#privacy')} className="underline-offset-4 hover:text-fg hover:underline">
          {t('account.privacyLink')}
        </a>
        <p className="font-mono">{t('footer.license')}</p>
      </footer>
    </div>
  );
}

/**
 * Google, GitHub or a link by email: one click, no password (D11). `returnTo` is where the
 * person goes once signed in: a hash of the app, or the consent page's address.
 */
export function SignInPanel({ returnTo, failure }: { returnTo: string; failure?: AuthError }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<Provider | 'email' | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const waited = useSeconds(sentTo ? sentAt : null);
  const [error, setError] = useState<AuthError | null>(failure ?? null);
  const captchaBox = useRef<HTMLDivElement>(null);

  const go = async (provider: Provider) => {
    setBusy(provider);
    setError(null);
    window.location.assign(await auth.providerUrl(provider, returnTo));
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('email');
    setError(null);
    try {
      let token: string | undefined;
      const box = captchaBox.current;
      if (captchaSiteKey && box) {
        token = await captchaToken(box, i18n.resolvedLanguage ?? 'en').catch(() => {
          throw new AuthFailure('captcha');
        });
      }
      await auth.emailLink(email.trim(), returnTo, token);
      setSentTo(email.trim());
      setSentAt(Date.now());
    } catch (err) {
      setError(err instanceof AuthFailure ? err.reason : 'failed');
    } finally {
      setBusy(null);
    }
  };

  if (sentTo) {
    return (
      <div role="status" className="max-w-sm">
        <h2 className="text-xl font-medium text-balance">{t('account.sentTitle')}</h2>
        <p className="mt-2 text-sm text-fg-muted text-pretty">
          {t('account.sentBody', { email: sentTo })}
        </p>
        <div className="mt-5">
          <Steps>
            <Step state="now">
              {t('account.wait.open')}
              <span aria-hidden="true" className="tabular text-fg-subtle">
                {' '}
                · {waited} s
              </span>
            </Step>
            <Step state="next">{t('account.wait.next')}</Step>
          </Steps>
        </div>
        <button type="button" className={`${secondaryButton} mt-6`} onClick={() => setSentTo(null)}>
          {t('account.sentAgain')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex max-w-sm flex-col gap-3">
      <button
        type="button"
        className={secondaryButton}
        disabled={busy !== null}
        onClick={() => go('google')}
      >
        <GoogleMark />
        {t('account.google')}
      </button>
      <button
        type="button"
        className={secondaryButton}
        disabled={busy !== null}
        onClick={() => go('github')}
      >
        <GitHubMark />
        {t('account.github')}
      </button>

      <p className="my-2 flex items-center gap-3 text-xs text-fg-subtle">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        {t('account.or')}
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </p>

      <form onSubmit={send} className="flex flex-col gap-3">
        <label htmlFor={`${id}-email`} className="text-sm font-medium">
          {t('account.email')}
        </label>
        <input
          id={`${id}-email`}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={textInput}
        />
        {/* Turnstile draws here only when Cloudflare wants a click (captcha.ts). */}
        {captchaSiteKey && <div ref={captchaBox} className="empty:hidden" />}
        <button type="submit" className={primaryButton} disabled={busy !== null}>
          {busy === 'email' ? t('account.sending') : t('account.sendLink')}
        </button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-danger text-pretty">
          {t(`account.error.${error}`)}
        </p>
      )}
    </div>
  );
}

/** The sign-in page. The 3D scene of §5.4 comes in Phase 6; for now, what the account keeps. */
export function SignInPage({ returnTo, failure }: { returnTo: string; failure?: AuthError }) {
  const { t } = useTranslation();
  return (
    <AccountShell>
      <div className="grid gap-8 lg:grid-cols-2 lg:items-start lg:gap-12">
        {/* On a phone the scene is a short banner above the form; on a wide screen, beside it. */}
        <div className="lg:order-2">
          <Showcase />
        </div>
        <div className="lg:order-1">
          <h1 className="text-3xl font-medium tracking-[-0.02em] text-balance sm:text-4xl">
            {t('account.title')}
          </h1>
          <p className="mt-3 mb-8 max-w-md text-fg-muted text-pretty">{t('account.intro')}</p>
          <SignInPanel returnTo={returnTo} failure={failure} />
          <section
            aria-labelledby="keeps-title"
            className="mt-10 max-w-md border-t border-border pt-6"
          >
            <h2 id="keeps-title" className="text-sm font-medium text-fg-muted">
              {t('account.keepsTitle')}
            </h2>
            <ul className="mt-4 flex flex-col gap-4 text-sm">
              <li>
                <p className="font-medium">{t('account.keepsParts')}</p>
                <p className="mt-1 text-fg-muted text-pretty">{t('account.keepsPartsNote')}</p>
              </li>
              <li>
                <p className="font-medium">{t('account.keepsNot')}</p>
                <p className="mt-1 text-fg-muted text-pretty">{t('account.keepsNotNote')}</p>
              </li>
            </ul>
            <a
              href={appHref('#privacy')}
              className="mt-6 inline-block text-sm text-fg-muted underline underline-offset-4 hover:text-fg"
            >
              {t('account.privacyLink')}
            </a>
          </section>
        </div>
      </div>
    </AccountShell>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      <path
        fill="currentColor"
        d="M15.7 8.2c0-.6-.1-1.1-.2-1.6H8v3h4.3a3.7 3.7 0 0 1-1.6 2.4v2h2.6c1.5-1.4 2.4-3.4 2.4-5.8ZM8 16c2.2 0 4-.7 5.3-2l-2.6-2c-.7.5-1.6.8-2.7.8-2.1 0-3.9-1.4-4.5-3.3H.8v2A8 8 0 0 0 8 16Zm-4.5-6.5a4.8 4.8 0 0 1 0-3V4.4H.8a8 8 0 0 0 0 7.2l2.7-2.1ZM8 3.2c1.2 0 2.3.4 3.1 1.2l2.3-2.3A8 8 0 0 0 .8 4.4l2.7 2.1C4.1 4.6 5.9 3.2 8 3.2Z"
      />
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 0a8 8 0 0 0-2.5 15.6c.4 0 .5-.2.5-.4v-1.5c-2.2.5-2.7-1-2.7-1-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.3 1.9.9 2.4.7 0-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.6.8-2.1-.1-.2-.4-1 .1-2.1 0 0 .7-.2 2.2.8a7.5 7.5 0 0 1 4 0c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.1.5.6.8 1.3.8 2.1 0 3.1-1.9 3.8-3.6 4 .3.3.5.8.5 1.5v2.2c0 .2.1.5.6.4A8 8 0 0 0 8 0Z"
      />
    </svg>
  );
}
