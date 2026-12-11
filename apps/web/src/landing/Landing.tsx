/**
 * The landing page (WORKFLOW §5.1): the first screen for everyone. The story of one part turning
 * to the pose I pick (Story.tsx), what you take to the printer (Output.tsx), the shelf of sample parts, what stays private, the three ways
 * in, and where to drop a part. A file dropped anywhere opens on the questions screen.
 * The motion (GSAP, Lenis) loads after the page has painted and stays on this page.
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
import { useEffect, useRef, useState } from 'react';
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

const HERO = ['--lw-dur-hero'] as const;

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

  const privacy = t('landing.privacy.text');

  return (
    <div ref={root} className="flex min-h-dvh flex-col">
      <SkipLink />
      <main id="main" tabIndex={-1} className="flex-1">
        <Story progress={progress} motion={motion} scrollTo={scrollTo} />
        <Output />

        <section
          aria-labelledby="shelf-title"
          className="mx-auto max-w-[1440px] px-4 py-[clamp(5rem,10vw,9rem)] sm:px-6 wide:px-12"
        >
          <div data-rise>
            <h2
              id="shelf-title"
              data-rise-item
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
          className="mx-auto max-w-[1440px] px-4 py-[clamp(4rem,9vw,8rem)] sm:px-6 wide:px-12"
        >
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
          className="mx-auto max-w-[1440px] px-4 py-[clamp(4rem,9vw,8rem)] sm:px-6 wide:px-12"
        >
          <h2
            id="ways-title"
            className="text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] font-medium tracking-[-0.035em]"
          >
            {t('landing.ways.title')}
          </h2>
          <ol data-rise className="mt-12 grid gap-10 border-t border-border pt-10 md:grid-cols-3">
            {(
              [
                ['browser', '#ask'],
                ['chat', '#claude'],
                ['shop', '#shop'],
              ] as const
            ).map(([key, href], i) => (
              <li key={key} data-rise-item className="flex flex-col">
                <p className="font-mono text-sm text-fg-subtle tabular">0{i + 1}</p>
                <h3 className="mt-3 text-2xl font-medium tracking-[-0.02em]">
                  {t(`landing.ways.${key}.title`)}
                </h3>
                <p className="mt-3 max-w-sm text-fg-muted text-pretty">
                  {t(`landing.ways.${key}.body`)}
                </p>
                <a
                  href={appHref(href)}
                  className="group mt-5 inline-flex min-h-11 items-center gap-2 self-start text-fg transition-colors duration-150 ease-out hover:text-accent"
                >
                  {t(`landing.ways.${key}.link`)}
                  <span
                    aria-hidden="true"
                    className="transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                  >
                    →
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="final-title"
          className="mx-auto max-w-[1440px] px-4 pt-[clamp(2rem,5vw,4rem)] pb-[clamp(5rem,10vw,9rem)] sm:px-6 wide:px-12"
        >
          {/* A dashed edge only here: it's where a file will be dropped. */}
          <div
            className={`grid place-items-center rounded-xl border border-dashed px-6 py-[clamp(4rem,8vw,7rem)] text-center transition-colors duration-150 ${
              dragging ? 'border-accent bg-accent/10' : 'border-border-strong bg-surface'
            }`}
          >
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
              <label className="inline-flex min-h-12 cursor-pointer items-center rounded-md bg-accent px-5 text-base font-medium text-on-accent transition-colors duration-150 ease-out focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring hover:bg-accent/90">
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
              <a
                href={appHref('#ask')}
                className="inline-flex min-h-12 items-center rounded-md border border-border-strong px-5 text-base font-medium transition-colors duration-150 ease-out hover:bg-surface-2"
              >
                {t('landing.final.sample')}
              </a>
              <a
                href={appHref('#debug')}
                className="inline-flex min-h-12 items-center rounded-md px-4 text-base text-fg-muted transition-colors duration-150 ease-out hover:text-fg"
              >
                {t('home.tryEngine')}
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-5 text-xs text-fg-muted sm:px-6 wide:px-12">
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
        <p className="font-mono">{t('footer.license')}</p>
      </footer>
    </div>
  );
}
