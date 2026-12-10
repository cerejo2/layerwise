/**
 * What the AI made of the part (WORKFLOW §3.4): sure enough, it pre-fills the answers and says
 * what it filled; unsure, it shows its guess and fills nothing. The user confirms either way.
 */
import { FREE_DAILY_LIMIT, type Locale } from '@layerwise/ai';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../account/index';
import { panel } from '../components/ui';
import { providerConfig, sendsOutside } from '../ai/settings';
import { AISettingsDialog, ConsentDialog, type DialogHandle } from './AIDialogs';
import { FreeUsage } from './FreeUsage';
import { AIThinking } from './AIThinking';
import {
  acceptInsight,
  cancelRecognise,
  recognise,
  refreshFreeStatus,
  undoInsight,
  useTool,
} from './store';

const button =
  'inline-flex min-h-11 items-center justify-center rounded-md border px-4 text-sm font-medium transition-colors duration-150 ease-out cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const primary = `${button} border-accent bg-accent text-on-accent hover:bg-accent/90`;
const secondary = `${button} border-border-strong text-fg hover:bg-surface-2`;
const quiet =
  'min-h-11 rounded-md px-3 text-sm text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg';

export function InsightCard() {
  const { t, i18n } = useTranslation();
  const settings = useTool((s) => s.settings);
  const ai = useTool((s) => s.ai);
  const hasPart = useTool((s) => s.part !== null);
  const free = useTool((s) => s.free);
  const s = useTool();
  const settingsDialog = useRef<DialogHandle>(null);
  const consentDialog = useRef<DialogHandle>(null);

  const cfg = providerConfig(settings);
  const provider = settings.provider;
  const name = t(`ai.providers.${provider}`);
  const locale: Locale = i18n.resolvedLanguage === 'pt' ? 'pt' : 'en';
  const isFree = cfg?.id === 'free';
  // The free AI can't be asked when it isn't switched on yet or the day's analyses are used.
  const session = useSession();
  const inShop = useTool((st) => st.shop !== null);
  // A shop's client has no Layerwise account (an anonymous session only sends jobs), and the
  // free AI's daily count is per account.
  const freeNoAccount = isFree && inShop && session === null;
  const freeOff = isFree && ((free !== null && !free.available) || freeNoAccount);
  const freeSpent = isFree && free !== null && free.quota.used >= free.quota.limit;

  useEffect(() => {
    if (isFree) void refreshFreeStatus();
  }, [isFree]);

  const ask = () => {
    if (!cfg) return;
    if (sendsOutside(cfg.id) && !settings.consented.includes(cfg.id)) {
      consentDialog.current?.open();
      return;
    }
    void recognise(locale);
  };

  const busy = ai.kind === 'rendering' || ai.kind === 'asking';

  return (
    <section aria-labelledby="ai-title" className={`${panel} flex flex-col gap-4 p-5`}>
      <div className="flex items-start justify-between gap-2">
        <h2 id="ai-title" className="text-sm font-medium">
          {t('ai.title')}
        </h2>
        <button
          type="button"
          onClick={() => settingsDialog.current?.open()}
          className={`${quiet} -mt-3 -mr-3`}
        >
          {t('ai.settings')}
        </button>
      </div>

      {!cfg && (
        <>
          <p className="text-sm text-fg-muted text-pretty">{t('ai.off')}</p>
          <button
            type="button"
            onClick={() => settingsDialog.current?.open()}
            className={secondary}
          >
            {t('ai.choose')}
          </button>
        </>
      )}

      {isFree && free?.available && <FreeUsage quota={free.quota} />}

      {cfg && ai.kind === 'idle' && (
        <>
          <p className="text-sm text-fg-muted text-pretty">
            {freeNoAccount
              ? t('ai.free.account')
              : freeOff
                ? t('ai.free.off')
                : isFree
                  ? t('ai.free.sends')
                  : sendsOutside(cfg.id)
                    ? t('ai.sendsCloud', { provider: name })
                    : t('ai.sendsLocal')}
          </p>
          {!freeNoAccount && (
            <button
              type="button"
              onClick={ask}
              disabled={!hasPart || freeOff || freeSpent}
              className={primary}
            >
              {isFree
                ? t('ai.free.ask', { limit: free?.quota.limit ?? FREE_DAILY_LIMIT })
                : t('ai.ask')}
            </button>
          )}
        </>
      )}

      {busy && (
        <div className="flex flex-col gap-3">
          <AIThinking
            asking={ai.kind === 'asking'}
            views={ai.kind === 'asking' ? ai.views : []}
            since={ai.kind === 'asking' ? ai.since : 0}
            isFree={isFree}
            provider={name}
          />
          <button type="button" onClick={cancelRecognise} className={`${quiet} self-start`}>
            {t('ai.cancel')}
          </button>
        </div>
      )}

      {ai.kind === 'done' && (
        <InsightResult
          onAgain={ask}
          applied={ai.applied}
          sure={ai.sure}
          result={ai.result}
          filled={{
            loads: s.loads.filter((l) => l.fromAI).length,
            looks: s.cosmeticFromAI ? s.cosmetic.length : 0,
            goal: s.goalFromAI ? t(`goals.${s.goal}`) : null,
            environment:
              s.environmentFromAI && s.environment ? t(`tool.env.${s.environment}`) : null,
            material: s.materialFromAI && s.material !== 'auto' ? s.material : null,
          }}
        />
      )}

      {ai.kind === 'error' && (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-sm text-danger text-pretty">
            {t(
              isFree ? [`ai.free.error.${ai.code}`, `ai.error.${ai.code}`] : `ai.error.${ai.code}`,
              {
                provider: name,
              },
            )}
          </p>
          {/* Technical detail, for bug reports. */}
          <p className="font-mono text-xs break-words text-fg-subtle">{ai.detail}</p>
          <div className="flex flex-wrap gap-2">
            {ai.code !== 'quota' && (
              <button type="button" onClick={ask} className={secondary}>
                {t('ai.again')}
              </button>
            )}
            {(ai.code === 'auth' ||
              ai.code === 'model' ||
              ai.code === 'unreachable' ||
              ai.code === 'quota') && (
              <button
                type="button"
                onClick={() => settingsDialog.current?.open()}
                className={quiet}
              >
                {t('ai.settings')}
              </button>
            )}
          </div>
        </div>
      )}

      <AISettingsDialog ref={settingsDialog} />
      <ConsentDialog
        ref={consentDialog}
        provider={provider}
        onSend={() => void recognise(locale)}
      />
    </section>
  );
}

