/**
 * Your turn, the page's half (play.ts): the panel beside the part in the first screen, with what
 * the engine measures for your pose as you turn it, the button that runs my search, and what it
 * found; and the label that follows the pointer over the part and says what it's on.
 * On a computer only: StoryScene answers the pointer there.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { button } from '../components/button';
import type { Play, PoseReadout } from './play';

function usePlay(play: Play) {
  return useSyncExternalStore(play.listen, play.get, play.get);
}

function useFormat() {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const whole = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  return {
    cm3: (mm3: number) => one.format(mm3 / 1000),
    mm: (mm: number) => whole.format(mm),
    ms: (ms: number) => whole.format(Math.max(1, ms)),
    n: (n: number) => whole.format(n),
  };
}

function Figures({ pose }: { pose: PoseReadout }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <dl className="mt-3 grid grid-cols-[auto_auto_1fr] gap-x-5 gap-y-0.5">
      <dt className="text-xs text-fg-subtle">{t('landing.readout.support')}</dt>
      <dt className="text-xs text-fg-subtle">{t('landing.readout.height')}</dt>
      <dt className="text-xs text-fg-subtle">{t('landing.readout.load')}</dt>
      <dd className="font-mono text-lg tabular">
        {f.cm3(pose.support)}
        <span className="text-sm text-fg-subtle"> cm³</span>
      </dd>
      <dd className="font-mono text-lg tabular">
        {f.mm(pose.height)}
        <span className="text-sm text-fg-subtle"> mm</span>
      </dd>
      <dd
        className={`self-end text-sm font-medium ${pose.along ? 'text-success' : 'text-warning'}`}
      >
        {t(pose.along ? 'landing.readout.along' : 'landing.readout.across')}
      </dd>
    </dl>
  );
}

export function PlayPanel({ play, asDrawn }: { play: Play; asDrawn: PoseReadout }) {
  const { t } = useTranslation();
  const f = useFormat();
  const s = usePlay(play);
  const shown = s.yours ?? asDrawn;
  const result = s.result;
  return (
    <div className="pointer-events-auto w-[23rem] rounded-lg border border-border bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-base font-medium">{t('landing.play.title')}</p>
        <p className="font-mono text-xs text-fg-subtle">
          {t(
            result
              ? 'landing.play.minePose'
              : s.touched
                ? 'landing.play.yours'
                : 'landing.play.asDrawn',
          )}
        </p>
      </div>
      {!result && (
        <p className="mt-1 text-sm text-fg-muted text-pretty">{t('landing.play.hint')}</p>
      )}
      <Figures pose={shown} />
      {result ? (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-sm text-pretty">
            {t('landing.play.tried', { count: result.tried, ms: f.ms(result.ms) })}
          </p>
          {result.yours && (
            <p
              className={`mt-2 text-sm font-medium ${result.yours.same ? 'text-success' : 'text-fg'}`}
            >
              {result.yours.same
                ? t('landing.play.same')
                : t('landing.play.beats', { count: result.yours.beats, total: result.tried })}
            </p>
          )}
          <button type="button" className={`${button.ghost} -ml-3 mt-2`} onClick={play.reset}>
            {t('landing.play.again')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={`${button.secondary} lw-btn--block mt-4`}
          disabled={s.searching}
          onClick={play.search}
        >
          {t(s.searching ? 'landing.play.searching' : 'landing.play.choose')}
        </button>
      )}
    </div>
  );
}

/**
 * The label beside the pointer while it is over the part: which face it would lay down, the
 * support, the shelf's weight. It eases after the pointer, a little behind it.
 */
export function PointerLabel({ play, support }: { play: Play; support: number }) {
  const { t } = useTranslation();
  const f = useFormat();
  const s = usePlay(play);
  const box = useRef<HTMLDivElement>(null);
  const shown = s.dragging ? 'drag' : s.hover;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let x = -100;
    let y = -100;
    let tx = -100;
    let ty = -100;
    let frame = 0;
    let fresh = true;
    const step = () => {
      x += (tx - x) * 0.3;
      y += (ty - y) * 0.3;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(step) : 0;
    };
    const move = (e: PointerEvent) => {
      tx = e.clientX + 18;
      ty = e.clientY + 20;
      if (fresh) {
        x = tx;
        y = ty;
        fresh = false;
      }
      if (!frame) frame = requestAnimationFrame(step);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
    };
  }, []);

  const text =
    shown === 'face'
      ? t('landing.play.label.face')
      : shown === 'support'
        ? t('landing.play.label.support', { cm3: f.cm3(s.yours?.support ?? support) })
        : shown === 'arrow'
          ? t('landing.play.label.arrow')
          : shown === 'drag'
            ? t('landing.play.label.drag')
            : '';
  return (
    <div
      ref={box}
      aria-hidden="true"
      className={`pointer-events-none fixed top-0 left-0 z-40 transition-opacity duration-150 ${text ? 'opacity-100' : 'opacity-0'}`}
    >
      <span className="block rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium whitespace-nowrap text-fg">
        {text || ' '}
      </span>
    </div>
  );
}
