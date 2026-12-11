/**
 * The hero's canvas: the toy box (world.ts) under a camera looking down into it. The pointer
 * grabs and throws; a click on the floor drops another part. Paused while it's off screen.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { BuiltPiece } from '../showpieces/load';
import { readToken } from './variant';
import { ToyWorld } from './world';

export interface ToyControls {
  shake: () => void;
}

interface Props {
  pieces: BuiltPiece[];
  variant: string;
  live: boolean;
  onCount: (n: number) => void;
  onControls: (c: ToyControls) => void;
}

const TOYS_AT_START = 16;

function Box({ pieces, variant, live, onCount, onControls }: Props) {
  const { camera, gl, size } = useThree();
  const [world] = useState(() => new ToyWorld());
  const [state] = useState(() => ({
    dropped: 0,
    next: 0,
    visible: true,
    down: null as null | { x: number; y: number },
  }));

  useEffect(() => {
    for (const p of pieces) world.addTemplate(p);
  }, [world, pieces]);

  useEffect(() => {
    world.onCount = onCount;
    onControls({ shake: () => world.shake() });
  }, [world, onCount, onControls]);

  useEffect(() => {
    const colours = [1, 2, 3, 4, 5].map((i) => new THREE.Color(readToken(`--tb-toy-${i}`)));
    world.paint(colours, new THREE.Color(readToken('--tb-ink')));
  }, [world, variant]);

  // The box fits the picture: walls at the edges of what the camera sees on the floor.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const dist = cam.position.length();
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist;
    world.setBounds(Math.max(2.4, halfH * cam.aspect * 0.92), 2.2);
  }, [world, camera, size]);

  // Off screen: stop the simulation.
  useEffect(() => {
    const el = gl.domElement;
    const io = new IntersectionObserver(([e]) => {
      state.visible = e.isIntersecting;
    });
    io.observe(el);
    return () => io.disconnect();
  }, [gl, state]);

  // Pointer: grab, drag, throw; a click on empty floor drops another part there.
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const aim = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    const down = (e: PointerEvent) => {
      aim(e);
      state.down = { x: e.clientX, y: e.clientY };
      if (world.grab(ray, camera)) {
        el.setPointerCapture(e.pointerId);
        el.style.cursor = 'grabbing';
        e.preventDefault();
      }
    };
    const move = (e: PointerEvent) => {
      aim(e);
      if (world.holding) world.move(ray);
      else
        el.style.cursor = ray
          .intersectObjects(world.root.children, false)
          .some((h) => h.object.type === 'Mesh' && (h.object as THREE.Mesh).castShadow)
          ? 'grab'
          : 'pointer';
    };
    const up = (e: PointerEvent) => {
      const wasHolding = world.holding;
      world.release();
      el.style.cursor = '';
      const d = state.down;
      state.down = null;
      if (!wasHolding && d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) {
        aim(e);
        const p = ray.ray.intersectPlane(
          new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
          new THREE.Vector3(),
        );
        if (p) world.spawn(p.x);
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [gl, camera, world, state]);

  useEffect(() => {
    // With reduced motion, the pile is already there, settled.
    if (live || !world.ready) return;
    while (state.dropped < TOYS_AT_START) {
      world.spawn();
      state.dropped++;
    }
    world.settle(900);
  }, [live, world, state, pieces]);

  useFrame((s, dt) => {
    if (!state.visible || !world.ready) return;
    const t = s.clock.elapsedTime;
    if (live && state.dropped < TOYS_AT_START && t > state.next) {
      world.spawn();
      state.dropped++;
      state.next = t + 0.16;
    }
    world.step(Math.min(dt, 1 / 30));
  });

  return <primitive object={world.root} />;
}

export default function ToyScene(props: Props) {
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 1.75]}
      camera={{ fov: 30, position: [0, 9.5, 12.5], near: 0.1, far: 80 }}
      gl={{ antialias: true, alpha: true }}
      onCreated={({ camera }) => camera.lookAt(0, 0.4, 0)}
      aria-label={undefined}
    >
      <Box {...props} />
    </Canvas>
  );
}
