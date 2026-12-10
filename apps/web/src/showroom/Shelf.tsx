/**
 * The Showroom's shelf on the first screen (WORKFLOW §5.3): sample parts you can open without a
 * file. Each card is a link that opens the part on the questions screen and runs the search.
 * The cards and their captions are plain HTML, here at once; the 3D comes after, on its own.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Skeleton } from '../components/Progress';
import type { ShelfEntry, ShelfId } from './shelf';
import saved from './shelf.json';

const ShelfScene = lazy(() => import('./ShelfScene'));
const SHELF = saved as unknown as ShelfEntry[];

/** One line per part: the pose and what it gains, in the engine's numbers. */
function caption(e: ShelfEntry, t: TFunction, number: (x: number) => string): string {
  if (e.pose === 'same') return t('showroom.alreadyRight');
  const pose = t(`pose.${e.pose}`);
  if (e.supportBefore > 0 && e.supportAfter === 0)
    return t('showroom.supportGone', { pose, cm3: number(e.supportBefore / 1000) });
  const [first] = e.reasons;
  return t('showroom.because', { pose, reason: t(`reasons.${first.code}`, first.params ?? {}) });
}

export function Shelf() {
  const { t, i18n } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const stages = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState<ShelfId | null>(null);
  const [play, setPlay] = useState(false);
  const [ready, setReady] = useState(false);
  const number = (x: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(x);

  // The parts turn once most of the shelf is in view.
  useEffect(() => {
    const box = container.current;
    if (!box) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setPlay(true);
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    <section aria-labelledby="shelf-title" className="mt-12">
      <h2 id="shelf-title" className="text-xl font-medium text-balance">
        {t('showroom.title')}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-fg-muted text-pretty">{t('showroom.hint')}</p>
      <div ref={container} className="relative mt-5">
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {SHELF.map((e, i) => (
            <li key={e.id}>
              <a
                href={`#try=${e.id}`}
                onPointerEnter={() => setActive(e.id)}
                onPointerLeave={() => setActive((a) => (a === e.id ? null : a))}
                onFocus={() => setActive(e.id)}
                onBlur={() => setActive((a) => (a === e.id ? null : a))}
                className="group block h-full rounded-lg border border-border bg-surface p-2 transition-colors duration-150 ease-out hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span
                  ref={(el) => {
                    stages.current[i] = el;
                  }}
                  className="relative block aspect-[4/3] overflow-hidden rounded-md bg-viewport"
                >
                  {!ready && <Skeleton className="absolute inset-0 size-full" />}
                </span>
                <span className="block px-1 pt-3 pb-1">
                  <span className="block text-sm font-medium">{t(`fixtures.${e.id}`)}</span>
                  <span className="mt-1 block text-sm text-fg-muted text-pretty">
                    {caption(e, t, number)}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <Suspense fallback={null}>
          <ShelfScene
            entries={SHELF}
            stages={stages}
            container={container}
            active={active}
            play={play}
            onReady={() => setReady(true)}
          />
        </Suspense>
      </div>
    </section>
  );
}
