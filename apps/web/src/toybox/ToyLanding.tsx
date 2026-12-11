/**
 * Toybox (claude/design-toybox): the landing page as a box of printed toys. The first screen is
 * real physics: the showpieces tumble in and you grab and throw them. The headline's words are
 * stickers you can pull off. The engine's study is a comic strip of three panels you can move,
 * with a slot machine of every pose it tried. The showpieces become stickers on a cutting mat.
 * Three palettes: Candy, Pop, Bauhaus.
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
import { motion } from 'motion/react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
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
import '../styles/toybox.css';
import { Reel } from './Reel';
import { Sticker } from './Sticker';
import type { ToyControls } from './ToyScene';
import { prefersReducedMotion, useVariant } from './variant';

const ToyScene = lazy(() => import('./ToyScene'));
const VARIANTS = ['candy', 'pop', 'bauhaus'] as const;
const HI = ['--tb-hi-1', '--tb-hi-2', '--tb-hi-3', '--tb-hi-4'];
const TILT = [-3, 2, -1.5, 3, -2, 1.5, -3.5, 2.5];
/** Where each sticker lands on the board, % of its width and height. */
const SPOTS: [number, number][] = [
  [4, 8],
  [27, 30],
  [52, 6],
  [74, 26],
  [8, 56],
  [33, 64],
  [58, 52],
  [80, 62],
];

const spring = { type: 'spring', stiffness: 380, damping: 22 } as const;

function useBuilt() {
  const [pieces, setPieces] = useState<BuiltPiece[]>([]);
  const [study, setStudy] = useState<Study | null>(null);
  useEffect(() => {
    let gone = false;
    const cancel = whenIdle(() => {
      void (async () => {
        for (const id of SHOWPIECE_IDS) {
          const p = await buildShowpiece(id).catch(() => null);
          if (gone) return;
          if (p) setPieces((all) => [...all, p]);
        }
        const s = await studyShowpiece('nemaMount').catch(() => null);
        if (!gone && s) setStudy(s);
      })();
    }, 200);
    return () => {
      gone = true;
      cancel();
    };
  }, []);
  return { pieces, study };
}

