/**
 * Phase 2: "Tell me what the part is for" (WORKFLOW §4). Open a part, answer what you know (or
 * let an AI pre-fill it), and the engine searches with those answers. One canvas, one WebGL
 * context: it shows the questions scene, then the bed with the chosen pose.
 */
import {
  FIXTURE_IDS,
  GOALS,
  MESH_FILE_ACCEPT,
  describePose,
  fitsBed,
  type Bed,
  type FixtureId,
} from '@layerwise/core';
import { overhangDegFor } from '@layerwise/materials';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, SkipLink } from '../components/AppHeader';
import { MetricRow, OptionCard } from '../components/OptionCard';
import { PartCard } from '../components/PartCard';
import { PrintingLayers } from '../components/PrintingLayers';
import { Chevron, Field, chip, chipOff, chipOn, overlay, panel } from '../components/ui';
import { BedScene } from '../debug/PartView';
import { durationMs, useCssVars } from '../lib/cssVars';
import { PRINT_IN_OF_HERO, TURN_OF_HERO } from '../lib/motion';
import { takeHandedOver, useFileDrop } from '../lib/fileDrop';
import { SUMMARY_METRICS, useFormat } from '../lib/format';
import { useCountUp } from '../lib/useCountUp';
import { AdaptiveQuality } from './AdaptiveQuality';
import { AskScene } from './AskScene';
import { setRenderer } from './capture';
import { CompareCard } from './CompareCard';
import { ExportCard } from './ExportCard';
import { ShareCard } from './ShareCard';
import { InsightCard } from './InsightCard';
import { Questions } from './Questions';
import { SettingsCard } from './SettingsCard';
import { PiecesCard, SplitCard } from './SplitCard';
import { SplitScene } from './SplitScene';
import {
  backToQuestions,
  changeResultGoal,
  loadFile,
  loadFixture,
  openJob,
  openRecipeLink,
  runSearch,
  selectOption,
  trySample,
  useTool,
} from './store';
import { Bar } from '../components/Progress';
import { QuoteCard } from '../farm/QuoteCard';
import { takeHandedJob } from '../farm/handover';

const FIRST_PART: FixtureId = 'shelfBracket';

const isFixtureId = (id: string): id is FixtureId =>
  (FIXTURE_IDS as readonly string[]).includes(id);

/** How long the part takes to print in on the screen: the search waits for it. */
const printInMs = () =>
  durationMs(getComputedStyle(document.documentElement).getPropertyValue('--lw-dur-hero')) *
  PRINT_IN_OF_HERO;

const primary =
  'inline-flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent transition-colors duration-150 ease-out hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50';
const quiet =
  'min-h-11 rounded-md px-3 text-sm text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg';

