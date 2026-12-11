/**
 * The landing page's first screen and its story (WORKFLOW §5.1): a stage that stays put while the
 * page scrolls past it, with the shelf bracket in 3D, the headline, then three steps and the
 * engine's readouts. Scrolling moves the story (motion.ts sets `progress`); this component paints
 * the readouts from it. The copy is HTML, there at once; the 3D arrives after the page has painted.
 *
 * Reduced motion: the stage doesn't hold, the part lies in the pose I pick, and the three steps
 * follow as plain text with their numbers.
 */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { appHref } from '../account/index';
import { AppHeader } from '../components/AppHeader';
import { PrintingLayers } from '../components/PrintingLayers';
import { onFirstIntent } from '../lib/whenIdle';
import { createPlay } from './play';
import { PlayPanel, PointerLabel } from './PlayPanel';
import type { StoryProgress } from './progress';
import type { Story as StoryData, StoryPose } from './story';
import saved from './story.json';
import { readoutAt, stepAt, STEPS } from './timeline';
import { button } from '../components/button';

const StoryScene = lazy(() => import('./StoryScene'));

const story = saved as unknown as StoryData;
const [AS_DRAWN, , ON_BACK, PICK] = story.poses;
const LOWER_PCT = Math.round((1 - PICK.height / AS_DRAWN.height) * 100);
const AS_DRAWN_READOUT = {
  support: AS_DRAWN.support,
  height: AS_DRAWN.height,
  along: AS_DRAWN.alongLoad,
};
const STEP_KEYS = ['holds', 'search', 'pick'] as const;

export interface StoryProps {
  progress: StoryProgress;
  /** False with reduced motion. */
  motion: boolean;
  /** Scrolls the page to a point of the story (smoothly where the page scrolls smoothly). */
  scrollTo: RefObject<(y: number) => void>;
}

