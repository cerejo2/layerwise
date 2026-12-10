import type { ReactNode } from 'react';

// Depth comes from surface steps and hairlines, not shadows or blur (design-system.md).
export const panel = 'rounded-lg border border-border bg-surface';
export const chip =
  'inline-flex min-h-11 items-center justify-center rounded-md border px-3 text-sm font-medium ' +
  'transition-colors duration-150 ease-out cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
export const chipOn = 'border-accent bg-accent text-on-accent';
export const chipOff = 'border-border-strong text-fg hover:bg-surface-2';
export const overlay = 'rounded-md border border-border bg-surface px-3 py-1.5';

/** A note with a small status dot: colour carries the kind, words carry the meaning. */
export function Note({ tone, children }: { tone: 'info' | 'warning'; children: ReactNode }) {
  return (
    <li className="flex gap-2 text-fg-muted">
      <span
        className={`mt-[7px] size-1.5 shrink-0 rounded-full ${tone === 'info' ? 'bg-info' : 'bg-warning'}`}
        aria-hidden="true"
      />
      <span className="text-pretty">{children}</span>
    </li>
  );
}

/** The signature readout: the number in mono, the unit a step quieter. */
export function Readout({ value, unit }: { value: string; unit: string }) {
  return (
    <span className="tabular font-mono whitespace-nowrap text-fg">
      {value}
      {unit && <span className="text-fg-subtle">{` ${unit}`}</span>}
    </span>
  );
}

export function Chevron() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-fg-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div>
      {htmlFor ? (
        <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium">
          {label}
        </label>
      ) : (
        <p className="mb-2 text-sm font-medium">{label}</p>
      )}
      {children}
    </div>
  );
}

export const select =
  'h-11 w-full cursor-pointer appearance-none rounded-md border border-border-strong bg-surface pr-9 pl-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2';
