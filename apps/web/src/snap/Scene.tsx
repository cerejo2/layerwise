/**
 * The film's canvas: one WebGL context behind the page. The stage (stage.ts) does the work; this
 * mounts it, paints it in the site's theme, runs it every frame, and in your turn turns pointing
 * and dragging into picking a pose and walking round the bed.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { director } from './director';
import type { Look } from './looks';
import { Stage } from './stage';

interface Props {
  look: Look;
  onFrame: (dt: number) => void;
  /** You picked the pose whose dot you clicked, in your turn. */
  onChoose: (index: number) => void;
  /** The first frame is on screen. */
  onReady: () => void;
}

/** Anything the page puts over the canvas that takes the pointer itself. */
const onControl = (e: EventTarget | null) =>
  e instanceof Element && !!e.closest('a, button, input, label, select, textarea, [data-ui]');

function Film({ look, onFrame, onChoose, onReady }: Props) {
  const { gl, scene, camera, size } = useThree();
  const [stage] = useState(() => new Stage(gl, scene));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    scene.add(stage.root);
    return () => {
      scene.remove(stage.root);
    };
  }, [scene, stage]);
  useEffect(() => stage.paint(look, gl, scene), [stage, look, gl, scene]);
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
    onFrame(step);
    stage.frame(camera as THREE.PerspectiveCamera, state.clock.elapsedTime, step);
    if (!ready) setReady(true);
  });
  return null;
}

export default function SnapScene(props: Props) {
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 1.75]}
      camera={{ fov: 30, near: 0.05, far: 80, position: [4.6, 0.5, 9.6] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <Film {...props} />
    </Canvas>
  );
}
