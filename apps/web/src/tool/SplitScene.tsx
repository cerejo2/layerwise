/**
 * The pieces of a split, apart (WORKFLOW §2.9): each in the part's own frame, moved away from
 * the planes that cut it, with the dowels in the gaps between them.
 *
 * As it appears (§5.2, "split"), the part stands whole for a moment, the pieces slide apart
 * along the cuts, and then the dowels grow in the gaps: where it was cut and how it goes back
 * together. Reduced motion: the pieces apart with their dowels, still.
 */
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { SplitSummary } from '../engine/client';
import { durationMs, useCssVars } from '../lib/cssVars';

const TOKENS = ['--lw-part', '--lw-cut', '--lw-dur-hero'] as const;
/** The part stands whole this long before the pieces move. */
const HOLD_MS = 250;
/** The dowels grow in a share of the hero duration, once the pieces are apart. */
const DOWELS_OF_HERO = 0.45;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** The camera's field of view, degrees (the canvas sets it). */
const FOV = 35;
const VIEW_FROM = new THREE.Vector3(1.3, 1.05, 1.75).normalize();
const UP = new THREE.Vector3(0, 1, 0);

export function SplitScene({ split }: { split: SplitSummary }) {
  const tokens = useCssVars(TOKENS);
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera);

  const geometries = useMemo(() => {
    const base = new THREE.Color(tokens['--lw-part']);
    const cut = new THREE.Color(tokens['--lw-cut']);
    return split.pieces.map((p) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      g.computeVertexNormals();
      const colors = new Float32Array(p.positions.length);
      for (let t = 0; t < p.cutFace.length; t++) {
        const c = p.cutFace[t] ? cut : base;
        for (let k = 0; k < 3; k++) {
          colors[t * 9 + k * 3] = c.r;
          colors[t * 9 + k * 3 + 1] = c.g;
          colors[t * 9 + k * 3 + 2] = c.b;
        }
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return g;
    });
  }, [split, tokens]);
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);

  // Everything as drawn, pieces moved: its centre goes to the origin and the camera frames it.
  const frame = useMemo(() => {
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const p of split.pieces) {
      const [ex, ey, ez] = p.explode;
      for (let i = 0; i < p.positions.length; i += 3) {
        box.expandByPoint(
          v.set(p.positions[i] + ex, p.positions[i + 1] + ey, p.positions[i + 2] + ez),
        );
      }
    }
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 5);
    return { center, radius };
  }, [split]);

  useEffect(() => {
    const distance = (frame.radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.05;
    camera.position.copy(VIEW_FROM).multiplyScalar(distance);
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, frame, invalidate]);
  useEffect(() => invalidate(), [geometries, invalidate]);

  // The pieces slide apart, then the dowels grow. Nothing moves with reduced motion.
  const hero = durationMs(tokens['--lw-dur-hero']);
  const pieces = useRef<(THREE.Mesh | null)[]>([]);
  const dowels = useRef<THREE.Group>(null);
  const apart = useRef<{ start: number } | null>(null);
  useEffect(() => {
    if (hero <= 0) return;
    for (const m of pieces.current) m?.position.set(0, 0, 0);
    for (const d of dowels.current?.children ?? []) d.scale.setScalar(1e-3);
    apart.current = { start: performance.now() + HOLD_MS };
    invalidate();
  }, [split, hero, invalidate]);
  useFrame(() => {
    const a = apart.current;
    if (!a) return;
    const t = performance.now() - a.start;
    const slide = easeInOut(Math.min(1, Math.max(0, t / hero)));
    split.pieces.forEach((p, i) => {
      pieces.current[i]?.position.set(
        p.explode[0] * slide,
        p.explode[1] * slide,
        p.explode[2] * slide,
      );
    });
    const grow = Math.min(1, Math.max(0, (t - hero) / (hero * DOWELS_OF_HERO)));
    // Each one grows about its own centre, in its gap.
    for (const d of dowels.current?.children ?? [])
      d.scale.setScalar(Math.max(1e-3, easeOut(grow)));
    if (grow >= 1) apart.current = null;
    invalidate();
  });

  const d = frame.radius * 2;
  const c = frame.center;
  return (
    <>
      <hemisphereLight intensity={1.1} />
      <directionalLight position={[d, d * 2, d * 1.5]} intensity={2.2} />
      <directionalLight position={[-d * 1.5, d, -d]} intensity={0.6} />
      {/* The engine is Z-up, three.js Y-up (as on the bed). */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group position={[-c.x, -c.y, -c.z]}>
          {split.pieces.map((p, i) => (
            <mesh
              key={i}
              ref={(m) => {
                pieces.current[i] = m;
              }}
              geometry={geometries[i]}
              position={p.explode}
            >
              <meshStandardMaterial vertexColors roughness={0.6} metalness={0.05} />
            </mesh>
          ))}
          <group ref={dowels}>
            {split.dowels.map((dw, i) => (
              <Dowel key={i} {...dw} color={tokens['--lw-cut']} />
            ))}
          </group>
        </group>
      </group>
      <OrbitControls makeDefault target={[0, 0, 0]} />
    </>
  );
}

function Dowel({
  center,
  axis,
  diameter,
  length,
  color,
}: SplitSummary['dowels'][number] & { color: string }) {
  // three's cylinders stand along Y; this one lies along the cut's normal.
  const quaternion = useMemo(
    () => new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...axis).normalize()),
    [axis],
  );
  return (
    <mesh position={center} quaternion={quaternion}>
      <cylinderGeometry args={[diameter / 2, diameter / 2, length, 24]} />
      <meshStandardMaterial color={color} roughness={0.6} metalness={0.05} />
    </mesh>
  );
}
