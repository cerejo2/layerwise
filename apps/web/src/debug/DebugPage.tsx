import {
  GOALS,
  METRIC_KEYS,
  SAMPLE_PARTS,
  describePose,
  type Goal,
  type MetricKey,
  type RankedOption,
  type SamplePartId,
} from '@layerwise/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, SkipLink } from '../components/AppHeader';
import {
  getEngine,
  progress,
  type PartSummary,
  type PoseView,
  type RankSummary,
  type SearchSummary,
} from '../engine/client';
import { useFormat } from './format';
import { PartView } from './PartView';
import { ScoreMap } from './ScoreMap';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'searching'; done: number; total: number }
  | { kind: 'ready' }
  | { kind: 'error'; message: string };

type Source = { kind: 'sample'; id: SamplePartId } | { kind: 'file'; name: string };

const ANGLE_MIN = 30;
const ANGLE_MAX = 70;
const DEFAULT_ANGLE = 45;
const SUMMARY_METRICS: MetricKey[] = ['supportVolume', 'buildHeight', 'contactArea'];

const panel = 'rounded-xl border border-border bg-surface/80 shadow-panel backdrop-blur-sm';
const chip =
  'inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm font-medium ' +
  'transition-colors duration-150 ease-out cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const chipOn = 'border-accent bg-accent text-on-accent';
const chipOff = 'border-border-strong text-fg hover:bg-surface-2';

/**
 * Phase 1 debug view (WORKFLOW §6): runs the real engine on sample parts or your STL and shows
 * every pose it tried. It's a developer tool, not the product screen (that comes after the 1b
 * design gate), but it follows the same rules: tokens, EN/PT, keyboard, reduced motion.
 */
