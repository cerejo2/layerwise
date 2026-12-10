/**
 * What happens while the AI looks at the part, step by step: the views being drawn, the views it
 * was sent (a light passes over them while it looks) and the seconds it has taken. The steps
 * are the app's own; the AI's reasoning does not come back until its answer does.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type Step = 'done' | 'now' | 'next';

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
      <ol className="flex flex-col gap-2 text-sm">
        <Row step={asking ? 'done' : 'now'}>
          {asking ? t('ai.think.drew') : t('ai.think.drawing')}
        </Row>
        <Row step={asking ? 'now' : 'next'}>
          {isFree ? t('ai.think.lookingFree') : t('ai.think.looking', { provider })}
          {asking && <span className="tabular text-fg-subtle"> · {seconds} s</span>}
        </Row>
        <Row step="next">{t('ai.think.fill')}</Row>
      </ol>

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

function Row({ step, children }: { step: Step; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-2 ${step === 'next' ? 'text-fg-subtle' : 'text-fg'}`}>
      <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">
        {step === 'done' ? (
          <svg viewBox="0 0 16 16" className="size-4 text-accent" fill="none">
            <path
              d="m3.5 8.5 3 3 6-7"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : step === 'now' ? (
          <span className="lw-pulse size-2 rounded-full bg-accent" />
        ) : (
          <span className="size-2 rounded-full border border-border-strong" />
        )}
      </span>
      <span>{children}</span>
    </li>
  );
}

/** Whole seconds since a time, ticking once a second (never below 0); 0 when there is none. */
function useSeconds(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [since]);
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}
