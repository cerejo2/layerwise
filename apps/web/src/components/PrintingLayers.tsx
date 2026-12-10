/**
 * While a part loads: a part printing, one layer at a time, the way the printer will build it.
 * With reduced motion it is the last frame, the part printed (WORKFLOW §5.2).
 */
const WIDTHS = [60, 56, 48, 40, 36, 36, 40, 48, 56, 60];
const STEP = 6;

export function PrintingLayers({ label, detail }: { label: string; detail?: string }) {
  const top = 58;
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-4">
      <svg viewBox="0 -14 80 82" className="h-24 w-28 text-fg-muted" aria-hidden="true">
        <g className="lw-print">
          {WIDTHS.map((w, i) => (
            <rect
              key={i}
              x={(80 - w) / 2}
              y={top - i * STEP}
              width={w}
              height={STEP - 1}
              rx={1.5}
              fill="currentColor"
              opacity={0.3 + (0.6 * i) / (WIDTHS.length - 1)}
            />
          ))}
        </g>
        <g className="lw-nozzle text-accent">
          <rect x="34" y={top - 9} width="12" height="5" rx="1" fill="currentColor" />
          <path d={`M38 ${top - 4}h4l-2 3z`} fill="currentColor" />
        </g>
        <rect x="2" y="65" width="76" height="1.5" rx=".75" fill="currentColor" opacity=".5" />
      </svg>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-sm text-fg-muted">{label}</p>
        {detail && <p className="max-w-60 truncate font-mono text-xs text-fg-subtle">{detail}</p>}
      </div>
    </div>
  );
}
