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

const INTENT = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'] as const;

/**
 * Runs `run` at the visitor's first sign of being here (a pointer, a touch, a scroll, a key),
 * or once the browser is quiet `fallbackMs` after the page is up: for decoration that costs a
 * lot to start, such as the landing's 3D. Returns a cancel.
 */
export function onFirstIntent(run: () => void, fallbackMs = 3000): () => void {
  let done = false;
  let cancelIdle = () => {};
  const go = () => {
    if (done) return;
    done = true;
    cancel();
    run();
  };
  const timer = window.setTimeout(() => {
    cancelIdle = whenIdle(go, 1000);
  }, fallbackMs);
  const options = { capture: true, passive: true, once: true } as const;
  for (const e of INTENT) window.addEventListener(e, go, options);
  function cancel() {
    window.clearTimeout(timer);
    cancelIdle();
    for (const e of INTENT) window.removeEventListener(e, go, options);
  }
  return () => {
    done = true;
    cancel();
  };
}