function InsightResult({
  result,
  sure,
  applied,
  filled,
  onAgain,
}: {
  result: Extract<ReturnType<typeof useTool.getState>['ai'], { kind: 'done' }>['result'];
  sure: boolean;
  applied: boolean;
  filled: {
    loads: number;
    looks: number;
    goal: string | null;
    environment: string | null;
    material: string | null;
  };
  onAgain: () => void;
}) {
  const { t, i18n } = useTranslation();
  const insight = result.insight;
  const pct = insight ? Math.round(insight.confidence * 100) : 0;
  const tokens = result.usage.inputTokens + result.usage.outputTokens;
  const meta = t('ai.meta', {
    model: result.model,
    tokens: new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en').format(tokens),
  });

  if (!insight) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-fg-muted text-pretty">{t('ai.unreadable')}</p>
        <p className="font-mono text-xs text-fg-subtle">{meta}</p>
        <button type="button" onClick={onAgain} className={secondary}>
          {t('ai.again')}
        </button>
      </div>
    );
  }

  const items = [
    filled.loads > 0 && t('ai.filledLoads', { n: filled.loads }),
    filled.looks > 0 && t('ai.filledLooks', { n: filled.looks }),
    filled.goal && t('ai.filledGoal', { goal: filled.goal }),
    filled.environment && t('ai.filledEnv', { env: filled.environment }),
    filled.material && t('ai.filledMaterial', { material: filled.material }),
  ].filter((x): x is string => typeof x === 'string');

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-xs text-fg-muted">{sure ? t('ai.object') : t('ai.unsure')}</p>
        <p className="mt-1 text-lg font-medium text-balance first-letter:uppercase">
          {insight.object || '—'}
        </p>
        <p className="tabular mt-1 font-mono text-xs text-fg-muted">
          {t('ai.confidence', { pct })}
        </p>
      </div>

      {applied && items.length > 0 && (
        <div>
          <p className="text-sm font-medium">{t('ai.filled')}</p>
          <ul className="mt-2 flex flex-col gap-1 text-sm text-fg-muted">
            {items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-fg-muted text-pretty">{t('ai.check')}</p>
        </div>
      )}
      {!applied && (
        <p className="text-sm text-fg-muted text-pretty">
          {sure ? t('ai.undoneNote') : t('ai.unsureNote')}
        </p>
      )}

      {insight.features.length > 0 && (
        <div>
          <p className="text-sm font-medium">{t('ai.features')}</p>
          <p className="mt-1 text-sm text-fg-muted text-pretty">{insight.features.join(' · ')}</p>
        </div>
      )}

      {insight.questions.length > 0 && (
        <div>
          <p className="text-sm font-medium">{t('ai.questions')}</p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm text-fg-muted">
            {insight.questions.map((q) => (
              <li key={q} className="text-pretty">
                {q}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {applied ? (
          <button type="button" onClick={undoInsight} className={secondary}>
            {t('ai.undo')}
          </button>
        ) : (
          <button type="button" onClick={() => void acceptInsight()} className={secondary}>
            {sure ? t('ai.reapply') : t('ai.useAnyway')}
          </button>
        )}
        <button type="button" onClick={onAgain} className={quiet}>
          {t('ai.again')}
        </button>
      </div>

      <p className="font-mono text-xs text-fg-subtle">
        {meta}
        {result.escalated && <span className="block font-sans">{t('ai.escalated')}</span>}
      </p>
    </div>
  );
}
