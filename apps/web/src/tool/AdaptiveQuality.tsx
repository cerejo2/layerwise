/**
 * Steps the tool's 3D down when frames come slow (WORKFLOW §5.6), before moving the part gets
 * sluggish: first the pixel ratio drops to 1, then the search's copies of the part go (the
 * sphere stays). There are no shadows to drop. The frame loop runs on demand, so a still scene
 * draws nothing and the pause before the next frame says nothing about speed: long pauses are
 * left out, and the median of the rest decides, so the odd short pause between two animations
 * can't tip it. Once down, it stays down until the page is reloaded.
 *
 * With ?fps in the address the tool also shows the frame rate while it moves, to check the
 * §5.6 budget on the reference laptop.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { setFps, setLowQuality } from './store';

/** Frames measured before deciding. */
const SAMPLE = 30;
/** Slower than 30 fps: the floor in §5.6. */
const SLOW_MS = 1000 / 30;
/** A longer gap is a pause between animations, not a slow frame. */
const GAP_MS = 1500;
const MEASURE = new URLSearchParams(window.location.search).has('fps');

export function AdaptiveQuality() {
  const setDpr = useThree((s) => s.setDpr);
  const last = useRef(0);
  const frames = useRef<number[]>([]);
  const level = useRef(0);
  useFrame(() => {
    const now = performance.now();
    const dt = now - last.current;
    last.current = now;
    if ((level.current >= 2 && !MEASURE) || dt <= 0 || dt > GAP_MS) return;
    const f = frames.current;
    f.push(dt);
    if (f.length < SAMPLE) return;
    const median = [...f].sort((a, b) => a - b)[f.length >> 1];
    f.length = 0;
    if (MEASURE) setFps(Math.round(1000 / median));
    if (level.current >= 2 || median <= SLOW_MS) return;
    level.current++;
    if (level.current === 1 && window.devicePixelRatio > 1) setDpr(1);
    else {
      level.current = 2;
      setLowQuality(true);
    }
  });
  return null;
}
