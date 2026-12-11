/**
 * #shop (docs/phase7-plan.md, issue 3): the shop owner opens a shop and keeps its settings. The
 * link to give clients, the quote they get for a sample part, and whether the shop takes jobs.
 */
import {
  CURRENCIES,
  DEFAULT_SHOP,
  NAME_MAX,
  NOTE_MAX,
  SAMPLE_LINE,
  SHOP_BOUNDS,
  checkShop,
  fromDraft,
  quote,
  slugFrom,
  toDraft,
  type Currency,
  type ShopDraft,
  type ShopField,
  type ShopProblem,
  type ShopSettings,
} from '@layerwise/farm';
import { MATERIAL_IDS, type MaterialId } from '@layerwise/materials';
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { auth, appUrl, project } from '../account/index';
import { AccountShell } from '../account/SignIn';
import { button } from '../components/button';
import { Skeleton } from '../components/Progress';
import { PrinterFields } from '../components/PrinterFields';
import { Chevron, chip, chipOff, chipOn, panel, select } from '../components/ui';
import { useMaterialText } from '../tool/materialText';
import { ShopQueue } from './ShopQueue';
import { FarmFailure, myShop, saveShop, shopLink, type FarmError, type Shop } from './api';

const box =
  'h-11 rounded-md border bg-surface px-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2';
const input = `${box} w-full`;
const border = (bad: boolean) => (bad ? 'border-danger' : 'border-border-strong');

/** Key order aside: the database hands JSON objects back with their keys sorted its own way. */
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : typeof v === 'object' && v !== null
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, stable(x)]),
        )
      : v;
const sameSettings = (a: ShopSettings, b: ShopSettings) =>
  JSON.stringify(stable(a)) === JSON.stringify(stable(b));