export default function ToolPage() {
  const { t } = useTranslation();
  const s = useTool();

  // A part Claude made in the chat comes in the link, and so does a sample from the shelf;
  // otherwise, on a first visit, a sample part, so there is something to answer about.
  // A second link opened in the same tab only changes the hash, so that is watched too.
  useEffect(() => {
    const fromLink = (): boolean => {
      const { hash } = window.location;
      if (hash.startsWith('#try=')) {
        const id = hash.slice('#try='.length);
        window.history.replaceState(null, '', '#ask');
        if (isFixtureId(id)) void trySample(id, printInMs());
        else if (useTool.getState().partStatus.kind === 'empty') void loadFixture(FIRST_PART);
        return true;
      }
      if (!hash.startsWith('#make=')) return false;
      window.history.replaceState(null, '', '#ask');
      openRecipeLink(hash, () => {
        if (useTool.getState().partStatus.kind === 'empty') void loadFixture(FIRST_PART);
      });
      return true;
    };
    // A file dropped on the home page opens here, and so does a job a shop opens from its queue.
    const linked = fromLink();
    const job = linked ? null : takeHandedJob();
    const handed = linked || job ? null : takeHandedOver();
    if (job) void openJob(job.file, job);
    else if (handed) void loadFile(handed);
    else if (!linked && !job && useTool.getState().partStatus.kind === 'empty')
      void loadFixture(FIRST_PART);
    window.addEventListener('hashchange', fromLink);
    return () => window.removeEventListener('hashchange', fromLink);
  }, []);

  const busy = s.partStatus.kind === 'loading' || s.searchStatus.kind === 'searching';
  // A file dropped anywhere on the page opens, unless the engine is busy with one.
  const dragging = useFileDrop((file) => void loadFile(file), !busy);
  const showPieces = s.splitView && s.split.kind === 'done';

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      {dragging && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-lg border-2 border-dashed border-accent bg-bg/80"
        >
          <p className="text-lg font-medium">{t('tool.dropHere')}</p>
        </div>
      )}
      <AppHeader wide account={!s.shop}>
        <a
          href="#debug"
          className="hidden min-h-11 items-center rounded-md px-3 text-sm whitespace-nowrap text-fg-muted transition-colors duration-150 hover:text-fg sm:inline-flex"
        >
          {t('tool.howIChoose')}
        </a>
      </AppHeader>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid w-full max-w-[1440px] flex-1 gap-4 px-4 pb-12 sm:px-6 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_360px]"
      >
        <section aria-labelledby="tool-title" className={`${panel} flex flex-col gap-6 p-5`}>
          <div>
            {s.shop && <p className="mb-1 text-xs text-fg-subtle">{s.shop.name}</p>}
            <h1 id="tool-title" className="text-2xl font-medium tracking-[-0.01em] text-balance">
              {t('tool.title')}
            </h1>
            <p className="mt-2 text-sm text-fg-muted text-pretty">
              {s.step === 'ask'
                ? s.shop
                  ? t('client.intro', { shop: s.shop.name })
                  : t('tool.intro')
                : t('tool.resultIntro')}
            </p>
            {s.shop?.note && (
              <p className="mt-3 rounded-md border border-border p-3 text-sm whitespace-pre-line text-fg-muted text-pretty">
                {s.shop.note}
              </p>
            )}
          </div>

          <PartPicker disabled={busy} dragging={dragging} />
          {s.part && (
            <PartCard
              part={s.part}
              proxyTriangles={s.search?.proxyTriangles}
              showFixtureLoad={false}
            />
          )}

          {s.step === 'ask' && s.part && (
            <>
              <Questions />
              <div className="flex flex-col gap-2 border-t border-border pt-5">
                <button
                  type="button"
                  disabled={busy || s.partStatus.kind !== 'ready'}
                  onClick={() => void runSearch()}
                  className={primary}
                >
                  {t('tool.search')}
                </button>
                <SearchStatus />
              </div>
            </>
          )}

          {s.step === 'result' && <UsedAnswers />}
        </section>

        <section
          aria-label={t('tool.viewLabel')}
          // On phones the part comes first: the questions point at it.
          className="order-first flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:order-none lg:self-start"
        >
          <Viewport />
          {s.step === 'result' && (showPieces ? <PiecesCard /> : <CompareCard />)}
        </section>

        <div className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
          {s.step === 'ask' ? (
            <InsightCard />
          ) : (
            <>
              {/* Too big for the bed: the split is the answer. To save support: an offer. */}
              {s.ranking && !s.ranking.fits && <SplitCard />}
              <Results />
              {s.ranking?.fits && <SplitCard />}
              {s.shop && <QuoteCard />}
              <SettingsCard />
              {!s.shop && (
                <>
                  <ExportCard />
                  <ShareCard />
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function PartPicker({ disabled, dragging }: { disabled: boolean; dragging: boolean }) {
  const inShop = useTool((s) => s.shop !== null);
  const { t } = useTranslation();
  const source = useTool((s) => s.source);
  return (
    <Field label={t('tool.part')} htmlFor="part-select">
      <div className="relative">
        <select
          id="part-select"
          value={source?.kind === 'fixture' ? source.id : ''}
          disabled={disabled}
          onChange={(e) => void loadFixture(e.target.value as FixtureId)}
          className="h-11 w-full cursor-pointer appearance-none rounded-md border border-border-strong bg-surface pr-9 pl-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {(source?.kind === 'file' || source?.kind === 'recipe') && (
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
      {/* A dashed edge only here: it's where a file is dropped. */}
      <label
        className={`mt-2 flex min-h-20 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border border-dashed px-3 py-3 text-center transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-50 ${
          dragging
            ? 'border-accent bg-accent/10'
            : 'border-border-strong bg-surface hover:bg-surface-2'
        }`}
      >
        <input
          type="file"
          accept={MESH_FILE_ACCEPT}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void loadFile(file);
          }}
        />
        <span className="text-sm font-medium">{t('tool.dropFile')}</span>
        <span className="text-xs text-fg-muted">{t('tool.orChoose')}</span>
      </label>
      <p className="mt-2 text-xs text-fg-muted text-pretty">
        {t(inShop ? 'client.fileHint' : 'tool.fileHint')}
      </p>
    </Field>
  );
}

function SearchStatus() {
  const { t } = useTranslation();
  const f = useFormat();
  const partStatus = useTool((s) => s.partStatus);
  const searchStatus = useTool((s) => s.searchStatus);
  const regions = useTool((s) => s.regions);
  const linkBroken = useTool((s) => s.linkBroken);
  return (
    <div role="status" aria-live="polite" className="tabular min-h-5 text-sm text-fg-muted">
      {partStatus.kind === 'loading' && t('tool.loading')}
      {partStatus.kind === 'ready' && !regions && t('tool.facesLoading')}
      {searchStatus.kind === 'searching' &&
        (searchStatus.total > 0
          ? t('tool.searching', {
              done: f.int(searchStatus.done),
              total: f.int(searchStatus.total),
            })
          : t('tool.loading'))}
      {searchStatus.kind === 'searching' && (
        <Bar
          className="mt-2"
          value={searchStatus.total > 0 ? searchStatus.done / searchStatus.total : undefined}
        />
      )}
      {linkBroken && <span className="text-danger">{t('tool.linkError')}</span>}
      {partStatus.kind === 'error' && (
        <span className="flex flex-col gap-1 text-danger">
          {t('tool.loadError')}
          <span className="font-mono text-xs text-fg-muted">{partStatus.message}</span>
        </span>
      )}
      {searchStatus.kind === 'error' && (
        <span className="flex flex-col gap-1 text-danger">
          {t('tool.searchError')}
          <span className="font-mono text-xs text-fg-muted">{searchStatus.message}</span>
        </span>
      )}
    </div>
  );
}

/** The single canvas: questions scene while asking, the bed once there is a result. */
/** Lends the canvas's renderer to the report's pictures (one WebGL context in the tool). */
function RendererHandle() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    setRenderer(gl);
    return () => setRenderer(null);
  }, [gl]);
  return null;
}

