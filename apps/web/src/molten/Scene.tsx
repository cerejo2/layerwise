/**
 * The foundry's canvas: one WebGL context behind the whole page (foundry.ts holds the scene).
 * Bloom lets the hot plastic glow; grain and a vignette make it a photograph.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { useEffect, useState } from 'react';
import type { BuiltPiece, Study } from '../showpieces/load';
import type { ShowpieceId } from '../showpieces/recipes';
import { Foundry } from './foundry';

interface SceneProps {
  pieces: Partial<Record<ShowpieceId, BuiltPiece>>;
  study: Study | null;
  variant: string;
  wide: boolean;
}

function FoundryView({ pieces, study, variant, wide }: SceneProps) {
  const { camera, scene, gl } = useThree();
  const [foundry] = useState(() => new Foundry());

  useEffect(() => {
    scene.add(foundry.root);
    return () => {
      scene.remove(foundry.root);
    };
  }, [scene, foundry]);
  useEffect(() => foundry.setPieces(pieces), [foundry, pieces]);
  useEffect(() => foundry.setStudy(study), [foundry, study]);
  useEffect(() => foundry.setWide(wide), [foundry, wide]);
  useEffect(() => foundry.paint(gl, scene), [foundry, gl, scene, variant, pieces]);
  useFrame((state, dt) => foundry.frame(camera, state.clock.elapsedTime, Math.min(dt, 0.1)));
  return null;
}

export default function MoltenScene(props: SceneProps & { effects: boolean }) {
  const { effects, ...rest } = props;
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 34, near: 0.1, far: 60, position: [0, 1.45, 5.8] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <FoundryView {...rest} />
      {effects && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={1.05} luminanceThreshold={0.62} luminanceSmoothing={0.2} />
          <Noise opacity={0.045} premultiply />
          <Vignette darkness={0.62} offset={0.28} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
