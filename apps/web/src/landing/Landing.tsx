/**
 * The landing page (WORKFLOW §5.1): the first screen for everyone. The story of one part turning
 * to the pose I pick (Story.tsx), what you take to the printer (Output.tsx), the shelf of sample parts, what stays private, the three ways
 * in, and where to drop a part. A file dropped anywhere opens on the questions screen.
 * The motion (GSAP, Lenis) loads after the page has painted and stays on this page.
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { appHref } from '../account/index';
import { SkipLink } from '../components/AppHeader';
import { durationMs, useCssVars } from '../lib/cssVars';
import { handOver, useFileDrop } from '../lib/fileDrop';
import { whenIdle } from '../lib/whenIdle';
import { Shelf } from '../showroom/Shelf';
import { Output } from './Output';
import { createProgress } from './progress';
import { Story } from './Story';
import type { Story as StoryData } from './story';
import saved from './story.json';
import { PrinterDisplay } from './PrinterDisplay';
import { WayArt } from './WayArt';
import { Wordmark } from './Wordmark';
import { ZRail } from './ZRail';
import { button } from '../components/button';

const HERO = ['--lw-dur-hero'] as const;
const story = saved as unknown as StoryData;
/** The walls I'd print the bracket with: the privacy sentence sits inside them. */
const WALLS = Number(story.settings.find((s) => s.key === 'walls')?.value ?? 3);

