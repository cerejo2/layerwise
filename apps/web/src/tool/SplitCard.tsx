/**
 * The split (WORKFLOW §2.9). SplitCard says why and what it costs: the gain line, the dowels to
 * print, how to join, and each piece's settings. PiecesCard sits under the exploded view with
 * each piece's figures side by side, the way the comparison does it for the whole part.
 */
import { CLEARANCE } from '@layerwise/cut';
import { wantsSupportSplit } from '@layerwise/core';
import type { Estimate } from '@layerwise/materials';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Readout, chip, chipOff, panel } from '../components/ui';
import type { SplitSummary } from '../engine/client';
import { useFormat } from '../lib/format';
import { useEstimateFormat, usePosePlanner, type PosePlan, type Shown } from './estimates';
import { SettingsList } from './SettingsCard';
import { runSplit, setSplitView, useTool, type SplitReason } from './store';
import { Bar } from '../components/Progress';

/** Each piece's settings and estimate, from its own metrics and size. */
function usePiecePlans(split: SplitSummary | null): PosePlan[] | null {
  const planner = usePosePlanner();
  return useMemo(
    () =>
      split && planner
        ? split.pieces.map((p) =>
            planner(p.metrics, { volume: p.volume, surfaceArea: p.surfaceArea }),
          )
        : null,
    [split, planner],
  );
}

const sum = (list: Estimate[], key: 'grams' | 'minutes' | 'cost'): [number, number] => [
  list.reduce((s, e) => s + e[key][0], 0),
  list.reduce((s, e) => s + e[key][1], 0),
];

/** True when there is something to say about splitting this result. */
function useSplitWanted(): boolean {
  const split = useTool((s) => s.split);
  const fits = useTool((s) => s.ranking?.fits ?? true);
  const support = useTool((s) => s.search?.evaluations[s.selected]?.metrics.supportVolume ?? 0);
  const volume = useTool((s) => s.part?.volume ?? 0);
  return split.kind !== 'idle' || !fits || wantsSupportSplit(support, volume);
}

