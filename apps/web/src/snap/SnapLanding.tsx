/**
 * The landing page. It says what Layerwise does in one line, then shows it on film: a spool
 * hanger, printed the way it was drawn, holds a 1 kg spool; the layer under the fillets turns
 * milky, a crack runs across the shank, and it lets go, in slow motion. The film plays on your
 * first visit only (Watch it again brings it back). Scrolling explains: the break up close, time
 * running back, why (the layers in x-ray, the pull), the engine turning it (every pose it tried,
 * round it), the same hook printed again on its side, the spool back on it: it holds, pull it and
 * see. Then your turn (lay it any way I tried), and how I'd do the same with your part.
 *
 * Every number comes from the real engine, run once by `pnpm showroom` (film.json); the break is
 * a simulation and says so. The 3D follows the site's theme: Studio (light) or Workshop (dark).
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
import { recipeLink } from '@layerwise/cut';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appHref, appUrl } from '../account/index';
import { SkipLink } from '../components/AppHeader';
import { handOver, useFileDrop } from '../lib/fileDrop';
import { useFormat } from '../lib/format';
import { whenIdle } from '../lib/whenIdle';
import '../styles/snap.css';
import { useTheme } from '../theme';
import { IMPACT, rate, smooth, span, T } from './clock';
import { director } from './director';
import { FILM } from './filmData';
import { hookRecipe } from './hook';
import { lookFor } from './looks';
import { SnapHeader } from './SnapHeader';
import { beatIndex, beatsAt, BEATS, rewoundClock } from './story';
import { YourTurn } from './YourTurn';

const SnapScene = lazy(() => import('./Scene'));
/** When the words come up over the film: a beat after the spool comes to rest. */
const WORDS_AT = T.snap + IMPACT + 1.6;
/** The film plays on a first visit; after that the page opens on its last frame. */
const SEEN = 'lw-snap-seen';
const seenBefore = () => {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // Storage blocked: it plays again next time.
  }
};
/** How far your turn is on screen, from its section's scroll progress (top enters → bottom leaves). */
const playAt = (p: number) => smooth(span(p, 0.12, 0.3)) * (1 - smooth(span(p, 0.72, 0.92)));
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DRAWN = FILM.poses[FILM.asDrawn];
const PICK = FILM.poses[FILM.pick];

/** The tool, with the hook open in it (the same link Claude gives in the chat). */
const hookHref = () => recipeLink(appUrl, hookRecipe());

