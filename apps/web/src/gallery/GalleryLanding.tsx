/**
 * Gallery (claude/design-gallery): the landing page as a collection on an endless wall. The title
 * hangs at the origin; drag in any direction (or use the wheel, a trackpad, the arrow keys) and the
 * 28 parts go by in their frames, numbered like a catalogue, with cards of words between them.
 * Click a part and its plate opens: the engine studies it on the spot, the part turns from how it
 * was drawn to my pick, and the numbers say why. Three rooms: Museum, Noir, Riso.
 */
import { MESH_FILE_ACCEPT } from '@layerwise/core';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { accountsOn, appHref } from '../account/index';
import { SkipLink } from '../components/AppHeader';
import { handOver, useFileDrop } from '../lib/fileDrop';
import { useFormat } from '../lib/format';
import { showpieceHref } from '../showpieces/load';
import '../styles/gallery.css';
import { CELL_H, CELL_W, GAP, PARTS, itemAt, itemKey, type Item } from './items';
import type { Cell, Mode, Stage } from './stage';
import { positionsOf, studyItem, type PlateStudy } from './study';
import { prefersReducedMotion, readToken, useVariant } from './variant';

const VARIANTS = ['museum', 'noir', 'riso'] as const;
const MODES: Record<(typeof VARIANTS)[number], Mode> = { museum: 0, noir: 1, riso: 2 };
const CW = CELL_W + GAP;
const CH = CELL_H + GAP;
/** The picture area inside a frame: its centre from the frame's top, and its size. */
const PIC_Y = 160;
const PIC = 230;

type PartItem = Extract<Item, { kind: 'fixture' | 'showpiece' }>;
interface Visible {
  key: string;
  col: number;
  row: number;
  what: Item | 'title';
}

const isPart = (i: Item | 'title' | 'none'): i is PartItem =>
  typeof i === 'object' && (i.kind === 'fixture' || i.kind === 'showpiece');

