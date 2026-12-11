/**
 * The slot machine: the motor mount spun through every pose the engine tried, a few hundred a
 * second at first, slowing onto my pick. The counter runs with it. Drawn with toon.ts.
 */
import type { Vec3 } from '@layerwise/core';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Study } from '../showpieces/load';
import { tones } from './Sticker';
import { drawToon, fitCanvas, prepare } from './toon';

interface Props {
  positions: Float32Array;
  study: Study;
  variant: string;
  live: boolean;
}

export function Reel({ positions, study, variant, live }: Props) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const [shown, setShown] = useState(0);
  const total = study.poses.length;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // One size for every pose, from the part's largest extent.
    const radius =
      Math.hypot(
        ...[0, 1, 2].map((k) => {
          let lo = Infinity;
          let hi = -Infinity;
          for (let i = k; i < positions.length; i += 3) {
            lo = Math.min(lo, positions[i]);
            hi = Math.max(hi, positions[i]);
          }
          return hi - lo;
        }),
      ) / 2;
    const style = { ...tones(3), outline: 4 };
    const draw = (down: Vec3, overhangs: boolean) => {
      const c = fitCanvas(el);
      if (!c) return;
      const fit = (Math.min(c.w, c.h) * 0.82) / (radius * 2);
      drawToon(
        c.ctx,
        prepare(positions, { yaw: 0.7, pitch: 0.5, down, overhangs }),
        style,
        { w: c.w, h: c.h },
        fit,
      );
    };
    if (!live) {
      draw(study.pick.down, false);
      setShown(total);
      return;
    }
    let raf = 0;
    let started = 0;
    let visible = false;
    let last = -1;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !started) started = performance.now();
    });
    io.observe(el);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || !started) return;
      // Fast, then easing onto the last pose: 3.2 s in all.
      const k = Math.min(1, (now - started) / 3200);
      const eased = 1 - Math.pow(1 - k, 3);
      const i = Math.min(total, Math.round(eased * total));
      if (i === last) return;
      last = i;
      setShown(i);
      if (i >= total) draw(study.pick.down, false);
      else draw(study.poses[i].down, true);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [positions, study, variant, live, run, total]);

  return (
    <div className="flex h-full flex-col">
      <canvas ref={canvas} aria-hidden="true" className="min-h-0 w-full flex-1" />
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="tb-display text-4xl tabular-nums" aria-live="off">
          {shown}
          <span className="tb-muted text-lg font-semibold"> / {total}</span>
        </p>
        {live && (
          <button type="button" className="tb-chip" onClick={() => setRun((r) => r + 1)}>
            {t('toybox.study.spin')}
          </button>
        )}
      </div>
    </div>
  );
}
