/**
 * "Send to <shop>" (docs/phase7-plan.md, D18): the one time a file leaves the browser. The
 * consent step says what goes, to whom, for how long and how to delete it; only on "Send" does
 * the anonymous session start, the job row go in and the gzipped file and a picture go up.
 */
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthFailure } from '../account/auth';
import { captchaSiteKey, captchaToken } from '../account/captcha';
import { primaryButton, secondaryButton } from '../account/SignIn';
import { getEngine } from '../engine/client';
import { renderShot } from '../tool/capture';
import { currentFile, useTool } from '../tool/store';
import { usePrintTargets } from '../tool/targets';
import { project } from '../account/index';
import { FarmFailure, jobFileName, sendJob, type FarmError } from './api';
import { clientAuth, clientSession, gzip, rememberJob, shrinkJpeg } from './client';
import { farmErrorKey } from './errors';
import { setOrder, useOrder } from './order';
import { useShopQuote } from './quoteLines';

type Step = 'idle' | 'session' | 'packing' | 'sending';

const field =
  'w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2';

export function SendJob() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const captchaBox = useRef<HTMLDivElement>(null);
  const s = useTool();
  const order = useOrder();
  const sq = useShopQuote();
  const { targets, pieces } = usePrintTargets();
  const [step, setStep] = useState<Step>('idle');
  const [failure, setFailure] = useState<FarmError | null>(null);
  // Read on every render: the store changes `source` whenever another part opens.
  const file = s.source?.kind === 'file' ? currentFile() : null;
  const shop = s.shop;
  if (!shop || !sq?.quote || !targets) return null;
  const q = sq.quote;

  const fileName = file ? jobFileName(file.name) : null;
  const size = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
  });
  const busy = step !== 'idle';

  const picture = async (): Promise<Blob | null> => {
    try {
      const printed = targets.filter((tg) => !tg.dowel);
      const placed = await getEngine().placed(
        printed.map((tg) => ({ positions: tg.positions, down: tg.down })),
        s.printer.bed,
      );
      return await shrinkJpeg(await renderShot(placed));
    } catch {
      return null; // The job goes without its picture rather than not at all.
    }
  };

  const send = async () => {
    if (!file || !fileName) return;
    setFailure(null);
    try {
      setStep('session');
      const box = captchaBox.current;
      await clientSession(
        captchaSiteKey && box ? () => captchaToken(box, i18n.resolvedLanguage ?? 'en') : undefined,
      );
      setStep('packing');
      const [packed, shot] = await Promise.all([gzip(file), picture()]);
      setStep('sending');
      const current = s.search?.evaluations[s.selected];
      const sum = (key: 'grams' | 'minutes', end: 0 | 1) =>
        sq.lines.reduce((total, l) => total + l[key][end] * l.copies, 0);
      const jobId = await sendJob(
        project,
        clientAuth,
        {
          shopId: shop.id,
          partName: file.name.slice(0, 120),
          fileName,
          quantity: order.quantity,
          material: s.searchMaterial,
          answers: {
            goal: s.goal,
            environment: s.environment,
            material: s.material,
            loads: s.loads.map(({ region, point, direction }) => ({ region, point, direction })),
            cosmetic: s.cosmetic,
          },
          pose: {
            down: current?.down ?? null,
            option: s.selected,
            pieces: pieces ? pieces.pieces.length : 0,
          },
          estimate: {
            grams: [sum('grams', 0), sum('grams', 1)],
            minutes: [sum('minutes', 0), sum('minutes', 1)],
          },
          quote: { ...q, currency: shop.currency, quantity: order.quantity },
          note: order.note.trim(),
          contact: order.contact.trim() || null,
        },
        packed,
        shot,
      );
      rememberJob({ id: jobId, shop: shop.slug, part: file.name, at: new Date().toISOString() });
      dialog.current?.close();
      window.location.assign(`#job=${jobId}`);
    } catch (err) {
      setFailure(err instanceof FarmFailure || err instanceof AuthFailure ? err.reason : 'failed');
    } finally {
      setStep('idle');
    }
  };

  return (
    <div className="mt-4 border-t border-border pt-4">
      <button
        type="button"
        className={`${primaryButton} w-full`}
        disabled={!fileName}
        onClick={() => {
          setFailure(null);
          dialog.current?.showModal();
        }}
      >
        {t('client.send', { shop: shop.name })}
      </button>
      {!fileName && (
        <p className="mt-2 text-xs text-fg-muted text-pretty">{t('client.sendNeedsFile')}</p>
      )}

      <dialog
        ref={dialog}
        aria-labelledby={`${id}title`}
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) e.currentTarget.close();
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-border bg-surface p-0 text-fg backdrop:bg-bg/80"
      >
        <form
          method="dialog"
          className="flex max-h-[85dvh] flex-col gap-5 overflow-y-auto p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <h2 id={`${id}title`} className="text-lg font-medium text-balance">
            {t('client.consentTitle', { shop: shop.name })}
          </h2>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}note`} className="text-sm font-medium">
              {t('client.note')}
            </label>
            <textarea
              id={`${id}note`}
              rows={3}
              maxLength={1000}
              value={order.note}
              onChange={(e) => setOrder({ note: e.target.value })}
              className={`${field} py-2`}
              placeholder={t('client.notePlaceholder')}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}contact`} className="text-sm font-medium">
              {t('client.contact')}
            </label>
            <p id={`${id}contact-h`} className="text-xs text-fg-muted text-pretty">
              {t('client.contactHint')}
            </p>
            <input
              id={`${id}contact`}
              maxLength={254}
              autoComplete="email"
              value={order.contact}
              aria-describedby={`${id}contact-h`}
              onChange={(e) => setOrder({ contact: e.target.value })}
              className={`${field} h-11`}
            />
          </div>

          <dl className="flex flex-col gap-3 rounded-md border border-border p-4 text-sm">
            <div>
              <dt className="font-medium">{t('client.whatGoes')}</dt>
              <dd className="mt-1 text-fg-muted text-pretty">
                {t('client.whatGoesBody', {
                  file: file?.name ?? '',
                  size: size.format(Math.max(0.1, (file?.size ?? 0) / 1e6)),
                })}
              </dd>
            </div>
            <div>
              <dt className="font-medium">{t('client.whoSees')}</dt>
              <dd className="mt-1 text-fg-muted text-pretty">
                {t('client.whoSeesBody', { shop: shop.name })}
              </dd>
            </div>
            <div>
              <dt className="font-medium">{t('client.howLong')}</dt>
              <dd className="mt-1 text-fg-muted text-pretty">{t('client.howLongBody')}</dd>
            </div>
            <div>
              <dt className="font-medium">{t('client.howDelete')}</dt>
              <dd className="mt-1 text-fg-muted text-pretty">{t('client.howDeleteBody')}</dd>
            </div>
          </dl>

          {/* Turnstile draws here only when Cloudflare wants a click (account/captcha.ts). */}
          {captchaSiteKey && <div ref={captchaBox} className="empty:hidden" />}

          <p role="status" className="min-h-5 text-sm text-fg-muted">
            {failure ? (
              <span className="text-danger">{t(farmErrorKey(failure))}</span>
            ) : busy ? (
              t(`client.step.${step}`)
            ) : null}
          </p>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              {t('client.cancel')}
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              {t('client.sendNow', { shop: shop.name })}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
