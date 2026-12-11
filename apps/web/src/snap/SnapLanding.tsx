/**
 * Snap (claude/design-snap): the landing page opens on a film. A spool hanger, printed the way it
 * was drawn, holds a 1 kg spool of filament; the layer under the fillets turns milky, a crack runs
 * across the shank, and it lets go, in slow motion. Then the page explains: the break up close,
 * time running back, why (the layers in x-ray, the pull), the engine turning it (every pose it
 * tried, around it), the same hook printed again on its side, and the spool back on it: it holds,
 * pull it and see. Then how I'd do the same with your part. Three sets: Studio, Workshop, Night.
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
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
import '../styles/snap.css';
import { buildHook, hookHref, studyHook, type HookParts, type HookStudy } from './build';
import { director } from './director';
import { IMPACT, rate, T } from './clock';
import { LOOKS, VARIANTS } from './looks';
import { beatIndex, beatsAt, BEATS, rewoundClock } from './story';
import { prefersReducedMotion, useVariant } from './variant';

const SnapScene = lazy(() => import('./Scene'));
/** When the words come up over the film: a beat after the spool comes to rest. */
const WORDS_AT = T.snap + IMPACT + 1.6;

export function SnapLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [variant, setVariant] = useVariant('lw-snap', VARIANTS);
  const dragging = useFileDrop(handOver);
  const [live] = useState(() => !prefersReducedMotion());
  const root = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const slow = useRef<HTMLSpanElement>(null);
  const opening = useRef<HTMLParagraphElement>(null);
  const legend = useRef<HTMLUListElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollTo = useRef<(y: number) => void>((y) =>
    window.scrollTo({ top: y, behavior: 'smooth' }),
  );
  const [parts, setParts] = useState<HookParts | null>(null);
  const [study, setStudy] = useState<HookStudy | null>(null);
  // while building the page: ?at=4.1 holds the film at that second
  const [at] = useState(() => {
    const v = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('at') : null;
    return v === null ? null : Number(v);
  });
  const [words, setWords] = useState(!live || (at !== null && at >= WORDS_AT));
  const [playing, setPlaying] = useState(live && at === null);
  const [beat, setBeat] = useState(-1);
  const [holds, setHolds] = useState(false);
  // what the frame loop and the scroll share, outside React
  const run = useRef({ hero: 0, story: 0, playing: live && at === null, prev: 0 });

  // The hook from its recipe and the engine's study of it, in the worker.
  useEffect(() => {
    let gone = false;
    const cancel = whenIdle(() => {
      void buildHook().then((p) => !gone && setParts(p));
      void studyHook().then((s) => !gone && setStudy(s));
    }, 100);
    return () => {
      gone = true;
      cancel();
    };
  }, []);

  useEffect(() => {
    director.live = live;
    director.s = at ?? (live ? 0 : T.end);
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => {
      director.wide = mq.matches;
    };
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [live, at]);

  // The film's clock, run by the scene every frame while the first screen plays it.
  const onFrame = useCallback(
    (dt: number) => {
      const d = director;
      if (run.current.playing && run.current.story === 0) {
        // scrolling on through the first screen hurries the film to its end
        const hurry = 1 + run.current.hero * 8;
        d.s = Math.min(T.end, d.s + dt * rate(d.s) * hurry);
        if (run.current.prev < T.snap && d.s >= T.snap && flash.current) {
          flash.current.animate([{ opacity: 0.55 }, { opacity: 0 }], {
            duration: 420,
            easing: 'ease-out',
          });
          root.current?.animate(
            [
              { transform: 'translate(0,0)' },
              { transform: 'translate(-6px,4px)' },
              { transform: 'translate(5px,-3px)' },
              { transform: 'translate(0,0)' },
            ],
            { duration: 240 },
          );
        }
        run.current.prev = d.s;
        if (d.s >= WORDS_AT && !words) setWords(true);
        if (d.s >= T.end) {
          run.current.playing = false;
          setPlaying(false);
        }
      }
      if (clock.current) clock.current.textContent = `${f.two(Math.max(0, d.s))} s`;
      if (slow.current)
        slow.current.style.opacity = run.current.playing && rate(d.s) < 0.6 ? '1' : '0';
      // the opening line, then what to watch while the layer takes the strain
      const onScreen = run.current.story === 0 && d.s < T.end;
      const k = (a: number, b: number) => Math.max(0, Math.min(1, (d.s - a) / (b - a)));
      if (opening.current)
        opening.current.style.opacity = onScreen ? String(k(0.2, 0.8) * (1 - k(2.0, 2.5))) : '0';
      if (legend.current)
        legend.current.style.opacity = onScreen
          ? String(k(2.4, 2.9) * (1 - k(T.snap - 0.05, T.snap + 0.05)))
          : '0';
    },
    [run, words, f],
  );

  // The scroll: the first screen, the story's beats, then the page carrying on.
  useEffect(() => {
    const el = root.current;
    const apply = (p: number) => {
      const b = beatsAt(p, !live);
      Object.assign(director, b);
      if (p > 0) {
        if (run.current.playing) {
          run.current.playing = false;
          setPlaying(false);
          setWords(true);
        }
        director.s = b.rewind > 0 ? rewoundClock(b.rewind) : T.end;
      }
      const i = p > 0 ? beatIndex(p) : -1;
      setBeat(i);
      setHolds(b.back >= 1);
    };
    if (!el || !live) {
      // reduced motion: the story still follows the scroll, as stills
      const onScroll = () => {
        const story = el?.querySelector<HTMLElement>('[data-sn="story"]');
        if (!story) return;
        const r = story.getBoundingClientRect();
        run.current.story = Math.min(
          1,
          Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)),
        );
        apply(run.current.story);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      return () => window.removeEventListener('scroll', onScroll);
    }
    let stop = () => {};
    let gone = false;
    const cancel = whenIdle(() => {
      void import('./motion').then((m) => {
        if (gone) return;
        stop = m.startSnapMotion(el, {
          onHero: (p) => {
            run.current.hero = p;
          },
          onStory: (p) => {
            run.current.story = p;
            apply(p);
          },
          onAfter: (p) => {
            director.fade = p;
            if (shade.current) shade.current.style.opacity = String(p * 0.9);
          },
          onScrollTo: (fn) => {
            scrollTo.current = fn;
          },
        });
      });
    }, 300);
    return () => {
      gone = true;
      cancel();
      stop();
    };
  }, [live, run, i18n.resolvedLanguage]);

  // Pulling the spool, once it hangs on the new hook.
  useEffect(() => {
    if (!holds) {
      director.pull = 0;
      return;
    }
    let from: number | null = null;
    const control = (e: EventTarget | null) =>
      e instanceof Element && !!e.closest('a, button, input');
    const down = (e: PointerEvent) => {
      if (control(e.target)) return;
      from = e.clientY;
    };
    const move = (e: PointerEvent) => {
      if (from === null) return;
      director.pull = Math.min(1, Math.max(0, (e.clientY - from) / 260));
    };
    const up = () => {
      from = null;
      director.pull = 0;
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [holds]);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      director.px = (e.clientX / window.innerWidth) * 2 - 1;
      director.py = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);

  const replay = () => {
    scrollTo.current(0);
    director.s = 0;
    run.current.prev = 0;
    run.current.playing = live;
    setPlaying(live);
    setWords(!live);
  };
  const skip = () => {
    director.s = T.end;
    run.current.prev = T.end;
  };
  const toStory = () => {
    const el = root.current?.querySelector<HTMLElement>('[data-sn="story"]');
    if (el) scrollTo.current(el.offsetTop + window.innerHeight * 0.4);
  };

  const L = LOOKS[variant];
  const m0 = study?.asDrawn.metrics;
  const m1 = study?.pick.metrics;
  const beatKey = beat >= 0 ? BEATS[beat] : null;

  return (
    <div ref={root} className="sn-root relative min-h-dvh overflow-x-clip">
      <SkipLink />
      <div className="fixed inset-0 z-0" role="img" aria-label={t('snap.sceneLabel')}>
        {parts && (
          <Suspense fallback={null}>
            <SnapScene parts={parts} study={study} variant={variant} onFrame={onFrame} />
          </Suspense>
        )}
      </div>
      <div
        ref={shade}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] bg-[var(--sn-bg)] opacity-0"
      />
      <div ref={flash} aria-hidden="true" className="sn-flash" />

      <header className="fixed inset-x-0 top-0 z-30 flex items-center gap-2 px-4 py-3 sm:px-8">
        <a href={appHref('#')} className="sn-display mr-auto text-[1.9rem]">
          Layerwise
        </a>
        <div
          role="group"
          aria-label={t('snap.variant.label')}
          className="hidden items-center gap-1 md:flex"
        >
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={variant === v}
              className="sn-chip"
              onClick={() => setVariant(v)}
            >
              <span
                className="sn-swatch"
                style={{ '--swatch': `var(--sn-swatch-${v})` } as CSSProperties}
              />
              {t(`snap.variant.${v}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="sn-chip md:hidden"
          onClick={() => setVariant(VARIANTS[(VARIANTS.indexOf(variant) + 1) % VARIANTS.length])}
        >
          {t(`snap.variant.${variant}`)}
        </button>
        <button
          type="button"
          className="sn-chip"
          onClick={() => void i18n.changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')}
          aria-label={i18n.resolvedLanguage === 'pt' ? 'English' : 'Português'}
        >
          {i18n.resolvedLanguage === 'pt' ? 'EN' : 'PT'}
        </button>
        {accountsOn && (
          <a href={appHref('#signin')} className="sn-chip hidden sm:inline-flex">
            {t('account.signIn')}
          </a>
        )}
        <a
          href={appHref('#ask')}
          className="sn-btn !min-h-10 !px-4 !text-base hidden whitespace-nowrap sm:inline-flex"
          data-solid
        >
          {t('landing.open')}
        </a>
      </header>

      <main id="main" tabIndex={-1} className="relative z-[2]">
        {/* 1 · The film. */}
        <section data-sn="hero" className="relative h-dvh">
          <div className="pointer-events-none absolute top-20 left-4 sm:left-8">
            <p className="sn-mono sn-muted text-xs uppercase">{t('snap.kicker')}</p>
            <p className="sn-mono mt-2 text-xs">
              {t('snap.hud.test')} · {t('snap.hud.spool', { material: L.material })} · t{' '}
              <span ref={clock}>0.00 s</span>{' '}
              <span ref={slow} className="sn-accent opacity-0 transition-opacity">
                · {t('snap.hud.slow')}
              </span>
            </p>
          </div>
          <p
            ref={opening}
            aria-hidden="true"
            className="sn-display pointer-events-none absolute bottom-10 left-4 text-[clamp(2.6rem,6vw,6.5rem)] opacity-0 sm:left-8"
          >
            {t('snap.kicker')}
          </p>
          <ul
            ref={legend}
            aria-hidden="true"
            className="sn-mono pointer-events-none absolute bottom-10 left-4 space-y-2 text-sm uppercase opacity-0 sm:left-8"
          >
            <li>
              <span className="sn-accent">↑↑↑</span> {t('snap.hud.layers')}
            </li>
            <li>
              <span className="sn-accent">↓</span> {t('snap.hud.pull')}
            </li>
          </ul>
          {playing && (
            <button
              type="button"
              className="sn-chip absolute right-4 bottom-6 sm:right-8"
              onClick={skip}
            >
              {t('snap.skip')} →
            </button>
          )}
          <div
            className="absolute inset-x-4 bottom-8 max-w-3xl transition-[opacity,translate] duration-700 sm:left-8"
            style={{
              opacity: words ? 1 : 0,
              translate: words ? '0 0' : '0 24px',
              pointerEvents: words ? 'auto' : 'none',
            }}
            aria-hidden={!words}
          >
            <h1 className="sn-display text-[clamp(3.2rem,8.2vw,8.6rem)]">{t('snap.title')}</h1>
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-pretty">
              {t('snap.body')}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" className="sn-btn" data-solid onClick={toStory}>
                {t('snap.showWhy')} ↓
              </button>
              <button type="button" className="sn-btn" onClick={replay}>
                {t('snap.again')}
              </button>
            </div>
          </div>
        </section>

        {/* 2 · The story, pinned while the film explains itself. */}
        <section data-sn="story" className="relative h-[900vh]">
          <div className="sticky top-0 flex h-dvh flex-col justify-end px-4 pt-24 pb-8 sm:px-8 lg:justify-center">
            <div className="sn-panel max-w-md p-6 sm:p-7" aria-live="polite">
              {beatKey ? (
                <>
                  <p className="sn-mono sn-muted text-xs">
                    {t('snap.story.beat', { n: beat + 1, total: BEATS.length })}
                  </p>
                  <h2 className="sn-display mt-3 text-[clamp(2.2rem,3.6vw,3.6rem)]">
                    {beatKey === 'turn'
                      ? study
                        ? t('snap.story.turn.title', { count: study.tried })
                        : t('snap.story.turn.waiting')
                      : t(`snap.story.${beatKey}.title`)}
                  </h2>
                  <p className="mt-4 leading-relaxed">{t(`snap.story.${beatKey}.body`)}</p>
                  {(beatKey === 'turn' || beatKey === 'print') && m0 && m1 && (
                    <table className="sn-mono mt-5 w-full text-left text-sm">
                      <thead className="sn-muted text-xs">
                        <tr>
                          <th className="py-1 font-normal" />
                          <th className="py-1 font-normal">{t('snap.story.drawn')}</th>
                          <th className="py-1 font-normal">{t('snap.story.pick')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            [
                              t('landing.readout.support'),
                              (m: typeof m0) => `${f.one(m.supportVolume / 1000)} cm³`,
                            ],
                            [
                              t('landing.readout.height'),
                              (m: typeof m0) => `${f.int(m.buildHeight)} mm`,
                            ],
                            [
                              t('metrics.loadAcrossLayers'),
                              (m: typeof m0) => `${f.int(m.loadAcrossLayers * 100)}%`,
                            ],
                          ] as const
                        ).map(([label, fmt]) => (
                          <tr key={label} className="sn-line border-t">
                            <th className="sn-muted py-2 pr-3 font-normal">{label}</th>
                            <td className="py-2">{fmt(m0)}</td>
                            <td className="sn-accent py-2">{fmt(m1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {beatKey === 'back' && study && (
                    <ul className="mt-4 space-y-1.5">
                      {study.pick.reasons.slice(0, 3).map((r) => (
                        <li key={r.code} className="flex gap-2.5">
                          <span aria-hidden="true" className="sn-good">
                            ✓
                          </span>
                          {f.reason(r)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {beatKey === 'back' && holds && (
                    <p className="sn-mono sn-accent mt-5 text-xs uppercase">
                      ↓ {t('snap.story.pull')}
                    </p>
                  )}
                  {beatKey === 'turn' && study && (
                    <p className="sn-mono sn-muted mt-4 text-xs">
                      {t('showpieces.tried', { count: study.tried, ms: f.int(study.ms) })}
                    </p>
                  )}
                </>
              ) : (
                <p className="sn-muted">{t('snap.story.inspect.title')}</p>
              )}
            </div>
            <ol aria-hidden="true" className="mt-4 flex max-w-md gap-1.5">
              {BEATS.map((b, i) => (
                <li
                  key={b}
                  className="h-1 flex-1"
                  style={{ background: i <= beat ? 'var(--sn-accent)' : 'var(--sn-line)' }}
                />
              ))}
            </ol>
          </div>
        </section>

        {/* 3 · How I'd do it with yours. */}
        <section data-sn="after" className="relative px-4 pt-[16vh] pb-[10vh] sm:px-8">
          <h2 data-sn-rise className="sn-display max-w-5xl text-[clamp(3rem,7vw,7.5rem)]">
            {t('snap.how.title')}
          </h2>
          <ol className="mt-14 grid gap-px bg-[var(--sn-line)] md:grid-cols-3">
            {(['one', 'two', 'three'] as const).map((k, i) => (
              <li key={k} className="bg-[var(--sn-bg)] p-7 pb-10">
                <p className="sn-display sn-accent text-[5.5rem]">{i + 1}</p>
                <h3 className="sn-display mt-4 text-4xl">{t(`snap.how.${k}.title`)}</h3>
                <p className="sn-muted mt-3 leading-relaxed">{t(`snap.how.${k}.body`)}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-wrap gap-3">
            <a href={appHref('#ask')} className="sn-btn" data-solid>
              {t('landing.open')}
            </a>
            <a href={hookHref()} className="sn-btn">
              {t('snap.openHook')}
            </a>
          </div>
        </section>

        {/* 4 · What you take, what stays here, the ways in. */}
        <section className="relative px-4 py-[10vh] sm:px-8">
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <h2 data-sn-rise className="sn-display text-[clamp(2.6rem,5vw,5rem)]">
                {t('landing.output.title')}
              </h2>
              <ul className="mt-8">
                {(['file', 'cut', 'report'] as const).map((k) => (
                  <li key={k} className="sn-line border-t py-5">
                    <p className="sn-display text-3xl">{t(`landing.output.${k}.title`)}</p>
                    <p className="sn-muted mt-2 leading-relaxed">{t(`landing.output.${k}.body`)}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="sn-display text-[clamp(2rem,3.4vw,3.4rem)] !normal-case !leading-[1.02]">
                {t('landing.privacy.text')}
              </p>
              <p className="sn-muted mt-5 max-w-[56ch]">
                {t('landing.privacy.small')}{' '}
                <a href={appHref('#privacy')} className="sn-link">
                  {t('landing.privacy.link')}
                </a>
              </p>
              <h2 className="sn-display mt-14 text-4xl">{t('landing.ways.title')}</h2>
              <ul className="mt-4">
                {(
                  [
                    ['browser', '#ask'],
                    ['chat', '#claude'],
                    ['shop', '#shop'],
                  ] as const
                ).map(([k, href]) => (
                  <li key={k} className="sn-line border-t py-4">
                    <a
                      href={appHref(href)}
                      className="group flex items-baseline justify-between gap-4"
                    >
                      <span className="sn-display text-3xl group-hover:text-[var(--sn-accent)]">
                        {t(`landing.ways.${k}.title`)}
                      </span>
                      <span className="sn-mono sn-muted text-xs">
                        {t(`landing.ways.${k}.link`)} →
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 5 · Your part. */}
        <section className="relative px-4 pt-[10vh] pb-10 sm:px-8">
          <h2 data-sn-rise className="sn-display text-[clamp(3.4rem,10vw,10rem)]">
            {t('landing.final.title')}
          </h2>
          <p className="sn-muted mt-4 max-w-[46ch] text-lg">{t('landing.final.body')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              className="sn-btn"
              data-solid
              onClick={() => fileInput.current?.click()}
            >
              {t('home.openFile')}
            </button>
            <a href={appHref('#try=shelfBracket')} className="sn-btn">
              {t('landing.final.sample')}
            </a>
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
          <footer className="sn-line sn-mono sn-muted mt-20 flex flex-wrap justify-between gap-4 border-t pt-5 text-xs">
            <span>{t('snap.footer')}</span>
            <span>{t('footer.license')}</span>
          </footer>
        </section>
      </main>

      {dragging && (
        <div
          className="pointer-events-none fixed inset-0 z-40 grid place-items-center"
          style={{ background: 'color-mix(in oklab, var(--sn-bg) 88%, transparent)' }}
        >
          <p className="sn-display sn-accent text-[clamp(3rem,8vw,8rem)]">{t('home.dropNow')}</p>
        </div>
      )}
    </div>
  );
}
