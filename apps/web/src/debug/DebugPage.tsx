import {
  FIXTURE_IDS,
  GOALS,
  MESH_FILE_ACCEPT,
  METRIC_KEYS,
  describePose,
  type FixtureId,
  type Goal,
  type MetricKey,
  type RankedOption,
} from '@layerwise/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, SkipLink } from '../components/AppHeader';
import {
  getEngine,
  progress,
  transfer,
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

type Source = { kind: 'fixture'; id: FixtureId } | { kind: 'file'; name: string };

const ANGLE_MIN = 30;
const ANGLE_MAX = 70;
const DEFAULT_ANGLE = 45;
const SUMMARY_METRICS: MetricKey[] = ['supportVolume', 'buildHeight', 'contactArea'];

// Depth comes from surface steps and hairlines, not shadows or blur (design-system.md).
const panel = 'rounded-lg border border-border bg-surface';
const chip =
  'inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm font-medium ' +
  'transition-colors duration-150 ease-out cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const chipOn = 'border-accent bg-accent text-on-accent';
const chipOff = 'border-border-strong text-fg hover:bg-surface-2';
const overlay = 'rounded-md border border-border bg-surface px-3 py-1.5';

/**
 * Phase 1 debug view (WORKFLOW §6): runs the real engine on the 20 test parts or your own file
 * and shows every pose it tried. It's a developer tool, not the product screen (that comes after
 * the 1b design gate), but it follows the same rules: tokens, voice, EN/PT, keyboard, reduced motion.
 */
export default function DebugPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const engine = getEngine();

  const [source, setSource] = useState<Source>({ kind: 'fixture', id: 'tbar' });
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
        const p = await engine.loadFixture('tbar');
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
    await loadAndSearch({ kind: 'file', name: file.name }, () =>
      engine.loadFile(transfer(bytes, [bytes]), file.name),
    );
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
          className="hidden min-h-11 items-center rounded-md px-3 text-sm text-fg-muted transition-colors duration-150 hover:text-fg sm:inline-flex"
        >
          {t('debug.back')}
        </a>
      </AppHeader>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid w-full max-w-[1440px] flex-1 gap-4 px-4 pb-12 sm:px-6 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_360px]"
      >
        {/* Controls */}
        <section aria-labelledby="debug-title" className={`${panel} flex flex-col gap-6 p-5`}>
          <div>
            <p className="text-sm text-fg-subtle">{t('debug.eyebrow')}</p>
            <h1
              id="debug-title"
              className="mt-1 text-2xl font-medium tracking-[-0.01em] text-balance"
            >
              {t('debug.title')}
            </h1>
            <p className="mt-2 text-sm text-fg-muted text-pretty">{t('debug.intro')}</p>
          </div>

          <Field label={t('debug.part')} htmlFor="part-select">
            <div className="relative">
              <select
                id="part-select"
                value={source.kind === 'fixture' ? source.id : ''}
                onChange={(e) => {
                  const id = e.target.value as FixtureId;
                  void loadAndSearch({ kind: 'fixture', id }, () => engine.loadFixture(id));
                }}
                className="h-11 w-full cursor-pointer appearance-none rounded-md border border-border-strong bg-surface pr-9 pl-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2"
              >
                {source.kind === 'file' && (
                  <option value="" disabled>
                    {source.name}
                  </option>
                )}
                {FIXTURE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {t(`fixtures.${id}`)}
                  </option>
                ))}
              </select>
              <Chevron />
            </div>
            <label
              className={`${chip} ${chipOff} mt-2 w-full focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring`}
            >
              <input
                type="file"
                accept={MESH_FILE_ACCEPT}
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
            <p className="mt-2 text-xs text-fg-muted text-pretty">{t('debug.fileHint')}</p>
          </Field>

          {part && <PartCard part={part} proxyTriangles={search?.proxyTriangles} />}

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
                {angle}
                <span className="text-fg-subtle">°</span>
              </output>
            </div>
            <p id="overhang-hint" className="mt-1 text-xs text-fg-muted text-pretty">
              {t('debug.overhangHint')}
            </p>
          </Field>

          <p role="status" aria-live="polite" className="tabular min-h-5 text-sm text-fg-muted">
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
                <span className={`${overlay} text-sm font-medium`}>
                  {f.pose(describePose(current.down, baseline.down))}
                </span>
                <span className="flex flex-wrap gap-2">
                  <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
                    <span className="size-2.5 rounded-sm bg-overhang" aria-hidden="true" />
                    {t('debug.overhangLegend')}
                  </span>
                  <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
                    <span className="size-2.5 rounded-sm bg-support" aria-hidden="true" />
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
              <h2 className="text-sm font-medium">{t('debug.scoreMap')}</h2>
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
            <h2 id="options-title" className="text-sm font-medium">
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
                className={`mt-3 w-full rounded-md border p-3 text-left transition-colors duration-150 ${
                  selected === search.baselineIndex
                    ? 'border-accent bg-surface-2'
                    : 'border-border hover:bg-surface-2'
                }`}
              >
                <span className="text-sm font-medium">{t('debug.baseline')}</span>
                <MetricRow keys={SUMMARY_METRICS} values={baseline.metrics} />
              </button>
            )}
          </div>

          {current && ranking && (
            <div className={`${panel} p-5`}>
              <h2 className="text-sm font-medium">{t('debug.selected')}</h2>
              <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
                {METRIC_KEYS.map((key) => (
                  <div key={key} className="contents">
                    <dt className="text-fg-muted">{t(`metrics.${key}`)}</dt>
                    <dd className="text-right">
                      <Readout {...f.metricParts(key, current.metrics[key])} />
                    </dd>
                  </div>
                ))}
                <dt className="text-fg-muted">{t('debug.score')}</dt>
                <dd className="text-right">
                  <Readout value={ranking.scores[selected].toFixed(3)} unit="" />
                </dd>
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

/** What I know about the part, and what I had to fix on the way in. */
function PartCard({ part, proxyTriangles }: { part: PartSummary; proxyTriangles?: number }) {
  const { t } = useTranslation();
  const f = useFormat();
  const r = part.repair;
  const fixes = (
    [
      ['repairDuplicates', r.duplicatesRemoved],
      ['repairCollapsed', r.collapsedRemoved],
      ['repairFlipped', r.flipped],
      ['repairHoles', r.holesFilled],
    ] as const
  ).filter(([, n]) => n > 0);
  const tidied = fixes.length > 0 || part.invertedWinding;
  const name = part.format === 'fixture' ? t(`fixtures.${part.name}`) : part.name;

  return (
    <div className="rounded-md border border-border bg-surface-2 p-3 text-sm">
      <p className="truncate font-medium" title={name}>
        {name}
      </p>
      <p className="tabular mt-1 font-mono text-xs text-fg-muted">
        {part.format !== 'fixture' && (
          <span className="text-fg-subtle">{part.format.toUpperCase()} · </span>
        )}
        {t('debug.partInfo', {
          triangles: f.int(part.triangles),
          x: f.one(part.size[0]),
          y: f.one(part.size[1]),
          z: f.one(part.size[2]),
        })}
      </p>

      {tidied ? (
        <div className="mt-3">
          <p>{t('debug.repairTitle')}</p>
          <ul className="tabular mt-1 flex flex-col gap-1 text-fg-muted">
            {part.invertedWinding && <li>{t('debug.inverted')}</li>}
            {fixes.map(([key, n]) => (
              <li key={key}>{t(`debug.${key}`, { n: f.int(n) })}</li>
            ))}
          </ul>
        </div>
      ) : (
        r.watertight && <p className="mt-3 text-fg-subtle">{t('debug.repairClean')}</p>
      )}

      <ul className="mt-3 flex flex-col gap-1.5 empty:hidden">
        {!r.watertight && (
          <Note tone="warning">{t('debug.openEdges', { n: f.int(r.openEdgesAfter) })}</Note>
        )}
        {part.objects > 1 ? (
          <Note tone="info">{t('debug.objects', { n: f.int(part.objects) })}</Note>
        ) : (
          r.shells > 1 && <Note tone="info">{t('debug.shells', { n: f.int(r.shells) })}</Note>
        )}
        {part.loads && <Note tone="info">{t('debug.hasLoad')}</Note>}
        {proxyTriangles !== undefined && (
          <Note tone="info">{t('debug.proxy', { n: f.int(proxyTriangles) })}</Note>
        )}
      </ul>
    </div>
  );
}

/** A note with a small status dot: colour carries the kind, words carry the meaning. */
function Note({ tone, children }: { tone: 'info' | 'warning'; children: ReactNode }) {
  return (
    <li className="flex gap-2 text-fg-muted">
      <span
        className={`mt-[7px] size-1.5 shrink-0 rounded-full ${tone === 'info' ? 'bg-info' : 'bg-warning'}`}
        aria-hidden="true"
      />
      <span className="text-pretty">{children}</span>
    </li>
  );
}

/** The signature readout: the number in mono, the unit a step quieter. */
function Readout({ value, unit }: { value: string; unit: string }) {
  return (
    <span className="tabular font-mono whitespace-nowrap text-fg">
      {value}
      {unit && <span className="text-fg-subtle">{` ${unit}`}</span>}
    </span>
  );
}

function Chevron() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-fg-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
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
    <span className="mt-2 grid grid-cols-3 gap-2 text-xs">
      {keys.map((key) => (
        <span key={key} className="flex flex-col gap-0.5">
          <span className="text-fg-muted">{t(`metrics.${key}`)}</span>
          <Readout {...f.metricParts(key, values[key])} />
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
      className={`cursor-pointer rounded-md border p-3 transition-colors duration-150 ${
        selected ? 'border-accent bg-surface-2' : 'border-border hover:bg-surface-2'
      }`}
    >
      <button type="button" aria-pressed={selected} className="w-full rounded-sm text-left">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">
            {title}
            {best && <span className="ml-2 text-xs text-accent">{t('debug.best')}</span>}
          </span>
          <span className="text-xs text-fg-muted">{f.pose(option.pose)}</span>
        </span>
        <MetricRow keys={SUMMARY_METRICS} values={option.evaluation.metrics} />
      </button>
      <ul className="mt-3 flex flex-col gap-1.5 text-sm">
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
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {cost ? <path d="M8 3.5v5.5M8 12.5v.01" /> : <path d="m3.5 8.5 3 3 6-7" />}
    </svg>
  );
}
