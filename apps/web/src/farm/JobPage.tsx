/**
 * #job=<id> (docs/phase7-plan.md, issue 5): where a client's job is. Sent, accepted at a price,
 * printing, done, collected, or declined with the shop's note. Until the shop accepts it, the
 * client can withdraw it, and that deletes the file. It works in the browser that sent the job.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { project } from '../account/index';
import { AccountShell } from '../account/SignIn';
import { button } from '../components/button';
import { Skeleton } from '../components/Progress';
import { panel } from '../components/ui';
import { FarmFailure, readJob, withdrawJob, type FarmError, type Job } from './api';
import { clientAuth } from './client';
import { farmErrorKey } from './errors';
import { isMaterialId } from '@layerwise/materials';
import { useMaterialText } from '../tool/materialText';
import { usePolling } from './polling';

const STEPS = ['new', 'accepted', 'printing', 'done', 'collected'] as const;

type Found =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; reason: FarmError }
  | { kind: 'job'; job: Job };

export function JobPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const text = useMaterialText();
  const [found, setFound] = useState<Found>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FarmError | null>(null);

  const load = useCallback(async () => {
    try {
      // No session here: the job was sent from another browser (or its session ended).
      if (!(await clientAuth.session())) return setFound({ kind: 'missing' });
      const job = await readJob(project, clientAuth, id);
      setFound(job ? { kind: 'job', job } : { kind: 'missing' });
    } catch (err) {
      setFound((f) =>
        // A refresh that fails keeps what is on screen.
        f.kind === 'job'
          ? f
          : { kind: 'error', reason: err instanceof FarmFailure ? err.reason : 'failed' },
      );
    }
  }, [id]);

  usePolling(load);

  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  if (found.kind === 'loading') {
    return (
      <AccountShell>
        <div role="status" className="max-w-2xl">
          <span className="sr-only">{t('job.loading')}</span>
          <Skeleton className="h-9 w-72" />
          <Skeleton className="mt-6 h-64 w-full rounded-lg" />
        </div>
      </AccountShell>
    );
  }

  if (found.kind !== 'job') {
    return (
      <AccountShell>
        <div className={`${panel} max-w-xl p-6`}>
          <h1 className="text-2xl font-medium text-balance">{t('job.missingTitle')}</h1>
          <p
            role={found.kind === 'error' ? 'alert' : undefined}
            className="mt-3 text-fg-muted text-pretty"
          >
            {found.kind === 'error' ? t(farmErrorKey(found.reason)) : t('job.missing')}
          </p>
        </div>
      </AccountShell>
    );
  }

  const { job } = found;
  const currency = job.shop?.currency ?? job.quote.currency ?? 'EUR';
  const money = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'currency', currency });
  const total = job.quote.total;
  const reached = STEPS.indexOf(job.status as (typeof STEPS)[number]);
  const ended = job.status === 'declined' || job.status === 'withdrawn';

  const withdraw = async () => {
    if (!window.confirm(t('job.confirmWithdraw'))) return;
    setBusy(true);
    setFailure(null);
    try {
      await withdrawJob(project, clientAuth, job);
      await load();
    } catch (err) {
      setFailure(err instanceof FarmFailure ? err.reason : 'failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccountShell>
      {job.shop && <p className="text-sm text-fg-subtle">{job.shop.name}</p>}
      <h1 className="mt-1 text-3xl font-medium tracking-[-0.02em] break-words text-balance">
        {job.partName}
      </h1>
      <p className="mt-3 max-w-2xl text-fg-muted text-pretty">
        {t('job.summary', {
          count: job.quantity,
          material: isMaterialId(job.material) ? text.name(job.material) : job.material,
          quote: !total
            ? ''
            : total[0] === total[1]
              ? money.format(total[0])
              : `${money.format(total[0])} – ${money.format(total[1])}`,
        })}
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <section aria-labelledby="job-status" className={`${panel} p-5`}>
          <h2 id="job-status" className="font-medium">
            {t('job.where')}
          </h2>
          <ol className="mt-4 flex flex-col">
            {STEPS.map((st, i) => {
              const done = !ended && i <= reached;
              const now = !ended && i === reached;
              return (
                <li
                  key={st}
                  aria-current={now ? 'step' : undefined}
                  className="relative flex gap-3 pb-5 last:pb-0"
                >
                  {i < STEPS.length - 1 && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-4 left-[5px] h-full w-px ${done && i < reached ? 'bg-accent' : 'bg-border'}`}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={`relative mt-1 size-[11px] shrink-0 rounded-full border ${
                      now
                        ? 'border-accent bg-accent'
                        : done
                          ? 'border-accent-ink bg-surface'
                          : 'border-border-strong bg-surface'
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-sm ${done ? 'text-fg' : 'text-fg-muted'} ${now ? 'font-medium' : ''}`}
                    >
                      {st === 'accepted' && job.finalPrice !== null && done
                        ? t('job.status.acceptedAt', { price: money.format(job.finalPrice) })
                        : t(`job.status.${st}`)}
                      {!done && <span className="sr-only">{` · ${t('job.notYet')}`}</span>}
                    </p>
                    {st === 'new' && (
                      <p className="tabular text-xs text-fg-subtle">
                        {date.format(new Date(job.createdAt))}
                      </p>
                    )}
                    {now && st !== 'new' && (
                      <p className="tabular text-xs text-fg-subtle">
                        {date.format(new Date(job.statusAt))}
                      </p>
                    )}
                    {now && st === 'done' && job.shop?.note && (
                      <p className="mt-1 text-xs whitespace-pre-line text-fg-muted text-pretty">
                        {job.shop.note}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {ended && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-sm font-medium">{t(`job.status.${job.status}`)}</p>
              <p className="tabular text-xs text-fg-subtle">
                {date.format(new Date(job.statusAt))}
              </p>
              {job.shopNote && (
                <p className="mt-2 text-sm whitespace-pre-line text-fg-muted text-pretty">
                  {t('job.shopSays', { note: job.shopNote })}
                </p>
              )}
            </div>
          )}
          {!ended && job.shopNote && (
            <p className="mt-5 border-t border-border pt-4 text-sm whitespace-pre-line text-fg-muted text-pretty">
              {t('job.shopSays', { note: job.shopNote })}
            </p>
          )}
        </section>

        <aside className={`${panel} flex flex-col gap-3 p-5 text-sm`}>
          <p className="text-fg-muted text-pretty">{t('job.thisBrowser')}</p>
          {job.status === 'new' && (
            <>
              <p className="text-fg-muted text-pretty">{t('job.canWithdraw')}</p>
              <button type="button" className={button.secondary} disabled={busy} onClick={withdraw}>
                {busy ? t('job.withdrawing') : t('job.withdraw')}
              </button>
            </>
          )}
          <p role="status" className="text-danger">
            {failure ? t(farmErrorKey(failure)) : ''}
          </p>
          {job.shop && (
            <a href={`#s=${job.shop.slug}`} className={button.secondary}>
              {t('job.another', { shop: job.shop.name })}
            </a>
          )}
        </aside>
      </div>
    </AccountShell>
  );
}
