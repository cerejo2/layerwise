import { useEffect, useState } from 'react';

/**
 * A number running up to its target, easing out (the "−38% supports" of WORKFLOW §5.2). With
 * duration 0 (reduced motion) it shows the target on the next frame.
 */
export function useCountUp(target: number, duration: number, delay = 0): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const e = duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      setValue(target * (1 - (1 - e) ** 3));
      if (e < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, delay]);
  return value;
}
