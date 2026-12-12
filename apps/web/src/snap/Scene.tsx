/**
 * The film's canvas: one WebGL context behind the page. The stage (stage.ts) does the work; this
 * mounts it, paints it in the site's theme, runs it every frame, and in your turn turns pointing
 * and dragging into picking a pose and walking round the bed.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { director } from './director';
import type { Look } from './looks';
import { Stage } from './stage';

interface Props {
  look: Look;
  /** Runs the film's clock by `dt` (capped; `real` is the time since the last frame); true while
   *  the film plays. */
  onFrame: (dt: number, real: number) => boolean;
  /** You picked the pose whose dot you clicked, in your turn. */
  onChoose: (index: number) => void;
  /** The first frame is on screen. */
  onReady: () => void;
  /** No GPU here (WebGL drawn in software): the film would be a slideshow. */
  onSoftware: () => void;
}

/** Anything the page puts over the canvas that takes the pointer itself. */
const onControl = (e: EventTarget | null) =>
  e instanceof Element && !!e.closest('a, button, input, label, select, textarea, [data-ui]');

/** What the scene draws from: when none of it changes and nothing moves by itself, no frame. */
const signature = () => {
  const d = director;
  return [
    d.s,
    d.inspect,
    d.rewind,
    d.why,
    d.turn,
    d.print,
    d.back,
    d.pull,
    d.play,
    d.choice,
    d.orbit,
    d.fade,
    d.px,
    d.py,
    d.wide,
  ].join();
};

function Film({ look, onFrame, onChoose, onReady, onSoftware }: Props) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const [stage] = useState(() => new Stage(gl, scene));
  const [ready, setReady] = useState(false);
  const running = useRef(true);
  useEffect(() => {
    scene.add(stage.root);
    return () => {
      scene.remove(stage.root);
    };
  }, [scene, stage]);
  useEffect(() => {
    stage.paint(look, gl, scene);
    invalidate();
  }, [stage, look, gl, scene, invalidate]);
  useEffect(() => {
    const ctx = gl.getContext();
    const info = ctx.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(ctx.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|softpipe|software/i.test(name)) onSoftware();
  }, [gl, onSoftware]);

  // Draw on demand: while the film plays, while something settles, or when the page has moved
  // the director (the scroll, the pointer, a pick). A still page costs nothing.
  useEffect(() => {
    let last = '';
    let raf = 0;
    const tick = () => {
      const now = signature();
      if (running.current || stage.busy || now !== last) {
        last = now;
        invalidate();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage, invalidate]);
  useEffect(() => {
    if (ready) onReady();
  }, [ready, onReady]);

  // Your turn: a click on a dot picks that pose; a drag walks you round the bed.
  useEffect(() => {
    let from: { x: number; y: number; orbit: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (director.play < 0.5 || onControl(e.target)) return;
      from = { x: e.clientX, y: e.clientY, orbit: director.orbit };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (director.play < 0.5) return;
      if (from) {
        const dx = e.clientX - from.x;
        if (Math.abs(dx) > 6) moved = true;
        if (moved) director.orbit = Math.max(-0.75, Math.min(0.75, from.orbit - dx * 0.005));
        return;
      }
      if (e.pointerType !== 'mouse' || onControl(e.target)) {
        stage.hover = -1;
      } else {
        stage.hover = stage.pick(e.clientX, e.clientY, camera, size.width, size.height);
      }
      document.documentElement.style.cursor = stage.hover >= 0 ? 'pointer' : '';
    };
    const up = (e: PointerEvent) => {
      if (from && !moved) {
        const i = stage.pick(e.clientX, e.clientY, camera, size.width, size.height);
        if (i >= 0) onChoose(i);
      }
      from = null;
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.documentElement.style.cursor = '';
    };
  }, [stage, camera, size, onChoose]);

  useFrame((state, dt) => {
    const step = Math.min(dt, 1 / 20);
    running.current = onFrame(step, dt);
    stage.frame(camera as THREE.PerspectiveCamera, state.clock.elapsedTime, step);
    if (!ready) setReady(true);
  });
  return null;
}

export default function SnapScene(props: Props) {
  const [phone] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  return (
    <Canvas
      frameloop="demand"
      shadows="soft"
      dpr={[1, phone ? 1.5 : 1.75]}
      camera={{ fov: 30, near: 0.05, far: 80, position: [4.6, 0.5, 9.6] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <Film {...props} />
    </Canvas>
  );
}
