/**
 * Molten (claude/design-molten): the landing page as a foundry at night. One WebGL scene behind
 * everything (Scene.tsx): a NEMA 17 mount is built from its recipe and printed live, then the
 * engine studies it for real while you scroll; a ring of hard showpieces prints itself in; a lamp
 * shade prints under the last screen. The pointer is the nozzle (filament.ts) and a lamp; drag
 * anywhere to turn the bed. Three moods: Ember, Chrome, Silk.
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
import gsap from 'gsap';
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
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
import type { ShowpieceId } from '../showpieces/recipes';
import '../styles/molten.css';
import { director } from './director';
import { RING_IDS } from './ring';
import { startFilament } from './filament';
import { finePointer, prefersReducedMotion, useVariant } from './variant';

const MoltenScene = lazy(() => import('./Scene'));
const VARIANTS = ['ember', 'chrome', 'silk'] as const;
const ORDER: ShowpieceId[] = ['nemaMount', ...RING_IDS.filter((id) => id !== 'nemaMount')];

/** Letters as spans, for the type that leans to the pointer; the words stay readable. */
function Pressed({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" data-mo-press>
        {text.split(/(\s+)/).map((word, i) =>
          word.trim() ? (
            <span key={i} className="inline-block whitespace-nowrap">
              {[...word].map((ch, j) => (
                <span key={j} className="mo-ch">
                  {ch}
                </span>
              ))}
            </span>
          ) : (
            ' '
          ),
        )}
      </span>
    </>
  );
}

