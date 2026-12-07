/**
 * The three options and the pose as loaded, side by side (WORKFLOW §2.8): what each costs in
 * time, filament and money, how much support and height, and where it stands for strength and
 * looks among every pose I tested. A column is a choice: clicking it puts that pose on the bed.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Readout, panel } from '../components/ui';
import { useFormat } from '../lib/format';
import { useEstimateFormat, usePosePlanner, type Shown } from './estimates';
import { selectOption, useTool } from './store';

const ROWS = ['time', 'grams', 'cost', 'support', 'height', 'strength', 'looks'] as const;
type Row = (typeof ROWS)[number];

export function CompareCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const search = useTool((s) => s.search);
  const ranking = useTool((s) => s.ranking);
  const selected = useTool((s) => s.selected);
  const planner = usePosePlanner();
  const formatEstimates = useEstimateFormat();

  const table = useMemo(() => {
    if (!search || !ranking || !planner) return null;
    const columns = [
      ...ranking.options.map((o, k) => ({
        index: o.index,
        label: t('results.option', { n: k + 1 }),
      })),
      { index: search.baselineIndex, label: t('results.baseline') },
    ];
    const metrics = columns.map((c) => search.evaluations[c.index].metrics);
    const estimates = formatEstimates(metrics.map((m) => planner(m).estimate));
    const rating = (r: number): Shown => ({ value: f.int(r), unit: '' });
    const cells: Record<Row, Shown[]> = {
      time: estimates.map((e) => e.time),
      grams: estimates.map((e) => e.grams),
      cost: estimates.map((e) => e.cost),
      support: metrics.map((m) => f.metricParts('supportVolume', m.supportVolume)),
      height: metrics.map((m) => f.metricParts('buildHeight', m.buildHeight)),
      strength: columns.map((c) => rating(ranking.ratings.strength[c.index])),
      looks: columns.map((c) => rating(ranking.ratings.looks[c.index])),
    };
    return { columns, cells, tested: search.evaluations.length };
  }, [search, ranking, planner, formatEstimates, f, t]);

  if (!table) return null;
  const on = (index: number) => index === selected;

  return (
    <section aria-labelledby="compare-title" className={`${panel} p-5`}>
      <h2 id="compare-title" className="text-sm font-medium">
        {t('compare.title')}
      </h2>
      <p className="mt-1 text-xs text-fg-muted text-pretty">
        {t('compare.intro', { n: f.int(table.tested) })}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-28 text-left">
                <span className="sr-only">{t('compare.measure')}</span>
              </th>
              {table.columns.map((c) => (
                <th
                  key={c.label}
                  scope="col"
                  className={`p-0 align-bottom ${on(c.index) ? 'bg-surface-2' : ''}`}
                >
                  <button
                    type="button"
                    aria-pressed={on(c.index)}
                    onClick={() => void selectOption(c.index)}
                    className={`flex min-h-11 w-full cursor-pointer items-end justify-end border-b-2 px-2 pb-2 text-right text-xs transition-colors duration-150 ${
                      on(c.index)
                        ? 'border-accent font-medium text-fg'
                        : 'border-transparent font-normal text-fg-muted hover:text-fg'
                    }`}
                  >
                    {c.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row} className="border-t border-border">
                <th scope="row" className="py-1.5 pr-3 text-left text-xs font-normal text-fg-muted">
                  {t(`compare.row.${row}`)}
                </th>
                {table.cells[row].map((cell, j) => {
                  const index = table.columns[j].index;
                  return (
                    <td
                      key={table.columns[j].label}
                      onClick={() => void selectOption(index)}
                      className={`cursor-pointer px-2 py-1.5 text-right ${on(index) ? 'bg-surface-2' : ''}`}
                    >
                      <Readout {...cell} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
