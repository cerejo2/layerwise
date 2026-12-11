/**
 * A part drawn as a sticker (toon.ts): flat plastic, ink outline. Redraws when its pose, its
 * colours (the variant) or its size change.
 */
import type { Vec3 } from '@layerwise/core';
import { useEffect, useRef } from 'react';
import { drawToon, fitCanvas, prepare } from './toon';
import { tones } from './tones';

export interface StickerProps {
  positions: Float32Array;
  /** Which --tb-toy-N colour. */
  tone: number;
  down?: Vec3;
  yaw?: number;
  pitch?: number;
  overhangs?: boolean;
  outline?: number;
  variant: string;
  className?: string;
}

export function Sticker({
  positions,
  tone,
  down,
  yaw = 0.7,
  pitch = 0.5,
  overhangs,
  outline = 4,
  variant,
  className,
}: StickerProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const part = prepare(positions, { yaw, pitch, down, overhangs });
    const draw = () => {
      const c = fitCanvas(el);
      if (!c) return;
      drawToon(c.ctx, part, { ...tones(tone), outline }, { w: c.w, h: c.h });
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [positions, tone, down, yaw, pitch, overhangs, outline, variant]);
  return <canvas ref={canvas} aria-hidden="true" className={className} />;
}
