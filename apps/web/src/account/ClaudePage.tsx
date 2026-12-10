import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connectorUrl } from './index';
import { AccountShell } from './SignIn';

/**
 * How to use Layerwise in Claude: the page the connector's directory listing links to as its
 * documentation. Public, no sign-in, in the app's two languages.
 */
const EXAMPLES = ['hook', 'bracket', 'box', 'settings'] as const;
const SECTIONS = ['card', 'app', 'limits'] as const;

export function ClaudePage() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(connectorUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard: the address is there to select.
    }
  };
  const paras = (key: string) =>
    t(key)
      .split('\n\n')
      .map((p) => (
        <p key={p} className="mt-3 text-sm leading-6 text-fg-muted text-pretty">
          {p}
        </p>
      ));
  return (
    <AccountShell>
      <article className="max-w-2xl">
        <h1 className="text-3xl font-medium tracking-[-0.02em] text-balance">
          {t('claude.title')}
        </h1>
        <p className="mt-6 text-fg-muted text-pretty">{t('claude.intro')}</p>

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('claude.connectTitle')}</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-fg-muted">
            <li>{t('claude.connect1')}</li>
            <li>{t('claude.connect2')}</li>
            <li>{t('claude.connect3')}</li>
          </ol>
          <div className="mt-4 flex gap-2">
            <input
              readOnly
              aria-label={t('ai.inClaude.address')}
              value={connectorUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-3 py-2 font-mono text-xs text-fg"
            />
            <button
              type="button"
              onClick={() => void copy()}
              className="rounded-md border border-border-strong px-3 py-2 text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {copied ? t('ai.inClaude.copied') : t('ai.inClaude.copy')}
            </button>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('claude.askTitle')}</h2>
          {paras('claude.askBody')}
          <ul className="mt-3 space-y-2">
            {EXAMPLES.map((e) => (
              <li
                key={e}
                className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg"
              >
                {t(`claude.example.${e}`)}
              </li>
            ))}
          </ul>
        </section>

        {SECTIONS.map((s) => (
          <section key={s} className="mt-8">
            <h2 className="text-lg font-medium text-balance">{t(`claude.${s}Title`)}</h2>
            {paras(`claude.${s}Body`)}
            {s === 'card' && (
              <img
                src={`${import.meta.env.BASE_URL}claude-card.png`}
                alt={t('claude.cardAlt')}
                width={520}
                height={607}
                loading="lazy"
                className="mt-4 w-full max-w-md rounded-lg border border-border"
              />
            )}
          </section>
        ))}

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('claude.partsTitle')}</h2>
          {paras('claude.partsBody')}
          <p className="mt-3 text-sm leading-6 text-fg-muted">
            <a href="#parts" className="text-fg underline underline-offset-4">
              {t('ai.inClaude.parts')}
            </a>
            {' · '}
            <a href="#privacy" className="text-fg underline underline-offset-4">
              {t('account.privacyLink')}
            </a>
          </p>
        </section>
      </article>
    </AccountShell>
  );
}
