/**
 * The AI settings, and the one-time "what leaves your browser" dialog (WORKFLOW §3.5). Native
 * <dialog>: focus trap, Esc and the backdrop come with the platform.
 */
import { CLAUDE_MODES, listModels, PROVIDER_IDS, type ProviderId } from '@layerwise/ai';
import { useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Chevron } from '../components/ui';
import { connectorUrl } from '../account/index';
import { forgetAIKeys } from '../ai/settings';
import { FreeUsage } from './FreeUsage';
import { updateSettings, useTool } from './store';

export interface DialogHandle {
  open(): void;
}

const input =
  'h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2';
const selectClass = `${input} cursor-pointer appearance-none pr-9`;
const secondary =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-border-strong px-4 text-sm font-medium text-fg transition-colors duration-150 hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50';
const primary =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-accent bg-accent px-4 text-sm font-medium text-on-accent transition-colors duration-150 hover:bg-accent/90';
const quiet =
  'min-h-11 rounded-md px-3 text-sm text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg';

const HOSTS: Record<'claude' | 'gemini', string> = {
  claude: 'api.anthropic.com',
  gemini: 'generativelanguage.googleapis.com',
};

function Dialog({
  dialogRef,
  labelledBy,
  children,
}: {
  dialogRef: Ref<HTMLDialogElement>;
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      // Clicking the backdrop (the dialog element itself, outside the content) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-border bg-surface p-0 text-fg backdrop:bg-bg/80"
    >
      <div className="flex max-h-[85dvh] flex-col gap-5 overflow-y-auto p-6">{children}</div>
    </dialog>
  );
}

