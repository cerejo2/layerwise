/**
 * Blueprint (claude/design-blueprint): the landing page as a set of engineering drawings. Each
 * section is a sheet with its border, zones and title block; the parts are drawn as line drawings
 * (Drawing.tsx: visible edges, hidden edges dashed, overhangs hatched, dimensions) by one WebGL
 * canvas behind the page that draws into every view (drei's View). The pointer is a crosshair that
 * reads out where it is on the sheet in millimetres. Three papers: Cyanotype, Drafting, CAD.
 */
import { MESH_FILE_ACCEPT, type Vec3 } from '@layerwise/core';
import { View } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import { accountsOn, appHref } from '../account/index';
import { SkipLink } from '../components/AppHeader';
import { handOver, useFileDrop } from '../lib/fileDrop';
import { useFormat } from '../lib/format';
import { whenIdle } from '../lib/whenIdle';
import {
  buildShowpiece,
  showpieceHref,
  studyShowpiece,
  type BuiltPiece,
  type Study,
} from '../showpieces/load';
import { SHOWPIECE_IDS, type ShowpieceId } from '../showpieces/recipes';
import '../styles/blueprint.css';
import { Drawing, type Projection } from './Drawing';
import { prefersReducedMotion, useVariant } from './variant';

const VARIANTS = ['cyanotype', 'drafting', 'cad'] as const;
const SHEETS = 4;
/** CSS px to mm at 96 dpi. */
const MM = 25.4 / 96;

function useParts() {
  const [pieces, setPieces] = useState<Partial<Record<ShowpieceId, BuiltPiece>>>({});
  const [study, setStudy] = useState<Study | null>(null);
  useEffect(() => {
    let gone = false;
    const cancel = whenIdle(() => {
      void (async () => {
        for (const id of [
          'nemaMount',
          ...SHOWPIECE_IDS.filter((i) => i !== 'nemaMount'),
        ] as ShowpieceId[]) {
          const p = await buildShowpiece(id).catch(() => null);
          if (gone) return;
          if (p) setPieces((all) => ({ ...all, [id]: p }));
          if (id === 'nemaMount')
            void studyShowpiece('nemaMount')
              .then((s) => !gone && setStudy(s))
              .catch(() => undefined);
        }
      })();
    }, 200);
    return () => {
      gone = true;
      cancel();
    };
  }, []);
  return { pieces, study };
}

/** A view of a part on the sheet: the box the WebGL canvas draws into. */
function PartView({
  piece,
  down,
  projection,
  className,
  fill,
  hatch,
  dims,
  orbit,
  variant,
  live,
  label,
}: {
  piece: BuiltPiece | undefined;
  down?: Vec3;
  projection?: Projection;
  className?: string;
  fill?: number;
  hatch?: boolean;
  dims?: boolean;
  orbit?: boolean;
  variant: string;
  live: boolean;
  label?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={box}
      className={`relative ${className ?? ''}`}
      style={orbit ? { touchAction: 'pan-y', cursor: 'grab' } : undefined}
    >
      {piece && (
        <View className="absolute inset-0">
          <Drawing
            key={`${piece.id}-${variant}-${(down ?? []).join(',')}-${projection}`}
            positions={piece.positions}
            down={down}
            projection={projection}
            fill={fill}
            hatch={hatch}
            dims={dims}
            orbit={orbit}
            variant={variant}
            track={box as RefObject<HTMLElement | null>}
            live={live}
          />
        </View>
      )}
      {label && <p className="bp-caps bp-muted absolute bottom-2 left-3">{label}</p>}
    </div>
  );
}

