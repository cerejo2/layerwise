/**
 * The sign-in page's showcase (WORKFLOW §5.4): what Layerwise does, shown on three of the
 * Showroom's parts while you sign in. Each part builds up layer by layer and turns to the pose
 * the engine picks, with its caption; then the next. It waits while the tab is hidden.
 * Reduced motion: the three parts side by side, already in their poses.
 * On a phone it's a short banner above the form.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '../components/Progress';
import { whenIdle } from '../lib/whenIdle';
import { durationMs, useCssVars } from '../lib/cssVars';
import { shelfCaption, shelfEntry } from './caption';

const SignInScene = lazy(() => import('./SignInScene'));

const ENTRIES = (['hook', 'shelfBracket', 'clip'] as const).map(shelfEntry);
/** How long a part rests in its pose before the next one. */
const HOLD_MS = 2600;
const HERO = ['--lw-dur-hero'] as const;

export function Showcase() {
  const { t, i18n } = useTranslation();
  const motion = durationMs(useCssVars(HERO)['--lw-dur-hero']) > 0;
  const container = useRef<HTMLDivElement>(null);
  const stages = useRef<(HTMLElement | null)[]>([]);
  const [shown, setShown] = useState(0);
  const [ready, setReady] = useState(false);
  // The 3D waits for the form to paint: you can sign in before it arrives.
  const [load, setLoad] = useState(false);
  useEffect(() => whenIdle(() => setLoad(true)), []);

  // The next part, once this one has rested; never while the tab is hidden.
  const timer = useRef<number | undefined>(undefined);
  const gone = useRef(false);
  useEffect(() => {
    // StrictMode runs this twice: set it again on the second mount.
    gone.current = false;
    return () => {
      gone.current = true;
      window.clearTimeout(timer.current);
    };
  }, []);
  const onTurned = useCallback(() => {
    const next = () => {
      if (gone.current) return;
      if (document.hidden) {
        document.addEventListener('visibilitychange', next, { once: true });
        return;
      }
      setShown((i) => (i + 1) % ENTRIES.length);
    };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(next, HOLD_MS);
  }, []);

  const entry = ENTRIES[shown];

  return (
    <section
      ref={container}
      aria-label={t('showroom.showcaseLabel')}
      className="relative overflow-hidden rounded-lg border border-border bg-viewport"
    >
      {motion ? (
        <div className="relative h-44 sm:h-56 lg:h-[min(36rem,calc(100dvh-10rem))]">
          <div
            ref={(el) => {
              stages.current[0] = el;
            }}
            className="absolute inset-x-0 top-0 bottom-16 lg:bottom-24"
          />
          {!ready && <Skeleton className="absolute inset-6 bottom-16 size-auto lg:bottom-24" />}
          <p key={shown} className="lw-rise absolute inset-x-0 bottom-0 px-4 pb-4 sm:px-6 lg:pb-6">
            <span className="block text-sm font-medium">{t(`fixtures.${entry.id}`)}</span>
            <span className="mt-1 block text-sm text-fg-muted text-pretty">
              {shelfCaption(entry, t, i18n.language)}
            </span>
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-2 p-3 sm:p-4">
          {ENTRIES.map((e, i) => (
            <li key={e.id}>
              <div
                ref={(el) => {
                  stages.current[i] = el;
                }}
                className="relative aspect-square"
              >
                {!ready && <Skeleton className="absolute inset-2 size-auto" />}
              </div>
              <p className="mt-2 hidden text-sm font-medium sm:block">{t(`fixtures.${e.id}`)}</p>
              <p className="mt-1 hidden text-xs text-fg-muted text-pretty sm:block">
                {shelfCaption(e, t, i18n.language)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {load && (
        <Suspense fallback={null}>
          <SignInScene
            entries={ENTRIES}
            shown={motion ? shown : null}
            stages={stages}
            container={container}
            onTurned={onTurned}
            onReady={() => setReady(true)}
          />
        </Suspense>
      )}
    </section>
  );
}