function Viewport() {
  const { t } = useTranslation();
  const f = useFormat();
  const s = useTool();
  const showBed = s.step === 'result' && s.pose !== null;
  const pieces = showBed && s.splitView && s.split.kind === 'done' ? s.split.split : null;
  const current = s.search ? s.search.evaluations[s.selected] : null;
  const baseline = s.search ? s.search.evaluations[s.search.baselineIndex] : null;
  const searching = s.searchStatus.kind === 'searching';

  return (
    <div
      // With results the comparison sits under it, and both stay in view.
      className={`${panel} relative h-[52vh] min-h-[320px] overflow-hidden bg-viewport lg:min-h-[380px] ${
        s.step === 'result' ? 'lg:h-[min(50vh,520px)]' : 'lg:h-[min(72vh,680px)]'
      }`}
    >
      <div
        role="img"
        aria-label={
          pieces
            ? t('split.canvas', { n: pieces.pieces.length })
            : showBed
              ? t('tool.canvasResult')
              : t('tool.canvasAsk')
        }
        className="absolute inset-0"
      >
        {s.part && (
          <Canvas
            frameloop="demand"
            dpr={[1, 2]}
            camera={{ fov: 35, near: 0.5, far: 5000, position: [120, 90, 160] }}
            // The print-in clips the part while it builds up (AskScene).
            onCreated={({ gl }) => {
              gl.localClippingEnabled = true;
            }}
          >
            <RendererHandle />
            <AdaptiveQuality />
            {pieces ? (
              <SplitScene split={pieces} />
            ) : showBed && s.pose ? (
              <BedScene
                positions={s.part.positions}
                centerOfMass={s.part.centerOfMass}
                diagonal={s.part.diagonal}
                placement={s.pose.placement}
                overhang={s.pose.overhang}
                supports={s.pose.supports}
                supportCell={s.pose.supportCell}
                before={s.opened}
                replay={s.replay}
              />
            ) : (
              <AskScene part={s.part} regions={s.regions} />
            )}
          </Canvas>
        )}
      </div>

      {s.partStatus.kind === 'loading' && (
        <div className="absolute inset-0 grid place-items-center bg-viewport/85">
          <PrintingLayers
            label={t('tool.loading')}
            detail={s.source?.kind === 'file' ? s.source.name : undefined}
          />
        </div>
      )}

      {!showBed && s.pickMode && (
        <p className={`${overlay} pointer-events-none absolute top-3 left-3 text-sm font-medium`}>
          {s.pickMode === 'load' ? t('tool.modeLoad') : t('tool.modeLooks')}
        </p>
      )}
      {!showBed && (s.loads.length > 0 || s.cosmetic.length > 0) && (
        <div className="pointer-events-none absolute right-3 bottom-3 flex flex-wrap gap-2">
          {s.loads.length > 0 && (
            <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
              <span className="size-2.5 rounded-sm bg-info" aria-hidden="true" />
              {t('tool.legendLoad')}
            </span>
          )}
          {s.cosmetic.length > 0 && (
            <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
              <span className="size-2.5 rounded-sm bg-accent" aria-hidden="true" />
              {t('tool.legendLooks')}
            </span>
          )}
        </div>
      )}

      {pieces && (
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
          <span className={`${overlay} text-sm font-medium`}>
            {t('split.view', { n: pieces.pieces.length })}
          </span>
          <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
            <span className="size-2.5 rounded-sm bg-cut" aria-hidden="true" />
            {pieces.dowels.length > 0 ? t('split.legendDowels') : t('split.legendCut')}
          </span>
        </div>
      )}

      {!pieces && showBed && current && baseline && (
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
          <span className={`${overlay} text-sm font-medium`}>
            {f.pose(describePose(current.down, baseline.down))}
          </span>
          <span className="flex flex-wrap gap-2">
            <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
              <span className="size-2.5 rounded-sm bg-overhang" aria-hidden="true" />
              {t('results.overhangLegend')}
            </span>
            <span className={`${overlay} flex items-center gap-2 text-xs text-fg-muted`}>
              <span className="size-2.5 rounded-sm bg-support" aria-hidden="true" />
              {t('results.supportLegend')}
            </span>
          </span>
        </div>
      )}

      {s.fps !== null && (
        <p className={`${overlay} pointer-events-none absolute right-3 bottom-3 text-xs`}>
          <span className="tabular">{t('tool.fps', { fps: s.fps })}</span>
          {s.lowQuality && <span className="text-fg-muted"> · {t('tool.fpsLow')}</span>}
        </p>
      )}

      {!pieces && showBed && current && baseline && (
        <SupportSaved
          key={`${s.selected}-${s.replay}`}
          now={current.metrics.supportVolume}
          before={baseline.metrics.supportVolume}
        />
      )}

      {searching && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-surface-2">
          <div
            className="h-full bg-accent transition-[width] duration-150"
            style={{
              width:
                s.searchStatus.kind === 'searching' && s.searchStatus.total > 0
                  ? `${(100 * s.searchStatus.done) / s.searchStatus.total}%`
                  : '8%',
            }}
          />
        </div>
      )}
    </div>
  );
}

