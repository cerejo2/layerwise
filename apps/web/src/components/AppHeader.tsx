import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LogoMark } from './Logo';
import { SettingsBar } from './SettingsBar';

export function SkipLink() {
  const { t } = useTranslation();
  return (
    <a
      href="#main"
      onClick={(e) => {
        // Hash routing: don't let the skip link change the route.
        e.preventDefault();
        document.getElementById('main')?.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent"
    >
      {t('app.skipToContent')}
    </a>
  );
}

export function AppHeader({ wide = false, children }: { wide?: boolean; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <header
      className={`mx-auto flex w-full items-center justify-between gap-4 px-4 py-4 sm:px-6 ${wide ? 'max-w-[1440px]' : 'max-w-6xl'}`}
    >
      <a href="#" className="flex items-center gap-3 rounded-md">
        <LogoMark />
        <div className="leading-tight">
          <p className="text-base font-semibold tracking-tight">{t('app.name')}</p>
          <p className="text-xs text-fg-muted">{t('app.tagline')}</p>
        </div>
      </a>
      <div className="flex items-center gap-3">
        {children}
        <SettingsBar />
      </div>
    </header>
  );
}
