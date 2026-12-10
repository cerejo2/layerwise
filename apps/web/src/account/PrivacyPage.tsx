import { useTranslation } from 'react-i18next';
import { captchaSiteKey } from './captcha';
import { AccountShell } from './SignIn';

/** The privacy policy, in the app's two languages. The contact is the owner's. */
export const CONTACT = 'sigmaswk@gmail.com';
const SECTIONS = [
  'files',
  'shops',
  'shopOwners',
  'account',
  'connector',
  'where',
  'never',
  'captcha',
  'delete',
  'ai',
  'changes',
] as const;

export function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <AccountShell>
      <article className="max-w-2xl">
        <h1 className="text-3xl font-medium tracking-[-0.02em] text-balance">
          {t('privacy.title')}
        </h1>
        <p className="mt-2 font-mono text-xs text-fg-subtle">{t('privacy.updated')}</p>
        <p className="mt-6 text-fg-muted text-pretty">{t('privacy.intro')}</p>
        {/* Turnstile is only in builds that have its site key (captcha.ts). */}
        {SECTIONS.filter((s) => s !== 'captcha' || captchaSiteKey).map((s) => (
          <section key={s} className="mt-8">
            <h2 className="text-lg font-medium text-balance">{t(`privacy.${s}Title`)}</h2>
            {t(`privacy.${s}Body`)
              .split('\n\n')
              .map((para) => (
                <p key={para} className="mt-3 text-sm leading-6 text-fg-muted text-pretty">
                  {para}
                </p>
              ))}
          </section>
        ))}
        <section className="mt-8">
          <h2 className="text-lg font-medium">{t('privacy.contactTitle')}</h2>
          <p className="mt-3 text-sm leading-6 text-fg-muted text-pretty">
            {t('privacy.contactBody')}{' '}
            <a href={`mailto:${CONTACT}`} className="text-fg underline underline-offset-4">
              {CONTACT}
            </a>
          </p>
        </section>
      </article>
    </AccountShell>
  );
}
