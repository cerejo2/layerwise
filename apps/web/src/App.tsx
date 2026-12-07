import { GOALS } from '@layerwise/core';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, SkipLink } from './components/AppHeader';

// three.js and the engine worker only load when the debug view is opened.
const DebugPage = lazy(() => import('./debug/DebugPage'));

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

export function App() {
  const hash = useHash();
  if (hash === '#debug') {
    return (
      <Suspense fallback={<PageLoading />}>
        <DebugPage />
      </Suspense>
    );
  }
  return <Home />;
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="grid min-h-dvh place-items-center text-sm text-fg-muted">
      {t('debug.loading')}
    </p>
  );
}

/**
 * Phase 0 shell: proves tokens, i18n and the core package are wired.
 * Real screens (Showroom, Ask, Compare, Export) come after the 1b design gate.
 */
function Home() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <AppHeader />

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 sm:px-6 lg:py-16"
      >
        <p className="text-sm text-fg-subtle">{t('home.eyebrow')}</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-medium tracking-[-0.02em] text-balance sm:text-5xl lg:text-6xl">
          {t('home.title')}
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-fg-muted text-pretty">{t('home.subtitle')}</p>

        {/* A dashed edge only here: it's where a file will be dropped. */}
        <section
          aria-labelledby="drop-title"
          className="mt-12 grid place-items-center rounded-lg border border-dashed border-border-strong bg-surface px-6 py-16 text-center"
        >
          <LayersGlyph />
          <h2 id="drop-title" className="mt-5 text-xl font-medium text-balance">
            {t('home.dropTitle')}
          </h2>
          <p className="mt-2 max-w-md text-sm text-fg-muted text-pretty">{t('home.dropHint')}</p>
          <a
            href="#debug"
            className="mt-6 inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent transition-colors duration-150 ease-out hover:bg-accent/90"
          >
            {t('home.tryEngine')}
          </a>
        </section>

        <section aria-labelledby="goals-title" className="mt-10">
          <h2 id="goals-title" className="text-sm font-medium text-fg-muted">
            {t('home.goalsLabel')}
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {GOALS.map((goal) => (
              <li key={goal} className="rounded-md border border-border px-3 py-2 text-sm">
                {t(`goals.${goal}`)}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-5 text-xs text-fg-muted sm:px-6">
        <p>{t('footer.privacy')}</p>
        <p className="font-mono">{t('footer.license')}</p>
      </footer>
    </div>
  );
}

function LayersGlyph() {
  return (
    <svg
      viewBox="0 0 48 48"
      className="size-12 text-fg-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M24 6 42 15 24 24 6 15z" />
      <path d="m6 24 18 9 18-9" opacity=".7" />
      <path d="m6 33 18 9 18-9" opacity=".45" />
    </svg>
  );
}
