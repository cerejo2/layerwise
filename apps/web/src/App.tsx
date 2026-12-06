import { GOALS } from '@layerwise/core';
import { useTranslation } from 'react-i18next';
import { LogoMark } from './components/Logo';
import { SettingsBar } from './components/SettingsBar';

/**
 * Phase 0 shell: proves tokens, i18n and the core package are wired.
 * Real screens (Showroom, Ask, Compare, Export) come after the 1b design gate.
 */
export function App() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent"
      >
        {t('app.skipToContent')}
      </a>

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <LogoMark />
          <div className="leading-tight">
            <p className="text-base font-semibold tracking-tight">{t('app.name')}</p>
            <p className="text-xs text-fg-muted">{t('app.tagline')}</p>
          </div>
        </div>
        <SettingsBar />
      </header>

      <main
        id="main"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 sm:px-6 lg:py-16"
      >
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
          {t('home.eyebrow')}
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {t('home.title')}
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-fg-muted text-pretty">{t('home.subtitle')}</p>

        <section
          aria-labelledby="drop-title"
          className="mt-10 grid place-items-center rounded-xl border-2 border-dashed border-border-strong bg-viewport/70 px-6 py-16 text-center shadow-panel"
        >
          <LayersGlyph />
          <h2 id="drop-title" className="mt-5 text-xl font-semibold">
            {t('home.dropTitle')}
          </h2>
          <p className="mt-2 text-sm text-fg-muted">{t('home.dropHint')}</p>
        </section>

        <section aria-labelledby="goals-title" className="mt-10">
          <h2 id="goals-title" className="text-sm font-medium text-fg-muted">
            {t('home.goalsLabel')}
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {GOALS.map((goal) => (
              <li
                key={goal}
                className="rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium"
              >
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
      className="size-12 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M24 6 42 15 24 24 6 15z" />
      <path d="m6 24 18 9 18-9" opacity=".7" />
      <path d="m6 33 18 9 18-9" opacity=".45" />
    </svg>
  );
}