export function SnapLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const { theme } = useTheme();
  const dragging = useFileDrop(handOver);
  const [live] = useState(() => !prefersReducedMotion());
  const root = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const slow = useRef<HTMLSpanElement>(null);
  const opening = useRef<HTMLParagraphElement>(null);
  const legend = useRef<HTMLUListElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollTo = useRef<(y: number) => void>((y) =>
    window.scrollTo({ top: y, behavior: 'smooth' }),
  );
  // while building the page: ?at=4.1 holds the film at that second
  const [at] = useState(() => {
    const v = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('at') : null;
    return v === null ? null : Number(v);
  });
  const [film] = useState(() => live && at === null && !seenBefore());
  const [words, setWords] = useState(!film && (at === null || at >= WORDS_AT));
  const [playing, setPlaying] = useState(film);
  const [scene, setScene] = useState(false);
  const [shown, setShown] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [holds, setHolds] = useState(false);
  const [choice, setChoice] = useState(FILM.asDrawn);
  // what the frame loop and the scroll share, outside React; `pace` times the first frames of a
  // film that started by itself
  const run = useRef({ hero: 0, story: 0, playing: film, prev: 0, pace: film ? [] : null } as {
    hero: number;
    story: number;
    playing: boolean;
    prev: number;
    pace: number[] | null;
  });

  // The 3D after first paint: the words are on screen before three.js loads.
  useEffect(() => whenIdle(() => setScene(true), 100), []);

  useEffect(() => {
    director.live = live;
    director.s = at ?? (film ? 0 : T.end);
    director.choice = FILM.asDrawn;
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => {
      director.wide = mq.matches;
    };
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [live, at, film]);

  const finish = useCallback(() => {
    run.current.playing = false;
    setPlaying(false);
    setWords(true);
    markSeen();
  }, []);

  // The film's clock, run by the scene every frame while the first screen plays it. True while
  // the film runs: the scene keeps drawing; otherwise it draws only when something changes.
  const onFrame = useCallback(
    (dt: number, real: number) => {
      const d = director;
      // A device that can't keep the film moving gets its last frame, not a slideshow (the
      // first frames compile shaders, so they don't count). Watch it again still plays it.
      const pace = run.current.pace;
      if (run.current.playing && pace && pace.length < 24) {
        pace.push(real);
        if (pace.length === 24) {
          const later = pace.slice(6).sort((a, b) => a - b);
          if (later[Math.floor(later.length / 2)] > 0.07) {
            d.s = T.end;
            run.current.prev = T.end;
            finish();
          }
        }
      }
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
        if (d.s >= T.end) finish();
      }
      if (clock.current) clock.current.textContent = `${f.two(Math.max(0, d.s))} s`;
      if (slow.current)
        slow.current.style.opacity = run.current.playing && rate(d.s) < 0.6 ? '1' : '0';
      // the opening line, then what to watch while the layer takes the strain
      const onScreen = run.current.playing && run.current.story === 0;
      const k = (a: number, b: number) => Math.max(0, Math.min(1, (d.s - a) / (b - a)));
      if (opening.current)
        opening.current.style.opacity = onScreen ? String(k(0.2, 0.8) * (1 - k(2.0, 2.5))) : '0';
      if (legend.current)
        legend.current.style.opacity = onScreen
          ? String(k(2.4, 2.9) * (1 - k(T.snap - 0.05, T.snap + 0.05)))
          : '0';
      // while the camera is in close on the break, the headline steps back
      if (intro.current)
        intro.current.style.opacity = onScreen
          ? String(1 - 0.82 * k(2.5, 3.2) * (1 - k(4.15, 4.7)))
          : '1';
      return run.current.playing;
    },
    [run, words, f, finish],
  );

  // The scroll: the first screen, the story's beats, your turn, then the page carrying on.
  useEffect(() => {
    const el = root.current;
    const story = (p: number) => {
      const b = beatsAt(p, !live);
      Object.assign(director, b);
      if (p > 0) {
        if (run.current.playing) finish();
        director.s = b.rewind > 0 ? rewoundClock(b.rewind) : T.end;
      }
      setBeat(p > 0 ? beatIndex(p) : -1);
      setHolds(b.back >= 1);
    };
    if (!el || !live) {
      // reduced motion: the story and your turn still follow the scroll, as stills
      const progress = (sel: string, enter: boolean) => {
        const s = el?.querySelector<HTMLElement>(sel);
        if (!s) return 0;
        const r = s.getBoundingClientRect();
        const h = window.innerHeight;
        return enter
          ? Math.min(1, Math.max(0, (h - r.top) / (r.height + h)))
          : Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - h)));
      };
      const onScroll = () => {
        run.current.story = progress('[data-sn="story"]', false);
        story(run.current.story);
        director.play = playAt(progress('[data-sn="play"]', true)) > 0.5 ? 1 : 0;
      };
      onScroll();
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
            story(p);
          },
          onPlay: (p) => {
            director.play = playAt(p);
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
  }, [live, run, finish, i18n.resolvedLanguage]);

  // Pulling the spool, once it hangs on the new hook.
  useEffect(() => {
    if (!holds) {
      director.pull = 0;
      return;
    }
    let from: number | null = null;
    const control = (e: EventTarget | null) =>
      e instanceof Element && !!e.closest('a, button, input, label, [data-ui]');
    const down = (e: PointerEvent) => {
      if (control(e.target) || director.play > 0.3) return;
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

  const choose = useCallback((i: number) => {
    director.choice = i;
    setChoice(i);
  }, []);
  const ready = useCallback(() => setShown(true), []);
  // without a GPU the film that started by itself goes to its last frame (Watch it again plays it)
  const software = useCallback(() => {
    if (!run.current.playing || !run.current.pace) return;
    director.s = T.end;
    run.current.prev = T.end;
    finish();
  }, [finish]);

  const replay = () => {
    scrollTo.current(0);
    director.s = 0;
    run.current.prev = 0;
    run.current.pace = null;
    run.current.playing = live;
    setPlaying(live);
    setWords(!live);
  };
  const skip = () => {
    director.s = T.end;
    run.current.prev = T.end;
    finish();
  };
  const toStory = () => {
    const el = root.current?.querySelector<HTMLElement>('[data-sn="story"]');
    if (el) scrollTo.current(el.offsetTop + window.innerHeight * 0.4);
  };

  const beatKey = beat >= 0 ? BEATS[beat] : null;
  const rows = [
    [t('landing.readout.support'), (p: typeof DRAWN) => `${f.one(p.support / 1000)} cm³`],
    [t('landing.readout.height'), (p: typeof DRAWN) => `${f.int(p.height)} mm`],
    [t('metrics.loadAcrossLayers'), (p: typeof DRAWN) => `${f.int(p.across * 100)}%`],
    [t('snap.play.strength'), (p: typeof DRAWN) => `${f.int(p.strength)} MPa`],
  ] as const;

  return (
    <div ref={root} className="sn-root relative min-h-dvh overflow-x-clip">
      <SkipLink />
      <div
        className="sn-stage fixed inset-0 z-0"
        data-shown={shown}
        role="img"
        aria-label={t('snap.sceneLabel')}
      >
        {scene && (
          <Suspense fallback={null}>
            <SnapScene
              look={lookFor(theme)}
              onFrame={onFrame}
              onChoose={choose}
              onReady={ready}
              onSoftware={software}
            />
          </Suspense>
        )}
      </div>
      <div
        ref={shade}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] bg-[var(--sn-bg)] opacity-0"
      />
      <div ref={flash} aria-hidden="true" className="sn-flash" />

      <SnapHeader />

      <main id="main" tabIndex={-1} className="relative z-[2]">
        {/* 1 · What I do, and the film that shows it. */}
        <section data-sn="hero" className="relative h-dvh">
          <div aria-hidden="true" className="sn-scrim sn-scrim--top" />
          <div
            aria-hidden="true"
            className="sn-scrim sn-scrim--bottom"
            style={{ opacity: words ? 1 : 0 }}
          />
          <div className="absolute inset-x-4 top-[4.5rem] sm:top-24 sm:left-8 lg:right-auto lg:max-w-[40rem]">
            <div ref={intro}>
              <h1 className="sn-display text-[clamp(2.4rem,5.3vw,5.6rem)] text-balance">
                {t('snap.title')}
              </h1>
              <ul className="sn-mono mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs uppercase">
                {(['free', 'install', 'slicers'] as const).map((k, i) => (
                  <li key={k} className={i === 0 ? 'sn-accent-ink' : 'sn-muted'}>
                    {t(`landing.facts.${k}`)}
                  </li>
                ))}
              </ul>
            </div>
            <p className="sn-mono sn-muted pointer-events-none mt-6 text-xs uppercase">
              {t('snap.hud.test')} · {t('snap.hud.spool', { material: 'PLA' })} · t{' '}
              <span ref={clock}>0.00 s</span>{' '}
              <span ref={slow} className="sn-accent-ink opacity-0 transition-opacity">
                · {t('snap.hud.slow')}
              </span>
            </p>
          </div>
          <p
            ref={opening}
            aria-hidden="true"
            className="sn-display pointer-events-none absolute bottom-10 left-4 text-[clamp(2rem,4.4vw,4.4rem)] opacity-0 sm:left-8"
          >
            {t('snap.kicker')}
          </p>
          <ul
            ref={legend}
            aria-hidden="true"
            className="sn-mono pointer-events-none absolute bottom-10 left-4 space-y-2 text-sm uppercase opacity-0 sm:left-8"
          >
            <li>
              <span className="sn-accent-ink">↑↑↑</span> {t('snap.hud.layers')}
            </li>
            <li>
              <span className="sn-accent-ink">↓</span> {t('snap.hud.pull')}
            </li>
          </ul>
          {playing ? (
            <button
              type="button"
              className="sn-chip absolute right-4 bottom-6 sm:right-8"
              onClick={skip}
            >
              {t('snap.skip')} →
            </button>
          ) : (
            live && (
              <button
                type="button"
                className="sn-chip absolute right-4 bottom-6 hidden sm:right-8 sm:inline-flex"
                onClick={replay}
              >
                ↺ {t('snap.again')}
              </button>
            )
          )}
          <div
            className="absolute inset-x-4 bottom-8 max-w-2xl transition-[opacity,translate] duration-700 sm:left-8"
            style={{
              opacity: words ? 1 : 0,
              translate: words ? '0 0' : '0 24px',
            }}
            inert={!words}
          >
            <p className="sn-display sn-accent-ink text-[clamp(1.9rem,3.4vw,3.4rem)]">
              {t('snap.verdict')}
            </p>
            <p className="mt-4 max-w-[54ch] text-lg leading-relaxed text-pretty">
              {t('snap.body')}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="sn-btn" data-solid onClick={toStory}>
                {t('snap.showWhy')} ↓
              </button>
              <a href={appHref('#ask')} className="sn-btn">
                {t('landing.open')}
              </a>
            </div>
          </div>
        </section>

        {/* 2 · The story, pinned while the film explains itself. */}
        <section data-sn="story" className="relative h-[900vh]">
          <div className="sticky top-0 flex h-dvh flex-col justify-end px-4 pt-24 pb-8 sm:px-8 lg:justify-center">
            <div data-ui className="sn-panel max-w-md p-6 sm:p-7" aria-live="polite">
              {beatKey ? (
                <>
                  <p className="sn-mono sn-muted text-xs">
                    {t('snap.story.beat', { n: beat + 1, total: BEATS.length })}
                  </p>
                  <h2 className="sn-display mt-3 text-[clamp(2.2rem,3.6vw,3.6rem)]">
                    {beatKey === 'turn'
                      ? t('snap.story.turn.title', { count: FILM.poses.length })
                      : t(`snap.story.${beatKey}.title`)}
                  </h2>
                  <p className="mt-4 leading-relaxed">{t(`snap.story.${beatKey}.body`)}</p>
                  {beatKey === 'why' && (
                    <p className="sn-mono sn-muted mt-4 text-xs leading-relaxed">
                      {t('snap.story.why.estimate', {
                        stress: f.int(FILM.stress),
                        along: f.int(PICK.strength),
                        across: f.int(DRAWN.strength),
                      })}
                    </p>
                  )}
                  {(beatKey === 'turn' || beatKey === 'print') && (
                    <table className="sn-mono mt-5 w-full text-left text-sm">
                      <thead className="sn-muted text-xs">
                        <tr>
                          <th className="py-1 font-normal" />
                          <th className="py-1 font-normal">{t('snap.story.drawn')}</th>
                          <th className="py-1 font-normal">{t('snap.story.pick')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(([label, fmt]) => (
                          <tr key={label} className="sn-line border-t">
                            <th className="sn-muted py-2 pr-3 font-normal">{label}</th>
                            <td className="py-2">{fmt(DRAWN)}</td>
                            <td className="sn-accent-ink py-2">{fmt(PICK)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {beatKey === 'back' && (
                    <ul className="mt-4 space-y-1.5">
                      {FILM.reasons.slice(0, 3).map((r) => (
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
                    <p className="sn-mono sn-accent-ink mt-5 text-xs uppercase">
                      ↓ {t('snap.story.pull')}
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

        {/* 3 · Your turn: lay the hook any way I tried. */}
        <section data-sn="play" className="relative h-[220vh] touch-pan-y select-none">
          <div className="sticky top-0 flex h-dvh flex-col justify-end px-3 pt-20 pb-3 sm:px-8 sm:pb-6 lg:justify-start lg:pt-24">
            <div className="max-w-md">
              <YourTurn choice={choice} onChoose={choose} />
            </div>
          </div>
        </section>

        {/* 4 · How I'd do it with yours. */}
        <section data-sn="after" className="relative px-4 pt-[16vh] pb-[10vh] sm:px-8">
          <h2 data-sn-rise className="sn-display max-w-5xl text-[clamp(3rem,7vw,7.5rem)]">
            {t('snap.how.title')}
          </h2>
          <ol className="mt-14 grid gap-px bg-[var(--sn-line)] md:grid-cols-3">
            {(['one', 'two', 'three'] as const).map((k, i) => (
              <li key={k} className="bg-[var(--sn-bg)] p-7 pb-10">
                <p className="sn-display sn-accent-ink text-[5.5rem]">{i + 1}</p>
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

        {/* 5 · What you take, what stays here, the ways in. */}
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
                      <span className="sn-display text-3xl group-hover:text-[var(--sn-accent-ink)]">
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

        {/* 6 · Your part. */}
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
            aria-label={t('home.openFile')}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handOver(file);
            }}
          />
          <footer className="sn-line sn-mono sn-muted mt-20 flex flex-wrap items-baseline justify-between gap-4 border-t pt-5 text-xs">
            <span className="sn-display text-2xl text-[var(--sn-fg)]">Layerwise</span>
            <a href={appHref('#privacy')} className="sn-link">
              {t('landing.privacy.link')}
            </a>
            <span>{t('footer.license')}</span>
          </footer>
        </section>
      </main>

      {dragging && (
        <div
          className="pointer-events-none fixed inset-0 z-40 grid place-items-center"
          style={{ background: 'color-mix(in oklab, var(--sn-bg) 88%, transparent)' }}
        >
          <p className="sn-display sn-accent-ink text-[clamp(3rem,8vw,8rem)]">
            {t('home.dropNow')}
          </p>
        </div>
      )}
    </div>
  );
}
