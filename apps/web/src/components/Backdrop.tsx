/**
 * The filament field behind a page (lib/field.ts, design-system v2): on a computer with motion
 * allowed it loads after the page and answers the pointer; elsewhere it is an empty canvas. The
 * page's own content sits above it (z-index 1). One per page; the tool has none, its 3D view is
 * the whole show there.
 */
import { useEffect, useRef } from 'react';
import { whenIdle } from '../lib/whenIdle';

const DESK =
  '(hover: hover) and (pointer: fine) and (min-width: 1024px) and (prefers-reduced-motion: no-preference)';

export function Backdrop() {
  const field = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = field.current;
    if (!canvas || !window.matchMedia(DESK).matches) return;
    let stop = () => {};
    let gone = false;
    const cancel = whenIdle(() => {
      void import('../lib/field').then((m) => {
        if (gone) return;
        stop = m.startField(canvas);
        document.documentElement.dataset.field = 'on';
      });
    }, 600);
    return () => {
      gone = true;
      cancel();
      stop();
      delete document.documentElement.dataset.field;
    };
  }, []);
  return (
    <canvas
      ref={field}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 size-full"
    />
  );
}
