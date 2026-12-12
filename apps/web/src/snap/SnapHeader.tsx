/**
 * The landing's header: the name, the account, language and theme, and the one call that matters,
 * open a part (on a phone too). Clear over the film; once you scroll it gets a backing, so the
 * words never sit straight on the 3D.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accountsOn, appHref } from '../account/index';
import { MoonIcon, SunIcon } from '../components/SettingsBar';
import { useTheme } from '../theme';

const scrolledNow = () => window.scrollY > 24;

export function SnapHeader() {
  const { t, i18n } = useTranslation();
  const { theme, toggle } = useTheme();
  const [scrolled, setScrolled] = useState(scrolledNow);
  useEffect(() => {
    const on = () => setScrolled(scrolledNow());
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const pt = i18n.resolvedLanguage === 'pt';

  return (
    <header
      data-scrolled={scrolled}
      className="sn-header fixed inset-x-0 top-0 z-30 flex items-center gap-2 px-4 py-2.5 sm:px-8"
    >
      <a href={appHref('#')} className="sn-display mr-auto text-[1.75rem] sm:text-[1.9rem]">
        Layerwise
      </a>
      {accountsOn && (
        <a href={appHref('#signin')} className="sn-chip hidden sm:inline-flex">
          {t('account.signIn')}
        </a>
      )}
      <button
        type="button"
        lang={pt ? 'en' : 'pt'}
        className="sn-chip sn-mono"
        onClick={() => void i18n.changeLanguage(pt ? 'en' : 'pt')}
        aria-label={pt ? 'English' : 'Português'}
      >
        {pt ? 'EN' : 'PT'}
      </button>
      <button
        type="button"
        className="sn-chip"
        onClick={toggle}
        aria-label={theme === 'dark' ? t('settings.themeToLight') : t('settings.themeToDark')}
        title={theme === 'dark' ? t('settings.themeToLight') : t('settings.themeToDark')}
      >
        {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
      </button>
      <a href={appHref('#ask')} className="sn-btn sn-btn--sm whitespace-nowrap" data-solid>
        {t('landing.open')}
      </a>
    </header>
  );
}