export function MoltenLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [variant, setVariant] = useVariant('lw-molten', VARIANTS);
  const dragging = useFileDrop(handOver);
  const root = useRef<HTMLDivElement>(null);
  const filament = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollTo = useRef<(y: number) => void>((y) =>
    window.scrollTo({ top: y, behavior: 'smooth' }),
  );
  const [reduced] = useState(prefersReducedMotion);
  const [pieces, setPieces] = useState<Partial<Record<ShowpieceId, BuiltPiece>>>({});
  const [study, setStudy] = useState<Study | null>(null);
  const [scene, setScene] = useState(false);
  const [front, setFront] = useState(0);
  const [step, setStep] = useState(0);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const readout = useRef<HTMLDivElement>(null);
  const counter = useRef<HTMLSpanElement>(null);

  // Build the parts in the engine worker: the hero first, then its study, then the ring.
  useEffect(() => {
    let gone = false;
    const cancel = whenIdle(() => {
      void (async () => {
        for (const id of ORDER) {
          const piece = await buildShowpiece(id).catch(() => null);
          if (gone) return;
          if (piece) setPieces((p) => ({ ...p, [id]: piece }));
          if (id === 'nemaMount') {
            setScene(true);
            void studyShowpiece('nemaMount')
              .then((s) => !gone && setStudy(s))
              .catch(() => undefined);
          }
        }
      })();
    }, 300);
    return () => {
      gone = true;
      cancel();
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // The motion, after first paint; nothing moves by itself with reduced motion.
  useEffect(() => {
    director.live = !reduced;
    director.onFront = setFront;
    const el = root.current;
    if (!el || reduced) return;
    let stop = () => {};
    let stopFilament = () => {};
    let gone = false;
    const cancel = whenIdle(() => {
      void import('./motion').then((m) => {
        if (gone) return;
        stop = m.startMolten(el, (fn) => {
          scrollTo.current = fn;
        });
      });
      if (finePointer() && filament.current) stopFilament = startFilament(filament.current);
    }, 400);
    return () => {
      gone = true;
      cancel();
      stop();
      stopFilament();
      director.onFront = null;
    };
  }, [reduced, i18n.resolvedLanguage]);

  // The readouts follow the scene: the print's Z and layer, the study's step, the count.
  useEffect(() => {
    let raf = 0;
    let lastStep = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const z = director.printZ;
      if (readout.current) {
        readout.current.dataset.z = z.toFixed(2);
        const layer = Math.round(z / 0.2);
        const total = Math.max(1, Math.round(director.printHeight / 0.2));
        readout.current.querySelector('[data-z]')!.textContent = z.toFixed(2);
        readout.current.querySelector('[data-layer]')!.textContent = `${layer} / ${total}`;
      }
      const s = director.study;
      const nowStep = reduced ? (s < 0.33 ? 0 : s < 0.66 ? 1 : 2) : s < 0.27 ? 0 : s < 0.6 ? 1 : 2;
      if (nowStep !== lastStep) {
        lastStep = nowStep;
        setStep(nowStep);
      }
      if (counter.current && study) {
        const k = Math.min(1, Math.max(0, (s - 0.28) / 0.3));
        counter.current.textContent = f.int(Math.round(study.tried * (reduced ? 1 : k)));
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [study, reduced, f]);

  const spinBy = (n: number) => {
    gsap.to(director, {
      spin: director.spin - (n * Math.PI * 2) / RING_IDS.length / 0.6,
      duration: reduced ? 0 : 0.9,
      ease: 'power3.out',
    });
  };

  const pose = step === 2 ? study?.pick : study?.asDrawn;
  const m = pose?.metrics;
  const frontId = RING_IDS[front];
  const privacy = t('landing.privacy.text');

  return (
    <div ref={root} className="mo-root relative min-h-dvh overflow-x-clip">
      <SkipLink />
      <div className="fixed inset-0 z-0">
        {scene && (
          <Suspense fallback={null}>
            <MoltenScene
              pieces={pieces}
              study={study}
              variant={variant}
              wide={wide}
              effects={!reduced && !window.location.search.includes('nofx')}
            />
          </Suspense>
        )}
      </div>
      <canvas
        ref={filament}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] size-full"
      />

      <header className="fixed inset-x-0 top-0 z-30 flex items-center gap-2 px-4 py-4 sm:px-8">
        <a
          href={appHref('#')}
          className="mo-display mr-auto text-xl tracking-[-0.03em]"
          style={{ fontStretch: '110%' }}
        >
          Layerwise
        </a>
        {/* The mood switcher. */}
        <div
          role="group"
          aria-label={t('molten.variant.label')}
          className="mo-panel mr-2 hidden items-center gap-0.5 rounded-full p-1 lg:flex"
        >
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={variant === v}
              className="mo-chip !border-transparent"
              onClick={() => setVariant(v)}
            >
              <span
                className="mo-swatch"
                style={{ '--swatch': `var(--mo-swatch-${v})` } as CSSProperties}
              />
              {t(`molten.variant.${v}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="mo-chip lg:hidden"
          aria-label={t('molten.variant.label')}
          onClick={() => setVariant(VARIANTS[(VARIANTS.indexOf(variant) + 1) % VARIANTS.length])}
        >
          <span
            className="mo-swatch"
            style={{ '--swatch': `var(--mo-swatch-${variant})` } as CSSProperties}
          />
          {t(`molten.variant.${variant}`)}
        </button>
        <a href={appHref('#claude')} className="mo-link hidden px-2 text-sm md:inline">
          {t('landing.ways.chat.title')}
        </a>
        {accountsOn && (
          <a href={appHref('#signin')} className="mo-link px-2 text-sm">
            {t('account.signIn')}
          </a>
        )}
        <button
          type="button"
          className="mo-chip mo-mono uppercase"
          onClick={() => void i18n.changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')}
          aria-label={i18n.resolvedLanguage === 'pt' ? 'English' : 'Português'}
        >
          {i18n.resolvedLanguage === 'pt' ? 'EN' : 'PT'}
        </button>
        <a href={appHref('#ask')} className="mo-btn !min-h-10 !px-4 text-sm" data-solid>
          {t('landing.open')}
        </a>
      </header>

      <main id="main" tabIndex={-1} className="relative z-[2]">
        {/* 1 · The first screen: the part prints while you read. */}
        <section
          data-mo="hero"
          className="relative flex min-h-dvh flex-col justify-end px-4 pt-28 pb-10 sm:px-8"
        >
          <p className="mo-mono mo-muted mb-6 text-xs uppercase">{t('molten.hero.kicker')}</p>
          <h1 className="mo-display text-[clamp(3rem,7.4vw,9.25rem)]">
            <span className="block">
              <Pressed text={t('landing.title1')} />
            </span>
            <span className="mo-outline block">
              <Pressed text={t('landing.title2')} />
            </span>
          </h1>
          <div className="mt-10 flex flex-wrap items-end gap-x-12 gap-y-6">
            <p className="mo-muted max-w-[44ch] text-lg leading-relaxed text-pretty">
              {t('landing.subtitle')}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <a href={appHref('#ask')} className="mo-btn" data-solid>
                {t('landing.open')}
              </a>
              <button
                type="button"
                className="mo-btn"
                onClick={() => {
                  const el = root.current?.querySelector<HTMLElement>('[data-mo="study"]');
                  if (el) scrollTo.current(el.offsetTop);
                }}
              >
                {t('landing.watch')} <span aria-hidden="true">↓</span>
              </button>
            </div>
          </div>
          <ul className="mo-mono mo-subtle mt-8 flex flex-wrap gap-x-6 gap-y-1 text-xs">
            <li>{t('landing.facts.free')}</li>
            <li>{t('landing.facts.install')}</li>
            <li>{t('landing.facts.slicers')}</li>
          </ul>

          <div
            ref={readout}
            className="mo-panel mo-mono absolute top-24 right-4 hidden w-60 rounded-2xl p-4 text-xs sm:right-8 md:block"
            aria-hidden="true"
          >
            <p className="mo-subtle mb-3 leading-snug">{t('molten.hero.part')}</p>
            <dl className="grid grid-cols-2 gap-y-2">
              <dt className="mo-subtle">Z</dt>
              <dd className="text-right">
                <span data-z>0.00</span> mm
              </dd>
              <dt className="mo-subtle">{t('molten.hero.layer')}</dt>
              <dd className="text-right" data-layer>
                0 / 0
              </dd>
              <dt className="mo-subtle">{t('molten.hero.nozzle')}</dt>
              <dd className="mo-hot text-right">240 °C</dd>
              <dt className="mo-subtle">{t('molten.hero.bed')}</dt>
              <dd className="text-right">80 °C</dd>
            </dl>
            {!pieces.nemaMount && <p className="mo-hot mt-3">{t('showpieces.building')}</p>}
            <p className="mo-subtle mt-3 hidden lg:block">{t('molten.hero.drag')}</p>
          </div>
        </section>

        {/* 2 · The study: as drawn, every way up, my pick. Pinned while the scene works. */}
        <section data-mo="study" className="relative h-[420vh]">
          <div className="sticky top-0 flex h-dvh flex-col justify-between px-4 pt-28 pb-10 sm:px-8">
            <div className="max-w-xl">
              <p className="mo-mono mo-hot mb-5 text-xs uppercase">{t('molten.study.kicker')}</p>
              <ol className="relative">
                {[
                  [t('molten.study.drawn'), t('molten.study.drawnBody')],
                  [t('molten.study.search'), t('molten.study.searchBody')],
                  [t('molten.study.pick'), t('molten.study.pickBody')],
                ].map(([title, body], i) => (
                  <li
                    key={i}
                    className="transition-[opacity,translate] duration-500"
                    style={{
                      opacity: step === i ? 1 : 0,
                      translate: step === i ? '0 0' : `0 ${(i - step) * 24}px`,
                      position: i === 0 ? 'relative' : 'absolute',
                      inset: i === 0 ? undefined : '0 0 auto 0',
                    }}
                    aria-hidden={step !== i}
                  >
                    <p className="mo-mono mo-subtle mb-2 text-xs">0{i + 1} / 03</p>
                    <h2 className="mo-display text-[clamp(2.6rem,5.6vw,6rem)]">{title}</h2>
                    <p className="mo-muted mt-5 max-w-[42ch] text-lg leading-relaxed">{body}</p>
                    {i === 2 && study && (
                      <ul className="mt-5 space-y-1.5">
                        {study.pick.reasons.slice(0, 3).map((r) => (
                          <li key={r.code} className="flex gap-3 text-base">
                            <span aria-hidden="true" className="mo-hot">
                              ▬
                            </span>
                            {f.reason(r)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </div>

            <dl className="mo-line grid max-w-4xl grid-cols-2 gap-6 border-t pt-6 sm:grid-cols-4">
              {(
                [
                  [t('landing.readout.support'), m ? f.one(m.supportVolume / 1000) : '–', 'cm³'],
                  [t('landing.readout.height'), m ? f.int(m.buildHeight) : '–', 'mm'],
                  [t('metrics.loadAcrossLayers'), m ? f.int(m.loadAcrossLayers * 100) : '–', '%'],
                ] as const
              ).map(([label, value, unit]) => (
                <div key={label}>
                  <dt className="mo-subtle text-sm">{label}</dt>
                  <dd
                    className="mo-display mt-2 text-[clamp(2rem,4vw,3.75rem)]"
                    style={{ fontStretch: '100%' }}
                  >
                    {value}
                    <span className="mo-mono mo-subtle ml-1.5 text-sm">{unit}</span>
                  </dd>
                </div>
              ))}
              <div>
                <dt className="mo-subtle text-sm">{t('landing.readout.tried')}</dt>
                <dd
                  className="mo-display mo-hot mt-2 text-[clamp(2rem,4vw,3.75rem)]"
                  style={{ fontStretch: '100%' }}
                >
                  <span ref={counter}>{study ? '0' : '…'}</span>
                </dd>
              </div>
              <p className="mo-mono mo-subtle col-span-full text-xs" aria-live="polite">
                {study
                  ? t('showpieces.tried', { count: study.tried, ms: f.int(study.ms) })
                  : t('molten.study.waiting')}
              </p>
            </dl>
          </div>
        </section>

        {/* 3 · The ring of showpieces. */}
        <section data-mo="ring" className="relative h-[260vh]">
          <div className="sticky top-0 flex h-dvh flex-col justify-between px-4 pt-28 pb-10 sm:px-8">
            <div className="max-w-xl">
              <h2 data-mo-rise className="mo-display text-[clamp(2.6rem,5.6vw,6rem)]">
                {t('molten.ring.title')}
              </h2>
              <p className="mo-muted mt-5 max-w-[46ch] text-lg leading-relaxed">
                {t('molten.ring.body')}
              </p>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div aria-live="polite">
                <p className="mo-mono mo-subtle text-xs">
                  {t('molten.ring.count', { n: front + 1, total: RING_IDS.length })}
                </p>
                <p className="mo-display mt-2 text-[clamp(2rem,4.4vw,4.5rem)]">
                  {t(`showpieces.names.${frontId}`)}
                </p>
                <p className="mo-muted mt-2 max-w-[48ch]">{t(`showpieces.notes.${frontId}`)}</p>
                {pieces[frontId] && (
                  <p className="mo-mono mo-subtle mt-1 text-xs">
                    {t('showpieces.triangles', { count: pieces[frontId]!.triangles })} ·{' '}
                    {f.one(pieces[frontId]!.volume / 1000)} cm³
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="mo-chip !size-12 justify-center !p-0 text-lg"
                  onClick={() => spinBy(-1)}
                  aria-label="←"
                >
                  ←
                </button>
                <button
                  type="button"
                  className="mo-chip !size-12 justify-center !p-0 text-lg"
                  onClick={() => spinBy(1)}
                  aria-label="→"
                >
                  →
                </button>
                <a href={showpieceHref(frontId)} className="mo-btn">
                  {t('showpieces.open')}
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 4 · What you take to the printer. */}
        <section className="relative px-4 py-[18vh] sm:px-8">
          <h2 data-mo-rise className="mo-display max-w-4xl text-[clamp(2.6rem,5.6vw,6rem)]">
            {t('landing.output.title')}
          </h2>
          <p className="mo-muted mt-5 max-w-[48ch] text-lg">{t('landing.output.body')}</p>
          <ul className="mt-14 grid gap-5 md:grid-cols-3">
            {(['file', 'cut', 'report'] as const).map((k, i) => (
              <li
                key={k}
                className="mo-card p-7"
                onPointerMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - r.left) / r.width;
                  const y = (e.clientY - r.top) / r.height;
                  const s = e.currentTarget.style;
                  s.setProperty('--mx', `${x * 100}%`);
                  s.setProperty('--my', `${y * 100}%`);
                  s.setProperty('--ry', `${(x - 0.5) * 10}deg`);
                  s.setProperty('--rx', `${(0.5 - y) * 10}deg`);
                  s.setProperty('--heat', '1');
                }}
                onPointerLeave={(e) => {
                  const s = e.currentTarget.style;
                  s.setProperty('--rx', '0deg');
                  s.setProperty('--ry', '0deg');
                  s.setProperty('--heat', '0');
                }}
              >
                <p className="mo-mono mo-hot text-xs">0{i + 1}</p>
                <h3 className="mo-display mt-10 text-3xl" style={{ fontStretch: '100%' }}>
                  {t(`landing.output.${k}.title`)}
                </h3>
                <p className="mo-muted mt-4 leading-relaxed">{t(`landing.output.${k}.body`)}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 5 · Privacy: the words come out hot and cool as you read. */}
        <section className="relative px-4 py-[16vh] sm:px-8">
          <p
            data-mo-cool
            className="mo-display max-w-[22ch] text-[clamp(2.2rem,4.8vw,5.4rem)] leading-[1.02]"
            style={{ fontStretch: '100%', fontWeight: 700 }}
          >
            <span className="sr-only">{privacy}</span>
            <span aria-hidden="true">
              {privacy.split(/(\s+)/).map((w, i) =>
                w.trim() ? (
                  <span key={i} data-word className="inline-block">
                    {w}
                  </span>
                ) : (
                  w
                ),
              )}
            </span>
          </p>
          <p className="mo-muted mt-8 max-w-xl">
            {t('landing.privacy.small')}{' '}
            <a href={appHref('#privacy')} className="mo-link underline">
              {t('landing.privacy.link')}
            </a>
          </p>
        </section>

        {/* 6 · Three ways in. */}
        <section className="relative px-4 py-[12vh] sm:px-8">
          <h2 data-mo-rise className="mo-display mb-10 text-[clamp(2.6rem,5.6vw,6rem)]">
            {t('landing.ways.title')}
          </h2>
          <ul className="mo-line border-b">
            {(
              [
                ['browser', '#ask'],
                ['chat', '#claude'],
                ['shop', '#shop'],
              ] as const
            ).map(([key, href]) => (
              <li key={key} className="mo-row">
                <a
                  href={appHref(href)}
                  className="relative grid gap-3 py-8 md:grid-cols-[1fr_1.2fr_auto] md:items-center"
                >
                  <span
                    className="mo-row-still mo-display relative text-[clamp(2rem,4vw,4rem)] transition-opacity"
                    style={{ fontStretch: '110%' }}
                  >
                    {t(`landing.ways.${key}.title`)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="mo-row-marquee mo-display pointer-events-none absolute inset-y-0 left-0 flex items-center overflow-hidden whitespace-nowrap text-[clamp(2rem,4vw,4rem)]"
                    style={{ color: 'var(--mo-on-hot)', fontStretch: '110%' }}
                  >
                    <span className="flex gap-12 pr-12">
                      {Array.from({ length: 8 }, (_, i) => (
                        <span key={i}>{t(`landing.ways.${key}.link`)} →</span>
                      ))}
                    </span>
                  </span>
                  <span className="mo-row-still mo-muted relative max-w-[52ch] transition-opacity">
                    {t(`landing.ways.${key}.body`)}
                  </span>
                  <span className="mo-row-still mo-mono relative text-sm transition-opacity">
                    {t(`landing.ways.${key}.link`)} →
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        {/* 7 · The last screen: the lamp shade prints behind the call. */}
        <section
          data-mo="final"
          className="relative flex min-h-[170vh] flex-col justify-end px-4 pb-10 sm:px-8"
        >
          <div className="sticky bottom-10 flex flex-col items-start gap-8">
            <h2 className="mo-display text-[clamp(3.4rem,10vw,12rem)]">
              <Pressed text={t('landing.final.title')} />
            </h2>
            <p className="mo-muted max-w-[46ch] text-lg">{t('landing.final.body')}</p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                className="mo-btn"
                data-solid
                onClick={() => fileInput.current?.click()}
              >
                {t('home.openFile')}
              </button>
              <a href={appHref('#try=shelfBracket')} className="mo-btn">
                {t('landing.final.sample')}
              </a>
              <span className="mo-mono mo-subtle text-xs">{t('molten.final.drop')}</span>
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
            <footer className="mo-line mo-mono mo-subtle flex w-full flex-wrap justify-between gap-4 border-t pt-6 text-xs">
              <span>{t('molten.footer')}</span>
              <span>{t('footer.license')}</span>
            </footer>
          </div>
        </section>
      </main>

      {dragging && (
        <div
          className="pointer-events-none fixed inset-0 z-40 grid place-items-center"
          style={{ background: 'color-mix(in oklab, var(--mo-bg) 80%, transparent)' }}
        >
          <p className="mo-display mo-hot text-[clamp(2.4rem,6vw,6rem)]">{t('home.dropNow')}</p>
        </div>
      )}
    </div>
  );
}
