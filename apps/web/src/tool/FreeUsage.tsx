/**
 * Today's free analyses, as a row of cells: one per analysis, lit while it is still there. They
 * light up left to right when the card opens and the last one goes out when it's used, so the
 * bar shows what an analysis costs. With reduced motion they simply change (index.css).
 */
import type { FreeQuota } from '@layerwise/ai';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Each cell waits this much after the one before it. */
const STAGGER_MS = 28;

export function FreeUsage({ quota }: { quota: FreeQuota }) {
  const { t, i18n } = useTranslation();
  const left = Math.max(0, quota.limit - quota.used);
  // Starts dark and lights up on the next frame, so the cells fill in on first sight.
  const [{ lit, before }, setCells] = useState({ lit: 0, before: 0 });
  useEffect(() => {
    const frame = requestAnimationFrame(() => setCells((s) => ({ lit: left, before: s.lit })));
    return () => cancelAnimationFrame(frame);
  }, [left]);

  const tone =
    left === 0 ? 'bg-danger' : left <= Math.ceil(quota.limit / 4) ? 'bg-warning' : 'bg-accent';
  const resets = new Intl.DateTimeFormat(i18n.resolvedLanguage === 'pt' ? 'pt-PT' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(quota.resetsAt));
  const label = t('ai.free.usage');

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-fg-muted">{label}</span>
        <span className="tabular font-mono text-fg">
          {left}
          <span className="text-fg-subtle">{` / ${quota.limit}`}</span>
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={quota.limit}
        aria-valuenow={left}
        aria-valuetext={t('ai.free.left', { count: left, limit: quota.limit })}
        className="flex h-2 gap-[3px]"
      >
        {Array.from({ length: quota.limit }, (_, i) => {
          const on = i < lit;
          // Cells that light up go left to right; one that goes out goes at once.
          const delay = on && i >= before ? (i - before) * STAGGER_MS : 0;
          return (
            <span key={i} className="relative flex-1 overflow-hidden rounded-[2px] bg-surface-2">
              <span
                className={`absolute inset-0 origin-left rounded-[2px] ${tone} transition-[transform,opacity,background-color] duration-[var(--lw-dur-slow)] ease-out ${
                  on ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
                }`}
                style={{ transitionDelay: `${delay}ms` }}
              />
            </span>
          );
        })}
      </div>
      <p className="text-xs text-fg-subtle">
        {left === 0 ? t('ai.free.none', { time: resets }) : t('ai.free.resets', { time: resets })}
      </p>
    </div>
  );
}
