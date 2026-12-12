import type { MetricKey, RankedOption } from '@layerwise/core';
import { useTranslation } from 'react-i18next';
import { SUMMARY_METRICS, useFormat } from '../lib/format';
import { Readout } from './ui';

export function MetricRow({
  keys,
  values,
}: {
  keys: MetricKey[];
  values: Record<MetricKey, number>;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <span className="mt-2 grid grid-cols-3 gap-2 text-xs">
      {keys.map((key) => (
        <span key={key} className="flex flex-col gap-0.5">
          <span className="text-fg-muted">{t(`metrics.${key}`)}</span>
          <Readout {...f.metricParts(key, values[key])} />
        </span>
      ))}
    </span>
  );
}

export function OptionCard({
  title,
  best,
  option,
  selected,
  onSelect,
}: {
  title: string;
  best: boolean;
  option: RankedOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    // The button holds the summary; the reasons sit beside it (lists can't live in a button).
    // Clicking anywhere on the card selects it too; keyboard users get the button.
    <div
      onClick={onSelect}
      className={`cursor-pointer rounded-md border p-3 transition-colors duration-150 ${
        selected ? 'border-accent-ink bg-surface-2' : 'border-border hover:bg-surface-2'
      }`}
    >
      <button type="button" aria-pressed={selected} className="w-full rounded-sm text-left">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">
            {title}
            {best && <span className="ml-2 text-xs text-accent-ink">{t('results.best')}</span>}
          </span>
          <span className="text-xs text-fg-muted">{f.pose(option.pose)}</span>
        </span>
        <MetricRow keys={SUMMARY_METRICS} values={option.evaluation.metrics} />
      </button>
      <ul className="mt-3 flex flex-col gap-1.5 text-sm">
        {option.reasons.map((r) => {
          const cost = r.code === 'supportsTradeoff' || r.code === 'unstableBase';
          return (
            <li key={r.code} className="flex gap-2">
              <ReasonIcon cost={cost} />
              <span className="text-pretty">{f.reason(r)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ReasonIcon({ cost }: { cost: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`mt-0.5 size-4 shrink-0 ${cost ? 'text-warning' : 'text-success'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {cost ? <path d="M8 3.5v5.5M8 12.5v.01" /> : <path d="m3.5 8.5 3 3 6-7" />}
    </svg>
  );
}
