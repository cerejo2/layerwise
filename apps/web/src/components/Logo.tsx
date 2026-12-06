/** Three stacked layers, each a little narrower: a print building up. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" className="fill-surface-2" />
      <rect x="7" y="20" width="18" height="4" rx="2" className="fill-accent" />
      <rect x="9" y="14" width="14" height="4" rx="2" className="fill-accent" opacity=".75" />
      <rect x="11" y="8" width="10" height="4" rx="2" className="fill-accent" opacity=".5" />
    </svg>
  );
}