export function ToyLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [variant, setVariant] = useVariant('lw-toybox', VARIANTS);
  const dragging = useFileDrop(handOver);
  const [live] = useState(() => !prefersReducedMotion());
  const { pieces, study } = useBuilt();
  const [count, setCount] = useState(0);
  const controls = useRef<ToyControls | null>(null);
  const onControls = useCallback((c: ToyControls) => {
    controls.current = c;
  }, []);
  const strip = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const [tidy, setTidy] = useState(0);
  const [picked, setPicked] = useState<ShowpieceId>('nemaMount');
  const [top, setTop] = useState<Record<string, number>>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const [boxOpen, setBoxOpen] = useState(false);

  const piece = (id: ShowpieceId) => pieces.find((p) => p.id === id);
  const mount = piece('nemaMount');
  const title1 = t('landing.title1').split(' ');
  const raise = (id: string) =>
    setTop((z) => ({ ...z, [id]: Math.max(0, ...Object.values(z)) + 1 }));
  const open = boxOpen || dragging;

  return (
    <div className="tb-root relative min-h-dvh overflow-x-clip">
      <SkipLink />
      <header className="absolute inset-x-0 top-0 z-30 flex items-center gap-2 px-4 py-4 sm:px-8">
        <a href={appHref('#')} className="tb-display mr-auto text-2xl">
          Layerwise
        </a>
        <div
          role="group"
          aria-label={t('toybox.variant.label')}
          className="hidden items-center gap-1.5 md:flex"
        >
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={variant === v}
              className="tb-chip"
              onClick={() => setVariant(v)}
            >
              <span
                className="tb-swatch"
                style={{ '--swatch': `var(--tb-swatch-${v})` } as CSSProperties}
              />
              {t(`toybox.variant.${v}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="tb-chip md:hidden"
          aria-label={t('toybox.variant.label')}
          onClick={() => setVariant(VARIANTS[(VARIANTS.indexOf(variant) + 1) % VARIANTS.length])}
        >
          <span
            className="tb-swatch"
            style={{ '--swatch': `var(--tb-swatch-${variant})` } as CSSProperties}
          />
          {t(`toybox.variant.${variant}`)}
        </button>
        {accountsOn && (
          <a href={appHref('#signin')} className="tb-chip hidden sm:inline-flex">
            {t('account.signIn')}
          </a>
        )}
        <button
          type="button"
          className="tb-chip"
          onClick={() => void i18n.changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')}
          aria-label={i18n.resolvedLanguage === 'pt' ? 'English' : 'Português'}
        >
          {i18n.resolvedLanguage === 'pt' ? 'EN' : 'PT'}
        </button>
      </header>

      <main id="main" tabIndex={-1} className="relative">
        {/* 1 · The toy box. */}
        <section className="relative h-dvh min-h-[640px]">
          <div className="absolute inset-0" role="img" aria-label={t('toybox.hero.sceneLabel')}>
            {pieces.length > 0 && (
              <Suspense fallback={null}>
                <ToyScene
                  pieces={pieces}
                  variant={variant}
                  live={live}
                  onCount={setCount}
                  onControls={onControls}
                />
              </Suspense>
            )}
          </div>
          <div className="pointer-events-none relative z-10 flex h-full flex-col px-4 pt-24 pb-12 sm:px-8">
            <p className="tb-muted mb-4 text-lg font-semibold">{t('toybox.hero.kicker')}</p>
            <h1 className="tb-display max-w-[15ch] text-[clamp(3rem,8.4vw,9.5rem)]">
              <span className="sr-only">
                {t('landing.title1')} {t('landing.title2')}
              </span>
              <span aria-hidden="true" className="flex flex-wrap gap-x-[0.22em] gap-y-[0.12em]">
                {title1.map((w, i) => (
                  <motion.span
                    key={`${w}-${i}-${i18n.resolvedLanguage}`}
                    className="tb-word pointer-events-auto"
                    style={{
                      background: `var(${HI[i % HI.length]})`,
                      rotate: TILT[i % TILT.length],
                    }}
                    drag
                    dragSnapToOrigin
                    dragElastic={0.7}
                    whileDrag={{ scale: 1.08, rotate: TILT[(i + 3) % TILT.length] * 3 }}
                    whileHover={live ? { y: -6, rotate: 0 } : undefined}
                    initial={live ? { y: -60, opacity: 0, rotate: 0 } : false}
                    animate={{ y: 0, opacity: 1, rotate: TILT[i % TILT.length] }}
                    transition={{ ...spring, delay: live ? 0.08 * i : 0 }}
                  >
                    {w}
                  </motion.span>
                ))}
              </span>
            </h1>
            <p aria-hidden="true" className="tb-display mt-4 text-[clamp(1.8rem,4vw,4.2rem)]">
              {t('landing.title2')}
            </p>
            <p className="tb-muted mt-4 max-w-[52ch] text-base font-medium sm:text-lg">
              {t('landing.subtitle')}
            </p>
            <div className="pointer-events-auto mt-6 flex flex-wrap items-center gap-4">
              <a href={appHref('#ask')} className="tb-btn" data-tone="accent">
                {t('landing.open')}
              </a>
              <button
                type="button"
                className="tb-btn"
                onClick={() =>
                  document
                    .getElementById('watch')
                    ?.scrollIntoView({ behavior: live ? 'smooth' : 'auto' })
                }
              >
                {t('landing.watch')}
              </button>
            </div>
            <div className="mt-auto flex flex-wrap items-end justify-end gap-4">
              <p className="tb-muted max-w-[46ch] text-base font-medium sm:text-lg">
                {t('landing.subtitle')}
              </p>
              <div className="pointer-events-auto flex items-center gap-3">
                <p className="tb-muted hidden text-sm font-semibold lg:block">
                  {t('toybox.hero.grab')}
                </p>
                <button type="button" className="tb-btn" onClick={() => controls.current?.shake()}>
                  {t('toybox.hero.shake')}
                </button>
              </div>
            </div>
            <p className="sr-only" aria-live="polite">
              {t('toybox.hero.count', { count })}
            </p>
          </div>
        </section>

        {/* A band of filaments, slanted like a strip of tape. */}
        <div
          className="tb-band relative z-10 -my-2 -rotate-2 overflow-hidden py-3"
          aria-hidden="true"
        >
          <div className="tb-band-track flex w-max gap-10 whitespace-nowrap">
            {Array.from({ length: 2 }, (_, k) => (
              <span key={k} className="tb-display flex gap-10 text-3xl">
                {[
                  'PLA',
                  'PETG',
                  'ASA',
                  'TPU',
                  'ABS',
                  'PA',
                  'PC',
                  '0.2 mm',
                  '0.4 mm',
                  '45°',
                  '3MF',
                  'STL',
                ].map((w) => (
                  <span key={w}>{w} ✦</span>
                ))}
              </span>
            ))}
          </div>
        </div>

        {/* 2 · The study as a comic strip. */}
        <section id="watch" className="relative px-4 py-28 sm:px-8">
          <h2 className="tb-display text-[clamp(2.6rem,6vw,6rem)]">{t('toybox.study.title')}</h2>
          <p className="tb-muted mt-3 text-lg font-semibold">{t('toybox.study.drag')}</p>
          <div ref={strip} className="mt-12 grid gap-6 lg:grid-cols-3">
            {(['drawn', 'search', 'pick'] as const).map((k, i) => (
              <motion.article
                key={k}
                className="tb-card flex h-[30rem] flex-col p-6"
                drag
                dragConstraints={strip}
                dragElastic={0.25}
                whileDrag={{ scale: 1.03, rotate: i === 1 ? -3 : 3, zIndex: 5 }}
                initial={live ? { y: 80, opacity: 0, rotate: 0 } : false}
                whileInView={{ y: 0, opacity: 1, rotate: [-1.5, 1, -1][i] }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ ...spring, delay: live ? i * 0.12 : 0 }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="tb-tag"
                    style={{ background: `var(${HI[i]})`, color: 'var(--tb-ink)' }}
                  >
                    0{i + 1}
                  </span>
                  {k === 'pick' && (
                    <span
                      className="tb-tag rotate-6"
                      style={{ background: 'var(--tb-accent)', color: 'var(--tb-on-accent)' }}
                    >
                      ★
                    </span>
                  )}
                </div>
                <h3 className="tb-display mt-3 text-4xl">{t(`toybox.study.panel${i + 1}`)}</h3>
                <div className="relative mt-3 min-h-0 flex-1">
                  {mount && study ? (
                    k === 'search' ? (
                      <Reel
                        positions={mount.positions}
                        study={study}
                        variant={variant}
                        live={live}
                      />
                    ) : (
                      <Sticker
                        positions={mount.positions}
                        tone={k === 'pick' ? 2 : 1}
                        down={k === 'pick' ? study.pick.down : study.asDrawn.down}
                        overhangs={k === 'drawn'}
                        variant={variant}
                        className="size-full"
                      />
                    )
                  ) : (
                    <p className="tb-muted grid h-full place-items-center font-semibold">
                      {t('showpieces.building')}
                    </p>
                  )}
                </div>
                <div className="mt-3 text-base font-medium">
                  {k === 'drawn' && study && (
                    <p>
                      {t('toybox.study.panel1Body', {
                        cm3: f.one(study.asDrawn.metrics.supportVolume / 1000),
                        mm: f.int(study.asDrawn.metrics.buildHeight),
                        load: t(
                          study.asDrawn.metrics.loadAcrossLayers > 0.5
                            ? 'toybox.study.across'
                            : 'toybox.study.along',
                        ),
                      })}
                    </p>
                  )}
                  {k === 'search' && <p>{t('toybox.study.panel2Body')}</p>}
                  {k === 'pick' && study && (
                    <ul className="flex flex-wrap gap-1.5">
                      {study.pick.reasons.slice(0, 3).map((r) => (
                        <li
                          key={r.code}
                          className="tb-tag !whitespace-normal !font-semibold"
                          style={{ background: 'var(--tb-hi-2)', color: 'var(--tb-ink)' }}
                        >
                          {f.reason(r)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </motion.article>
            ))}
          </div>
          {study && (
            <p className="tb-muted mt-8 font-semibold">
              {t('showpieces.tried', { count: study.tried, ms: f.int(study.ms) })}
            </p>
          )}
        </section>

        {/* 3 · The sticker board. */}
        <section className="relative px-4 pb-28 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 className="tb-display text-[clamp(2.6rem,6vw,6rem)]">
                {t('toybox.board.title')}
              </h2>
              <p className="tb-muted mt-3 max-w-[52ch] text-lg font-medium">
                {t('toybox.board.body')}
              </p>
            </div>
            <button type="button" className="tb-btn" onClick={() => setTidy((n) => n + 1)}>
              {t('toybox.board.tidy')}
            </button>
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_20rem]">
            <div ref={board} className="tb-board relative h-[38rem] overflow-hidden" key={tidy}>
              <p className="tb-muted absolute right-5 bottom-4 text-sm font-semibold">
                {t('toybox.board.hint')}
              </p>
              {SHOWPIECE_IDS.map((id, i) => {
                const p = piece(id);
                const [x, y] = SPOTS[i];
                return (
                  <motion.button
                    key={id}
                    type="button"
                    className="tb-sticker flex w-[11.5rem] flex-col items-center"
                    style={{ left: `${x}%`, top: `${y}%`, zIndex: top[id] ?? 0 }}
                    drag
                    dragConstraints={board}
                    dragElastic={0.15}
                    onDragStart={() => raise(id)}
                    onTap={() => {
                      raise(id);
                      setPicked(id);
                    }}
                    initial={live ? { scale: 0, rotate: -40 } : false}
                    whileInView={{ scale: 1, rotate: TILT[i] * 2 }}
                    viewport={{ once: true }}
                    whileHover={live ? { scale: 1.06, rotate: 0 } : undefined}
                    whileDrag={{ scale: 1.12, rotate: TILT[i] * -3 }}
                    transition={{ ...spring, delay: live ? i * 0.06 : 0 }}
                    aria-label={t(`showpieces.names.${id}`)}
                    aria-pressed={picked === id}
                  >
                    {p ? (
                      <Sticker
                        positions={p.positions}
                        tone={(i % 5) + 1}
                        variant={variant}
                        className="h-36 w-full"
                      />
                    ) : (
                      <span className="h-36" />
                    )}
                    <span className="tb-tag -mt-2">{t(`showpieces.names.${id}`)}</span>
                  </motion.button>
                );
              })}
            </div>
            <aside className="tb-card flex flex-col p-6" aria-live="polite">
              <span
                className="tb-tag w-fit"
                style={{ background: 'var(--tb-hi-1)', color: 'var(--tb-ink)' }}
              >
                {SHOWPIECE_IDS.indexOf(picked) + 1} / {SHOWPIECE_IDS.length}
              </span>
              <h3 className="tb-display mt-4 text-4xl">{t(`showpieces.names.${picked}`)}</h3>
              <p className="mt-3 text-lg font-medium">{t(`showpieces.notes.${picked}`)}</p>
              {piece(picked) && (
                <p className="tb-muted mt-3 font-mono text-sm">
                  {t('showpieces.triangles', { count: piece(picked)!.triangles })} ·{' '}
                  {f.one(piece(picked)!.volume / 1000)} cm³
                </p>
              )}
              <a
                href={showpieceHref(picked)}
                className="tb-btn mt-auto justify-center"
                data-tone="accent"
              >
                {t('showpieces.open')}
              </a>
            </aside>
          </div>
        </section>

        {/* 4 · What you take to the printer. */}
        <section className="relative px-4 pb-28 sm:px-8">
          <h2 className="tb-display max-w-4xl text-[clamp(2.6rem,6vw,6rem)]">
            {t('landing.output.title')}
          </h2>
          <p className="tb-muted mt-3 max-w-[48ch] text-lg font-medium">
            {t('landing.output.body')}
          </p>
          <ul className="mt-12 grid gap-6 md:grid-cols-3">
            {(['file', 'cut', 'report'] as const).map((k, i) => (
              <motion.li
                key={k}
                className="tb-card p-7"
                style={{ background: `var(${HI[(i + 1) % HI.length]})`, color: 'var(--tb-ink)' }}
                whileHover={live ? { y: -10, rotate: [-2, 2, -1][i] } : undefined}
                transition={spring}
              >
                <p className="tb-display text-7xl">{['3MF', '✂', 'PDF'][i]}</p>
                <h3 className="tb-display mt-8 text-3xl">{t(`landing.output.${k}.title`)}</h3>
                <p className="mt-3 text-lg font-medium">{t(`landing.output.${k}.body`)}</p>
              </motion.li>
            ))}
          </ul>
        </section>

        {/* 5 · Privacy, in a speech bubble, with a badge that turns. */}
        <section className="relative px-4 pb-32 sm:px-8">
          <div className="relative max-w-5xl">
            <div className="tb-bubble p-[clamp(1.75rem,4vw,3.5rem)]">
              <p className="tb-display text-[clamp(1.9rem,4vw,4rem)] !leading-[1.02]">
                {t('landing.privacy.text')}
              </p>
              <p className="mt-6 max-w-[56ch] text-lg font-medium">
                {t('landing.privacy.small')}{' '}
                <a href={appHref('#privacy')} className="tb-link">
                  {t('landing.privacy.link')}
                </a>
              </p>
            </div>
            <svg
              viewBox="0 0 200 200"
              className="tb-spin absolute -top-14 -right-6 size-36 sm:size-44"
              aria-hidden="true"
            >
              <defs>
                <path id="tb-circle" d="M100,100 m-72,0 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" />
              </defs>
              <circle
                cx="100"
                cy="100"
                r="96"
                fill="var(--tb-accent)"
                stroke="var(--tb-ink)"
                strokeWidth="5"
              />
              <text fill="var(--tb-on-accent)" fontSize="22" fontWeight="800" letterSpacing="3">
                <textPath href="#tb-circle">
                  {`${t('toybox.privacy.badge')} · ${t('toybox.privacy.badge')} · ${t('toybox.privacy.badge')} · `.toUpperCase()}
                </textPath>
              </text>
              <rect x="78" y="92" width="44" height="34" rx="6" fill="var(--tb-on-accent)" />
              <path
                d="M86 92 v-10 a14 14 0 0 1 28 0 v10"
                fill="none"
                stroke="var(--tb-on-accent)"
                strokeWidth="7"
              />
            </svg>
          </div>
        </section>

        {/* 6 · Three ways in: big chunky buttons. */}
        <section className="relative px-4 pb-32 sm:px-8">
          <h2 className="tb-display text-[clamp(2.6rem,6vw,6rem)]">{t('landing.ways.title')}</h2>
          <ul className="mt-10 grid gap-6 md:grid-cols-3">
            {(
              [
                ['browser', '#ask'],
                ['chat', '#claude'],
                ['shop', '#shop'],
              ] as const
            ).map(([key, href], i) => (
              <li key={key} className="flex">
                <motion.a
                  href={appHref(href)}
                  className="tb-card flex w-full flex-col p-7"
                  whileHover={live ? { y: -6, rotate: [1, -1, 1.5][i] } : undefined}
                  whileTap={{ y: 4, boxShadow: '0 0 0 var(--tb-ink)' }}
                  transition={spring}
                >
                  <span className="tb-display text-3xl">{t(`landing.ways.${key}.title`)}</span>
                  <span className="mt-3 text-lg font-medium">{t(`landing.ways.${key}.body`)}</span>
                  <span
                    className="tb-tag mt-6 w-fit"
                    style={{ background: `var(${HI[i]})`, color: 'var(--tb-ink)' }}
                  >
                    {t(`landing.ways.${key}.link`)} →
                  </span>
                </motion.a>
              </li>
            ))}
          </ul>
        </section>

        {/* 7 · The box: drop your part in it. */}
        <section className="relative px-4 pb-16 sm:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <h2 className="tb-display text-[clamp(3rem,8vw,8.5rem)]">
                {t('landing.final.title')}
              </h2>
              <p className="tb-muted mt-4 max-w-[44ch] text-lg font-medium">
                {t('landing.final.body')}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  className="tb-btn"
                  data-tone="accent"
                  onClick={() => fileInput.current?.click()}
                >
                  {t('home.openFile')}
                </button>
                <a href={appHref('#try=shelfBracket')} className="tb-btn">
                  {t('landing.final.sample')}
                </a>
              </div>
            </div>
            <button
              type="button"
              className="relative mx-auto block h-[22rem] w-[min(100%,26rem)] cursor-pointer [perspective:900px]"
              onPointerEnter={() => setBoxOpen(true)}
              onPointerLeave={() => setBoxOpen(false)}
              onClick={() => fileInput.current?.click()}
              aria-label={t('toybox.final.drop')}
            >
              {/* the flaps, hinged on the box's top edges */}
              <motion.span
                aria-hidden="true"
                className="absolute top-[8.5rem] left-0 h-20 w-1/2 origin-top rounded-t-md border-[3px] border-[var(--tb-ink)]"
                style={{ background: 'var(--tb-hi-1)', transformStyle: 'preserve-3d' }}
                animate={{ rotateX: open ? -160 : -10, rotateZ: open ? -18 : 0 }}
                transition={spring}
              />
              <motion.span
                aria-hidden="true"
                className="absolute top-[8.5rem] right-0 h-20 w-1/2 origin-top rounded-t-md border-[3px] border-[var(--tb-ink)]"
                style={{ background: 'var(--tb-hi-1)', transformStyle: 'preserve-3d' }}
                animate={{ rotateX: open ? -160 : -10, rotateZ: open ? 18 : 0 }}
                transition={spring}
              />
              <span
                className="tb-card absolute inset-x-0 bottom-0 grid h-52 place-items-center !rounded-md"
                style={{ background: 'var(--tb-hi-3)', color: 'var(--tb-ink)' }}
              >
                <span className="tb-display px-6 text-center text-3xl">
                  {dragging ? t('home.dropNow') : t('toybox.final.drop')}
                </span>
              </span>
            </button>
          </div>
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
          <footer className="mt-24 flex flex-wrap justify-between gap-4 border-t-[3px] border-[var(--tb-ink)] pt-6 text-sm font-semibold">
            <span>{t('toybox.footer')}</span>
            <span>{t('footer.license')}</span>
          </footer>
        </section>
      </main>
    </div>
  );
}
