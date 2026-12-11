/**
 * Firmware (claude/design-firmware): the site as the printer's own screen. It boots; then a
 * desktop of windows you drag by their title bars: LAYERWISE.EXE with the headline, VIEW.3D with
 * a showpiece turning in characters, a TERMINAL that runs the real engine (orient, parts, show,
 * open, G28, M84, M115, M300…) and README.TXT with the rest. Three screens: Phosphor, Amber, LCD.
 */
import { MESH_FILE_ACCEPT, type Vec3 } from '@layerwise/core';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { accountsOn, appHref } from '../account/index';
import { SkipLink } from '../components/AppHeader';
import { handOver, useFileDrop } from '../lib/fileDrop';
import { useFormat } from '../lib/format';
import { buildShowpiece, showpieceHref, studyShowpiece, type BuiltPiece } from '../showpieces/load';
import { SHOWPIECE_IDS, type ShowpieceId } from '../showpieces/recipes';
import '../styles/firmware.css';
import { AsciiScreen } from './AsciiScreen';
import { prefersReducedMotion, useVariant } from './variant';
import { Window } from './Window';

const VARIANTS = ['phosphor', 'amber', 'lcd'] as const;
type WindowId = 'main' | 'view' | 'term' | 'readme';
const PLACES: Record<WindowId, CSSProperties> = {
  main: { left: '3%', top: '9%', width: '47%' },
  view: { left: '53%', top: '7%', width: '44%', height: '58%' },
  term: { left: '5%', top: '60%', width: '50%', height: '34%' },
  readme: { left: '60%', top: '68%', width: '36%', height: '28%' },
};

interface Line {
  id: number;
  text: string;
  tone?: 'dim' | 'hi' | 'in';
}

let lineId = 0;

