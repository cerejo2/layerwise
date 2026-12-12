import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connectorUrl } from './index';
import { AccountShell } from './SignIn';
import { button } from '../components/button';
import { chip, chipOff, chipOn } from '../components/ui';

/**
 * How to use Layerwise from a chat: Claude, ChatGPT, Gemini and Grok all reach the same
 * connector (an MCP server that signs people in with OAuth), each from its own settings. The
 * page Claude's directory listing links to as its documentation (#claude), and #chat. Public, no
 * sign-in, in the app's two languages.
 */
const APPS = ['claude', 'chatgpt', 'gemini', 'grok'] as const;
type App = (typeof APPS)[number];
const EXAMPLES = ['hook', 'bracket', 'box', 'settings'] as const;
const SECTIONS = ['card', 'app', 'limits'] as const;
/** The local server's setup, for chat apps that start it on your computer. */
const LOCAL_GUIDE = 'https://github.com/cerejo2/layerwise/tree/main/packages/mcp#readme';

export function ChatPage() {
  const { t, i18n } = useTranslation();
  const [app, setApp] = useState<App>('claude');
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
  const note = `chat.apps.${app}.note`;
  return (
    <AccountShell>
      <article className="max-w-2xl">
        <h1 className="lw-title text-4xl text-balance sm:text-5xl">{t('chat.title')}</h1>
        <p className="mt-6 text-fg-muted text-pretty">{t('chat.intro')}</p>

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('chat.connectTitle')}</h2>
          <div role="group" aria-label={t('chat.pick')} className="mt-3 flex flex-wrap gap-2">
            {APPS.map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={app === a}
                onClick={() => setApp(a)}
                className={`${chip} px-4 ${app === a ? chipOn : chipOff}`}
              >
                {t(`chat.apps.${a}.name`)}
              </button>
            ))}
          </div>
          <ol
            aria-live="polite"
            className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6 text-fg-muted"
          >
            {(['s1', 's2', 's3'] as const).map((s) => (
              <li key={s}>{t(`chat.apps.${app}.${s}`)}</li>
            ))}
          </ol>
          <div className="mt-4 flex gap-2">
            <input
              readOnly
              aria-label={t('ai.inChat.address')}
              value={connectorUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-3 py-2 font-mono text-xs text-fg"
            />
            <button type="button" onClick={() => void copy()} className={button.secondary}>
              {copied ? t('ai.inChat.copied') : t('ai.inChat.copy')}
            </button>
          </div>
          {i18n.exists(note) && (
            <p className="mt-3 text-xs leading-5 text-fg-subtle text-pretty">{t(note)}</p>
          )}
          <p className="mt-2 text-xs leading-5 text-fg-subtle text-pretty">{t('chat.menus')}</p>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('chat.localTitle')}</h2>
          <p className="mt-3 text-sm leading-6 text-fg-muted text-pretty">
            {t('chat.localBody')}{' '}
            <a
              href={LOCAL_GUIDE}
              target="_blank"
              rel="noreferrer"
              className="text-fg underline underline-offset-4"
            >
              {t('chat.localLink')}
            </a>
          </p>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('chat.askTitle')}</h2>
          {paras('chat.askBody')}
          <ul className="mt-3 space-y-2">
            {EXAMPLES.map((e) => (
              <li
                key={e}
                className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg"
              >
                {t(`chat.example.${e}`)}
              </li>
            ))}
          </ul>
        </section>

        {SECTIONS.map((s) => (
          <section key={s} className="mt-8">
            <h2 className="text-lg font-medium text-balance">{t(`chat.${s}Title`)}</h2>
            {paras(`chat.${s}Body`)}
            {s === 'card' && (
              <img
                src={`${import.meta.env.BASE_URL}claude-card.png`}
                alt={t('chat.cardAlt')}
                width={520}
                height={607}
                loading="lazy"
                className="mt-4 w-full max-w-md rounded-lg border border-border"
              />
            )}
          </section>
        ))}

        <section className="mt-8">
          <h2 className="text-lg font-medium text-balance">{t('chat.partsTitle')}</h2>
          {paras('chat.partsBody')}
          <p className="mt-3 text-sm leading-6 text-fg-muted">
            <a href="#parts" className="text-fg underline underline-offset-4">
              {t('ai.inChat.parts')}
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