export function ShopPage() {
  const { t } = useTranslation();
  // undefined while loading; null when the account has no shop yet.
  const [shop, setShop] = useState<Shop | null | undefined>(undefined);
  const [draft, setDraft] = useState<ShopDraft | null>(null);
  const [error, setError] = useState<FarmError | null>(null);
  // The page shows once the queue has its first list too, so nothing jumps down when it
  // arrives. An account with no shop yet has no queue to wait for.
  const [queueReady, setQueueReady] = useState(false);
  const queueLoaded = useCallback(() => setQueueReady(true), []);
  const ready = draft !== null && queueReady;

  useEffect(() => {
    let live = true;
    myShop(project, auth)
      .then((s) => {
        if (!live) return;
        setShop(s);
        setDraft(toDraft(s ?? DEFAULT_SHOP));
        if (!s) setQueueReady(true);
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof FarmFailure ? err.reason : 'failed');
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <AccountShell>
      <h1 className="text-3xl font-medium tracking-[-0.02em] text-balance">
        {shop ? shop.name : t('shop.title')}
      </h1>
      <p className="mt-3 max-w-2xl text-fg-muted text-pretty">
        {shop ? t('shop.introOpen') : t('shop.intro')}
      </p>

      {error && !draft && (
        <p role="alert" className="mt-6 text-sm text-danger text-pretty">
          {t(`account.error.${error}`)}
        </p>
      )}

      {!ready && !error && (
        <div role="status" className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <span className="sr-only">{t('shop.loading')}</span>
          <Skeleton className="h-96 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      )}

      {shop && (
        <div hidden={!ready}>
          <ShopQueue shop={shop} onLoaded={queueLoaded} />
        </div>
      )}

      {shop && ready && (
        <h2 className="mt-12 text-xl font-medium" id="shop-settings">
          {t('shop.settings')}
        </h2>
      )}

      {draft && shop !== undefined && ready && (
        <ShopForm
          shop={shop}
          draft={draft}
          setDraft={setDraft}
          onSaved={(s, keepDraft) => {
            setShop(s);
            // Opening or closing the shop keeps whatever else is being typed.
            setDraft(keepDraft ? { ...draft, open: s.open } : toDraft(s));
          }}
        />
      )}
    </AccountShell>
  );
}

function ShopForm({
  shop,
  draft,
  setDraft,
  onSaved,
}: {
  shop: Shop | null;
  draft: ShopDraft;
  setDraft: (d: ShopDraft) => void;
  onSaved: (s: Shop, keepDraft: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const text = useMaterialText();
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FarmError | null>(null);
  const [savedOnce, setSavedOnce] = useState(false);
  // A new shop's link follows its name until the owner types one.
  const [slugTouched, setSlugTouched] = useState(shop !== null);

  const settings = useMemo(() => fromDraft(draft), [draft]);
  const problems = useMemo(() => checkShop(settings), [settings]);
  const dirty = !shop || !sameSettings(settings, shopSettings(shop));
  const shown = tried ? problems : [];
  const on = (field: ShopField) => shown.filter((p) => p.field === field);
  const set = (change: Partial<ShopDraft>) => {
    setDraft({ ...draft, ...change });
    setFailure(null);
    setSavedOnce(false);
  };

  const save = async (next: ShopSettings, keepDraft = false) => {
    setTried(true);
    if (checkShop(next).length) return;
    setBusy(true);
    setFailure(null);
    try {
      onSaved(await saveShop(project, auth, next, shop?.id), keepDraft);
      setSavedOnce(true);
    } catch (err) {
      setFailure(err instanceof FarmFailure ? err.reason : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const taken = failure === 'slugTaken';

  return (
    // On a phone the link and the open/closed switch come first, and the quote preview after
    // the form; side by side, both sit on the right and the preview stays in view.
    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:items-start">
      {shop && (
        <div className="lg:col-start-2 lg:row-start-1">
          <ShopStatus
            shop={shop}
            busy={busy}
            onToggle={() => void save({ ...shopSettings(shop), open: !shop.open }, true)}
          />
        </div>
      )}
      <form
        noValidate
        className="flex flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1"
        onSubmit={(e) => {
          e.preventDefault();
          void save(settings);
        }}
      >
        <Section title={t('shop.about')}>
          <FieldRow label={t('shop.name')} htmlFor={`${id}name`} problems={on('name')}>
            <input
              id={`${id}name`}
              value={draft.name}
              maxLength={NAME_MAX}
              autoComplete="organization"
              aria-invalid={on('name').length > 0}
              aria-describedby={on('name').length ? `${id}name-p` : undefined}
              onChange={(e) =>
                set({
                  name: e.target.value,
                  ...(slugTouched ? {} : { slug: slugFrom(e.target.value) }),
                })
              }
              className={`${input} ${border(on('name').length > 0)}`}
            />
          </FieldRow>

          <FieldRow
            label={t('shop.link')}
            htmlFor={`${id}slug`}
            hint={t('shop.linkHint')}
            problems={on('slug')}
            extra={taken ? t('shop.slugTaken') : undefined}
          >
            <div className="flex">
              <span
                className="inline-flex h-11 items-center rounded-l-md border border-r-0 border-border-strong bg-surface-2 px-3 font-mono text-sm text-fg-muted"
                aria-hidden="true"
              >
                #s=
              </span>
              <input
                id={`${id}slug`}
                value={draft.slug}
                maxLength={40}
                spellCheck={false}
                autoCapitalize="none"
                aria-invalid={on('slug').length > 0 || taken}
                aria-describedby={`${id}slug-h${on('slug').length || taken ? ` ${id}slug-p` : ''}`}
                onChange={(e) => {
                  setSlugTouched(true);
                  set({ slug: e.target.value.toLowerCase().replace(/\s+/g, '-') });
                }}
                className={`${input} rounded-l-none font-mono ${border(on('slug').length > 0 || taken)}`}
              />
            </div>
          </FieldRow>

          <FieldRow
            label={t('shop.note')}
            htmlFor={`${id}note`}
            hint={t('shop.noteHint')}
            problems={on('note')}
          >
            <textarea
              id={`${id}note`}
              value={draft.note}
              rows={3}
              maxLength={NOTE_MAX}
              aria-invalid={on('note').length > 0}
              aria-describedby={`${id}note-h`}
              onChange={(e) => set({ note: e.target.value })}
              className={`${input} h-auto py-2 ${border(on('note').length > 0)}`}
            />
          </FieldRow>

          <FieldRow label={t('shop.currency')} htmlFor={`${id}currency`} problems={[]}>
            <div className="relative w-40">
              <select
                id={`${id}currency`}
                value={draft.currency}
                onChange={(e) => set({ currency: e.target.value as Currency })}
                className={select}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <Chevron />
            </div>
          </FieldRow>
        </Section>

        <Section title={t('shop.printer')} hint={t('shop.printerHint')}>
          <PrinterFields
            printer={draft.printer}
            onChange={(change) => set({ printer: { ...draft.printer, ...change } })}
          />
        </Section>

        <Section
          title={t('shop.filaments')}
          hint={t('shop.filamentsHint', { currency: draft.currency })}
        >
          <ul className="flex flex-col divide-y divide-border">
            {MATERIAL_IDS.map((m) => {
              const mine = on('perKg').filter((p) => p.material === m);
              const row = draft.perKg[m];
              return (
                <li key={m} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                  <label className="flex min-h-11 min-w-40 flex-1 cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={row.on}
                      onChange={(e) =>
                        set({ perKg: { ...draft.perKg, [m]: { ...row, on: e.target.checked } } })
                      }
                      className="size-4 shrink-0 cursor-pointer accent-accent"
                    />
                    {text.name(m)}
                  </label>
                  <label className="flex items-center gap-2 text-xs text-fg-muted">
                    <span className="sr-only">{t('shop.perKgOf', { material: text.name(m) })}</span>
                    <input
                      inputMode="decimal"
                      value={row.text}
                      disabled={!row.on}
                      aria-invalid={mine.length > 0}
                      aria-describedby={mine.length ? `${id}kg-${m}` : undefined}
                      onChange={(e) =>
                        set({ perKg: { ...draft.perKg, [m]: { ...row, text: e.target.value } } })
                      }
                      className={`${box} tabular w-24 text-right disabled:opacity-50 ${border(mine.length > 0)}`}
                    />
                    <span aria-hidden="true">
                      {t('shop.perKgUnit', { currency: draft.currency })}
                    </span>
                  </label>
                  {mine.length > 0 && (
                    <p id={`${id}kg-${m}`} className="w-full text-xs text-danger text-pretty">
                      {mine.map((p) => problemText(p, t, text.name)).join(' ')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {on('perKg')
            .filter((p) => !p.material)
            .map((p) => (
              <p key={p.issue} className="mt-2 text-xs text-danger" role="alert">
                {problemText(p, t, text.name)}
              </p>
            ))}
        </Section>

        <Section title={t('shop.prices')} hint={t('shop.pricesHint')}>
          <div className="grid gap-4 sm:grid-cols-2">
            {(['perHour', 'handling', 'margin', 'minimum'] as const).map((f) => (
              <FieldRow
                key={f}
                label={t(`shop.price.${f}`, { currency: draft.currency })}
                htmlFor={`${id}${f}`}
                problems={on(f)}
              >
                <input
                  id={`${id}${f}`}
                  inputMode="decimal"
                  value={draft[f]}
                  aria-invalid={on(f).length > 0}
                  aria-describedby={on(f).length ? `${id}${f}-p` : undefined}
                  onChange={(e) => set({ [f]: e.target.value })}
                  className={`${input} tabular ${border(on(f).length > 0)}`}
                />
              </FieldRow>
            ))}
          </div>
        </Section>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className={button.primary}
            disabled={busy || (shop !== null && !dirty)}
          >
            {busy ? t('shop.saving') : shop ? t('shop.save') : t('shop.open')}
          </button>
          <p role="status" className="text-sm text-fg-muted">
            {failure && !taken ? (
              <span className="text-danger">{t(`account.error.${failure}`)}</span>
            ) : tried && problems.length ? (
              <span className="text-danger">{t('shop.fix', { count: problems.length })}</span>
            ) : savedOnce && !dirty ? (
              t('shop.saved')
            ) : shop && dirty ? (
              t('shop.unsaved')
            ) : null}
          </p>
        </div>
      </form>

      <aside
        className={`lg:sticky lg:top-6 lg:col-start-2 ${shop ? 'lg:row-start-2' : 'lg:row-start-1'}`}
      >
        <QuotePreview settings={settings} problems={problems} />
      </aside>
    </div>
  );
}

function shopSettings(s: Shop): ShopSettings {
  const { slug, name, note, currency, printer, prices, open } = s;
  return { slug, name, note, currency, printer, prices, open };
}

/** The link to copy, and whether the shop takes jobs. */
function ShopStatus({ shop, busy, onToggle }: { shop: Shop; busy: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const link = shopLink(appUrl, shop.slug);
  const [copied, setCopied] = useState(false);
  return (
    <section className={`${panel} p-5`} aria-labelledby="shop-link">
      <h2 id="shop-link" className="text-sm font-medium">
        {t('shop.yourLink')}
      </h2>
      <p className="mt-2 font-mono text-sm break-all text-fg">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={button.secondary}
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => setCopied(true));
          }}
        >
          {t('shop.copy')}
        </button>
        <a href={`#s=${shop.slug}`} className={button.secondary}>
          {t('shop.preview')}
        </a>
      </div>
      <p role="status" className="mt-2 min-h-5 text-xs text-fg-muted">
        {copied ? t('shop.copied') : ''}
      </p>

      <div className="mt-3 border-t border-border pt-4">
        <p className="flex items-center gap-2 text-sm">
          <span
            className={`size-2 rounded-full ${shop.open ? 'bg-success' : 'bg-fg-subtle'}`}
            aria-hidden="true"
          />
          {shop.open ? t('shop.isOpen') : t('shop.isClosed')}
        </p>
        <p className="mt-1 text-xs text-fg-muted text-pretty">
          {shop.open ? t('shop.isOpenHint') : t('shop.isClosedHint')}
        </p>
        <button
          type="button"
          className={`${button.secondary} mt-3`}
          disabled={busy}
          onClick={onToggle}
        >
          {shop.open ? t('shop.close') : t('shop.reopen')}
        </button>
      </div>
    </section>
  );
}

/** What a client is quoted for a small bracket, with the prices as they are in the form. */
function QuotePreview({ settings, problems }: { settings: ShopSettings; problems: ShopProblem[] }) {
  const { t, i18n } = useTranslation();
  const text = useMaterialText();
  const offered = MATERIAL_IDS.filter((m) => settings.prices.perKg[m] !== undefined);
  const [picked, setPicked] = useState<MaterialId>('PLA');
  const material = offered.includes(picked) ? picked : offered[0];
  const pricesOk = !problems.some(
    (p) => p.field !== 'slug' && p.field !== 'name' && p.field !== 'note',
  );
  const q = material && pricesOk ? quote([SAMPLE_LINE], material, settings.prices, 1) : null;
  const money = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'currency',
    currency: settings.currency,
  });
  const range = ([a, b]: [number, number]) =>
    a === b ? money.format(a) : `${money.format(a)} – ${money.format(b)}`;

  return (
    <section className={`${panel} p-5`} aria-labelledby="shop-quote">
      <h2 id="shop-quote" className="text-sm font-medium">
        {t('shop.quoteTitle')}
      </h2>
      <p className="mt-1 text-xs text-fg-muted text-pretty">{t('shop.quoteHint')}</p>
      {offered.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('shop.filaments')}>
          {offered.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={m === material}
              onClick={() => setPicked(m)}
              className={`${chip} ${m === material ? chipOn : chipOff}`}
            >
              {text.name(m)}
            </button>
          ))}
        </div>
      )}
      {q ? (
        <>
          <p className="tabular mt-4 font-mono text-2xl text-fg">{range(q.total)}</p>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-fg-muted">{t('shop.line.filament')}</dt>
            <dd className="tabular text-right font-mono">{range(q.filament)}</dd>
            <dt className="text-fg-muted">{t('shop.line.machine')}</dt>
            <dd className="tabular text-right font-mono">{range(q.machine)}</dd>
            <dt className="text-fg-muted">{t('shop.line.handling')}</dt>
            <dd className="tabular text-right font-mono">{money.format(q.handling)}</dd>
            <dt className="text-fg-muted">{t('shop.line.margin')}</dt>
            <dd className="tabular text-right font-mono">{range(q.margin)}</dd>
          </dl>
          {(q.atMinimum[0] || q.atMinimum[1]) && (
            <p className="mt-3 text-xs text-fg-muted text-pretty">{t('shop.atMinimum')}</p>
          )}
        </>
      ) : (
        <p className="mt-4 text-sm text-fg-muted text-pretty">{t('shop.quoteWaiting')}</p>
      )}
    </section>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className={`${panel} flex min-w-0 flex-col gap-4 p-5`}>
      <legend className="sr-only">{title}</legend>
      <div aria-hidden="true">
        <p className="font-medium">{title}</p>
        {hint && <p className="mt-1 text-xs text-fg-muted text-pretty">{hint}</p>}
      </div>
      {children}
    </fieldset>
  );
}

function FieldRow({
  label,
  htmlFor,
  hint,
  problems,
  extra,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  problems: ShopProblem[];
  extra?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const text = useMaterialText();
  const messages = [
    ...problems.map((p) => problemText(p, t, text.name)),
    ...(extra ? [extra] : []),
  ];
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${htmlFor}-h`} className="text-xs text-fg-muted text-pretty">
          {hint}
        </p>
      )}
      {children}
      {messages.length > 0 && (
        <p id={`${htmlFor}-p`} className="text-xs text-danger text-pretty">
          {messages.join(' ')}
        </p>
      )}
    </div>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

function problemText(p: ShopProblem, t: T, name: (m: MaterialId) => string): string {
  if (p.issue === 'priceRange') {
    const key = p.field === 'slug' || p.field === 'name' || p.field === 'note' ? null : p.field;
    const [min, max] = key ? SHOP_BOUNDS[key] : [0, 0];
    const scale = key === 'margin' ? 100 : 1;
    return t(p.material ? 'shop.issue.priceRangeOf' : 'shop.issue.priceRange', {
      min: min * scale,
      max: max * scale,
      material: p.material ? name(p.material) : '',
    });
  }
  return t(`shop.issue.${p.issue}`, {
    material: p.material ? name(p.material) : '',
    max: p.field === 'name' ? NAME_MAX : NOTE_MAX,
  });
}
