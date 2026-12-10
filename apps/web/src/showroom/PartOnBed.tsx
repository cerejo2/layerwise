/**
 * The Showroom's 3D pieces (WORKFLOW §5.3, §5.4): one canvas laid over a page's stages, and a
 * sample part standing on a small bed over its stage. The camera is orthographic, one unit to a
 * CSS pixel, so a stage's place on the page is its place in the scene.
 *
 * A part can build up layer by layer as it appears (the tool's print-in), then turn from the
 * pose it came in to the engine's (the before → after of §5.2), and spin while pointed at.
 * Reduced motion (the hero token at 0 ms): it stands in the engine's pose, still.
 * The engine is Z-up, three.js is Y-up: each part's frame is turned −90° about X.
 */
import { fixture } from '@layerwise/core';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { durationMs } from '../lib/cssVars';
import { TURN_OF_HERO } from '../lib/motion';
import type { ShelfEntry } from './shelf';
import { easeInOut, quaternionFor, type SceneTokens, type Stage } from './stages';

/** Seen from above and a little to the side, like the tool's camera. */
const TILT = 0.5;
const YAW = -0.6;
/** How much of its stage a part fills, by its diagonal. */
const FILL = 0.62;
const SPIN_PER_S = 0.9;
/** Bands in the print-in: enough to read as layers at a glance, as in the tool. */
const PRINT_LAYERS = 36;

export function ShowroomCanvas({
  children,
  onReady,
}: {
  children: ReactNode;
  onReady?: () => void;
}) {
  return (
    <Canvas
      orthographic
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      camera={{ position: [0, 0, 1000], near: 1, far: 4000 }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        onReady?.();
      }}
      aria-hidden="true"
    >
      <hemisphereLight intensity={1.1} />
      <directionalLight position={[400, 900, 700]} intensity={2.2} />
      <directionalLight position={[-600, 300, -400]} intensity={0.6} />
      {children}
    </Canvas>
  );
}

export interface PartOnBedProps {
  entry: ShelfEntry;
  stage: Stage;
  tokens: SceneTokens;
  /** Turn to the engine's pose; false keeps the pose it came in. */
  turn: boolean;
  /** How long after `turn` (or after appearing, when it's already true) the turn starts, ms. */
  turnDelay?: number;
  /** Build up layer by layer on appearing, over this long; 0: appear whole. */
  printMs?: number;
  spinning?: boolean;
  /** Once the turn has finished. */
  onTurned?: () => void;
}

export function PartOnBed({
  entry,
  stage,
  tokens,
  turn,
  turnDelay = 0,
  printMs = 0,
  spinning = false,
  onTurned,
}: PartOnBedProps) {
  const invalidate = useThree((s) => s.invalidate);
  const hero = durationMs(tokens['--lw-dur-hero']);
  const motion = hero > 0;

  const { geometry, positions, diagonal } = useMemo(() => {
    const positions = new Float32Array(fixture(entry.id).build().positions);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    return { geometry: g, positions, diagonal: Math.max(size.length(), 1) };
  }, [entry.id]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const toQ = useMemo(() => quaternionFor(entry.down), [entry.down]);
  const frame = useRef<THREE.Group>(null);
  const pose = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const plastic = useRef<THREE.MeshStandardMaterial>(null);
  const turning = useRef<{ start: number; duration: number } | null>(null);
  const printing = useRef<{ start: number; duration: number; height: number } | null>(null);
  const turned = useRef(onTurned);
  useEffect(() => {
    turned.current = onTurned;
  }, [onTurned]);

  // Turns the part to q and stands it on the bed, centred over it. Returns its height.
  const place = useMemo(() => {
    const m = new THREE.Matrix4();
    return (g: THREE.Group, q: THREE.Quaternion): number => {
      m.makeRotationFromQuaternion(q);
      const e = m.elements;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        const y = positions[i + 1];
        const z = positions[i + 2];
        const rx = e[0] * x + e[4] * y + e[8] * z;
        const ry = e[1] * x + e[5] * y + e[9] * z;
        const rz = e[2] * x + e[6] * y + e[10] * z;
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry;
        if (ry > maxY) maxY = ry;
        if (rz < minZ) minZ = rz;
        if (rz > maxZ) maxZ = rz;
      }
      g.quaternion.copy(q);
      g.position.set(-(minX + maxX) / 2, -(minY + maxY) / 2, -minZ);
      return maxZ - minZ;
    };
  }, [positions]);

  // Appearing: layer by layer, in the pose it came in.
  useEffect(() => {
    const g = pose.current;
    if (!g || !motion || printMs <= 0) return;
    const height = place(g, new THREE.Quaternion());
    printing.current = { start: performance.now(), duration: printMs, height };
    invalidate();
  }, [motion, printMs, place, invalidate]);

  // As it came until told to turn; then the turn, or the pose at once.
  useEffect(() => {
    const g = pose.current;
    if (!g) return;
    if (turn && !motion) {
      place(g, toQ);
    } else {
      place(g, new THREE.Quaternion());
      if (turn)
        turning.current = { start: performance.now() + turnDelay, duration: hero * TURN_OF_HERO };
    }
    invalidate();
  }, [turn, motion, hero, turnDelay, toQ, place, invalidate]);

  useEffect(() => {
    if (spinning && motion) invalidate();
  }, [spinning, motion, invalidate]);

  const identity = useMemo(() => new THREE.Quaternion(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const cut = useMemo(() => new THREE.Plane(), []);
  useFrame((_, delta) => {
    let moving = false;
    const now = performance.now();

    const p = printing.current;
    const m = plastic.current;
    if (p && m && frame.current) {
      const e = Math.min(1, Math.max(0, (now - p.start) / p.duration));
      if (e >= 1) {
        m.clippingPlanes = [];
        printing.current = null;
      } else {
        // Keeps what lies below the layers printed so far, in the bed's frame.
        const h = (Math.ceil(e * PRINT_LAYERS) / PRINT_LAYERS) * p.height;
        frame.current.updateWorldMatrix(true, false);
        cut.set(new THREE.Vector3(0, 0, -1), h).applyMatrix4(frame.current.matrixWorld);
        m.clippingPlanes = [cut];
        moving = true;
      }
    }

    const t = turning.current;
    const g = pose.current;
    if (t && g) {
      const e = Math.min(1, Math.max(0, (now - t.start) / t.duration));
      place(g, q.slerpQuaternions(identity, toQ, easeInOut(e)));
      if (e >= 1) {
        turning.current = null;
        turned.current?.();
      } else moving = true;
    }

    if (spinning && motion && spin.current) {
      // A frame after a pause reports the whole pause: no jump.
      spin.current.rotation.y += Math.min(delta, 0.05) * SPIN_PER_S;
      moving = true;
    }
    if (moving) invalidate();
  });

  const scale = (Math.min(stage.w, stage.h) * FILL) / diagonal;
  const bed = diagonal * 0.8;
  return (
    <group position={[stage.x, stage.y - stage.h * 0.14, 0]}>
      <group rotation={[TILT, YAW, 0]}>
        <group ref={spin}>
          <group ref={frame} scale={scale} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh position={[0, 0, -diagonal * 0.01]}>
              <boxGeometry args={[bed, bed, diagonal * 0.02]} />
              <meshStandardMaterial color={tokens['--lw-bed-section']} roughness={0.9} />
            </mesh>
            <group ref={pose}>
              <mesh geometry={geometry}>
                <meshStandardMaterial
                  ref={plastic}
                  color={tokens['--lw-part']}
                  roughness={0.55}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