export default function DebugPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const engine = getEngine();

  const [source, setSource] = useState<Source>({ kind: 'sample', id: 'tbar' });
  const [part, setPart] = useState<PartSummary | null>(null);
  const [search, setSearch] = useState<SearchSummary | null>(null);
  const [ranking, setRanking] = useState<RankSummary | null>(null);
  const [selected, setSelected] = useState(0);
  const [pose, setPose] = useState<PoseView | null>(null);
  const [goal, setGoal] = useState<Goal>('balanced');
  const [angle, setAngle] = useState(DEFAULT_ANGLE);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const run = useRef(0);
  const angleTimer = useRef<number | undefined>(undefined);

  /** Search with the current part, rank for the goal, show the best pose. */
  async function searchAndShow(id: number, goalNow: Goal, angleNow: number) {
    setStatus({ kind: 'searching', done: 0, total: 0 });
    const s = await engine.search(
      angleNow,
      progress((done: number, total: number) => {
        if (id === run.current) setStatus({ kind: 'searching', done, total });
      }),
    );
    if (id !== run.current) return;
    const r = await engine.rank(goalNow);
    if (id !== run.current) return;
    const best = r.options[0]?.index ?? s.baselineIndex;
    const p = await engine.pose(s.evaluations[best].down, angleNow);
    if (id !== run.current) return;
    setSearch(s);
    setRanking(r);
    setSelected(best);
    setPose(p);
    setStatus({ kind: 'ready' });
  }

  async function loadAndSearch(next: Source, load: () => Promise<PartSummary>) {
    const id = ++run.current;
    setSource(next);
    setStatus({ kind: 'loading' });
    try {
      const p = await load();
      if (id !== run.current) return;
      setPart(p);
      setSearch(null);
      setRanking(null);
      setPose(null);
      await searchAndShow(id, goal, angle);
    } catch (err) {
      if (id === run.current) setStatus({ kind: 'error', message: (err as Error).message });
    }
  }

  // First visit: show the classic T-bar right away.
  useEffect(() => {
    const id = ++run.current;
    void (async () => {
      try {
        const p = await engine.loadSample('tbar');
        if (id !== run.current) return;
        setPart(p);
        await searchAndShow(id, 'balanced', DEFAULT_ANGLE);
      } catch (err) {
        if (id === run.current) setStatus({ kind: 'error', message: (err as Error).message });
      }
    })();
    // Runs once; later loads come from user actions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeGoal(next: Goal) {
    setGoal(next);
    if (!search) return;
    const id = ++run.current;
    const r = await engine.rank(next);
    if (id !== run.current) return;
    const best = r.options[0]?.index ?? search.baselineIndex;
    const p = await engine.pose(search.evaluations[best].down, angle);
    if (id !== run.current) return;
    setRanking(r);
    setSelected(best);
    setPose(p);
  }

  async function select(index: number) {
    if (!search) return;
    setSelected(index);
    const id = ++run.current;
    const p = await engine.pose(search.evaluations[index].down, angle);
    if (id === run.current) setPose(p);
  }

  function changeAngle(next: number) {
    setAngle(next);
    window.clearTimeout(angleTimer.current);
    angleTimer.current = window.setTimeout(() => {
      if (!part) return;
      const id = ++run.current;
      searchAndShow(id, goal, next).catch((err: Error) => {
        if (id === run.current) setStatus({ kind: 'error', message: err.message });
      });
    }, 300);
  }

  async function openFile(file: File) {
    const bytes = await file.arrayBuffer();
    await loadAndSearch({ kind: 'file', name: file.name }, () => engine.loadStl(bytes, file.name));
  }

  const busy = status.kind === 'loading' || status.kind === 'searching';
  const baseline = search ? search.evaluations[search.baselineIndex] : null;
  const current = search ? search.evaluations[selected] : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <AppHeader wide>
        <a
          href="#"
          className="hidden min-h-11 items-center rounded-md px-3 text-sm text-fg-muted hover:text-fg sm:inline-flex"
        >
          {t('debug.back')}
        </a>
      </AppHeader>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid w-full max-w-[1440px] flex-1 gap-4 px-4 pb-10 sm:px-6 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_360px]"
      >
        {/* Controls */}
        <section aria-labelledby="debug-title" className={`${panel} flex flex-col gap-6 p-5`}>
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
              {t('debug.eyebrow')}
            </p>
            <h1 id="debug-title" className="mt-2 text-2xl font-semibold tracking-tight">
              {t('debug.title')}
            </h1>
            <p className="mt-2 text-sm text-fg-muted text-pretty">{t('debug.intro')}</p>
          </div>

          <Field label={t('debug.samples')}>
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_PARTS.map((s) => {
                const on = source.kind === 'sample' && source.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    disabled={busy && !on}
                    onClick={() =>
                      void loadAndSearch({ kind: 'sample', id: s.id }, () =>
                        engine.loadSample(s.id),
                      )
                    }
                    className={`${chip} ${on ? chipOn : chipOff}`}
                  >
                    {t(`samples.${s.id}`)}
                  </button>
                );
              })}
              <label
                className={`${chip} ${source.kind === 'file' ? chipOn : chipOff} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring`}
              >
                <input
                  type="file"
                  accept=".stl,model/stl"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void openFile(file);
                  }}
                />
                {t('debug.openFile')}
              </label>
            </div>
            <p className="mt-2 text-xs text-fg-muted">{t('debug.fileHint')}</p>
          </Field>

          {part && (
            <div className="rounded-md bg-surface-2 px-3 py-2.5 text-sm">
              <p className="truncate font-medium" title={part.name}>
                {source.kind === 'file' ? part.name : t(`samples.${source.id}`)}
              </p>
              <p className="tabular mt-1 font-mono text-xs text-fg-muted">
                {t('debug.partInfo', {
                  triangles: f.int(part.triangles),
                  x: f.one(part.size[0]),
                  y: f.one(part.size[1]),
                  z: f.one(part.size[2]),
                })}
              </p>
              {part.loads && <p className="mt-1 text-xs text-info">{t('debug.hasLoad')}</p>}
              {part.invertedWinding && (
                <p className="mt-1 text-xs text-warning">{t('debug.inverted')}</p>
              )}
            </div>
          )}

          <Field label={t('debug.goal')}>
            <div role="group" aria-label={t('debug.goal')} className="flex flex-wrap gap-2">
              {GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={goal === g}
                  disabled={!search}
                  onClick={() => void changeGoal(g)}
                  className={`${chip} ${goal === g ? chipOn : chipOff}`}
                >
                  {t(`goals.${g}`)}
                </button>
              ))}
            </div>
          </Field>

          <Field label={t('debug.overhangAngle')} htmlFor="overhang-angle">
            <div className="flex items-center gap-3">
              <input
                id="overhang-angle"
                type="range"
                min={ANGLE_MIN}
                max={ANGLE_MAX}
                step={5}
                value={angle}
                onChange={(e) => changeAngle(Number(e.target.value))}
                aria-describedby="overhang-hint"
                className="h-11 flex-1 cursor-pointer accent-accent"
              />
              <output
                htmlFor="overhang-angle"
                className="tabular w-10 text-right font-mono text-sm"
              >
                {angle}°
              </output>
            </div>
            <p id="overhang-hint" className="mt-1 text-xs text-fg-muted">
              {t('debug.overhangHint')}
            </p>
          </Field>

          <p role="status" aria-live="polite" className="min-h-5 text-sm text-fg-muted">
            {status.kind === 'loading' && t('debug.loading')}
            {status.kind === 'searching' &&
              (status.total > 0
                ? t('debug.searching', { done: f.int(status.done), total: f.int(status.total) })
                : t('debug.loading'))}
            {status.kind === 'ready' &&
              search &&
              t('debug.searched', {
                n: f.int(search.evaluations.length),
                ms: f.int(search.elapsedMs),
              })}
            {status.kind === 'error' && (
              <span className="flex flex-col gap-1 text-danger">
                {t('debug.error')}
                {/* Technical detail from the engine, for bug reports. */}
                <span className="font-mono text-xs text-fg-muted">{status.message}</span>
              </span>
            )}
          </p>
        </section>

        {/* 3D view + score map */}
        <section aria-label={t('debug.viewLabel')} className="flex min-w-0 flex-col gap-4">
          <div
            className={`${panel} relative h-[min(68vh,620px)] min-h-[360px] overflow-hidden bg-viewport`}
          >
            <div role="img" aria-label={t('debug.canvasLabel')} className="absolute inset-0">
              {part && (
                <PartView
                  positions={part.positions}
                  centerOfMass={part.centerOfMass}
                  diagonal={part.diagonal}
                  placement={pose?.placement ?? null}
                  overhang={pose?.overhang ?? null}
                  supports={pose?.supports ?? null}
                  supportCell={pose?.supportCell ?? 0}
                />
              )}
            </div>
            {current && baseline && (
              <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
                <span className="rounded-md bg-bg/80 px-2.5 py-1.5 text-sm font-medium backdrop-blur">
                  {f.pose(describePose(current.down, baseline.down))}
                </span>
                <span className="flex flex-wrap gap-2">
                  <span className="flex items-center gap-2 rounded-md bg-bg/80 px-2.5 py-1.5 text-xs text-fg-muted backdrop-blur">
                    <span className="size-3 rounded-sm bg-overhang" aria-hidden="true" />
                    {t('debug.overhangLegend')}
                  </span>
                  <span className="flex items-center gap-2 rounded-md bg-bg/80 px-2.5 py-1.5 text-xs text-fg-muted backdrop-blur">
                    <span className="size-3 rounded-sm bg-support" aria-hidden="true" />
                    {t('debug.supportLegend')}
                  </span>
                </span>
              </div>
            )}
            {busy && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-surface-2">
                <div
                  className="h-full bg-accent transition-[width] duration-150"
                  style={{
                    width:
                      status.kind === 'searching' && status.total > 0
                        ? `${(100 * status.done) / status.total}%`
                        : '8%',
                  }}
                />
              </div>
            )}
          </div>

          {search && ranking && (
            <div className={`${panel} p-5`}>
              <h2 className="text-sm font-semibold">{t('debug.scoreMap')}</h2>
              <div className="mt-3">
                <ScoreMap
                  evaluations={search.evaluations}
                  scores={ranking.scores}
                  baselineIndex={search.baselineIndex}
                  options={ranking.options.map((o) => o.index)}
                  selected={selected}
                  onSelect={(i) => void select(i)}
                />
              </div>
            </div>
          )}
        </section>

        {/* Recommendations */}
        <section
          aria-labelledby="options-title"
          className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1"
        >
          <div className={`${panel} p-5`}>
            <h2 id="options-title" className="text-sm font-semibold">
              {t('debug.options', { goal: t(`goals.${goal}`) })}
            </h2>
            {!ranking && <p className="mt-3 text-sm text-fg-muted">{t('debug.empty')}</p>}
            <ol className="mt-3 flex flex-col gap-3">
              {ranking?.options.map((o, k) => (
                <li key={o.index}>
                  <OptionCard
                    title={t('debug.option', { n: k + 1 })}
                    best={k === 0}
                    option={o}
                    selected={selected === o.index}
                    onSelect={() => void select(o.index)}
                  />
                </li>
              ))}
            </ol>
            {search && baseline && (
              <button
                type="button"
                aria-pressed={selected === search.baselineIndex}
                onClick={() => void select(search.baselineIndex)}
                className={`mt-3 w-full rounded-lg border p-3 text-left transition-colors duration-150 ${
                  selected === search.baselineIndex
                    ? 'border-ring bg-surface-2'
                    : 'border-border hover:bg-surface-2/60'
                }`}
              >
                <span className="text-sm font-medium">{t('debug.baseline')}</span>
                <MetricRow keys={SUMMARY_METRICS} values={baseline.metrics} />
              </button>
            )}
          </div>

          {current && ranking && (
            <div className={`${panel} p-5`}>
              <h2 className="text-sm font-semibold">{t('debug.selected')}</h2>
              <dl className="tabular mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
                {METRIC_KEYS.map((key) => (
                  <div key={key} className="contents">
                    <dt className="text-fg-muted">{t(`metrics.${key}`)}</dt>
                    <dd className="text-right font-mono">{f.metric(key, current.metrics[key])}</dd>
                  </div>
                ))}
                <dt className="text-fg-muted">{t('debug.score')}</dt>
                <dd className="text-right font-mono">{ranking.scores[selected].toFixed(3)}</dd>
                <dt className="text-fg-muted">{t('debug.sources')}</dt>
                <dd className="text-right">
                  {current.sources.map((s) => t(`sources.${s}`)).join(', ')}
                </dd>
              </dl>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div>
      {htmlFor ? (
        <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium">
          {label}
        </label>
      ) : (
        <p className="mb-2 text-sm font-medium">{label}</p>
      )}
      {children}
    </div>
  );
}

