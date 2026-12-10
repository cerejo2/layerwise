/**
 * The shelf's 3D (WORKFLOW §5.3): one canvas laid over the cards, each part drawn over its
 * card's stage. The camera is orthographic with one unit to a CSS pixel, so a card's place on
 * the page is its place in the scene. Loaded on its own, after the page.
 *
 * Each part stands on a small bed as it came, then turns to the pose the engine picked (the
 * before → after of §5.2, once, one part after another). Pointing at a card, or focusing it,
 * spins that part. Reduced motion: every part already in its pose, nothing turning.
 * The engine is Z-up, three.js is Y-up: each part's frame is turned −90° about X.
 */
import { fixture, rotationToBed, type Vec3 } from '@layerwise/core';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { durationMs, useCssVars } from '../lib/cssVars';
import type { ShelfEntry, ShelfId } from './shelf';

const TOKENS = ['--lw-part', '--lw-bed-section', '--lw-dur-hero'] as const;
type Tokens = Record<(typeof TOKENS)[number], string>;

/** Seen from above and a little to the side, like the tool's camera. */
const TILT = 0.5;
const YAW = -0.6;
/** How much of its stage a part fills, by its diagonal. */
const FILL = 0.62;
const SPIN_PER_S = 0.9;
/** The turns start one after another. */
const FIRST_MS = 300;
const STAGGER_MS = 220;

/** A card's stage, from the centre of the canvas, y up. */
interface Stage {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShelfSceneProps {
  entries: readonly ShelfEntry[];
  /** The stage inside each card, in the order of `entries`. */
  stages: RefObject<(HTMLElement | null)[]>;
  /** What the canvas covers. */
  container: RefObject<HTMLElement | null>;
  active: ShelfId | null;
  /** True once the shelf is in view: the parts turn then. */
  play: boolean;
  onReady: () => void;
}

export default function ShelfScene(props: ShelfSceneProps) {
  return (
    <Canvas
      orthographic
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      camera={{ position: [0, 0, 1000], near: 1, far: 4000 }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      onCreated={props.onReady}
      aria-hidden="true"
    >
      <Shelf {...props} />
    </Canvas>
  );
}

function Shelf({ entries, stages, container, active, play }: ShelfSceneProps) {
  const tokens = useCssVars(TOKENS);
  const [places, setPlaces] = useState<(Stage | null)[]>([]);

  // Where each card's stage is, again whenever the layout changes.
  useEffect(() => {
    const box = container.current;
    if (!box) return;
    const measure = () => {
      const c = box.getBoundingClientRect();
      setPlaces(
        (stages.current ?? []).map((el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            x: r.left - c.left + r.width / 2 - c.width / 2,
            y: c.height / 2 - (r.top - c.top + r.height / 2),
            w: r.width,
            h: r.height,
          };
        }),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    for (const el of stages.current ?? []) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [container, stages]);

  return (
    <>
      <hemisphereLight intensity={1.1} />
      <directionalLight position={[400, 900, 700]} intensity={2.2} />
      <directionalLight position={[-600, 300, -400]} intensity={0.6} />
      {entries.map((entry, i) =>
        places[i] ? (
          <ShelfPart
            key={entry.id}
            entry={entry}
            stage={places[i]}
            order={i}
            spinning={active === entry.id}
            play={play}
            tokens={tokens}
          />
        ) : null,
      )}
    </>
  );
}

function quaternionFor(down: Vec3): THREE.Quaternion {
  const r = rotationToBed(down);
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().set(
      r[0],
      r[1],
      r[2],
      0,
      r[3],
      r[4],
      r[5],
      0,
      r[6],
      r[7],
      r[8],
      0,
      0,
      0,
      0,
      1,
    ),
  );
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function ShelfPart({
  entry,
  stage,
  order,
  spinning,
  play,
  tokens,
}: {
  entry: ShelfEntry;
  stage: Stage;
  order: number;
  spinning: boolean;
  play: boolean;
  tokens: Tokens;
}) {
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
  const pose = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const turn = useRef<{ start: number; duration: number } | null>(null);

  // Turns the part to q and stands it on the bed, centred over it.
  const place = useMemo(() => {
    const m = new THREE.Matrix4();
    return (g: THREE.Group, q: THREE.Quaternion) => {
      m.makeRotationFromQuaternion(q);
      const e = m.elements;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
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
      }
      g.quaternion.copy(q);
      g.position.set(-(minX + maxX) / 2, -(minY + maxY) / 2, -minZ);
    };
  }, [positions]);

  // As it came until the shelf is in view; then the turn, or the pose at once.
  useEffect(() => {
    const g = pose.current;
    if (!g) return;
    if (!play) {
      place(g, new THREE.Quaternion());
    } else if (!motion) {
      place(g, toQ);
    } else {
      turn.current = {
        start: performance.now() + FIRST_MS + order * STAGGER_MS,
        duration: hero * 1.6,
      };
    }
    invalidate();
  }, [play, motion, hero, order, toQ, place, invalidate]);

  useEffect(() => {
    if (spinning && motion) invalidate();
  }, [spinning, motion, invalidate]);

  const identity = useMemo(() => new THREE.Quaternion(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  useFrame((_, delta) => {
    let moving = false;
    const t = turn.current;
    const g = pose.current;
    if (t && g) {
      const e = Math.min(1, Math.max(0, (performance.now() - t.start) / t.duration));
      place(g, q.slerpQuaternions(identity, toQ, easeInOut(e)));
      if (e >= 1) turn.current = null;
      else moving = true;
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
          <group scale={scale} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh position={[0, 0, -diagonal * 0.01]}>
              <boxGeometry args={[bed, bed, diagonal * 0.02]} />
              <meshStandardMaterial color={tokens['--lw-bed-section']} roughness={0.9} />
            </mesh>
            <group ref={pose}>
              <mesh geometry={geometry}>
                <meshStandardMaterial color={tokens['--lw-part']} roughness={0.55} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
