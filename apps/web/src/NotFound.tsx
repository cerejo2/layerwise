/**
 * An address the app doesn't know (a `#word` that is no page): the print that came off the bed.
 * The filament draws itself in a tangle while the nozzle goes on extruding into the air, the way
 * a print turns to spaghetti once it lets go. Reduced motion: the tangle, already there.
 */
import { useTranslation } from 'react-i18next';
import { appHref } from './account/index';
import { AppHeader, SkipLink } from './components/AppHeader';
import { button } from './components/button';

/** A tangle of filament, the same every time: a loose walk of loops below the nozzle. */
function spaghetti(): string {
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let x = 300;
  let y = 70;
  let d = `M${x} ${y}`;
  for (let i = 0; i < 46; i++) {
    const loop = 28 + rand() * 70;
    const angle = rand() * Math.PI * 2;
    const nx = Math.min(560, Math.max(40, x + Math.cos(angle) * loop));
    const ny = Math.min(270, Math.max(90, y + Math.sin(angle) * loop * 0.6 + 5));
    const c1x = x + (rand() - 0.5) * 140;
    const c1y = y + (rand() - 0.2) * 90;
    const c2x = nx + (rand() - 0.5) * 140;
    const c2y = ny + (rand() - 0.6) * 90;
    d += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${nx.toFixed(1)} ${ny.toFixed(1)}`;
    x = nx;
    y = ny;
  }
  return d;
}

const TANGLE = spaghetti();

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <AppHeader wide />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid w-full max-w-[1440px] flex-1 content-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center wide:px-12"
      >
        <div>
          <p className="font-mono text-sm text-fg-subtle">404</p>
          <h1 className="mt-3 max-w-[14ch] text-[clamp(2.4rem,1rem+4vw,5rem)] leading-[1] font-medium tracking-[-0.04em] text-balance">
            {t('notFound.title')}
          </h1>
          <p className="mt-5 max-w-md text-lg text-fg-muted text-pretty">{t('notFound.body')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={appHref('#')} className={`${button.primary} lw-btn--lg`}>
              {t('notFound.home')}
            </a>
            <a href={appHref('#ask')} className={`${button.secondary} lw-btn--lg`}>
              {t('landing.open')}
            </a>
          </div>
        </div>
        <svg
          viewBox="0 0 600 300"
          aria-hidden="true"
          className="h-auto w-full rounded-xl bg-viewport"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* The bed, and the corner of the print that stayed on it. */}
          <path d="M30 282H570" stroke="var(--lw-border-strong)" strokeWidth="2" />
          <path d="M70 282v-8h90v8" stroke="var(--lw-fg-muted)" strokeWidth="1.5" />
          <path
            d={TANGLE}
            pathLength={1}
            className="lw-spaghetti"
            stroke="var(--lw-fg)"
            strokeWidth="1.6"
            opacity="0.85"
          />
          {/* The nozzle, still at it. */}
          <path d="M284 22h32v18l-8 12h-16l-8-12Z" stroke="var(--lw-fg)" strokeWidth="1.5" />
          <path d="M300 52v18" stroke="var(--lw-accent)" strokeWidth="2.5" />
        </svg>
      </main>
    </div>
  );
}