export function Landing() {
  const { t, i18n } = useTranslation();
  const dragging = useFileDrop(handOver);
  const motion = durationMs(useCssVars(HERO)['--lw-dur-hero']) > 0;
  const root = useRef<HTMLDivElement>(null);
  const [progress] = useState(createProgress);
  const scrollTo = useRef<(y: number) => void>((y) => window.scrollTo({ top: y }));

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let stop = () => {};
    let gone = false;
    const cancel = whenIdle(() => {
      void import('./motion').then((m) => {
        if (gone) return;
        stop = m.startLanding(el, progress, (fn) => {
          scrollTo.current = fn;
        });
      });
    }, 800);
    return () => {
      gone = true;
      cancel();
      stop();
    };
  }, [progress, i18n.resolvedLanguage]);

  // The filament field behind the page, on a computer with motion allowed (field.ts).
  const field = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = field.current;
    const desk = window.matchMedia(
      '(hover: hover) and (pointer: fine) and (min-width: 1024px) and (prefers-reduced-motion: no-preference)',
    );
    if (!canvas || !desk.matches) return;
    let stop = () => {};
    let gone = false;
    const cancel = whenIdle(() => {
      void import('./field').then((m) => {
        if (gone) return;
        stop = m.startField(canvas);
        document.documentElement.dataset.field = 'on';
      });
    }, 600);
    return () => {
      gone = true;
      cancel();
      stop();
      delete document.documentElement.dataset.field;
    };
  }, []);

  // A word for whoever opens the console.
  useEffect(() => {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--lw-accent');
    console.info(
      `%c▬▬\n▬▬▬\n▬▬▬▬ Layerwise%c\n${t('landing.gcode.console')}`,
      `color: ${accent}; font: 600 14px ui-monospace, monospace; line-height: 1.1`,
      'font: 12px ui-monospace, monospace',
    );
    // Once per page load is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const privacy = t('landing.privacy.text');

  return (
    <div ref={root} className="relative flex min-h-dvh flex-col">
      <canvas
        ref={field}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 size-full"
      />
      <SkipLink />
      {motion && <ZRail scrollTo={scrollTo} />}
      {motion && <PrinterDisplay scrollTo={scrollTo} />}
      <main id="main" tabIndex={-1} className="relative z-[1] flex-1">
        <Story progress={progress} motion={motion} scrollTo={scrollTo} />
        <Output />

        <section
          aria-labelledby="shelf-title"
          data-rail="shelf"
          data-rail-label={t('landing.rail.shelf')}
          className="mx-auto max-w-[1440px] px-4 py-[clamp(5rem,10vw,9rem)] sm:px-6 wide:px-12"
        >
          <div data-rise>
            <h2
              key={i18n.resolvedLanguage}
              id="shelf-title"
              data-print
              className="text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] font-medium tracking-[-0.035em] text-balance"
            >
              {t('landing.shelf.title')}
            </h2>
            <p data-rise-item className="mt-4 max-w-2xl text-lg text-fg-muted text-pretty">
              {t('showroom.hint')}
            </p>
          </div>
          <Shelf />
        </section>

        <section
          aria-label={t('landing.privacy.link')}
          data-rail="privacy"
          data-rail-label={t('landing.rail.privacy')}
          className="mx-auto max-w-[1440px] px-4 py-[clamp(4rem,9vw,8rem)] sm:px-6 wide:px-12"
        >
          {/* Inside the walls I would print it with: the innermost hot, drawn as you arrive. */}
          <div data-walls className="relative w-fit p-[clamp(1.75rem,3.4vw,3.25rem)]">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full overflow-visible"
            >
              {Array.from({ length: WALLS }, (_, i) => (
                <rect
                  key={i}
                  pathLength={1}
                  rx={Math.max(4, 22 - i * 4)}
                  className={i === WALLS - 1 ? 'text-accent' : 'text-border-strong'}
                  style={
                    {
                      x: i * 7,
                      y: i * 7,
                      width: `calc(100% - ${i * 14}px)`,
                      height: `calc(100% - ${i * 14}px)`,
                    } as CSSProperties
                  }
                  stroke="currentColor"
                  strokeWidth={i === WALLS - 1 ? 1.5 : 1}
                  fill="none"
                />
              ))}
            </svg>
            <p
              data-reveal
              className="max-w-[24ch] text-[clamp(1.9rem,1rem+2.8vw,3.75rem)] leading-[1.12] font-medium tracking-[-0.03em]"
            >
              <span className="sr-only">{privacy}</span>
              <span aria-hidden="true">
                {privacy.split(/(\s+)/).map((w, i) =>
                  w.trim() ? (
                    <span key={i} data-piece className="inline-block">
                      {w}
                    </span>
                  ) : (
                    w
                  ),
                )}
              </span>
            </p>
            <p
              aria-hidden="true"
              className="absolute right-0 -bottom-7 font-mono text-xs text-fg-subtle"
            >
              {t('landing.privacy.walls', { n: WALLS })}
            </p>
          </div>
          <p className="mt-8 max-w-xl text-fg-muted text-pretty">
            {t('landing.privacy.small')}{' '}
            <a
              href={appHref('#privacy')}
              className="text-fg underline underline-offset-4 hover:text-accent"
            >
              {t('landing.privacy.link')}
            </a>
          </p>
        </section>

        <section
          aria-labelledby="ways-title"
          data-rail="ways"
          data-rail-label={t('landing.rail.ways')}
          className="mx-auto max-w-[1440px] px-4 py-[clamp(4rem,9vw,8rem)] sm:px-6 wide:px-12"
        >
          <h2
            key={i18n.resolvedLanguage}
            id="ways-title"
            data-print
            className="text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] font-medium tracking-[-0.035em]"
          >
            {t('landing.ways.title')}
          </h2>
          <ol data-rise className="mt-12 grid gap-6 md:grid-cols-3">
            {(
              [
                ['browser', '#ask'],
                ['chat', '#claude'],
                ['shop', '#shop'],
              ] as const
            ).map(([key, href], i) => (
              <li key={key} data-rise-item className="flex">
                <a
                  href={appHref(href)}
                  className="lw-card group flex w-full flex-col rounded-xl border border-border bg-surface p-5 focus-visible:outline-2 focus-visible:outline-offset-4"
                >
                  <WayArt way={key} />
                  <p className="mt-6 font-mono text-sm text-fg-subtle tabular">0{i + 1}</p>
                  <h3 className="mt-2 text-2xl font-medium tracking-[-0.02em]">
                    {t(`landing.ways.${key}.title`)}
                  </h3>
                  <p className="mt-3 max-w-sm text-fg-muted text-pretty">
                    {t(`landing.ways.${key}.body`)}
                  </p>
                  <span className="mt-auto inline-flex items-center gap-2 pt-6 text-fg transition-colors duration-150 ease-out group-hover:text-accent">
                    {t(`landing.ways.${key}.link`)}
                    <span aria-hidden="true" className="lw-arrow">
                      →
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="final-title"
          data-rail="final"
          data-rail-label={t('landing.rail.final')}
          className="mx-auto max-w-[1440px] px-4 pt-[clamp(2rem,5vw,4rem)] pb-[clamp(5rem,10vw,9rem)] sm:px-6 wide:px-12"
        >
          {/* Where a file is dropped: a part on the bed, with the skirt a slicer prints round it
              first. It turns to the nozzle's colour and runs while a file is dragged over. */}
          <div
            className={`relative grid place-items-center rounded-xl border px-6 py-[clamp(4rem,8vw,7rem)] text-center transition-colors duration-150 ${
              dragging ? 'border-accent bg-accent/10' : 'border-border bg-surface'
            }`}
          >
            <svg
              data-skirt
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 size-[calc(100%+1.5rem)] overflow-visible"
            >
              <rect
                pathLength={1}
                rx={34}
                className={dragging ? 'lw-skirt-live text-accent' : 'text-border-strong'}
                style={
                  {
                    x: 1,
                    y: 1,
                    width: 'calc(100% - 2px)',
                    height: 'calc(100% - 2px)',
                  } as CSSProperties
                }
                stroke="currentColor"
                strokeWidth={1.5}
                fill="none"
              />
            </svg>
            <h2
              id="final-title"
              className="text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] font-medium tracking-[-0.035em] text-balance"
            >
              {dragging ? t('home.dropNow') : t('landing.final.title')}
            </h2>
            <p className="mt-4 max-w-md text-lg text-fg-muted text-pretty">
              {t('landing.final.body')}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <label
                className={`${button.primary} lw-btn--lg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring`}
              >
                <input
                  type="file"
                  accept={MESH_FILE_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handOver(file);
                  }}
                />
                {t('home.openFile')}
              </label>
              <a href={appHref('#ask')} className={`${button.secondary} lw-btn--lg`}>
                {t('landing.final.sample')}
              </a>
              <a href={appHref('#debug')} className={`${button.ghost} lw-btn--lg`}>
                {t('home.tryEngine')}
              </a>
            </div>
          </div>
        </section>
      </main>

      <div className="relative z-[1] mx-auto w-full max-w-[1440px] px-4 sm:px-6 wide:px-12">
        <Wordmark />
      </div>
      <footer className="relative z-[1] mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-5 text-xs text-fg-muted sm:px-6 wide:px-12">
        <p>
          {t('footer.privacy')} ·{' '}
          <a
            href={appHref('#privacy')}
            className="underline-offset-4 hover:text-fg hover:underline"
          >
            {t('account.privacyLink')}
          </a>{' '}
          ·{' '}
          <a href={appHref('#claude')} className="underline-offset-4 hover:text-fg hover:underline">
            {t('claude.title')}
          </a>
        </p>
        <p className="font-mono">
          {t('footer.license')}
          <span className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline">
            {' · '}
            {t('landing.gcode.hint')}
          </span>
        </p>
      </footer>
    </div>
  );
}
