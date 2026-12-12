import { useTranslation } from 'react-i18next';
import { LANGUAGES, type Language } from '../i18n';
import { useTheme } from '../theme';

const controlBase =
  'inline-flex h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm ' +
  'transition-colors duration-150 ease-out cursor-pointer';

export function SettingsBar() {
  const { t, i18n } = useTranslation();
  const { theme, toggle } = useTheme();
  const current = (i18n.resolvedLanguage ?? 'en') as Language;

  return (
    <div className="flex items-center gap-2">
      <div
        role="group"
        aria-label={t('settings.language')}
        className="flex rounded-md border border-border-strong p-0.5"
      >
        {LANGUAGES.map((lng) => (
          <button
            key={lng}
            type="button"
            lang={lng}
            aria-pressed={current === lng}
            onClick={() => void i18n.changeLanguage(lng)}
            className={`${controlBase} h-10 font-mono ${
              current === lng
                ? 'bg-surface-2 text-fg'
                : 'text-fg-muted hover:text-fg hover:bg-surface-2/60'
            }`}
          >
            {/* Language codes, not labels: EN, PT. */}
            {lng.toUpperCase()}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-label={theme === 'dark' ? t('settings.themeToLight') : t('settings.themeToDark')}
        title={theme === 'dark' ? t('settings.themeToLight') : t('settings.themeToDark')}
        className={`${controlBase} border border-border-strong text-fg-muted hover:text-fg hover:bg-surface-2`}
      >
        {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
      </button>
    </div>
  );
}

export function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}
