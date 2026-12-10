import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { accountsOn, appHref, auth, useSession } from '../account/index';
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

export function AppHeader({
  wide = false,
  account = true,
  children,
}: {
  wide?: boolean;
  /** Off through a shop's link: its clients have no account to sign in to (§5.4). */
  account?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    // Below lg the account's links take a second row, so no word breaks in two.
    <header
      className={`mx-auto flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-4 sm:px-6 lg:flex-nowrap ${wide ? 'max-w-[1440px]' : 'max-w-6xl'}`}
    >
      <a href={appHref('#')} className="mr-auto flex min-h-11 items-center gap-2.5 rounded-md">
        <LogoMark className="size-7" />
        <span className="text-base font-medium">{t('app.name')}</span>
      </a>
      {children}
      {account && <AccountLinks />}
      <SettingsBar />
    </header>
  );
}

const headerLink =
  'inline-flex min-h-11 items-center rounded-md px-2 text-sm whitespace-nowrap text-fg-muted transition-colors duration-150 ease-out hover:text-fg';

/** Sign in, or the account's parts and sign out. */
function AccountLinks() {
  const { t } = useTranslation();
  const session = useSession();
  if (!accountsOn) return null;
  if (!session) {
    return (
      <a href={appHref('#signin')} className={headerLink}>
        {t('account.signIn')}
      </a>
    );
  }
  return (
    <nav
      aria-label={session.account.email ?? undefined}
      className="order-last -ml-2 flex w-full items-center gap-1 lg:order-none lg:ml-0 lg:w-auto"
    >
      <a href={appHref('#parts')} className={headerLink}>
        {t('account.myParts')}
      </a>
      <a href={appHref('#shop')} className={headerLink}>
        {t('account.myShop')}
      </a>
      <button
        type="button"
        className={`${headerLink} cursor-pointer`}
        onClick={() => {
          void auth.signOut();
          window.location.hash = '';
        }}
      >
        {t('account.signOut')}
      </button>
    </nav>
  );
}
