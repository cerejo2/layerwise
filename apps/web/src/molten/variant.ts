/**
 * The page's style variants: one direction, two or three moods. The choice lives on <html> as
 * data-variant (the tokens in molten.css follow it), in the address as ?v=, and in storage.
 */
import { useCallback, useEffect, useState } from 'react';

export function useVariant<V extends string>(
  key: string,
  variants: readonly V[],
): [V, (v: V) => void] {
  const read = (): V => {
    const fromUrl = new URLSearchParams(window.location.search).get('v');
    if (fromUrl && (variants as readonly string[]).includes(fromUrl)) return fromUrl as V;
    try {
      const saved = localStorage.getItem(key);
      if (saved && (variants as readonly string[]).includes(saved)) return saved as V;
    } catch {
      // Storage blocked: the first variant.
    }
    return variants[0];
  };
  const [variant, setVariant] = useState<V>(read);

  useEffect(() => {
    document.documentElement.dataset.variant = variant;
    return () => {
      delete document.documentElement.dataset.variant;
    };
  }, [variant]);

  const choose = useCallback(
    (v: V) => {
      setVariant(v);
      try {
        localStorage.setItem(key, v);
      } catch {
        // The choice holds for this visit.
      }
      const url = new URL(window.location.href);
      url.searchParams.set('v', v);
      window.history.replaceState(null, '', url);
    },
    [key],
  );
  return [variant, choose];
}

/** Reads a token as a colour three.js understands: `--mo-hot` → '#ff5a1f'. */
export function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'white';
}

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
