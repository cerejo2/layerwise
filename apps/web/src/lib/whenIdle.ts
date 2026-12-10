/**
 * Runs `run` once the browser has a quiet moment, or after `timeoutMs` at the latest, so
 * decoration (the Showroom's 3D) never competes with the page's first paint. Returns a cancel.
 */
export function whenIdle(run: () => void, timeoutMs = 2000): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: timeoutMs });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 200);
  return () => window.clearTimeout(id);
}
