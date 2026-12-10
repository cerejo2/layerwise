/**
 * The Showroom's shelf on the first screen (WORKFLOW §5.3): sample parts you can open without a
 * file. Each card is a link that opens the part on the questions screen and runs the search.
 * The cards and their captions are plain HTML, here at once; the 3D comes after, on its own.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '../components/Progress';
import { whenIdle } from '../lib/whenIdle';
import { SHELF, shelfCaption } from './caption';
import type { ShelfId } from './shelf';

const ShelfScene = lazy(() => import('./ShelfScene'));

export function Shelf() {
  const { t, i18n } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const stages = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState<ShelfId | null>(null);
  const [play, setPlay] = useState(false);
  const [ready, setReady] = useState(false);
  const [load, setLoad] = useState(false);

  // The 3D (three.js, most of a megabyte) loads once the shelf reaches the screen and the page
  // has painted: on a phone it starts below the fold, and a visit that never scrolls there never
  // pays for it (WORKFLOW §5.6). The parts turn once most of it is in view.
  useEffect(() => {
    const box = container.current;
    if (!box) return;
    let cancel = () => {};
    const near = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      near.disconnect();
      cancel = whenIdle(() => setLoad(true));
    });
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        setPlay(true);
      },
      { threshold: 0.4 },
    );
    near.observe(box);
    seen.observe(box);
    return () => {
      near.disconnect();
      seen.disconnect();
      cancel();
    };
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
                    {shelfCaption(e, t, i18n.language)}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        {load && (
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
        )}
      </div>
    </section>
  );
}
