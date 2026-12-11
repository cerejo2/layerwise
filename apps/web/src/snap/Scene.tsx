/**
 * The film's canvas: one WebGL context behind the page. The stage (stage.ts) does the work; this
 * mounts it, feeds it the hook, the study and the set, and runs it every frame.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { HookParts, HookStudy } from './build';
import type { Variant } from './looks';
import { Stage } from './stage';

interface Props {
  parts: HookParts | null;
  study: HookStudy | null;
  variant: Variant;
  onFrame: (dt: number) => void;
}

function Film({ parts, study, variant, onFrame }: Props) {
  const { gl, scene, camera } = useThree();
  const [stage] = useState(() => new Stage(gl, scene));
  useEffect(() => {
    scene.add(stage.root);
    return () => {
      scene.remove(stage.root);
    };
  }, [scene, stage]);
  useEffect(() => {
    if (parts) stage.setParts(parts);
  }, [stage, parts]);
  useEffect(() => {
    if (study) stage.setStudy(study);
  }, [stage, study, variant]);
  useEffect(() => stage.paint(variant, gl, scene), [stage, variant, gl, scene]);
  useFrame((state, dt) => {
    const step = Math.min(dt, 1 / 20);
    onFrame(step);
    stage.frame(camera as THREE.PerspectiveCamera, state.clock.elapsedTime, step);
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