export function SplitCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const split = useTool((s) => s.split);
  const splitView = useTool((s) => s.splitView);
  const fits = useTool((s) => s.ranking?.fits ?? true);
  const support = useTool((s) => s.search?.evaluations[s.selected]?.metrics.supportVolume ?? 0);
  const wanted = useSplitWanted();
  const done = split.kind === 'done' ? split.split : null;
  const plans = usePiecePlans(done);
  if (!wanted) return null;

  const reason: SplitReason =
    split.kind === 'done'
      ? split.split.reason
      : split.kind === 'idle'
        ? fits
          ? 'support'
          : 'bed'
        : split.reason;
  const n = done?.pieces.length ?? 0;
  const title =
    split.kind === 'done'
      ? t(`split.${reason}.done`, { n })
      : split.kind === 'none'
        ? t(`split.${reason}.none`)
        : split.kind === 'idle' && reason === 'support'
          ? t('split.support.offer')
          : t(`split.${reason}.working`);

  return (
    <section aria-labelledby="split-title" className={`${panel} p-5`}>
      <h2 id="split-title" className="text-sm font-medium text-pretty">
        {title}
      </h2>

      {split.kind === 'idle' && reason === 'support' && (
        <>
          <p className="mt-1 text-xs text-fg-muted text-pretty">
            {t('split.support.offerNote', { support: f.metric('supportVolume', support) })}
          </p>
          <button
            type="button"
            onClick={() => void runSplit('support')}
            className={`${chip} ${chipOff} mt-3 w-full`}
          >
            {t('split.support.try')}
          </button>
        </>
      )}

      {split.kind === 'working' && (
        <>
          <p role="status" aria-live="polite" className="tabular mt-1 text-xs text-fg-muted">
            {split.total > 0
              ? t('split.progress', { done: f.int(split.done), total: f.int(split.total) })
              : t('split.cutting')}
          </p>
          <Bar className="mt-3" value={split.total > 0 ? split.done / split.total : undefined} />
        </>
      )}

      {split.kind === 'none' && reason === 'bed' && (
        <p className="mt-1 text-xs text-fg-muted text-pretty">{t('split.bed.noneNote')}</p>
      )}

      {split.kind === 'error' && (
        <p className="mt-1 flex flex-col gap-1 text-xs text-danger">
          {t('split.error')}
          <span className="font-mono text-fg-muted">{split.message}</span>
        </p>
      )}

      {done && plans && (
        <>
          <p className="tabular mt-1 text-sm text-pretty">
            <GainLine split={done} />
          </p>
          <p className="mt-1 text-xs text-fg-muted text-pretty">{t('split.intro')}</p>

          {done.pieces.some((p) => !p.fits) && (
            <ul className="mt-2 flex flex-col gap-1 text-xs text-warning">
              {done.pieces.map((p, i) =>
                p.fits ? null : <li key={i}>{t('split.noFitPiece', { n: i + 1 })}</li>,
              )}
            </ul>
          )}

          <ul className="mt-3 flex flex-col gap-1 text-xs text-fg-muted text-pretty">
            {done.prints.map((d) => (
              <li key={`${d.diameter}x${d.length}`}>
                {t('split.dowels', {
                  count: d.count,
                  d: f.one(d.diameter),
                  l: f.one(d.length),
                })}
              </li>
            ))}
            {done.glueOnly > 0 && <li>{t('split.glue', { count: done.glueOnly })}</li>}
            {done.prints.length > 0 && <li>{t('split.join', { clearance: f.two(CLEARANCE) })}</li>}
          </ul>

          <button
            type="button"
            aria-pressed={splitView}
            onClick={() => setSplitView(!splitView)}
            className={`${chip} ${chipOff} mt-3 w-full`}
          >
            {splitView ? t('split.hide') : t('split.show')}
          </button>

          <div className="mt-3 flex flex-col border-t border-border">
            {plans.map((plan, i) => (
              <details key={i} className="group border-b border-border">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
                  {t('split.settingsFor', { n: i + 1 })}
                  <svg
                    viewBox="0 0 16 16"
                    className="size-4 shrink-0 text-fg-muted group-open:rotate-180"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </summary>
                <div className="pb-3">
                  <SettingsList advice={plan.advice} />
                </div>
              </details>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** «−62% de suporte, +2 cavilhas»: what the split changes against the whole part on the bed. */
function GainLine({ split }: { split: SplitSummary }) {
  const { t } = useTranslation();
  const f = useFormat();
  const dowels = split.dowels.length;
  let support: string;
  if (split.wholeSupport < 1) {
    support =
      split.support < 1
        ? t('split.gain.none')
        : t('split.gain.added', { amount: f.metric('supportVolume', split.support) });
  } else {
    const pct = Math.round((100 * (split.support - split.wholeSupport)) / split.wholeSupport);
    const signed = pct < 0 ? `−${f.int(-pct)}%` : `+${f.int(pct)}%`;
    support = t('split.gain.pct', { pct: signed });
  }
  const joins = dowels > 0 ? t('split.gain.dowels', { count: dowels }) : t('split.gain.glue');
  const line = `${support}, ${joins}`;
  return <>{line.charAt(0).toLocaleUpperCase() + line.slice(1)}</>;
}

const ROWS = ['pose', 'time', 'grams', 'cost', 'support', 'height'] as const;
type Row = (typeof ROWS)[number];

/** Each piece's figures side by side, and what they add up to. */
export function PiecesCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const split = useTool((s) => (s.split.kind === 'done' ? s.split.split : null));
  const plans = usePiecePlans(split);
  const formatEstimates = useEstimateFormat();

  const table = useMemo(() => {
    if (!split || !plans) return null;
    const estimates = plans.map((p) => p.estimate);
    const total: Estimate = {
      grams: sum(estimates, 'grams'),
      minutes: sum(estimates, 'minutes'),
      cost: sum(estimates, 'cost'),
      parts: estimates[0].parts,
    };
    const shown = formatEstimates([...estimates, total]);
    const text = (value: string): Shown => ({ value, unit: '' });
    const blank: Shown = { value: '', unit: '' };
    const cells: Record<Row, Shown[]> = {
      pose: [...split.pieces.map((p) => text(f.pose(p.pose))), blank],
      time: shown.map((e) => e.time),
      grams: shown.map((e) => e.grams),
      cost: shown.map((e) => e.cost),
      support: [
        ...split.pieces.map((p) => f.metricParts('supportVolume', p.metrics.supportVolume)),
        f.metricParts('supportVolume', split.support),
      ],
      height: [
        ...split.pieces.map((p) => f.metricParts('buildHeight', p.metrics.buildHeight)),
        blank,
      ],
    };
    const columns = [
      ...split.pieces.map((_, i) => t('split.piece', { n: i + 1 })),
      t('split.total'),
    ];
    return { columns, cells };
  }, [split, plans, formatEstimates, f, t]);

  if (!table) return null;
  const last = table.columns.length - 1;

  return (
    <section aria-labelledby="pieces-title" className={`${panel} p-5`}>
      <h2 id="pieces-title" className="text-sm font-medium">
        {t('split.table.title')}
      </h2>
      <p className="mt-1 text-xs text-fg-muted text-pretty">{t('split.table.intro')}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-28 text-left">
                <span className="sr-only">{t('compare.measure')}</span>
              </th>
              {table.columns.map((c, j) => (
                <th
                  key={c}
                  scope="col"
                  className={`border-b-2 border-transparent px-2 pb-2 text-right align-bottom text-xs ${
                    j === last ? 'font-medium text-fg' : 'font-normal text-fg-muted'
                  }`}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row} className="border-t border-border">
                <th scope="row" className="py-1.5 pr-3 text-left text-xs font-normal text-fg-muted">
                  {row === 'pose' ? t('split.table.pose') : t(`compare.row.${row}`)}
                </th>
                {table.cells[row].map((cell, j) => (
                  <td
                    key={table.columns[j]}
                    className={`px-2 py-1.5 text-right ${j === last ? 'bg-surface-2' : ''} ${
                      row === 'pose' ? 'text-xs text-fg-muted' : ''
                    }`}
                  >
                    {row === 'pose' ? cell.value : cell.value && <Readout {...cell} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
