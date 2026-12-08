import { GOALS } from '@layerwise/core';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader, SkipLink } from './components/AppHeader';

// three.js, the engine worker and the AI providers only load when a 3D screen is opened.
const DebugPage = lazy(() => import('./debug/DebugPage'));
const ToolPage = lazy(() => import('./tool/ToolPage'));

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
  // "#make=…" is a part Claude made in the chat; the tool opens it and moves to "#ask".
  if (hash === '#debug' || hash === '#ask' || hash.startsWith('#make=')) {
    return (
      <Suspense fallback={<PageLoading />}>
        {hash === '#debug' ? <DebugPage /> : <ToolPage />}
      </Suspense>
    );
  }
  return <Home />;
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="grid min-h-dvh place-items-center text-sm text-fg-muted">
      {t('tool.loading')}
    </p>
  );
}

/**
 * The landing shell. The questions screen (#ask) is live; Showroom, Compare and Export come in
 * later phases, and the designed landing page after them.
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
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <a
              href="#ask"
              className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent transition-colors duration-150 ease-out hover:bg-accent/90"
            >
              {t('home.start')}
            </a>
            <a
              href="#debug"
              className="inline-flex min-h-11 items-center rounded-md px-4 text-sm text-fg-muted transition-colors duration-150 ease-out hover:text-fg"
            >
              {t('home.tryEngine')}
            </a>
          </div>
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
