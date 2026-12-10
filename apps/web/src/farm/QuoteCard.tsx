/**
 * Through a shop's link, under the result: what the shop asks for this part in this pose, as a
 * range, with its parts and a quantity. The shop sets the final price when it accepts the job.
 */
import { MAX_QUANTITY } from '@layerwise/farm';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { panel } from '../components/ui';
import { useMaterialText } from '../tool/materialText';
import { useTool } from '../tool/store';
import { setQuantity, useOrder } from './order';
import { useShopQuote } from './quoteLines';

const step =
  'inline-flex size-11 items-center justify-center rounded-md border border-border-strong text-lg text-fg transition-colors duration-150 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50';

export function QuoteCard({ children }: { children?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const text = useMaterialText();
  const shop = useTool((s) => s.shop);
  const atResult = useTool((s) => s.step === 'result');
  const fits = useTool((s) => s.ranking?.fits ?? true);
  const material = useTool((s) => s.searchMaterial);
  const sq = useShopQuote();
  if (!shop || !atResult) return null;

  const money = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'currency',
    currency: shop.currency,
  });
  const range = ([a, b]: [number, number]) =>
    a === b ? money.format(a) : `${money.format(a)} – ${money.format(b)}`;
  const q = sq?.quote ?? null;

  return (
    <section aria-labelledby="quote-title" className={`${panel} p-5`}>
      <h2 id="quote-title" className="font-medium">
        {t('client.quoteTitle', { shop: shop.name })}
      </h2>
      {!sq ? (
        <p className="mt-2 text-sm text-fg-muted text-pretty">
          {fits ? t('client.quoteWaiting') : t('client.quoteSplit')}
        </p>
      ) : !q ? (
        <p className="mt-2 text-sm text-fg-muted text-pretty">
          {t('client.notOffered', { material: text.name(material) })}
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-fg-muted text-pretty">
            {sq.pieces > 0
              ? t('client.quoteForPieces', { count: sq.pieces, material: text.name(material) })
              : t('client.quoteFor', { material: text.name(material) })}
          </p>
          <p className="tabular mt-4 font-mono text-2xl text-fg" aria-live="polite">
            {range(q.total)}
          </p>
          <Quantity />
          <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-fg-muted">{t('shop.line.filament')}</dt>
            <dd className="tabular text-right font-mono">{range(q.filament)}</dd>
            <dt className="text-fg-muted">{t('shop.line.machine')}</dt>
            <dd className="tabular text-right font-mono">{range(q.machine)}</dd>
            <dt className="text-fg-muted">{t('shop.line.handling')}</dt>
            <dd className="tabular text-right font-mono">{money.format(q.handling)}</dd>
            <dt className="text-fg-muted">{t('shop.line.margin')}</dt>
            <dd className="tabular text-right font-mono">{range(q.margin)}</dd>
          </dl>
          <p className="mt-3 text-xs text-fg-muted text-pretty">
            {q.atMinimum[0] || q.atMinimum[1]
              ? t('client.atMinimum', { minimum: money.format(shop.prices.minimum) })
              : t('client.finalPrice')}
          </p>
          {children}
        </>
      )}
    </section>
  );
}

function Quantity() {
  const { t } = useTranslation();
  const id = useId();
  const quantity = useOrder((s) => s.quantity);
  // What is typed, until it reads as a number; the store keeps the last good one.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="mt-4 flex items-center gap-3">
      <label htmlFor={id} className="text-sm text-fg-muted">
        {t('client.quantity')}
      </label>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={step}
          disabled={quantity <= 1}
          aria-label={t('client.fewer')}
          onClick={() => {
            setDraft(null);
            setQuantity(quantity - 1);
          }}
        >
          −
        </button>
        <input
          id={id}
          inputMode="numeric"
          value={draft ?? String(quantity)}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= 1 && n <= MAX_QUANTITY) setQuantity(n);
          }}
          onBlur={() => setDraft(null)}
          className="tabular h-11 w-16 rounded-md border border-border-strong bg-surface px-2 text-center text-sm text-fg"
        />
        <button
          type="button"
          className={step}
          disabled={quantity >= MAX_QUANTITY}
          aria-label={t('client.more')}
          onClick={() => {
            setDraft(null);
            setQuantity(quantity + 1);
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}
