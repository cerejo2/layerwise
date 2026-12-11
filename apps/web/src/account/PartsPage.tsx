import { encodeRecipe } from '@layerwise/cut/recipe';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { panel } from '../components/ui';
import { AuthFailure, type AuthError } from './auth';
import { deletePart, listParts, type SavedPart } from './connect';
import { auth, project } from './index';
import { AccountShell } from './SignIn';
import { button } from '../components/button';
import { Skeleton } from '../components/Progress';

/** "My parts": what Claude made through the connector, newest first. Each opens in the tool. */
export function PartsPage() {
  const { t, i18n } = useTranslation();
  const [parts, setParts] = useState<SavedPart[] | null>(null);
  const [error, setError] = useState<AuthError | null>(null);

  useEffect(() => {
    let live = true;
    listParts(project, auth)
      .then((p) => live && setParts(p))
      .catch(
        (err: unknown) => live && setError(err instanceof AuthFailure ? err.reason : 'failed'),
      );
    return () => {
      live = false;
    };
  }, []);

  const remove = async (p: SavedPart) => {
    if (!window.confirm(t('parts.confirmDelete', { name: p.name }))) return;
    try {
      await deletePart(project, auth, p.id);
      setParts((all) => all?.filter((x) => x.id !== p.id) ?? null);
    } catch (err) {
      setError(err instanceof AuthFailure ? err.reason : 'failed');
    }
  };

  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <AccountShell>
      <h1 className="text-3xl font-medium tracking-[-0.02em] text-balance">{t('parts.title')}</h1>
      <p className="mt-3 max-w-2xl text-fg-muted text-pretty">{t('parts.intro')}</p>

      {error && (
        <p role="alert" className="mt-6 text-sm text-danger text-pretty">
          {t(`account.error.${error}`)}
        </p>
      )}

      {!parts && !error && (
        <div role="status" className="mt-8">
          <span className="sr-only">{t('parts.loading')}</span>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-9 w-24 rounded-md" />
              </li>
            ))}
          </ul>
        </div>
      )}

      {parts?.length === 0 && (
        <div className={`${panel} mt-8 max-w-2xl p-6`}>
          <p className="font-medium">{t('parts.emptyTitle')}</p>
          <p className="mt-2 text-sm text-fg-muted text-pretty">{t('parts.emptyBody')}</p>
        </div>
      )}

      {parts && parts.length > 0 && (
        <ul className="mt-8 flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
          {parts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.name}</p>
                <p className="tabular font-mono text-xs text-fg-subtle">
                  {date.format(new Date(p.createdAt))}
                </p>
              </div>
              <div className="flex gap-2">
                <a href={`#make=${encodeRecipe(p.recipe)}`} className={button.secondary}>
                  {t('parts.open')}
                </a>
                <button type="button" className={button.secondary} onClick={() => remove(p)}>
                  {t('parts.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