/** The answers the search ran with, and the way back to change them. */
function UsedAnswers() {
  const { t } = useTranslation();
  const f = useBedFormat();
  const s = useTool();
  return (
    <div className="flex flex-col gap-5">
      <Field label={t('tool.q.goal')}>
        <div role="group" aria-label={t('tool.q.goal')} className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={s.goal === g}
              onClick={() => void changeResultGoal(g)}
              className={`${chip} ${s.goal === g ? chipOn : chipOff}`}
            >
              {t(`goals.${g}`)}
            </button>
          ))}
        </div>
      </Field>
      <div>
        <p className="text-sm font-medium">{t('results.used')}</p>
        <ul className="mt-2 flex flex-col gap-1 text-sm text-fg-muted">
          <li>
            {s.loads.length > 0 ? t('results.loads', { n: s.loads.length }) : t('results.noLoads')}
          </li>
          <li>{t('results.looks', { n: s.cosmetic.length })}</li>
          {s.environment && (
            <li>{t('results.environment', { env: t(`tool.env.${s.environment}`) })}</li>
          )}
          <li>
            {t(s.material === 'auto' ? 'results.materialAuto' : 'results.material', {
              material: t(`materials.names.${s.searchMaterial}`),
            })}
          </li>
          <li>{t('results.bed', { bed: f.bed(s.printer.bed) })}</li>
        </ul>
        <p className="mt-2 text-xs text-fg-muted text-pretty">
          {t('results.overhang', {
            material: t(`materials.names.${s.searchMaterial}`),
            deg: overhangDegFor(s.searchMaterial),
          })}
        </p>
      </div>
      <button type="button" onClick={backToQuestions} className={`${quiet} self-start`}>
        {t('results.back')}
      </button>
    </div>
  );
}