/** The sheet's margin: zone letters down the sides, numbers along the top and bottom. */
function Zones() {
  return (
    <>
      <div className="bp-zones inset-x-0 -top-[22px] flex justify-around">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className="bp-zones inset-y-0 -left-[22px] flex flex-col justify-around">
        {['A', 'B', 'C', 'D', 'E', 'F'].map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className="bp-zones inset-y-0 -right-[22px] flex flex-col justify-around">
        {['A', 'B', 'C', 'D', 'E', 'F'].map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
    </>
  );
}

function SheetHead({ n, title }: { n: number; title: string }) {
  const { t } = useTranslation();
  return (
    <div className="bp-cell flex items-stretch">
      <span className="bp-caps border-r border-[var(--bp-line)] px-3 py-2">
        {t('blueprint.sheet', { n, total: SHEETS })}
      </span>
      <span className="bp-caps px-3 py-2">{title}</span>
    </div>
  );
}

export function BlueprintLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [variant, setVariant] = useVariant('lw-blueprint', VARIANTS);
  const dragging = useFileDrop(handOver);
  const [live] = useState(() => !prefersReducedMotion());
  const root = useRef<HTMLDivElement>(null);
  const crossX = useRef<HTMLDivElement>(null);
  const crossY = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { pieces, study } = useParts();
  const [row, setRow] = useState<ShowpieceId>('spurGear');
  const [cross] = useState(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches);

  // The crosshair, on a computer.
  useEffect(() => {
    if (!cross) return;
    const move = (e: PointerEvent) => {
      if (crossX.current) crossX.current.style.transform = `translateY(${e.clientY}px)`;
      if (crossY.current) crossY.current.style.transform = `translateX(${e.clientX}px)`;
      if (readout.current) {
        const x = e.clientX * MM;
        const y = (e.clientY + window.scrollY) * MM;
        readout.current.textContent = `X ${x.toFixed(1)}  Y ${y.toFixed(1)}`;
        readout.current.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 14}px)`;
      }
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [cross]);

  const mount = pieces.nemaMount;
  const studyViews: {
    key: string;
    title: string;
    down: Vec3;
    m: Study['pick']['metrics'];
    pick: boolean;
  }[] = study
    ? [
        {
          key: 'drawn',
          title: t('blueprint.study.drawn'),
          down: study.asDrawn.down,
          m: study.asDrawn.metrics,
          pick: false,
        },
        ...study.others.slice(0, 2).map((o, i) => ({
          key: `o${i}`,
          title: t('blueprint.study.option', { n: i + 1 }),
          down: o.down,
          m: o.metrics,
          pick: false,
        })),
        {
          key: 'pick',
          title: t('blueprint.study.pick'),
          down: study.pick.down,
          m: study.pick.metrics,
          pick: true,
        },
      ]
    : [];

  return (
    <div
      ref={root}
      data-cross={cross ? 'on' : 'off'}
      className="bp-root relative min-h-dvh overflow-x-clip"
    >
      <SkipLink />
      {cross && (
        <>
          <div ref={crossX} aria-hidden="true" className="bp-cross top-0 left-0 h-px w-full" />
          <div ref={crossY} aria-hidden="true" className="bp-cross top-0 left-0 h-full w-px" />
          <span
            ref={readout}
            aria-hidden="true"
            className="bp-mono bp-mark pointer-events-none fixed top-0 left-0 z-50 text-[0.68rem]"
          />
        </>
      )}

      <header
        className="sticky top-0 z-30 flex items-center gap-2 border-b border-[var(--bp-thin)] px-4 py-2.5 backdrop-blur-sm sm:px-8"
        style={{ background: 'color-mix(in oklab, var(--bp-paper) 82%, transparent)' }}
      >
        <a href={appHref('#')} className="bp-display mr-auto text-xl !normal-case">
          Layerwise<span className="bp-mark">/</span>
          <span className="bp-caps bp-muted ml-2 align-middle">LW-0001</span>
        </a>
        <div
          role="group"
          aria-label={t('blueprint.variant.label')}
          className="hidden items-center gap-1 md:flex"
        >
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={variant === v}
              className="bp-chip"
              onClick={() => setVariant(v)}
            >
              <span
                className="bp-swatch"
                style={{ '--swatch': `var(--bp-swatch-${v})` } as CSSProperties}
              />
              {t(`blueprint.variant.${v}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="bp-chip md:hidden"
          onClick={() => setVariant(VARIANTS[(VARIANTS.indexOf(variant) + 1) % VARIANTS.length])}
        >
          {t(`blueprint.variant.${variant}`)}
        </button>
        <button
          type="button"
          className="bp-chip"
          onClick={() => void i18n.changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')}
          aria-label={i18n.resolvedLanguage === 'pt' ? 'English' : 'Português'}
        >
          {i18n.resolvedLanguage === 'pt' ? 'EN' : 'PT'}
        </button>
        {accountsOn && (
          <a href={appHref('#signin')} className="bp-chip hidden sm:inline-flex">
            {t('account.signIn')}
          </a>
        )}
        <a href={appHref('#ask')} className="bp-btn hidden sm:inline-flex" data-solid>
          {t('landing.open')}
        </a>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="relative z-[1] mx-auto max-w-[1500px] px-8 py-12 sm:px-12"
      >
        {/* Sheet 1 · General arrangement: the motor mount, drawn as you watch, with its sizes. */}
        <section className="bp-sheet grid min-h-[calc(100dvh-8rem)] lg:grid-cols-[1fr_1.15fr]">
          <Zones />
          <div className="flex flex-col justify-between gap-10 border-[var(--bp-line)] p-6 sm:p-10 lg:border-r">
            <SheetHead n={1} title={t('blueprint.sheets.ga')} />
            <div>
              <h1 className="bp-display text-[clamp(2.6rem,5.2vw,5.8rem)]">
                {t('landing.title1')}
                <br />
                <span className="bp-mark">{t('landing.title2')}</span>
              </h1>
              <p className="bp-muted mt-6 max-w-[48ch] text-lg leading-relaxed">
                {t('landing.subtitle')}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href={appHref('#ask')} className="bp-btn" data-solid>
                  {t('landing.open')}
                </a>
                <a href={appHref('#claude')} className="bp-btn">
                  {t('landing.ways.chat.link')}
                </a>
              </div>
            </div>
            <ul className="bp-caps bp-muted flex flex-wrap gap-x-5 gap-y-1">
              <li>{t('landing.facts.free')}</li>
              <li>{t('landing.facts.install')}</li>
              <li>{t('landing.facts.slicers')}</li>
            </ul>
          </div>
          <div className="relative flex min-h-[60vh] flex-col">
            <PartView
              piece={mount}
              className="flex-1"
              fill={0.5}
              dims
              orbit
              variant={variant}
              live={live}
            />
            {!mount && (
              <p className="bp-caps bp-mark absolute inset-0 grid place-items-center">
                {t('showpieces.building')}
              </p>
            )}
            <p className="bp-caps bp-muted absolute top-4 right-4">{t('blueprint.drag')}</p>
            {/* the title block */}
            <table className="bp-table bp-mono absolute right-0 bottom-0 text-[0.7rem]">
              <tbody>
                <tr>
                  <th className="bp-muted text-left font-normal">{t('blueprint.block.part')}</th>
                  <td colSpan={3}>{t('showpieces.names.nemaMount')}</td>
                </tr>
                <tr>
                  <th className="bp-muted text-left font-normal">{t('blueprint.block.drawn')}</th>
                  <td>Layerwise</td>
                  <th className="bp-muted text-left font-normal">{t('blueprint.block.date')}</th>
                  <td>2026-12-11</td>
                </tr>
                <tr>
                  <th className="bp-muted text-left font-normal">
                    {t('blueprint.block.material')}
                  </th>
                  <td>PETG</td>
                  <th className="bp-muted text-left font-normal">{t('blueprint.block.units')}</th>
                  <td>mm</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Sheet 2 · Orientation study: four views, the overhangs hatched, my pick stamped. */}
        <section className="bp-sheet mt-24 p-6 sm:p-10">
          <Zones />
          <div className="flex flex-wrap items-start justify-between gap-6">
            <SheetHead n={2} title={t('blueprint.sheets.study')} />
            <p className="bp-caps bp-mark">{t('blueprint.study.hatch')}</p>
          </div>
          <h2 className="bp-display mt-8 text-[clamp(2.4rem,5vw,5rem)]">
            {t('landing.steps.search.title', { count: study?.tried ?? 200 })}
          </h2>
          <p className="bp-muted mt-4 max-w-[60ch] text-lg">{t('landing.steps.search.body')}</p>
          <div className="mt-10 grid gap-0 sm:grid-cols-2 xl:grid-cols-4">
            {(studyViews.length
              ? studyViews
              : [0, 1, 2, 3].map((i) => ({
                  key: `w${i}`,
                  title: '…',
                  down: [0, 0, -1] as Vec3,
                  m: null,
                  pick: false,
                }))
            ).map((v) => (
              <figure key={v.key} className="bp-cell relative flex flex-col">
                <figcaption className="bp-caps flex items-center justify-between border-b border-[var(--bp-line)] px-3 py-2">
                  <span className={v.pick ? 'bp-mark' : ''}>{v.title}</span>
                  {v.pick && (
                    <span className="bp-stamp bp-caps px-2 py-0.5">
                      {t('blueprint.study.selected')}
                    </span>
                  )}
                </figcaption>
                <PartView
                  piece={mount}
                  down={v.down}
                  className="h-64"
                  fill={0.55}
                  hatch
                  variant={variant}
                  live={live}
                />
                {v.m && (
                  <dl className="bp-mono grid grid-cols-3 border-t border-[var(--bp-line)] text-xs">
                    {(
                      [
                        [t('blueprint.study.support'), `${f.one(v.m.supportVolume / 1000)} cm³`],
                        [t('blueprint.study.height'), `${f.int(v.m.buildHeight)} mm`],
                        [t('blueprint.study.load'), `${f.int(v.m.loadAcrossLayers * 100)}%`],
                      ] as const
                    ).map(([k, val]) => (
                      <div
                        key={k}
                        className="border-r border-[var(--bp-line)] px-3 py-2 last:border-r-0"
                      >
                        <dt className="bp-muted text-[0.62rem] uppercase">{k}</dt>
                        <dd className={`mt-0.5 text-sm ${v.pick ? 'bp-mark' : ''}`}>{val}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </figure>
            ))}
          </div>
          {study && (
            <div className="mt-6 flex flex-wrap items-start justify-between gap-6">
              <ol className="space-y-1.5">
                {study.pick.reasons.slice(0, 3).map((r, i) => (
                  <li key={r.code} className="flex gap-3">
                    <span className="bp-mono bp-mark">{i + 1}.</span>
                    {f.reason(r)}
                  </li>
                ))}
              </ol>
              <p className="bp-caps bp-muted">
                {t('showpieces.tried', { count: study.tried, ms: f.int(study.ms) })}
              </p>
            </div>
          )}
        </section>

        {/* Sheet 3 · Parts list: a bill of materials; the row you point at is drawn in four views. */}
        <section className="bp-sheet mt-24 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <Zones />
          <div className="border-[var(--bp-line)] p-6 sm:p-10 lg:border-r">
            <SheetHead n={3} title={t('blueprint.sheets.parts')} />
            <h2 className="bp-display mt-8 text-[clamp(2.2rem,4.4vw,4.4rem)]">
              {t('blueprint.partsTitle')}
            </h2>
            <table className="bp-table mt-8 w-full text-left text-sm">
              <thead className="bp-caps bp-muted">
                <tr>
                  <th className="font-normal">{t('blueprint.bom.item')}</th>
                  <th className="font-normal">{t('blueprint.bom.name')}</th>
                  <th className="text-right font-normal">{t('blueprint.bom.volume')}</th>
                </tr>
              </thead>
              <tbody>
                {SHOWPIECE_IDS.map((id, i) => (
                  <tr
                    key={id}
                    className="bp-row"
                    tabIndex={0}
                    aria-selected={row === id}
                    onPointerEnter={() => setRow(id)}
                    onFocus={() => setRow(id)}
                    onClick={() => setRow(id)}
                  >
                    <td className="bp-mono">{String(i + 1).padStart(2, '0')}</td>
                    <td>
                      {t(`showpieces.names.${id}`)}
                      <span className="bp-muted block text-xs">{t(`showpieces.notes.${id}`)}</span>
                    </td>
                    <td className="bp-mono text-right whitespace-nowrap">
                      {pieces[id] ? `${f.one(pieces[id]!.volume / 1000)} cm³` : '…'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <a href={showpieceHref(row)} className="bp-btn mt-6" data-solid>
              {t('showpieces.open')} · {t(`showpieces.names.${row}`)}
            </a>
          </div>
          <div className="grid min-h-[38rem] grid-cols-2 grid-rows-2">
            <PartView
              piece={pieces[row]}
              projection="top"
              className="bp-cell"
              fill={0.6}
              variant={variant}
              live={live}
              label={t('blueprint.views.top')}
            />
            <PartView
              piece={pieces[row]}
              projection="iso"
              className="bp-cell"
              fill={0.5}
              orbit
              dims
              variant={variant}
              live={live}
              label={t('blueprint.views.iso')}
            />
            <PartView
              piece={pieces[row]}
              projection="front"
              className="bp-cell"
              fill={0.6}
              variant={variant}
              live={live}
              label={t('blueprint.views.front')}
            />
            <PartView
              piece={pieces[row]}
              projection="side"
              className="bp-cell"
              fill={0.6}
              variant={variant}
              live={live}
              label={t('blueprint.views.side')}
            />
          </div>
        </section>

        {/* Sheet 4 · Notes and deliverables. */}
        <section className="bp-sheet mt-24 grid gap-0 lg:grid-cols-2">
          <Zones />
          <div className="border-[var(--bp-line)] p-6 sm:p-10 lg:border-r">
            <SheetHead n={4} title={t('blueprint.sheets.notes')} />
            <h2 className="bp-caps bp-mark mt-10">{t('blueprint.notes')}</h2>
            <ol className="mt-4 space-y-5 text-[1.15rem] leading-snug">
              <li className="flex gap-4">
                <span className="bp-mono bp-mark">1.</span>
                <span>{t('landing.privacy.text')}</span>
              </li>
              <li className="flex gap-4">
                <span className="bp-mono bp-mark">2.</span>
                <span>
                  {t('landing.privacy.small')}{' '}
                  <a href={appHref('#privacy')} className="bp-link">
                    {t('landing.privacy.link')}
                  </a>
                </span>
              </li>
              <li className="flex gap-4">
                <span className="bp-mono bp-mark">3.</span>
                <span>{t('landing.output.body')}</span>
              </li>
            </ol>
          </div>
          <div className="p-6 sm:p-10">
            <h2 className="bp-caps bp-mark">{t('blueprint.deliverables')}</h2>
            <table className="bp-table mt-4 w-full text-left">
              <tbody>
                {(['file', 'cut', 'report'] as const).map((k, i) => (
                  <tr key={k}>
                    <td className="bp-mono bp-mark w-10">{String.fromCharCode(65 + i)}</td>
                    <td>
                      <span className="bp-display block text-2xl !normal-case">
                        {t(`landing.output.${k}.title`)}
                      </span>
                      <span className="bp-muted text-sm">{t(`landing.output.${k}.body`)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h2 className="bp-caps bp-mark mt-10">{t('landing.ways.title')}</h2>
            <table className="bp-table mt-4 w-full text-left">
              <tbody>
                {(
                  [
                    ['browser', '#ask'],
                    ['chat', '#claude'],
                    ['shop', '#shop'],
                  ] as const
                ).map(([k, href], i) => (
                  <tr key={k}>
                    <td className="bp-mono bp-mark w-10">{i + 1}</td>
                    <td>
                      <a href={appHref(href)} className="bp-link bp-display text-2xl !normal-case">
                        {t(`landing.ways.${k}.title`)} →
                      </a>
                      <span className="bp-muted block text-sm">{t(`landing.ways.${k}.body`)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* The approval: drop your own drawing. */}
        <section className="mt-24 grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="bp-stamp bp-caps inline-block px-3 py-1.5 text-sm">
              {t('blueprint.stamp')}
            </p>
            <h2 className="bp-display mt-6 text-[clamp(3rem,8vw,8rem)]">
              {t('landing.final.title')}
            </h2>
            <p className="bp-muted mt-4 max-w-[46ch] text-lg">{t('landing.final.body')}</p>
          </div>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="grid h-72 place-items-center border-2 border-dashed border-[var(--bp-line)] p-8 text-center transition-colors hover:border-[var(--bp-mark)]"
            style={
              dragging
                ? {
                    borderColor: 'var(--bp-mark)',
                    background: 'color-mix(in oklab, var(--bp-mark) 14%, transparent)',
                  }
                : undefined
            }
          >
            <span>
              <span className="bp-display block text-3xl !normal-case">
                {dragging ? t('home.dropNow') : t('blueprint.drop')}
              </span>
              <span className="bp-btn mt-6" data-solid>
                {t('home.openFile')}
              </span>
            </span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={MESH_FILE_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handOver(file);
            }}
          />
        </section>
        <footer className="bp-caps bp-muted mt-20 flex flex-wrap justify-between gap-4 border-t border-[var(--bp-line)] pt-5">
          <span>{t('blueprint.footer')}</span>
          <span>{t('footer.license')}</span>
        </footer>
      </main>

      <Canvas
        eventSource={root as RefObject<HTMLElement>}
        className="!pointer-events-none !fixed !inset-0 z-[2]"
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        aria-hidden="true"
      >
        <View.Port />
      </Canvas>
      <p className="sr-only">{t('blueprint.cursor')}</p>
    </div>
  );
}
