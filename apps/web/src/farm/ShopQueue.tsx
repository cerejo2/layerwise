/**
 * The shop's queue on #shop (docs/phase7-plan.md, issue 6): the jobs its clients sent, newest
 * first. The owner moves each through new → accepted (at a price) → printing → done →
 * collected, or declines it with a note; opens one in the tool to export it; deletes it.
 */
import { isClosed, nextMoves, readNumber, type JobStatus } from '@layerwise/farm';
import { isMaterialId } from '@layerwise/materials';
import { useCallback, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { auth, project } from '../account/index';
import { primaryButton, secondaryButton } from '../account/SignIn';
import { Skeleton } from '../components/Progress';
import { chip, chipOff, chipOn, panel } from '../components/ui';
import { useMaterialText } from '../tool/materialText';
import {
  FarmFailure,
  deleteJob,
  downloadJobFile,
  listJobs,
  moveJob,
  pictureLinks,
  type FarmError,
  type Job,
  type Shop,
} from './api';
import { farmErrorKey } from './errors';
import { handOverJob } from './handover';
import { usePolling } from './polling';

type Filter = 'active' | 'closed' | 'all';

/** The free plan's Storage (docs/phase7-plan.md, Risks). */
const STORAGE_BYTES = 1024 ** 3;

export function ShopQueue({ shop, onLoaded }: { shop: Shop; onLoaded?: () => void }) {
  const { t, i18n } = useTranslation();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [error, setError] = useState<FarmError | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  // The picture links already fetched: they last an hour, longer than a visit to the queue.
  const known = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const list = await listJobs(project, auth, shop.id);
      setJobs(list);
      setError(null);
      // One request for the jobs that have no picture link yet.
      const missing = list.filter((j) => j.status !== 'withdrawn' && !known.current[j.id]);
      if (missing.length) {
        known.current = { ...known.current, ...(await pictureLinks(project, auth, missing)) };
        setPictures(known.current);
      }
    } catch (err) {
      setError(err instanceof FarmFailure ? err.reason : 'failed');
    }
    onLoaded?.();
  }, [shop.id, onLoaded]);

  usePolling(load);

  const shown = (jobs ?? []).filter((j) =>
    filter === 'all' ? true : filter === 'closed' ? isClosed(j.status) : !isClosed(j.status),
  );
  const count = (f: Filter) =>
    (jobs ?? []).filter((j) =>
      f === 'all' ? true : f === 'closed' ? isClosed(j.status) : !isClosed(j.status),
    ).length;
  const used = (jobs ?? []).reduce((s, j) => s + (j.status === 'withdrawn' ? 0 : j.fileBytes), 0);
  const mb = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 });

  return (
    <section aria-labelledby="queue-title" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="queue-title" className="text-xl font-medium">
          {t('queue.title')}
        </h2>
        {jobs && (
          <p className="tabular text-xs text-fg-muted">
            {t('queue.storage', {
              used: mb.format(used / 1024 ** 2),
              total: mb.format(STORAGE_BYTES / 1024 ** 2),
            })}
          </p>
        )}
      </div>

      <div role="group" aria-label={t('queue.filter')} className="mt-4 flex flex-wrap gap-2">
        {(['active', 'closed', 'all'] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`${chip} ${filter === f ? chipOn : chipOff}`}
          >
            {t(`queue.filter_${f}`, { count: count(f) })}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {t(farmErrorKey(error))}
        </p>
      )}

      {!jobs && !error && (
        <div role="status" className="mt-4">
          <span className="sr-only">{t('queue.loading')}</span>
          <Skeleton className="h-28 w-full rounded-lg" />
        </div>
      )}

      {jobs && shown.length === 0 && (
        <div className={`${panel} mt-4 p-6`}>
          <p className="font-medium">
            {filter === 'closed' ? t('queue.noneClosed') : t('queue.empty')}
          </p>
          {filter !== 'closed' && (
            <p className="mt-2 text-sm text-fg-muted text-pretty">{t('queue.emptyBody')}</p>
          )}
        </div>
      )}

      {shown.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3">
          {shown.map((j) => (
            <JobRow
              key={j.id}
              job={j}
              shop={shop}
              picture={pictures[j.id]}
              onChange={load}
              onGone={() => setJobs((all) => all?.filter((x) => x.id !== j.id) ?? null)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function JobRow({
  job,
  shop,
  picture,
  onChange,
  onGone,
}: {
  job: Job;
  shop: Shop;
  picture?: string;
  onChange: () => Promise<void>;
  onGone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const text = useMaterialText();
  const id = useId();
  const [asking, setAsking] = useState<'accepted' | 'declined' | null>(null);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FarmError | null>(null);

  const money = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'currency',
    currency: shop.currency,
  });
  const total = job.quote.total;
  const quoted = !total
    ? ''
    : total[0] === total[1]
      ? money.format(total[0])
      : `${money.format(total[0])} – ${money.format(total[1])}`;
  const material = isMaterialId(job.material) ? text.name(job.material) : job.material;

  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await what();
    } catch (err) {
      setFailure(err instanceof FarmFailure ? err.reason : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const move = (to: JobStatus, p: number | null = null, n: string | null = null) =>
    run(async () => {
      await moveJob(project, auth, job.id, to, p, n);
      setAsking(null);
      await onChange();
    });

  const open = () =>
    run(async () => {
      const file = await downloadJobFile(project, auth, job);
      handOverJob({
        file,
        answers: job.answers,
        pose: job.pose,
        material: job.material,
        printer: shop.printer,
      });
    });

  const remove = () => {
    if (!window.confirm(t('queue.confirmDelete', { name: job.partName }))) return;
    void run(async () => {
      await deleteJob(project, auth, job);
      onGone();
    });
  };

  const priceValue = readNumber(price);
  const priceOk = Number.isFinite(priceValue) && priceValue >= 0 && priceValue < 1e8;

  return (
    <li className={`${panel} flex flex-col gap-4 p-4 sm:flex-row`}>
      <div className="size-24 shrink-0 overflow-hidden rounded-md border border-border bg-surface-2">
        {picture && (
          <img
            src={picture}
            alt={t('queue.picture', { name: job.partName })}
            width={96}
            height={96}
            className="size-full object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="truncate font-medium">{job.partName}</p>
          <span className="rounded-md border border-border-strong px-2 py-0.5 text-xs text-fg-muted">
            {t(`queue.status.${job.status}`)}
          </span>
        </div>
        <p className="tabular mt-1 text-sm text-fg-muted">
          {t('queue.line', { count: job.quantity, material, quote: quoted })}
          {job.finalPrice !== null &&
            ` · ${t('queue.price', { price: money.format(job.finalPrice) })}`}
          {' · '}
          <Age at={job.createdAt} />
        </p>
        {job.note && (
          <p className="mt-2 text-sm whitespace-pre-line text-fg text-pretty">{job.note}</p>
        )}
        {job.contact && (
          <p className="mt-1 text-sm text-fg-muted break-all">
            {t('queue.contact', { contact: job.contact })}
          </p>
        )}
        {job.shopNote && (
          <p className="mt-1 text-xs text-fg-subtle text-pretty">
            {t('queue.yourNote', { note: job.shopNote })}
          </p>
        )}

        {asking ? (
          <form
            className="mt-3 flex flex-col gap-3 rounded-md border border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (asking === 'accepted' && !priceOk) return;
              void move(asking, asking === 'accepted' ? priceValue : null, note.trim() || null);
            }}
          >
            {asking === 'accepted' && (
              <label className="flex flex-col gap-1 text-sm">
                {t('queue.finalPrice', { currency: shop.currency })}
                <input
                  inputMode="decimal"
                  value={price}
                  autoFocus
                  aria-invalid={price !== '' && !priceOk}
                  onChange={(e) => setPrice(e.target.value)}
                  className="tabular h-11 w-32 rounded-md border border-border-strong bg-surface px-3 text-sm"
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-sm">
              {asking === 'declined' ? t('queue.declineNote') : t('queue.acceptNote')}
              <textarea
                rows={2}
                maxLength={500}
                value={note}
                autoFocus={asking === 'declined'}
                onChange={(e) => setNote(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-3 py-2 text-sm"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className={primaryButton}
                disabled={busy || (asking === 'accepted' && !priceOk)}
              >
                {asking === 'accepted' ? t('queue.confirmAccept') : t('queue.confirmDecline')}
              </button>
              <button type="button" className={secondaryButton} onClick={() => setAsking(null)}>
                {t('client.cancel')}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {nextMoves(job.status, 'shop').map((to, i) => (
              <button
                key={to}
                type="button"
                disabled={busy}
                className={i === 0 ? primaryButton : secondaryButton}
                onClick={() => {
                  if (to === 'accepted' && job.status === 'new') {
                    setPrice(total ? String(total[1]) : '');
                    setNote('');
                    setAsking('accepted');
                  } else if (to === 'declined') {
                    setNote('');
                    setAsking('declined');
                  } else void move(to);
                }}
              >
                {t(`queue.move.${job.status}_${to}`)}
              </button>
            ))}
            {job.status !== 'withdrawn' && (
              <button
                type="button"
                disabled={busy}
                className={secondaryButton}
                onClick={() => void open()}
              >
                {t('queue.open')}
              </button>
            )}
            {/* Deleting is apart from the job's moves, and quieter. */}
            <button
              type="button"
              disabled={busy}
              className="ml-auto inline-flex min-h-11 items-center rounded-md px-3 text-sm text-fg-muted transition-colors duration-150 ease-out hover:bg-surface-2 hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
              onClick={remove}
            >
              {t('queue.delete')}
            </button>
          </div>
        )}
        <p id={`${id}-err`} role="status" className="mt-2 text-sm text-danger">
          {failure ? t(farmErrorKey(failure)) : ''}
        </p>
      </div>
    </li>
  );
}

/** "3 h ago", in the reader's language. */
function Age({ at }: { at: string }) {
  const { i18n } = useTranslation();
  const [now] = useState(() => Date.now());
  const minutes = Math.round((new Date(at).getTime() - now) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(i18n.resolvedLanguage, { numeric: 'auto' });
  const text =
    Math.abs(minutes) < 60
      ? rtf.format(minutes, 'minute')
      : Math.abs(minutes) < 60 * 48
        ? rtf.format(Math.round(minutes / 60), 'hour')
        : rtf.format(Math.round(minutes / 1440), 'day');
  return <time dateTime={at}>{text}</time>;
}
