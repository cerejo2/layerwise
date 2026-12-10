/**
 * The search, while it runs (WORKFLOW §5.2, "search swarm"): copies of the part turn through
 * the poses being tried, and a sphere around it fills with one dot per pose, where its top
 * would point, coloured by the support that pose needs (brighter: less). The progress is the
 * explanation: hundreds of poses, measured as you watch. With reduced motion, or a part too
 * heavy to copy, only the sphere. Drawn in the part's own frame, centred on the origin.
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useCssVars } from '../lib/cssVars';

const HEAT = ['--lw-heat-0', '--lw-heat-1', '--lw-heat-2', '--lw-heat-3', '--lw-heat-4'] as const;
const TOKENS = [...HEAT, '--lw-part'] as const;
/** Dots the sphere holds; a search tries about 250 poses. */
const MAX_DOTS = 600;
/** Copies of the part, newest first, fading. */
const GHOSTS = [1, 0.4, 0.18];
/** Above this the copies cost too much to draw (§5.6): the sphere alone. */
const GHOST_MAX_TRIANGLES = 20_000;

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

export function SearchSwarm({
  poses,
  geometry,
  center,
  radius,
  motion,
}: {
  /** 4 numbers a pose: down x, y, z, support mm³. */
  poses: readonly number[];
  geometry: THREE.BufferGeometry;
  center: Vec3;
  radius: number;
  /** Motion allowed: false with reduced motion. Heavy parts get no copies either way. */
  motion: boolean;
}) {
  const ghosts = motion && geometry.getAttribute('position').count / 3 <= GHOST_MAX_TRIANGLES;
  const tokens = useCssVars(TOKENS);
  const invalidate = useThree((s) => s.invalidate);
  const dots = useRef<THREE.InstancedMesh>(null);
  const count = Math.min(MAX_DOTS, Math.floor(poses.length / 4));
  const heat = useMemo(() => HEAT.map((h) => new THREE.Color(tokens[h])), [tokens]);

  useLayoutEffect(() => {
    const m = dots.current;
    if (!m) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < count; i++) {
      lo = Math.min(lo, poses[i * 4 + 3]);
      hi = Math.max(hi, poses[i * 4 + 3]);
    }
    const range = hi - lo || 1;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      // Where the top points: up = −down.
      matrix.makeTranslation(
        -poses[i * 4] * radius,
        -poses[i * 4 + 1] * radius,
        -poses[i * 4 + 2] * radius,
      );
      m.setMatrixAt(i, matrix);
      const bin = Math.round((1 - (poses[i * 4 + 3] - lo) / range) * 4);
      m.setColorAt(i, heat[bin]);
    }
    m.count = count;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    invalidate();
  }, [poses, count, radius, heat, invalidate]);

  // The newest poses, for the copies.
  const latest = useMemo(() => {
    const out: THREE.Quaternion[] = [];
    if (!ghosts) return out;
    for (let k = 0; k < GHOSTS.length && k < count; k++) {
      const i = count - 1 - k;
      out.push(quaternionFor([poses[i * 4], poses[i * 4 + 1], poses[i * 4 + 2]]));
    }
    return out;
  }, [poses, count, ghosts]);

  const ghostMaterials = useMemo(
    () =>
      GHOSTS.map(
        (opacity) =>
          new THREE.MeshStandardMaterial({
            color: tokens['--lw-part'],
            roughness: 0.6,
            metalness: 0.05,
            // The newest is solid: it stands in for the part and hides the sphere behind it.
            transparent: opacity < 1,
            opacity,
            depthWrite: opacity === 1,
          }),
      ),
    [tokens],
  );
  useEffect(() => () => ghostMaterials.forEach((m) => m.dispose()), [ghostMaterials]);

  const dot = Math.max(radius * 0.011, 0.25);
  return (
    <>
      {/* The sphere the dots sit on, its far half only and barely there, so they read as one
          shape. Solid, not wireframe: lines ignore the side and would cross the part. */}
      <mesh>
        <sphereGeometry args={[radius, 48, 24]} />
        <meshBasicMaterial
          color={tokens['--lw-heat-1']}
          transparent
          opacity={0.14}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>
      <instancedMesh ref={dots} args={[undefined, undefined, MAX_DOTS]} frustumCulled={false}>
        <sphereGeometry args={[dot, 8, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {latest.map((q, k) => (
        <group key={k} quaternion={q}>
          <mesh
            geometry={geometry}
            material={ghostMaterials[k]}
            position={[-center[0], -center[1], -center[2]]}
            renderOrder={GHOSTS.length - k}
          />
        </group>
      ))}
    </>
  );
}
