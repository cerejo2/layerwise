/**
 * What a wait shows, so nobody stares at a still page (WORKFLOW §5.1, the owner's notes): a bar
 * (filling, or sweeping when the end isn't known), a skeleton of what is coming, and steps.
 * Each has a reduced-motion still.
 */
import type { ReactNode } from 'react';

/** value 0..1 fills the bar; without it a segment sweeps across. */
export function Bar({ value, className = '' }: { value?: number; className?: string }) {
  const known = value !== undefined;
  return (
    <div
      aria-hidden="true"
      className={`relative h-1 w-full overflow-hidden rounded-full bg-surface-2 ${className}`}
    >
      {known ? (
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }}
        />
      ) : (
        <div className="lw-sweep-bar absolute inset-y-0 left-0 w-1/3 rounded-full bg-accent" />
      )}
    </div>
  );
}

/** A grey block the size of what is loading. */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`lw-breathe block rounded-sm bg-surface-2 ${className}`} />
  );
}

export type StepState = 'done' | 'now' | 'next';

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="flex flex-col gap-2 text-sm">{children}</ol>;
}

export function Step({ state, children }: { state: StepState; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-2 ${state === 'next' ? 'text-fg-subtle' : 'text-fg'}`}>
      <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">
        {state === 'done' ? (
          <svg viewBox="0 0 16 16" className="size-4 text-accent" fill="none">
            <path
              d="m3.5 8.5 3 3 6-7"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : state === 'now' ? (
          <span className="lw-pulse size-2 rounded-full bg-accent" />
        ) : (
          <span className="size-2 rounded-full border border-border-strong" />
        )}
      </span>
      <span className="min-w-0 text-pretty">{children}</span>
    </li>
  );
}
