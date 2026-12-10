import { useEffect } from 'react';

/** How often a job's status and the shop's queue are read again while on screen. */
export const POLL_MS = 30_000;

/**
 * Runs `load` now, then every 30 s while the page is visible and whenever it comes back into
 * view. Polling is enough for one shop; Realtime can come later (docs/phase7-plan.md).
 */
export function usePolling(load: () => Promise<void>): void {
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    const back = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [load]);
}
