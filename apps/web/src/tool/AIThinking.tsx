/**
 * What happens while the AI looks at the part, step by step: the views being drawn, the views it
 * was sent (a light passes over them while it looks) and the seconds it has taken. The steps
 * are the app's own; the AI's reasoning does not come back until its answer does.
 */
import { useTranslation } from 'react-i18next';
import { Step, Steps } from '../components/Progress';
import { useSeconds } from '../lib/useSeconds';

/** The free services can be slow when busy: say so after this long. */
const SLOW_S = 15;

export function AIThinking({
  asking,
  views,
  since,
  isFree,
  provider,
}: {
  asking: boolean;
  views: readonly string[];
  since: number;
  isFree: boolean;
  provider: string;
}) {
  const { t } = useTranslation();
  const seconds = useSeconds(asking ? since : null);

  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <Steps>
        <Step state={asking ? 'done' : 'now'}>
          {asking ? t('ai.think.drew') : t('ai.think.drawing')}
        </Step>
        <Step state={asking ? 'now' : 'next'}>
          {isFree ? t('ai.think.lookingFree') : t('ai.think.looking', { provider })}
          {asking && (
            <span aria-hidden="true" className="tabular text-fg-subtle">
              {' '}
              · {seconds} s
            </span>
          )}
        </Step>
        <Step state="next">{t('ai.think.fill')}</Step>
      </Steps>

      {asking && views.length > 0 && (
        <div className="lw-scan relative grid grid-cols-7 gap-1 overflow-hidden rounded-md">
          {views.map((src, i) => (
            <img
              key={i}
              src={src}
              alt=""
              className="aspect-square w-full rounded-sm bg-surface-2 object-cover"
            />
          ))}
        </div>
      )}

      {asking && isFree && seconds >= SLOW_S && (
        <p className="text-xs text-fg-muted text-pretty">{t('ai.think.slow')}</p>
      )}
    </div>
  );
}
