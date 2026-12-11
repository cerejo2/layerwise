/**
 * VIEW.3D: a showpiece turning in characters (ascii.ts). Drag to turn it; it turns by itself
 * unless the motors are off (M84) or motion is reduced. Reports its frame rate, measured here.
 */
import type { Vec3 } from '@layerwise/core';
import { useEffect, useRef } from 'react';
import { AsciiView } from './ascii';

const COLS = 112;
const ROWS = 52;

interface Props {
  positions: Float32Array | null;
  down: Vec3;
  spinning: boolean;
  onFps: (fps: number) => void;
  label: string;
}

export function AsciiScreen({ positions, down, spinning, onFps, label }: Props) {
  const pre = useRef<HTMLPreElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const turn = useRef({ yaw: 0.7, pitch: 0.42, vy: 0, held: false, x: 0, y: 0 });
  const view = useRef(new AsciiView(COLS, ROWS));
  const spin = useRef(spinning);
  useEffect(() => {
    spin.current = spinning;
  }, [spinning]);

  useEffect(() => {
    if (positions) view.current.setMesh(positions, down);
  }, [positions, down]);

  // Characters sized so the grid fills the window's width.
  useEffect(() => {
    const el = box.current;
    const p = pre.current;
    if (!el || !p) return;
    const ctx = document.createElement('canvas').getContext('2d');
    const fit = () => {
      if (!ctx) return;
      ctx.font = "100px 'VT323', monospace";
      const w = ctx.measureText('M').width / 100 || 0.5;
      const size = Math.max(5, Math.min(el.clientWidth / (COLS * w), el.clientHeight / ROWS));
      p.style.setProperty('--fw-ascii', `${size}px`);
    };
    fit();
    void document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let since = last;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      if (dt < 1 / 32) return;
      last = now;
      const t = turn.current;
      if (!t.held) {
        t.yaw += t.vy * dt;
        t.vy *= Math.pow(0.08, dt);
        if (spin.current) t.yaw += dt * 0.6;
      }
      if (pre.current && positions) pre.current.textContent = view.current.render(t.yaw, t.pitch);
      frames++;
      if (now - since > 1000) {
        onFps(Math.round((frames * 1000) / (now - since)));
        frames = 0;
        since = now;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [positions, onFps]);

  return (
    <div ref={box} className="grid size-full place-items-center overflow-hidden">
      <pre
        ref={pre}
        role="img"
        aria-label={label}
        className="fw-ascii"
        onPointerDown={(e) => {
          const t = turn.current;
          t.held = true;
          t.x = e.clientX;
          t.y = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const t = turn.current;
          if (!t.held) return;
          const dx = e.clientX - t.x;
          const dy = e.clientY - t.y;
          t.yaw += dx * 0.012;
          t.pitch = Math.max(-1.2, Math.min(1.4, t.pitch + dy * 0.01));
          t.vy = dx * 0.6;
          t.x = e.clientX;
          t.y = e.clientY;
        }}
        onPointerUp={() => {
          turn.current.held = false;
        }}
      />
    </div>
  );
}