export function FirmwareLanding() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const [variant, setVariant] = useVariant('lw-firmware', VARIANTS);
  const dragging = useFileDrop(handOver);
  const [live] = useState(() => !prefersReducedMotion());
  const [floating, setFloating] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const desk = useRef<HTMLDivElement>(null);
  const [booting, setBooting] = useState(live);
  const [bootLines, setBootLines] = useState(0);
  const [order, setOrder] = useState<WindowId[]>(['readme', 'term', 'view', 'main']);
  const [open, setOpen] = useState<Record<WindowId, boolean>>({
    main: true,
    view: true,
    term: true,
    readme: true,
  });
  const [home, setHome] = useState(0);
  const [motors, setMotors] = useState(live);
  const [pieces, setPieces] = useState<Partial<Record<ShowpieceId, BuiltPiece>>>({});
  const [current, setCurrent] = useState<ShowpieceId>('nemaMount');
  const [pose, setPose] = useState<Vec3>([0, 0, -1]);
  const [busy, setBusy] = useState(false);
  const [fps, setFps] = useState(0);
  const [lines, setLines] = useState<Line[]>(() => [
    { id: lineId++, text: t('firmware.term.welcome'), tone: 'dim' },
  ]);
  const [input, setInput] = useState('');
  const history = useRef<string[]>([]);
  const historyAt = useRef(-1);
  const prompt = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [clock, setClock] = useState(() => new Date());

  const say = useCallback((text: string, tone?: Line['tone']) => {
    setLines((all) => [...all.slice(-80), { id: lineId++, text, tone }]);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setFloating(mq.matches);
    mq.addEventListener('change', on);
    const tick = window.setInterval(() => setClock(new Date()), 1000);
    return () => {
      mq.removeEventListener('change', on);
      window.clearInterval(tick);
    };
  }, []);

  // The boot: a line every 280 ms; any key or click skips it.
  useEffect(() => {
    if (!booting) return;
    const id = window.setInterval(() => setBootLines((n) => n + 1), 280);
    const skip = () => setBooting(false);
    window.addEventListener('keydown', skip);
    window.addEventListener('pointerdown', skip);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', skip);
      window.removeEventListener('pointerdown', skip);
    };
  }, [booting]);
  useEffect(() => {
    if (booting && bootLines > 6) {
      const id = window.setTimeout(() => setBooting(false), 400);
      return () => window.clearTimeout(id);
    }
  }, [booting, bootLines]);

  // Build the showpieces in the engine worker, the motor mount first.
  useEffect(() => {
    let gone = false;
    void (async () => {
      for (const id of [
        'nemaMount',
        ...SHOWPIECE_IDS.filter((i) => i !== 'nemaMount'),
      ] as ShowpieceId[]) {
        const p = await buildShowpiece(id).catch(() => null);
        if (gone) return;
        if (p) setPieces((all) => ({ ...all, [id]: p }));
      }
    })();
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lines]);

  const front = (id: WindowId) => setOrder((o) => [...o.filter((w) => w !== id), id]);
  const nameOf = (id: ShowpieceId) => t(`showpieces.names.${id}`);

  const beep = () => {
    try {
      const ac = new AudioContext();
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'square';
      o.frequency.value = 1760;
      g.gain.value = 0.05;
      o.connect(g).connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + 0.12);
    } catch {
      // No sound here: the beep stays in the log.
    }
  };

  const orient = useCallback(
    async (id: ShowpieceId) => {
      setBusy(true);
      setCurrent(id);
      setPose([0, 0, -1]);
      say(t('firmware.term.orienting', { name: nameOf(id) }), 'dim');
      try {
        const s = await studyShowpiece(id);
        say(
          t('firmware.term.result', {
            count: s.tried,
            ms: f.int(s.ms),
            s0: f.one(s.asDrawn.metrics.supportVolume / 1000),
            h0: f.int(s.asDrawn.metrics.buildHeight),
            s1: f.one(s.pick.metrics.supportVolume / 1000),
            h1: f.int(s.pick.metrics.buildHeight),
          }),
          'hi',
        );
        for (const r of s.pick.reasons.slice(0, 3)) say(`  > ${f.reason(r)}`);
        setPose(s.pick.down);
      } finally {
        setBusy(false);
      }
    },
    // nameOf only reads t
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [say, t, f],
  );

  const run = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    history.current = [text, ...history.current].slice(0, 30);
    historyAt.current = -1;
    say(`> ${text}`, 'in');
    const [cmd, arg] = text.split(/\s+/);
    const n = Number(arg);
    const pick = (): ShowpieceId | null => {
      if (!Number.isInteger(n) || n < 1 || n > SHOWPIECE_IDS.length) {
        say(t('firmware.term.badNumber', { max: SHOWPIECE_IDS.length }), 'dim');
        return null;
      }
      return SHOWPIECE_IDS[n - 1];
    };
    switch (cmd.toLowerCase()) {
      case 'help':
        say(t('firmware.term.help'));
        break;
      case 'parts':
        SHOWPIECE_IDS.forEach((id, i) =>
          say(t('firmware.term.parts', { n: i + 1, name: nameOf(id) })),
        );
        break;
      case 'show': {
        const id = pick();
        if (id) {
          setCurrent(id);
          setPose([0, 0, -1]);
          say(t('firmware.term.showing', { name: nameOf(id) }));
        }
        break;
      }
      case 'orient':
        void orient(arg ? (pick() ?? current) : current);
        break;
      case 'open': {
        const id = arg ? pick() : current;
        if (id) {
          say(t('firmware.term.opening', { name: nameOf(id) }), 'hi');
          window.location.href = showpieceHref(id);
        }
        break;
      }
      case 'clear':
        setLines([]);
        break;
      case 'lang':
        void i18n
          .changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')
          .then(() => say(i18n.t('firmware.term.lang')));
        break;
      case 'screen':
        if ((VARIANTS as readonly string[]).includes(arg))
          setVariant(arg as (typeof VARIANTS)[number]);
        else say(t('firmware.term.help'), 'dim');
        break;
      case 'g28':
        setHome((h) => h + 1);
        setOpen({ main: true, view: true, term: true, readme: true });
        say(t('firmware.term.home'));
        break;
      case 'm84':
        setMotors(false);
        say(t('firmware.term.off'));
        break;
      case 'm17':
        setMotors(live);
        say(t('landing.gcode.on'));
        break;
      case 'm115':
        say(t('landing.gcode.firmware'));
        break;
      case 'm300':
        beep();
        say(t('firmware.term.beep'));
        break;
      default:
        say(t('firmware.term.unknown', { cmd }), 'dim');
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(input);
    setInput('');
  };

  const watch = () => {
    setOpen((o) => ({ ...o, term: true }));
    front('term');
    run('orient');
  };

  const win = (id: WindowId) => ({
    style: { ...PLACES[id], zIndex: order.indexOf(id) + 1 },
    front: order[order.length - 1] === id,
    floating,
    onFront: () => front(id),
    onClose: () => setOpen((o) => ({ ...o, [id]: false })),
  });

  const piece = pieces[current];
  const idx = SHOWPIECE_IDS.indexOf(current);
  const built = Object.keys(pieces).length;

  return (
    <div className="fw-root relative min-h-dvh overflow-hidden" data-motors={motors ? 'on' : 'off'}>
      <SkipLink />
      {motors && <div aria-hidden="true" className="fw-tube" />}

      {/* The status line, like the printer's own. */}
      <header className="relative z-40 flex flex-wrap items-center gap-x-4 gap-y-1 border-b-2 border-[var(--fw-fg)] px-4 py-1.5">
        <a href={appHref('#')} className="fw-hi">
          LAYERWISE<span className="fw-dim">_FW</span>
        </a>
        <span className="fw-dim hidden sm:inline">
          {t('firmware.status.engine')}:{' '}
          <span className="fw-hi">
            {busy ? t('firmware.status.busy') : t('firmware.status.idle')}
          </span>
        </span>
        <span className="fw-dim hidden md:inline">
          {t('firmware.status.parts')}:{' '}
          <span className="fw-hi">
            {built}/{SHOWPIECE_IDS.length}
          </span>
        </span>
        <span className="fw-dim hidden md:inline" title={t('firmware.status.fps')}>
          FPS <span className="fw-hi">{fps}</span>
        </span>
        <span className="fw-dim hidden lg:inline">
          {clock.toLocaleTimeString(i18n.resolvedLanguage, {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
        <span className="mr-auto" />
        <span role="group" aria-label={t('firmware.variant.label')} className="flex gap-1">
          {VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={variant === v}
              className="fw-btn"
              onClick={() => setVariant(v)}
            >
              <span
                className="inline-block size-2.5 border border-current"
                style={{ background: `var(--fw-swatch-${v})` }}
              />
              {t(`firmware.variant.${v}`)}
            </button>
          ))}
        </span>
        <button
          type="button"
          className="fw-btn"
          onClick={() => void i18n.changeLanguage(i18n.resolvedLanguage === 'pt' ? 'en' : 'pt')}
          aria-label={i18n.resolvedLanguage === 'pt' ? 'English' : 'Português'}
        >
          {i18n.resolvedLanguage === 'pt' ? 'EN' : 'PT'}
        </button>
        {accountsOn && (
          <a href={appHref('#signin')} className="fw-btn">
            {t('account.signIn')}
          </a>
        )}
      </header>

      <main
        id="main"
        tabIndex={-1}
        ref={desk}
        className={floating ? 'relative h-[calc(100dvh-2.6rem)]' : 'relative p-3'}
        key={home}
      >
        {open.main && (
          <Window title={t('firmware.windows.main')} {...win('main')} bounds={desk}>
            <h1 className="fw-hi text-[clamp(2.6rem,5.4vw,5.6rem)] leading-[0.92] uppercase">
              {t('landing.title1')}
              <br />
              <span className="fw-dim">{t('landing.title2')}</span>
            </h1>
            <p className="mt-4 max-w-[52ch] text-[1.35rem]">{t('landing.subtitle')}</p>
            <div className="mt-5 flex flex-wrap gap-3 text-[1.35rem]">
              <a href={appHref('#ask')} className="fw-btn">
                {t('landing.open')}
              </a>
              <button type="button" className="fw-btn" onClick={watch}>
                {t('landing.watch')}
              </button>
              <button type="button" className="fw-btn" onClick={() => fileInput.current?.click()}>
                {t('home.openFile')}
              </button>
            </div>
            <p className="fw-dim mt-4">
              {t('landing.facts.free')} · {t('landing.facts.install')} ·{' '}
              {t('landing.facts.slicers')}
            </p>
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
          </Window>
        )}

        {open.view && (
          <Window
            title={`${t('firmware.windows.view')} · ${nameOf(current).toUpperCase()}`}
            {...win('view')}
            bounds={desk}
            className={floating ? '' : 'h-[70vh]'}
          >
            <div className="flex h-full flex-col">
              <div className="min-h-0 flex-1">
                <AsciiScreen
                  positions={piece?.positions ?? null}
                  down={pose}
                  spinning={motors}
                  onFps={setFps}
                  label={nameOf(current)}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="fw-dim">
                  {String(idx + 1).padStart(2, '0')}/{SHOWPIECE_IDS.length} ·{' '}
                  {pose[2] === -1 && pose[0] === 0 && pose[1] === 0
                    ? t('firmware.view.drawn')
                    : t('firmware.view.pose')}{' '}
                  · {t('firmware.view.drag')}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    className="fw-btn"
                    aria-label={t('firmware.view.prev')}
                    onClick={() => {
                      setCurrent(
                        SHOWPIECE_IDS[(idx + SHOWPIECE_IDS.length - 1) % SHOWPIECE_IDS.length],
                      );
                      setPose([0, 0, -1]);
                    }}
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="fw-btn"
                    aria-label={t('firmware.view.next')}
                    onClick={() => {
                      setCurrent(SHOWPIECE_IDS[(idx + 1) % SHOWPIECE_IDS.length]);
                      setPose([0, 0, -1]);
                    }}
                  >
                    →
                  </button>
                  <button
                    type="button"
                    className="fw-btn"
                    onClick={() => void orient(current)}
                    disabled={busy}
                  >
                    {t('firmware.view.orient')}
                  </button>
                </span>
              </div>
            </div>
          </Window>
        )}

        {open.term && (
          <Window
            title={t('firmware.windows.term')}
            {...win('term')}
            bounds={desk}
            className={floating ? '' : 'h-[50vh]'}
          >
            <div className="flex h-full flex-col" onClick={() => prompt.current?.focus()}>
              <div ref={log} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
                {lines.map((l) => (
                  <p
                    key={l.id}
                    className={
                      l.tone === 'dim'
                        ? 'fw-dim'
                        : l.tone === 'hi' || l.tone === 'in'
                          ? 'fw-hi'
                          : ''
                    }
                  >
                    {l.text}
                  </p>
                ))}
              </div>
              <form onSubmit={submit} className="mt-1 flex items-center gap-2">
                <span className="fw-hi">&gt;</span>
                <input
                  ref={prompt}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      const h = history.current;
                      historyAt.current = Math.max(
                        -1,
                        Math.min(h.length - 1, historyAt.current + (e.key === 'ArrowUp' ? 1 : -1)),
                      );
                      setInput(historyAt.current >= 0 ? h[historyAt.current] : '');
                    }
                  }}
                  aria-label={t('firmware.term.prompt')}
                  placeholder={t('firmware.term.prompt')}
                  autoComplete="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 bg-transparent text-[var(--fw-hi)] outline-none placeholder:text-[var(--fw-dim)]"
                />
                <span className="fw-caret" aria-hidden="true" />
              </form>
            </div>
          </Window>
        )}

        {open.readme && (
          <Window title={t('firmware.windows.readme')} {...win('readme')} bounds={desk}>
            <p className="fw-hi">{t('landing.privacy.text')}</p>
            <p className="fw-dim mt-2">
              {t('landing.privacy.small')}{' '}
              <a href={appHref('#privacy')} className="fw-link">
                {t('landing.privacy.link')}
              </a>
            </p>
            <p className="fw-hi mt-4">{t('landing.output.title').toUpperCase()}</p>
            <ul>
              {(['file', 'cut', 'report'] as const).map((k) => (
                <li key={k}>
                  - {t(`landing.output.${k}.title`)}:{' '}
                  <span className="fw-dim">{t(`landing.output.${k}.body`)}</span>
                </li>
              ))}
            </ul>
            <p className="fw-hi mt-4">{t('landing.ways.title').toUpperCase()}</p>
            <ul>
              {(
                [
                  ['browser', '#ask'],
                  ['chat', '#claude'],
                  ['shop', '#shop'],
                ] as const
              ).map(([k, href]) => (
                <li key={k}>
                  -{' '}
                  <a href={appHref(href)} className="fw-link">
                    {t(`landing.ways.${k}.title`)}
                  </a>
                </li>
              ))}
            </ul>
            <p className="fw-dim mt-4">
              {t('firmware.footer')} · {t('footer.license')}
            </p>
          </Window>
        )}
      </main>

      {booting && (
        <div className="fixed inset-0 z-50 bg-[var(--fw-bg)] p-6 text-[1.4rem]" aria-hidden="true">
          {[
            'LAYERWISE FW',
            t('firmware.boot.line1'),
            t('firmware.boot.line2'),
            t('firmware.boot.line3'),
            t('firmware.boot.line4'),
            t('firmware.boot.line5'),
          ]
            .slice(0, bootLines)
            .map((l, i) => (
              <p key={i} className={i === 0 ? 'fw-hi' : ''}>
                {i === 0 ? l : `echo: ${l}`}
              </p>
            ))}
          <span className="fw-caret" />
          <p className="fw-dim absolute bottom-6 left-6">{t('firmware.boot.skip')}</p>
        </div>
      )}

      {dragging && (
        <div
          className="pointer-events-none fixed inset-0 z-50 grid place-items-center"
          style={{ background: 'color-mix(in oklab, var(--fw-bg) 90%, transparent)' }}
        >
          <p className="fw-hi text-[clamp(2.4rem,6vw,6rem)]">{t('home.dropNow')}</p>
        </div>
      )}
    </div>
  );
}
