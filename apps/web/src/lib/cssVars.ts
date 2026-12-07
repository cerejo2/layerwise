import { useEffect, useState } from 'react';

function read<K extends string>(names: readonly K[]): Record<K, string> {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(names.map((n) => [n, style.getPropertyValue(n).trim()])) as Record<
    K,
    string
  >;
}

/**
 * Current values of design tokens, for code that can't use CSS classes (three.js, canvas).
 * Re-reads when the theme changes. `names` must be a stable (module-level) array.
 */
export function useCssVars<K extends string>(names: readonly K[]): Record<K, string> {
  const [values, setValues] = useState(() => read(names));
  useEffect(() => {
    const observer = new MutationObserver(() => setValues(read(names)));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, [names]);
  return values;
}

/** "480ms" → 480. Reduced motion sets the motion tokens to 0ms. */
export function durationMs(value: string): number {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return 0;
  return value.trim().endsWith('ms') ? n : n * 1000;
}