export function Story({ progress, motion, scrollTo }: StoryProps) {
  const { t, i18n } = useTranslation();
  const section = useRef<HTMLElement>(null);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  // Your turn (play.ts): on a computer with motion allowed, the part answers the pointer.
  const [play] = useState(createPlay);
  const [desk, setDesk] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setDesk(m.matches);
    update();
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, []);
  const playing = motion && desk ? play : null;
  // The 3D (three.js and its first frames) waits for you: your first scroll, touch, pointer or
  // key, or a quiet moment a few seconds in. The headline is the first thing you see.
  useEffect(() => onFirstIntent(() => setLoad(true)), []);

  // The readouts follow the scroll: written straight into the page, not through React.
  const support = useRef<HTMLSpanElement>(null);
  const height = useRef<HTMLSpanElement>(null);
  const weight = useRef<HTMLSpanElement>(null);
  const tried = useRef<HTMLSpanElement>(null);
  const index = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const lang = i18n.resolvedLanguage ?? 'en';
    const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const whole = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    let last = '';
    const paint = (p: number) => {
      const r = readoutAt(p, story.poses, story.tried);
      const step = Math.max(0, stepAt(p));
      const key = `${one.format(r.support)}|${whole.format(r.height)}|${r.alongLoad}|${r.tried}|${step}`;
      if (key === last) return;
      last = key;
      if (support.current) support.current.textContent = one.format(r.support);
      if (height.current) height.current.textContent = whole.format(r.height);
      if (tried.current) tried.current.textContent = whole.format(r.tried);
      if (weight.current) {
        weight.current.textContent = t(
          r.alongLoad ? 'landing.readout.along' : 'landing.readout.across',
        );
        weight.current.dataset.along = String(r.alongLoad);
      }
      if (index.current)
        index.current.textContent = t('landing.stepIndex', { n: step + 1, total: STEPS.length });
    };
    paint(progress.p);
    return progress.listen(paint);
  }, [progress, t, i18n.resolvedLanguage]);

  const watch = () => {
    const el = section.current;
    if (!el) return;
    // To the first step, a little way in.
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    scrollTo.current(top + travel * (STEPS[0].from + 0.06));
  };

  // Past the story, to what you take to the printer: the story is a long scroll.
  const skip = () => {
    const el = section.current;
    if (!el) return;
    scrollTo.current(el.getBoundingClientRect().top + window.scrollY + el.offsetHeight);
  };

  const summary = (pose: StoryPose) =>
    t('landing.readout.summary', {
      cm3: new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 }).format(
        pose.support / 1000,
      ),
      mm: pose.height,
      load: t(pose.alongLoad ? 'landing.readout.alongShort' : 'landing.readout.acrossShort'),
    });
  const stepText = (i: number) => {
    const key = STEP_KEYS[i];
    return {
      title: t(`landing.steps.${key}.title`, { count: story.tried }),
      body: t(`landing.steps.${key}.body`, { pct: LOWER_PCT }),
    };
  };

  return (
    <section
      ref={section}
      data-story
      data-rail="story"
      data-rail-label={t('landing.rail.story')}
      aria-label={t('landing.sceneLabel')}
      className="relative h-[440svh] motion-reduce:h-auto"
    >
      <div className="lw-stage sticky top-0 h-svh min-h-[34rem] overflow-clip bg-viewport motion-reduce:relative">
        {load && (
          <Suspense fallback={null}>
            <StoryScene
              progress={progress}
              still={!motion}
              play={playing}
              onReady={() => setReady(true)}
            />
          </Suspense>
        )}
        {!ready && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 wide:top-[55%] wide:left-[66%]">
            <PrintingLayers label={t('landing.loading')} />
          </div>
        )}

        <div className="absolute inset-x-0 top-0 z-20">
          <AppHeader wide>
            <a href={appHref('#ask')} className={`${button.primary} hidden sm:inline-flex`}>
              {t('landing.open')}
            </a>
          </AppHeader>
        </div>

        <div className="pointer-events-none absolute inset-0 z-10 mx-auto max-w-[1440px] px-4 sm:px-6 wide:px-12">
          {/* Top: the headline, then each step in its place. */}
          <div className="absolute inset-x-4 top-[calc(4.75rem+2svh)] sm:inset-x-6 wide:inset-x-12 wide:top-[15svh]">
            <h1
              data-hero
              className="max-w-[17ch] text-[clamp(2.4rem,min(5.6vw,9.5svh),6rem)] leading-[0.98] font-medium tracking-[-0.04em] text-balance sm:max-w-none"
            >
              <span className="lw-enter block">{t('landing.title1')}</span>
              <span className="lw-enter block text-fg-muted" style={{ animationDelay: '110ms' }}>
                {t('landing.title2')}
              </span>
            </h1>
            {motion &&
              STEP_KEYS.map((key, i) => {
                const { title, body } = stepText(i);
                const pose = i === 0 ? AS_DRAWN : i === 2 ? PICK : null;
                return (
                  <div key={key} data-step={i} className="absolute inset-x-0 top-0 opacity-0">
                    <p
                      className={`font-mono text-sm tabular ${i === 2 ? 'text-accent' : 'text-fg-subtle'}`}
                    >
                      0{i + 1}
                    </p>
                    <h2 className="mt-2 max-w-[18ch] text-[clamp(2rem,min(4.4vw,7.5svh),4.25rem)] leading-[1] font-medium tracking-[-0.035em] text-balance">
                      {title}
                    </h2>
                    <p className="mt-4 max-w-[36rem] text-base text-fg-muted text-pretty sm:text-lg">
                      {body}
                    </p>
                    {i === 1 && (
                      <div className="relative mt-4 h-12 max-w-[36rem] font-mono text-sm text-fg-subtle sm:h-6">
                        <p data-now={0} className="absolute inset-x-0 top-0 opacity-0">
                          {t('landing.now.upsideDown')}
                        </p>
                        <p data-now={1} className="absolute inset-x-0 top-0 opacity-0">
                          {t('landing.now.onBack', { mm: ON_BACK.height })}
                        </p>
                      </div>
                    )}
                    {pose && <p className="sr-only">{summary(pose)}</p>}
                  </div>
                );
              })}
          </div>

          {/* Bottom: what the headline promises and the way in, then the readouts. */}
          <div className="absolute inset-x-4 bottom-[max(1.5rem,5svh)] sm:inset-x-6 wide:inset-x-12 wide:bottom-[8svh]">
            <div data-hero className="pointer-events-auto max-w-[34rem]">
              <p
                className="lw-enter text-base text-fg-muted text-pretty sm:text-lg"
                style={{ animationDelay: '240ms' }}
              >
                {t('landing.subtitle')}
              </p>
              <div
                className="lw-enter mt-6 flex flex-wrap items-center gap-x-5 gap-y-3"
                style={{ animationDelay: '340ms' }}
              >
                <a href={appHref('#ask')} data-magnet className={`${button.primary} lw-btn--lg`}>
                  {t('landing.open')}
                </a>
                {motion && (
                  <button
                    type="button"
                    onClick={watch}
                    className={`${button.ghost} lw-btn--lg -ml-3`}
                  >
                    {t('landing.watch')}
                    <svg
                      viewBox="0 0 16 16"
                      className="lw-arrow-down size-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" />
                    </svg>
                  </button>
                )}
              </div>
              <ul
                className="lw-enter mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-subtle"
                style={{ animationDelay: '440ms' }}
              >
                {(['free', 'install', 'slicers'] as const).map((key, i) => (
                  <li key={key} className="flex items-center gap-2">
                    {i > 0 && (
                      <span aria-hidden="true" className="size-1 rounded-full bg-fg-subtle/60" />
                    )}
                    {t(`landing.facts.${key}`)}
                  </li>
                ))}
              </ul>
            </div>

            {motion && (
              <div
                data-readouts
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 grid grid-cols-2 gap-x-6 gap-y-4 opacity-0 sm:grid-cols-4 wide:right-auto wide:w-[min(48rem,56vw)]"
              >
                <Cell label={t('landing.readout.support')} unit="cm³">
                  <span ref={support} />
                </Cell>
                <Cell label={t('landing.readout.height')} unit="mm">
                  <span ref={height} />
                </Cell>
                <Cell label={t('landing.readout.load')}>
                  <span
                    ref={weight}
                    className="block font-sans text-base leading-tight font-medium tracking-normal data-[along=false]:text-warning data-[along=true]:text-success sm:text-lg"
                  />
                </Cell>
                <Cell label={t('landing.readout.tried')}>
                  <span ref={tried} />
                </Cell>
              </div>
            )}
          </div>

          {/* Bottom right: your turn in the first screen, then which part and how far along the
              story is; and the way past it. */}
          {motion && (
            <div
              className="lw-enter pointer-events-auto absolute right-12 bottom-[8svh] hidden flex-col items-end gap-2 wide:flex"
              style={{ animationDelay: '520ms' }}
            >
              <div className="relative">
                {playing && (
                  <div data-hero>
                    {ready && <PlayPanel play={playing} asDrawn={AS_DRAWN_READOUT} />}
                  </div>
                )}
                <div
                  data-meta
                  className={`pointer-events-none flex w-60 flex-col gap-2 ${playing ? 'absolute right-0 bottom-0 opacity-0' : ''}`}
                >
                  <p
                    aria-hidden="true"
                    className="flex justify-between gap-4 font-mono text-xs whitespace-nowrap text-fg-subtle"
                  >
                    <span>{t('landing.partLabel')}</span>
                    <span ref={index} className="tabular" />
                  </p>
                  <span aria-hidden="true" className="block h-px overflow-hidden bg-border">
                    <span data-bar className="block h-full origin-left scale-x-0 bg-fg-muted" />
                  </span>
                </div>
              </div>
              <button type="button" onClick={skip} className={`${button.ghost} -mx-2 mt-1 px-2`}>
                {t('landing.skip')}
              </button>
            </div>
          )}
        </div>
      </div>

      {playing && ready && <PointerLabel play={playing} support={AS_DRAWN.support} />}

      {/* Reduced motion: the story as plain text, with the engine's numbers. */}
      {!motion && (
        <ol className="mx-auto grid max-w-[1440px] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-3 wide:px-12">
          {STEP_KEYS.map((key, i) => {
            const { title, body } = stepText(i);
            const pose = i === 0 ? AS_DRAWN : i === 2 ? PICK : null;
            return (
              <li key={key}>
                <p
                  className={`font-mono text-sm tabular ${i === 2 ? 'text-accent' : 'text-fg-subtle'}`}
                >
                  0{i + 1}
                </p>
                <h2 className="mt-2 text-3xl font-medium tracking-[-0.03em] text-balance">
                  {title}
                </h2>
                <p className="mt-3 text-fg-muted text-pretty">{body}</p>
                {pose && <p className="mt-3 font-mono text-sm text-fg-subtle">{summary(pose)}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Cell({ label, unit, children }: { label: string; unit?: string; children: ReactNode }) {
  return (
    <div className="border-t border-border pt-3">
      <p className="text-xs text-fg-subtle sm:text-sm">{label}</p>
      <p className="mt-1.5 flex items-baseline gap-1.5 font-mono text-[clamp(1.6rem,1rem+1.5vw,2.6rem)] leading-none font-normal tracking-[-0.02em] tabular">
        {children}
        {unit && <span className="text-[0.45em] text-fg-subtle">{unit}</span>}
      </p>
    </div>
  );
}
