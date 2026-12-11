import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { panel } from '../components/ui';
import { AuthFailure, type AuthError } from './auth';
import { answerAuthorization, readAuthorization, type Authorization } from './connect';
import { auth, useSession } from './index';
import { AccountShell, SignInPanel } from './SignIn';
import { button } from '../components/button';
import { Skeleton } from '../components/Progress';

/**
 * The connector's consent step. Supabase's OAuth server sends the person here with
 * `?authorization_id=…` when Claude asks to use their Layerwise account; they sign in if they
 * haven't, see who is asking and what it can do, and their answer takes them back to the chat.
 */
export function ConsentPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = new URLSearchParams(window.location.search).get('authorization_id');
  const [ask, setAsk] = useState<Extract<Authorization, { kind: 'ask' }> | null>(null);
  const [error, setError] = useState<AuthError | null>(id ? null : 'linkOld');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session || !id) return;
    let live = true;
    readAuthorization(auth, id)
      .then((a) => {
        if (!live) return;
        if (a.kind === 'done') window.location.replace(a.redirect);
        else setAsk(a);
      })
      .catch(
        (err: unknown) => live && setError(err instanceof AuthFailure ? err.reason : 'failed'),
      );
    return () => {
      live = false;
    };
  }, [session, id]);

  const answer = async (action: 'approve' | 'deny') => {
    if (!id) return;
    setBusy(true);
    try {
      window.location.assign(await answerAuthorization(auth, id, action));
    } catch (err) {
      setError(err instanceof AuthFailure ? err.reason : 'failed');
      setBusy(false);
    }
  };

  return (
    <AccountShell>
      <div className="max-w-lg">
        {error ? (
          <>
            <h1 className="text-2xl font-medium text-balance">{t('consent.failedTitle')}</h1>
            <p role="alert" className="mt-3 text-fg-muted text-pretty">
              {t(`account.error.${error}`)} {t('consent.tryAgain')}
            </p>
          </>
        ) : !session ? (
          <>
            <h1 className="text-2xl font-medium text-balance">{t('consent.signInTitle')}</h1>
            <p className="mt-3 mb-8 text-fg-muted text-pretty">{t('consent.signInIntro')}</p>
            <SignInPanel returnTo={window.location.pathname + window.location.search} />
          </>
        ) : !ask ? (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">{t('consent.loading')}</span>
            <Skeleton className="h-7 w-72 max-w-full" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="mt-6 h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <div className="mt-6 flex gap-2">
              <Skeleton className="h-11 w-32 rounded-md" />
              <Skeleton className="h-11 w-24 rounded-md" />
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-medium text-balance">
              {t('consent.title', { client: ask.client })}
            </h1>
            <p className="mt-3 text-fg-muted text-pretty">
              {t('consent.as', { who: session.account.email ?? session.account.name ?? '' })}{' '}
              <button
                type="button"
                className="underline underline-offset-4 hover:text-fg"
                onClick={() => void auth.signOut()}
              >
                {t('consent.notYou')}
              </button>
            </p>

            <section className={`${panel} mt-8 p-6`} aria-labelledby="can-title">
              <h2 id="can-title" className="text-sm font-medium text-fg-muted">
                {t('consent.canTitle', { client: ask.client })}
              </h2>
              <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm text-pretty">
                <li>{t('consent.canMake')}</li>
                <li>{t('consent.canRead')}</li>
              </ul>
              <h2 className="mt-6 text-sm font-medium text-fg-muted">{t('consent.cannotTitle')}</h2>
              <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm text-pretty">
                <li>{t('consent.cannotFiles')}</li>
                <li>{t('consent.cannotOther')}</li>
              </ul>
            </section>

            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                className={button.primary}
                disabled={busy}
                onClick={() => answer('approve')}
              >
                {t('consent.allow')}
              </button>
              <button
                type="button"
                className={button.secondary}
                disabled={busy}
                onClick={() => answer('deny')}
              >
                {t('consent.deny')}
              </button>
            </div>
            <p className="mt-4 text-xs text-fg-subtle text-pretty">{t('consent.undo')}</p>
            {ask.returnsTo && (
              <p className="mt-2 text-xs text-fg-subtle text-pretty">
                {t('consent.returnsTo')} <span className="font-mono text-fg">{ask.returnsTo}</span>
              </p>
            )}
          </>
        )}
      </div>
    </AccountShell>
  );
}