function MetricRow({ keys, values }: { keys: MetricKey[]; values: Record<MetricKey, number> }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <span className="tabular mt-2 grid grid-cols-3 gap-2 text-xs">
      {keys.map((key) => (
        <span key={key} className="flex flex-col">
          <span className="text-fg-muted">{t(`metrics.${key}`)}</span>
          <span className="font-mono text-fg">{f.metric(key, values[key])}</span>
        </span>
      ))}
    </span>
  );
}

function OptionCard({
  title,
  best,
  option,
  selected,
  onSelect,
}: {
  title: string;
  best: boolean;
  option: RankedOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    // The button holds the summary; the reasons sit beside it (lists can't live in a button).
    // Clicking anywhere on the card selects it too; keyboard users get the button.
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-lg border p-3 transition-colors duration-150 ${
        selected ? 'border-ring bg-surface-2' : 'border-border hover:bg-surface-2/60'
      }`}
    >
      <button type="button" aria-pressed={selected} className="w-full rounded-sm text-left">
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">
            {title}
            {best && (
              <span className="ml-2 rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-on-accent">
                {t('debug.best')}
              </span>
            )}
          </span>
          <span className="text-xs text-fg-muted">{f.pose(option.pose)}</span>
        </span>
        <MetricRow keys={SUMMARY_METRICS} values={option.evaluation.metrics} />
      </button>
      <ul className="mt-2.5 flex flex-col gap-1 text-sm">
        {option.reasons.map((r) => {
          const cost = r.code === 'supportsTradeoff' || r.code === 'unstableBase';
          return (
            <li key={r.code} className="flex gap-2">
              <ReasonIcon cost={cost} />
              <span className="text-pretty">{f.reason(r)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReasonIcon({ cost }: { cost: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`mt-0.5 size-4 shrink-0 ${cost ? 'text-warning' : 'text-success'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {cost ? <path d="M8 3.5v5.5M8 12.5v.01" /> : <path d="m3.5 8.5 3 3 6-7" />}
    </svg>
  );
}