export function AISettingsDialog({ ref }: { ref: Ref<DialogHandle> }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const settings = useTool((s) => s.settings);
  const id = useId();
  const [models, setModels] = useState<{
    for: 'gemini' | 'ollama' | null;
    list: string[];
    state: 'idle' | 'loading' | 'error';
  }>({ for: null, list: [], state: 'idle' });

  useImperativeHandle(ref, () => ({ open: () => dialog.current?.showModal() }), []);

  const fetchModels = async (which: 'gemini' | 'ollama') => {
    setModels({ for: which, list: [], state: 'loading' });
    try {
      const list = await listModels(
        which === 'gemini'
          ? { id: 'gemini', apiKey: settings.gemini.apiKey.trim() }
          : { id: 'ollama', baseUrl: settings.ollama.baseUrl.trim() },
      );
      setModels({ for: which, list, state: 'idle' });
    } catch {
      setModels({ for: which, list: [], state: 'error' });
    }
  };

  const modelPicker = (which: 'gemini' | 'ollama', value: string, canList: boolean) => {
    const listed = models.for === which ? models.list : [];
    const options = value && !listed.includes(value) ? [value, ...listed] : listed;
    return (
      <div>
        <label htmlFor={`${id}-${which}-model`} className="mb-2 block text-sm font-medium">
          {t('ai.model')}
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <select
              id={`${id}-${which}-model`}
              value={value}
              onChange={(e) =>
                updateSettings({ [which]: { ...settings[which], model: e.target.value } })
              }
              className={selectClass}
            >
              <option value="" disabled>
                {t('ai.pickModel')}
              </option>
              {options.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <Chevron />
          </div>
          <button
            type="button"
            disabled={!canList || (models.for === which && models.state === 'loading')}
            onClick={() => void fetchModels(which)}
            className={secondary}
          >
            {models.for === which && models.state === 'loading'
              ? t('ai.modelsLoading')
              : t('ai.loadModels')}
          </button>
        </div>
        {models.for === which && models.state === 'error' && (
          <p role="alert" className="mt-2 text-xs text-danger text-pretty">
            {which === 'ollama' ? t('ai.error.unreachable') : t('ai.modelsError')}
          </p>
        )}
        {models.for === which && models.state === 'idle' && models.list.length === 0 && (
          <p className="mt-2 text-xs text-fg-muted">{t('ai.noModels')}</p>
        )}
      </div>
    );
  };

  const keyField = (which: 'claude' | 'gemini') => (
    <div>
      <label htmlFor={`${id}-${which}-key`} className="mb-2 block text-sm font-medium">
        {t('ai.key')}
      </label>
      <input
        id={`${id}-${which}-key`}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={settings[which].apiKey}
        onChange={(e) =>
          updateSettings({ [which]: { ...settings[which], apiKey: e.target.value } })
        }
        className={`${input} font-mono`}
      />
      <p className="mt-2 text-xs text-fg-muted text-pretty">{t(`ai.keyHint.${which}`)}</p>
    </div>
  );

  const hasKeys = settings.claude.apiKey !== '' || settings.gemini.apiKey !== '';

  return (
    <Dialog dialogRef={dialog} labelledBy={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-medium text-balance">
        {t('ai.settingsTitle')}
      </h2>

      <fieldset>
        <legend className="sr-only">{t('ai.settingsTitle')}</legend>
        <div className="flex flex-col gap-2">
          {PROVIDER_IDS.map((p) => (
            <label
              key={p}
              className={`flex cursor-pointer gap-3 rounded-md border p-3 transition-colors duration-150 ${
                settings.provider === p
                  ? 'border-accent bg-surface-2'
                  : 'border-border hover:bg-surface-2'
              }`}
            >
              <input
                type="radio"
                name={`${id}-provider`}
                value={p}
                checked={settings.provider === p}
                onChange={() => updateSettings({ provider: p })}
                className="mt-1 accent-accent"
              />
              <span>
                <span className="block text-sm font-medium">{t(`ai.providers.${p}`)}</span>
                <span className="block text-xs text-fg-muted text-pretty">
                  {t(`ai.providerHint.${p}`)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {settings.provider === 'free' && <FreeDetails />}

      {settings.provider === 'claude' && (
        <>
          {keyField('claude')}
          <div>
            <label htmlFor={`${id}-mode`} className="mb-2 block text-sm font-medium">
              {t('ai.model')}
            </label>
            <div className="relative">
              <select
                id={`${id}-mode`}
                value={settings.claude.mode}
                onChange={(e) =>
                  updateSettings({
                    claude: {
                      ...settings.claude,
                      mode: CLAUDE_MODES.find((m) => m === e.target.value) ?? 'auto',
                    },
                  })
                }
                className={selectClass}
              >
                {CLAUDE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(`ai.modes.${m}`)}
                  </option>
                ))}
              </select>
              <Chevron />
            </div>
          </div>
        </>
      )}

      {settings.provider === 'gemini' && (
        <>
          {keyField('gemini')}
          {modelPicker('gemini', settings.gemini.model, settings.gemini.apiKey.trim() !== '')}
        </>
      )}

      {settings.provider === 'ollama' && (
        <>
          <div>
            <label htmlFor={`${id}-ollama-url`} className="mb-2 block text-sm font-medium">
              {t('ai.ollamaUrl')}
            </label>
            <input
              id={`${id}-ollama-url`}
              type="url"
              spellCheck={false}
              value={settings.ollama.baseUrl}
              onChange={(e) =>
                updateSettings({ ollama: { ...settings.ollama, baseUrl: e.target.value } })
              }
              className={`${input} font-mono`}
            />
            <p className="mt-2 text-xs text-fg-muted text-pretty">
              {t('ai.ollamaHint')}{' '}
              <code className="font-mono text-fg">OLLAMA_ORIGINS={window.location.origin}</code>
            </p>
          </div>
          {modelPicker('ollama', settings.ollama.model, settings.ollama.baseUrl.trim() !== '')}
        </>
      )}

      {(settings.provider === 'claude' || settings.provider === 'gemini') && (
        <label className="flex cursor-pointer gap-3">
          <input
            type="checkbox"
            checked={settings.remember}
            onChange={(e) => updateSettings({ remember: e.target.checked })}
            className="mt-1 accent-accent"
          />
          <span>
            <span className="block text-sm font-medium">{t('ai.remember')}</span>
            <span className="block text-xs text-fg-muted text-pretty">{t('ai.rememberHint')}</span>
          </span>
        </label>
      )}

      <InClaude />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <button
          type="button"
          disabled={!hasKeys}
          onClick={() => {
            forgetAIKeys();
            updateSettings({
              claude: { ...settings.claude, apiKey: '' },
              gemini: { ...settings.gemini, apiKey: '' },
            });
          }}
          className={`${quiet} disabled:cursor-not-allowed disabled:opacity-50`}
        >
          {t('ai.forget')}
        </button>
        <button type="button" onClick={() => dialog.current?.close()} className={primary}>
          {t('ai.close')}
        </button>
      </div>
    </Dialog>
  );
}

/** Asked once per cloud provider, before the first request: exactly what leaves the browser. */
export function ConsentDialog({
  ref,
  provider,
  onSend,
}: {
  ref: Ref<DialogHandle>;
  provider: ProviderId;
  onSend: () => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const consented = useTool((s) => s.settings.consented);
  const id = useId();
  useImperativeHandle(ref, () => ({ open: () => dialog.current?.showModal() }), []);
  if (provider !== 'claude' && provider !== 'gemini' && provider !== 'free') return null;
  const name = t(`ai.providers.${provider}`);
  const isFree = provider === 'free';

  return (
    <Dialog dialogRef={dialog} labelledBy={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-medium text-balance">
        {t('ai.consent.title')}
      </h2>
      <div className="flex flex-col gap-3 text-sm">
        <p>{isFree ? t('ai.consent.freeIntro') : t('ai.consent.intro', { provider: name })}</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-fg-muted">
          <li className="text-pretty">{t('ai.consent.views')}</li>
          <li className="text-pretty">{t('ai.consent.numbers')}</li>
          <li className="text-pretty">{t('ai.consent.language')}</li>
        </ul>
        <p className="text-pretty">{t('ai.consent.not')}</p>
        {isFree ? (
          <>
            <p className="text-fg-muted text-pretty">{t('ai.consent.freeVia')}</p>
            <p className="text-fg-muted text-pretty">{t('ai.consent.freeTraining')}</p>
            <p className="text-fg-muted text-pretty">{t('ai.consent.freeCost')}</p>
          </>
        ) : (
          <>
            <p className="text-fg-muted text-pretty">
              {t('ai.consent.direct', { host: HOSTS[provider] })}
            </p>
            <p className="text-fg-muted text-pretty">{t('ai.consent.cost')}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        <button type="button" onClick={() => dialog.current?.close()} className={quiet}>
          {t('ai.consent.cancel')}
        </button>
        <button
          type="button"
          onClick={() => {
            updateSettings({ consented: [...new Set([...consented, provider])] });
            dialog.current?.close();
            onSend();
          }}
          className={primary}
        >
          {t('ai.consent.send')}
        </button>
      </div>
    </Dialog>
  );
}

/** The free AI in the settings: no key, the day's analyses, where the views go. */
function FreeDetails() {
  const { t } = useTranslation();
  const free = useTool((s) => s.free);
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      {free?.available && <FreeUsage quota={free.quota} />}
      <p className="text-xs text-fg-muted text-pretty">
        {free && !free.available ? t('ai.free.off') : t('ai.free.how')}
      </p>
    </div>
  );
}

/** The other way to use an AI: Claude calls Layerwise, on the person's own Claude plan. */
function InClaude() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const id = useId();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(connectorUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an old browser, a denied permission): the address is there to select.
    }
  };
  return (
    <section
      aria-labelledby={`${id}-claude`}
      className="flex flex-col gap-3 border-t border-border pt-4"
    >
      <h3 id={`${id}-claude`} className="text-sm font-medium">
        {t('ai.inClaude.title')}
      </h3>
      <p className="text-xs text-fg-muted text-pretty">{t('ai.inClaude.body')}</p>
      <div className="flex gap-2">
        <input
          readOnly
          aria-label={t('ai.inClaude.address')}
          value={connectorUrl}
          onFocus={(e) => e.currentTarget.select()}
          className={`${input} font-mono text-xs`}
        />
        <button type="button" onClick={() => void copy()} className={secondary}>
          {copied ? t('ai.inClaude.copied') : t('ai.inClaude.copy')}
        </button>
      </div>
      <p className="text-xs text-fg-muted text-pretty">
        {t('ai.inClaude.steps')}{' '}
        <a href="#parts" className="text-fg underline underline-offset-4">
          {t('ai.inClaude.parts')}
        </a>
        {' · '}
        <a href="#claude" className="text-fg underline underline-offset-4">
          {t('ai.inClaude.guide')}
        </a>
      </p>
    </section>
  );
}