/** "220 × 220 × 250", in the reader's number format. */
function useBedFormat() {
  const { i18n } = useTranslation();
  const n = new Intl.NumberFormat(i18n.resolvedLanguage);
  return { bed: (b: Bed) => `${n.format(b.x)} × ${n.format(b.y)} × ${n.format(b.z)}` };
}

function Results() {
  const { t } = useTranslation();
  const f = useFormat();
  const fb = useBedFormat();
  const s = useTool();
  const { search, ranking } = s;
  if (!search || !ranking) return null;
  const baseline = search.evaluations[search.baselineIndex];
  const bed = s.printer.bed;
  return (
    <section aria-labelledby="options-title" className={`${panel} p-5`}>
      <h2 id="options-title" className="text-sm font-medium">
        {t('results.title', { goal: t(`goals.${s.goal}`) })}
      </h2>
      <p className="tabular mt-1 text-xs text-fg-muted">
        {t('results.searched', {
          n: f.int(search.evaluations.length),
          ms: f.int(search.elapsedMs),
        })}
      </p>
      {!ranking.fits && (
        <p className="mt-3 text-sm text-warning text-pretty">
          {t('results.noFit', { bed: fb.bed(bed) })}
        </p>
      )}
      <ol className="mt-3 flex flex-col gap-3">
        {ranking.options.map((o, k) => (
          <li key={o.index}>
            <OptionCard
              title={t('results.option', { n: k + 1 })}
              best={k === 0}
              option={o}
              selected={s.selected === o.index}
              onSelect={() => void selectOption(o.index)}
            />
          </li>
        ))}
      </ol>
      <button
        type="button"
        aria-pressed={s.selected === search.baselineIndex}
        onClick={() => void selectOption(search.baselineIndex)}
        className={`mt-3 w-full rounded-md border p-3 text-left transition-colors duration-150 ${
          s.selected === search.baselineIndex
            ? 'border-accent bg-surface-2'
            : 'border-border hover:bg-surface-2'
        }`}
      >
        <span className="text-sm font-medium">{t('results.baseline')}</span>
        {ranking.fits && !fitsBed(baseline.metrics, bed) && (
          <span className="mt-1 block text-xs text-fg-muted">{t('results.baselineNoFit')}</span>
        )}
        <MetricRow keys={SUMMARY_METRICS} values={baseline.metrics} />
      </button>
    </section>
  );
}

/**
 * How much support the chosen pose saves against the one the part was opened in, counting up
 * while the part turns on the bed (the before → after of WORKFLOW §5.2).
 */
function SupportSaved({ now, before }: { now: number; before: number }) {
  const { t, i18n } = useTranslation();
  const hero = durationMs(useCssVars(HERO)['--lw-dur-hero']) * TURN_OF_HERO;
  const saved = before > 0 && now < before ? 1 - now / before : 0;
  // The bed scene waits 350 ms before the turn; the count runs with it.
  const shown = useCountUp(saved, hero, 350);
  if (saved < 0.01) return null;
  const pct = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  return (
    <p className={`${overlay} pointer-events-none absolute bottom-3 left-3 text-sm`}>
      <span className="sr-only">{pct.format(saved)} </span>
      <span aria-hidden="true" className="tabular font-medium text-accent">
        {pct.format(shown)}
      </span>{' '}
      <span className="text-fg-muted">{t('results.supportSaved')}</span>
    </p>
  );
}

const HERO = ['--lw-dur-hero'] as const;
