import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { EvaluationSummary } from '../engine/client';

interface ScoreMapProps {
  evaluations: EvaluationSummary[];
  scores: Float64Array;
  baselineIndex: number;
  /** Evaluation indices of the recommended options, best first. */
  options: number[];
  selected: number;
  onSelect: (index: number) => void;
}

const W = 360;
const H = 180;
const RAD = 180 / Math.PI;

/**
 * Every pose the engine tried, as a map of where the part's top points (longitude / latitude
 * of the "up" direction). Colour is the score for the current goal, on a
 * sequential ramp from dim to the accent: the brighter, the better.
 * The upload pose (top pointing +Z) sits on the top edge.
 */
export function ScoreMap({
  evaluations,
  scores,
  baselineIndex,
  options,
  selected,
  onSelect,
}: ScoreMapProps) {
  const { t } = useTranslation();

  const points = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const s of scores) {
      if (s < min) min = s;
      if (s > max) max = s;
    }
    const range = max - min || 1;
    return evaluations
      .map((e, i) => {
        const [x, y, z] = e.down; // up = −down
        const lon = Math.atan2(-y, -x) * RAD;
        const lat = Math.asin(Math.max(-1, Math.min(1, -z))) * RAD;
        const goodness = 1 - (scores[i] - min) / range;
        return { i, x: lon + 180, y: 90 - lat, bin: Math.round(goodness * 4) };
      })
      .sort((p, q) => p.bin - q.bin); // best drawn last, on top
  }, [evaluations, scores]);

  const at = (i: number) => points.find((p) => p.i === i);
  const base = at(baselineIndex);
  const sel = at(selected);

  return (
    <figure className="m-0">
      <svg
        viewBox={`-8 -8 ${W + 16} ${H + 16}`}
        role="img"
        aria-label={t('debug.scoreMapLabel', { n: evaluations.length })}
        className="block h-auto w-full select-none"
      >
        <rect x={0} y={0} width={W} height={H} rx={8} fill="var(--lw-viewport)" />
        {[45, 90, 135].map((y) => (
          <line key={y} x1={0} x2={W} y1={y} y2={y} stroke="var(--lw-border)" strokeWidth={0.5} />
        ))}
        {[90, 180, 270].map((x) => (
          <line key={x} x1={x} x2={x} y1={0} y2={H} stroke="var(--lw-border)" strokeWidth={0.5} />
        ))}
        {points.map((p) => (
          <circle
            key={p.i}
            cx={p.x}
            cy={p.y}
            r={4}
            fill={`var(--lw-heat-${p.bin})`}
            className="cursor-pointer"
            onClick={() => onSelect(p.i)}
          />
        ))}
        {base && (
          <rect
            x={base.x - 6}
            y={base.y - 6}
            width={12}
            height={12}
            rx={2}
            fill="none"
            stroke="var(--lw-fg-muted)"
            strokeWidth={1.5}
            pointerEvents="none"
          />
        )}
        {options.map((i, k) => {
          const p = at(i);
          if (!p) return null;
          return (
            <g key={i} pointerEvents="none">
              <circle
                cx={p.x}
                cy={p.y}
                r={7.5}
                fill="none"
                stroke="var(--lw-fg)"
                strokeWidth={1.2}
              />
              <text
                x={p.x + 10}
                y={p.y + 4}
                fontSize={11}
                fontWeight={600}
                fill="var(--lw-fg)"
                className="font-mono"
              >
                {k + 1}
              </text>
            </g>
          );
        })}
        {sel && (
          <circle
            cx={sel.x}
            cy={sel.y}
            r={10.5}
            fill="none"
            stroke="var(--lw-ring)"
            strokeWidth={2}
            pointerEvents="none"
          />
        )}
      </svg>
      <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-fg-muted">
        <span className="flex items-center gap-2">
          {t('debug.legendWorse')}
          <span className="flex overflow-hidden rounded-sm" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((b) => (
              <span key={b} className="h-2.5 w-5" style={{ background: `var(--lw-heat-${b})` }} />
            ))}
          </span>
          {t('debug.legendBetter')}
        </span>
        <span>{t('debug.scoreMapHint')}</span>
      </figcaption>
    </figure>
  );
}