export function GalleryLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [variant, setVariant] = useVariant('lw-gallery', VARIANTS);
  const dragging = useFileDrop(handOver);
  const [live] = useState(() => !prefersReducedMotion());
  const root = useRef<HTMLDivElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const coords = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [cells, setCells] = useState<Visible[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<PartItem | null>(null);
  const [study, setStudy] = useState<PlateStudy | null>(null);
  const [indexOpen, setIndexOpen] = useState(false);
  const [far, setFar] = useState(false);
  // Everything the frame loop reads and writes, outside React.
  const [view] = useState(() => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    s: 1,
    held: false,
    moved: 0,
    tween: null as null | { x: number; y: number },
    turn: 0,
    w: 1,
    h: 1,
    hover: null as string | null,
    open: null as PartItem | null,
    study: null as PlateStudy | null,
    lastSet: '',
  }));

  const home = useCallback(
    (w: number, h: number) => ({ x: w / 2 - (2 * CW - GAP) / 2, y: h / 2 - CELL_H / 2 - 20 }),
    [],
  );

  // The wall starts with the title in the middle of the screen.
  useEffect(() => {
    const { x, y } = home(window.innerWidth, window.innerHeight);
    view.x = x;
    view.y = y;
  }, [view, home]);

  useEffect(() => {
    view.open = open;
    view.study = study;
    view.turn = 0;
  }, [view, open, study]);

  // The WebGL layer.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let gone = false;
    let raf = 0;
    void import('./stage').then(({ Stage }) => {
      if (gone) return;
      const s = new Stage(el);
      stage.current = s;
      const resize = () => s.setSize(window.innerWidth, window.innerHeight);
      resize();
      window.addEventListener('resize', resize);
      // Build every part once: the test parts here, the showpieces in the worker.
      void (async () => {
        for (const item of PARTS as PartItem[]) {
          const p = await positionsOf(item).catch(() => null);
          if (gone) return;
          if (p) s.add(itemKey(item), p);
        }
      })();
      raf = requestAnimationFrame(function loop(now) {
        raf = requestAnimationFrame(loop);
        tick(now / 1000);
      });
      return () => window.removeEventListener('resize', resize);
    });
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      stage.current?.dispose();
      stage.current = null;
    };
    // tick reads everything through refs and the view object
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The room's colours into the shader.
  useEffect(() => {
    const paint = () =>
      stage.current?.paint({
        mode: MODES[variant],
        base: readToken('--ga-part'),
        paper: readToken('--ga-frame'),
        inkA: readToken('--ga-ink-a'),
        inkB: readToken('--ga-ink-b'),
        rim: readToken('--ga-rim'),
      });
    paint();
    const id = window.setTimeout(paint, 300);
    return () => window.clearTimeout(id);
  }, [variant]);

  function tick(time: number) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    view.w = w;
    view.h = h;
    if (view.tween) {
      view.x += (view.tween.x - view.x) * 0.12;
      view.y += (view.tween.y - view.y) * 0.12;
      if (Math.hypot(view.tween.x - view.x, view.tween.y - view.y) < 0.5) view.tween = null;
    } else if (!view.held) {
      view.x += view.vx;
      view.y += view.vy;
      view.vx *= live ? 0.93 : 0;
      view.vy *= live ? 0.93 : 0;
    }
    // While the wall moves fast it steps back a little, like a camera pulling out.
    const speed = Math.hypot(view.vx, view.vy);
    // A phone sees the wall from further back.
    const base = w < 700 ? 0.5 : w < 1100 ? 0.8 : 1;
    const target =
      base *
      (live && (view.held || speed > 2)
        ? 1 - Math.min(0.14, speed * 0.004 + (view.held ? 0.05 : 0))
        : 1);
    view.s += (target - view.s) * 0.1;
    const s = view.s;
    const ox = (1 - s) * (w / 2) + s * view.x;
    const oy = (1 - s) * (h / 2) + s * view.y;
    if (wall.current) wall.current.style.transform = `translate3d(${ox}px, ${oy}px, 0) scale(${s})`;
    if (coords.current) {
      const { x: hx, y: hy } = home(w, h);
      coords.current.textContent = `x ${f.int(Math.round(hx - view.x))} · y ${f.int(Math.round(view.y - hy))}`;
    }

    // Which cells are on screen, in wall coordinates.
    const left = Math.floor(-ox / s / CW) - 1;
    const right = Math.ceil((w - ox) / s / CW);
    const top = Math.floor(-oy / s / CH) - 1;
    const bottom = Math.ceil((h - oy) / s / CH);
    const visible: Visible[] = [];
    const gl: Cell[] = [];
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        const what = itemAt(c, r);
        if (what === 'none') continue;
        visible.push({ key: `${c},${r}`, col: c, row: r, what });
        if (isPart(what)) {
          gl.push({
            key: `${c},${r}`,
            item: itemKey(what),
            x: ox + s * (c * CW + CELL_W / 2),
            y: oy + s * (r * CH + PIC_Y),
            size: PIC * s,
            hover: view.hover === `${c},${r}`,
          });
        }
      }
    }
    const setKey = `${left},${right},${top},${bottom}`;
    if (setKey !== view.lastSet) {
      view.lastSet = setKey;
      setCells(visible);
      const { x: hx, y: hy } = home(w, h);
      setFar(Math.hypot(view.x - hx, view.y - hy) > CW * 1.5);
    }

    const o = view.open;
    if (o && view.study) view.turn = Math.min(1, view.turn + (live ? 0.012 : 1));
    const narrow = w < 900;
    stage.current?.frame(
      time,
      gl,
      o
        ? {
            item: itemKey(o),
            x: narrow ? w / 2 : w * 0.29,
            y: narrow ? h * 0.27 : h / 2,
            size: narrow ? Math.min(w * 0.7, h * 0.36) : Math.min(w * 0.4, h * 0.7),
            turn: view.turn,
            from: view.study?.asDrawn.down ?? [0, 0, -1],
            to: view.study?.pick.down ?? [0, 0, -1],
          }
        : null,
    );
  }

  // Dragging the wall: anywhere that isn't a control.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let last = { x: 0, y: 0 };
    let start = { x: 0, y: 0 };
    let id = -1;
    const control = (target: EventTarget | null) =>
      target instanceof Element &&
      !!target.closest('a, button:not([data-cell]), input, [data-plate], [data-ui]');
    const down = (e: PointerEvent) => {
      if (view.open || control(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
      view.held = true;
      view.moved = 0;
      view.tween = null;
      view.vx = 0;
      view.vy = 0;
      last = { x: e.clientX, y: e.clientY };
      start = last;
      id = e.pointerId;
    };
    const move = (e: PointerEvent) => {
      if (view.held && e.pointerId === id) {
        const dx = e.clientX - last.x;
        const dy = e.clientY - last.y;
        view.x += dx / view.s;
        view.y += dy / view.s;
        view.vx = dx;
        view.vy = dy;
        view.moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        last = { x: e.clientX, y: e.clientY };
        if (view.moved > 4) el.classList.add('cursor-grabbing');
      }
      const cell =
        (e.target instanceof Element &&
          e.target.closest<HTMLElement>('[data-cell]')?.dataset.cell) ||
        null;
      if (cell !== view.hover) {
        view.hover = cell;
        setHover(cell);
      }
    };
    const up = (e: PointerEvent) => {
      if (!view.held || e.pointerId !== id) return;
      view.held = false;
      el.classList.remove('cursor-grabbing');
    };
    // A click that was really a drag doesn't open anything.
    const click = (e: MouseEvent) => {
      if (view.moved > 4 && e.target instanceof Element && e.target.closest('[data-cell]')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const wheel = (e: WheelEvent) => {
      if (view.open || indexOpenRef.current) return;
      e.preventDefault();
      view.tween = null;
      view.vx = -e.deltaX * 0.35;
      view.vy = -e.deltaY * 0.35;
      view.x -= e.deltaX;
      view.y -= e.deltaY;
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('wheel', wheel);
    };
  }, [view]);

  const indexOpenRef = useRef(false);
  useEffect(() => {
    indexOpenRef.current = indexOpen;
  }, [indexOpen]);

  // The keyboard: arrows move the wall a frame at a time, Escape closes what's open.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(null);
        setIndexOpen(false);
        return;
      }
      if (view.open || e.target instanceof HTMLInputElement) return;
      const step: Record<string, [number, number]> = {
        ArrowLeft: [CW, 0],
        ArrowRight: [-CW, 0],
        ArrowUp: [0, CH],
        ArrowDown: [0, -CH],
      };
      const d = step[e.key];
      if (!d) return;
      e.preventDefault();
      const from = view.tween ?? { x: view.x, y: view.y };
      view.tween = { x: from.x + d[0], y: from.y + d[1] };
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [view]);

  // The plate's study, run when it opens.
  useEffect(() => {
    if (!open) return;
    let gone = false;
    void studyItem(open)
      .then((s) => !gone && setStudy(s))
      .catch(() => undefined);
    return () => {
      gone = true;
      setStudy(null);
    };
  }, [open]);

  const goHome = () => {
    view.tween = home(window.innerWidth, window.innerHeight);
  };

  const nameOf = (item: PartItem) =>
    item.kind === 'fixture' ? t(`fixtures.${item.id}`) : t(`showpieces.names.${item.id}`);
  const hrefOf = (item: PartItem) =>
    item.kind === 'fixture' ? appHref(`#try=${item.id}`) : showpieceHref(item.id);
  const no = (n: number) => t('gallery.no', { n: String(n).padStart(2, '0') });

  const frames = useMemo(
    () =>
      cells.map(({ key, col, row, what }) => {
        const style: CSSProperties = {
          left: col * CW,
          top: row * CH,
          width: CELL_W,
          height: CELL_H,
        };
        if (what === 'title') {
          return (
            <div
              key={key}
              className="ga-card justify-between !border-0 !bg-transparent !p-2"
              style={{ ...style, width: 2 * CW - GAP }}
            >
              <p className="ga-caps ga-muted">Layerwise · {t('gallery.collection')}</p>
              <div>
                <h1 className="ga-serif ga-title text-[5.4rem]">
                  {t('landing.title1')}
                  <br />
                  <em className="ga-accent">{t('landing.title2')}</em>
                </h1>
                <p className="ga-muted mt-5 max-w-[48ch] text-[0.98rem] leading-relaxed">
                  {t('landing.subtitle')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <a href={appHref('#ask')} className="ga-btn" data-solid>
                  {t('landing.open')}
                </a>
                <span className="ga-muted text-sm">{t('gallery.hint')}</span>
              </div>
            </div>
          );
        }
        if (what.kind === 'text') {
          return (
            <div key={key} className="ga-card" style={style}>
              {what.id === 'privacy' && (
                <>
                  <p className="ga-caps ga-muted">{t('landing.rail.privacy')}</p>
                  <p className="ga-serif mt-auto text-[2.15rem] !leading-[1.02] italic">
                    {t('landing.privacy.text')}
                  </p>
                  <a href={appHref('#privacy')} className="ga-link mt-5 text-sm">
                    {t('landing.privacy.link')}
                  </a>
                </>
              )}
              {what.id === 'output' && (
                <>
                  <p className="ga-caps ga-muted">{t('landing.rail.output')}</p>
                  <ol className="mt-auto space-y-4">
                    {(['file', 'cut', 'report'] as const).map((k, i) => (
                      <li key={k} className="ga-line border-t pt-3">
                        <span className="ga-serif text-[1.9rem]">
                          <span className="ga-accent mr-2 text-base not-italic">{i + 1}</span>
                          {t(`landing.output.${k}.title`)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {what.id === 'ways' && (
                <>
                  <p className="ga-caps ga-muted">{t('landing.ways.title')}</p>
                  <ul className="mt-auto space-y-3">
                    {(
                      [
                        ['browser', '#ask'],
                        ['chat', '#claude'],
                        ['shop', '#shop'],
                      ] as const
                    ).map(([k, href]) => (
                      <li key={k} className="ga-line border-t pt-3">
                        <a
                          href={appHref(href)}
                          className="ga-serif ga-link block text-[1.9rem] !no-underline"
                        >
                          {t(`landing.ways.${k}.title`)} <span aria-hidden="true">→</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          );
        }
        const kindLabel = t(`gallery.kind.${what.kind}`);
        return (
          <button
            key={key}
            type="button"
            data-cell={key}
            data-hover={hover === key}
            className="ga-frame cursor-pointer text-left"
            style={style}
            onClick={() => setOpen(what)}
            aria-label={`${no(what.no)}, ${nameOf(what)}, ${kindLabel}`}
          >
            <span className="flex-1" />
            <span className="ga-line flex items-end justify-between gap-3 border-t px-5 pt-3 pb-4">
              <span>
                <span className="ga-caps ga-muted block">{no(what.no)}</span>
                <span className="ga-serif mt-1 block text-[1.7rem]">{nameOf(what)}</span>
              </span>
              <span className="ga-caps ga-muted pb-1">{kindLabel}</span>
            </span>
          </button>
        );
      }),
    // nameOf, hrefOf and no only read t
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cells, hover, t, i18n.resolvedLanguage],
  );

  const m0 = study?.asDrawn.metrics;
  const m1 = study?.pick.metrics;

  return (
    <div
      ref={root}
      className="ga-root fixed inset-0 cursor-grab touch-none overflow-hidden select-none"
    >
      <SkipLink />
      <main
        id="main"
        tabIndex={-1}
        aria-label={t('gallery.collection')}
        className="absolute inset-0"
      >
        <div ref={wall} className="absolute top-0 left-0 origin-top-left will-change-transform">
          {frames}
        </div>
      </main>
      <canvas
        ref={canvas}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full"
      />

      <header
        data-ui
        className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-4 py-3 sm:px-6"
      >
        <a href={appHref('#')} className="ga-serif mr-auto text-[1.75rem]">
          Layerwise
        </a>
        <div
          role="group"
          aria-label={t('gallery.variant.label')}
          className="hidden items-center gap-1 md:flex"
        >
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={variant === v}
              className="ga-chip"
              onClick={() => setVariant(v)}
            >
              <span
                className="ga-swatch"
                style={{ '--swatch': `var(--ga-swatch-${v})` } as CSSProperties}
              />
              {t(`gallery.variant.${v}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ga-chip md:hidden"
          onClick={() => setVariant(VARIANTS[(VARIANTS.indexOf(variant) + 1) % VARIANTS.length])}
        >
          {t(`gallery.variant.${variant}`)}
        </button>
        <button
          type="button"
          className="ga-chip"
          aria-expanded={indexOpen}
          onClick={() => setIndexOpen((o) => !o)}
        >
          {t('gallery.index')}
        </button>
        <button
          type="button"
          className="ga-chip"
          onClick={() => void i18n.changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')}
          aria-label={i18n.resolvedLanguage === 'pt' ? 'English' : 'Português'}
        >
          {i18n.resolvedLanguage === 'pt' ? 'EN' : 'PT'}
        </button>
        {accountsOn && (
          <a href={appHref('#signin')} className="ga-chip hidden sm:inline-flex">
            {t('account.signIn')}
          </a>
        )}
        <a
          href={appHref('#ask')}
          className="ga-btn hidden whitespace-nowrap sm:inline-flex"
          data-solid
        >
          {t('landing.open')}
        </a>
      </header>

      <footer
        data-ui
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-4 px-4 pb-4 sm:px-6"
      >
        <p className="ga-caps ga-muted pointer-events-auto">
          <span className="sr-only">{t('gallery.where')}: </span>
          <span ref={coords} className="font-mono normal-case tabular-nums">
            x 0 · y 0
          </span>
        </p>
        <div className="pointer-events-auto flex items-center gap-2">
          {far && (
            <button type="button" className="ga-btn" onClick={goHome}>
              {t('gallery.home')}
            </button>
          )}
          <button type="button" className="ga-btn" onClick={() => fileInput.current?.click()}>
            {t('home.openFile')}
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
      </footer>

      {indexOpen && (
        <nav
          data-ui
          aria-label={t('gallery.indexTitle')}
          className="ga-panel absolute top-16 right-4 bottom-20 z-30 w-[min(92vw,24rem)] overflow-y-auto rounded-md border p-5 sm:right-6"
        >
          <p className="ga-caps ga-muted">{t('gallery.indexTitle')}</p>
          <ol className="mt-3">
            {(PARTS as PartItem[]).map((item) => (
              <li key={itemKey(item)} className="ga-line border-t">
                <button
                  type="button"
                  className="flex w-full items-baseline gap-3 py-2 text-left hover:text-[var(--ga-accent)]"
                  onClick={() => {
                    setIndexOpen(false);
                    setOpen(item);
                  }}
                >
                  <span className="ga-caps ga-muted w-12 shrink-0">{no(item.no)}</span>
                  <span className="ga-serif text-xl">{nameOf(item)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {open && (
        <div data-plate className="absolute inset-0 z-30 cursor-auto" onClick={() => setOpen(null)}>
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="ga-plate-title"
            className="ga-panel absolute inset-x-0 bottom-0 flex max-h-[60vh] flex-col overflow-y-auto p-6 sm:p-10 min-[900px]:inset-y-0 min-[900px]:right-0 min-[900px]:left-auto min-[900px]:max-h-none min-[900px]:w-[min(44vw,40rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="ga-caps ga-muted">
              {no(open.no)} · {t(`gallery.kind.${open.kind}`)}
            </p>
            <h2
              id="ga-plate-title"
              className="ga-serif ga-title mt-3 text-[clamp(3rem,5.5vw,5.5rem)]"
            >
              {nameOf(open)}
            </h2>
            {open.kind === 'showpiece' && (
              <p className="ga-muted mt-4 text-lg">{t(`showpieces.notes.${open.id}`)}</p>
            )}
            {study ? (
              <>
                <p className="ga-caps ga-accent mt-8">
                  {t('gallery.plate.goal', { goal: t(`goals.${study.goal}`).toLowerCase() })}
                </p>
                <table className="mt-3 w-full text-left">
                  <thead>
                    <tr className="ga-caps ga-muted">
                      <th className="py-2 font-medium" />
                      <th className="py-2 font-medium">{t('gallery.plate.drawn')}</th>
                      <th className="py-2 font-medium">{t('gallery.plate.pick')}</th>
                    </tr>
                  </thead>
                  <tbody className="ga-serif text-[1.65rem]">
                    {(
                      [
                        [
                          t('landing.readout.support'),
                          (m: typeof m0) => `${f.one((m?.supportVolume ?? 0) / 1000)} cm³`,
                        ],
                        [
                          t('landing.readout.height'),
                          (m: typeof m0) => `${f.int(m?.buildHeight ?? 0)} mm`,
                        ],
                        [
                          t('gallery.plate.load'),
                          (m: typeof m0) => `${f.int((m?.loadAcrossLayers ?? 0) * 100)}%`,
                        ],
                      ] as const
                    ).map(([label, fmt]) => (
                      <tr key={label} className="ga-line border-t">
                        <th
                          className="ga-caps ga-muted py-3 pr-4 align-middle font-medium"
                          style={{ fontFamily: 'var(--ga-sans)' }}
                        >
                          {label}
                        </th>
                        <td className="py-3">{fmt(m0)}</td>
                        <td className="ga-accent py-3">{fmt(m1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="mt-6 space-y-2">
                  {study.pick.reasons.slice(0, 3).map((r) => (
                    <li key={r.code} className="ga-line border-l-2 pl-3 text-[0.98rem]">
                      {f.reason(r)}
                    </li>
                  ))}
                </ul>
                <p className="ga-muted mt-6 text-sm">
                  {t('showpieces.tried', { count: study.tried, ms: f.int(study.ms) })}
                </p>
              </>
            ) : (
              <p className="ga-muted mt-8">{t('landing.play.searching')}</p>
            )}
            <div className="mt-auto flex flex-wrap gap-3 pt-8">
              <a href={hrefOf(open)} className="ga-btn" data-solid>
                {t('gallery.plate.open')}
              </a>
              <button type="button" className="ga-btn" onClick={() => setOpen(null)}>
                {t('gallery.plate.close')}
              </button>
            </div>
          </aside>
        </div>
      )}

      {dragging && (
        <div
          className="pointer-events-none absolute inset-0 z-40 grid place-items-center"
          style={{ background: 'color-mix(in oklab, var(--ga-bg) 85%, transparent)' }}
        >
          <p className="ga-serif text-[clamp(3rem,7vw,7rem)] italic">{t('home.dropNow')}</p>
        </div>
      )}
      <p className="sr-only">{t('gallery.footer')}</p>
    </div>
  );
}
