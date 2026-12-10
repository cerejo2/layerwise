import type { Placement, Vec3 } from '@layerwise/core';
import { Grid, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { durationMs, useCssVars } from '../lib/cssVars';
import { TURN_OF_HERO } from '../lib/motion';

const TOKENS = [
  '--lw-part',
  '--lw-overhang',
  '--lw-bed-cell',
  '--lw-bed-section',
  '--lw-support',
  '--lw-dur-slow',
  '--lw-dur-base',
  '--lw-dur-hero',
] as const;

export interface PartViewProps {
  positions: Float32Array;
  centerOfMass: Vec3;
  diagonal: number;
  placement: Placement | null;
  overhang: Uint8Array | null;
  /** Support pillars on the bed: x, y, bottom, top per pillar (z up). */
  supports: Float32Array | null;
  /**
   * The part as it was opened, with its support. When the part turns from there to its pose
   * (the before → after), these columns stand under it, then shrink as it turns.
   */
  before?: { placement: { translation: Vec3 }; supports: Float32Array; supportCell: number } | null;
  /** Changing it plays the before → after again, from the pose the part was opened in. */
  replay?: number;
  supportCell: number;
}

/**
 * The part on the print bed. The engine is Z-up (like slicers); three.js is Y-up, so the whole
 * scene of the part is turned −90° about X. Switching poses animates the part: it lifts, turns
 * and lands, so you can follow where each face goes (WORKFLOW §5.2, "goal switch").
 */
export function PartView(props: PartViewProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 35, near: 0.5, far: 5000, position: [120, 90, 160] }}
    >
      <BedScene {...props} />
    </Canvas>
  );
}

/** The bed scene on its own, for pages that own the canvas (one WebGL context per page). */
export function BedScene({
  positions,
  centerOfMass,
  diagonal,
  placement,
  overhang,
  supports,
  supportCell,
  before = null,
  replay = 0,
}: PartViewProps) {
  const tokens = useCssVars(TOKENS);
  const invalidate = useThree((s) => s.invalidate);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    const base = new THREE.Color(tokens['--lw-part']);
    const hot = new THREE.Color(tokens['--lw-overhang']);
    const colors = new Float32Array(positions.length);
    for (let t = 0; t < positions.length / 9; t++) {
      const c = overhang && overhang[t] ? hot : base;
      for (let k = 0; k < 3; k++) {
        colors[t * 9 + k * 3] = c.r;
        colors[t * 9 + k * 3 + 1] = c.g;
        colors[t * 9 + k * 3 + 2] = c.b;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [positions, overhang, tokens]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => invalidate(), [geometry, tokens, invalidate]);

  // The layers, striped across the part as it sits on the bed (WORKFLOW §5.2, "load + layers"):
  // bands parallel to the bed, far thicker than real layers so they read at a glance. While the
  // part turns they stay level and the part turns through them.
  const plastic = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.05,
    });
    const band = Math.max(diagonal, 10) / 48;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.lwBand = { value: band };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLwUp;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvLwUp = (modelMatrix * vec4(transformed, 1.0)).y;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vLwUp;\nuniform float lwBand;',
        )
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.86, step(0.5, fract(vLwUp / lwBand)));',
        );
    };
    return m;
  }, [diagonal]);
  useEffect(() => () => plastic.dispose(), [plastic]);

  const group = useRef<THREE.Group>(null);
  const placedFor = useRef<Float32Array | null>(null);
  const anim = useRef<{
    fromQ: THREE.Quaternion;
    toQ: THREE.Quaternion;
    fromC: THREE.Vector3;
    toC: THREE.Vector3;
    start: number;
    duration: number;
  } | null>(null);
  const com = useMemo(() => new THREE.Vector3(...centerOfMass), [centerOfMass]);
  // Supports grow up from the bed once the part has landed.
  const supportGroup = useRef<THREE.Group>(null);
  const grow = useRef<{ start: number; duration: number } | null>(null);
  // The opened pose's support, shrinking down to the bed while the part turns away from it.
  const beforeGroup = useRef<THREE.Group>(null);
  const shrink = useRef<{ start: number; duration: number } | null>(null);
  const replayed = useRef(replay);

  useEffect(() => {
    const g = group.current;
    if (!g || !placement) return;
    const r = placement.rotation;
    const toQ = new THREE.Quaternion().setFromRotationMatrix(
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
    const toC = com
      .clone()
      .applyQuaternion(toQ)
      .add(new THREE.Vector3(...placement.translation));
    // Already on its way there (the effect runs again with the same pose): let it finish.
    if (replayed.current !== replay) {
      replayed.current = replay;
      placedFor.current = null;
      anim.current = null;
    }
    const going = anim.current;
    if (going && going.toQ.angleTo(toQ) < 1e-3 && going.toC.distanceTo(toC) < 1e-3) return;
    const duration = durationMs(tokens['--lw-dur-slow']) * 1.5;
    const fromC = com.clone().applyQuaternion(g.quaternion).add(g.position);
    const samePose = g.quaternion.angleTo(toQ) < 1e-3 && fromC.distanceTo(toC) < 1e-3;
    const isNew = placedFor.current !== positions;
    const hero = durationMs(tokens['--lw-dur-hero']) * TURN_OF_HERO;
    if (isNew && hero > 0 && toQ.angleTo(new THREE.Quaternion()) > 1e-3) {
      // Before → after (WORKFLOW §5.2): from the pose it was opened in, standing on the bed,
      // to the one the engine chose, after a beat to see where it started.
      placedFor.current = positions;
      let minZ = Infinity;
      for (let i = 2; i < positions.length; i += 3) minZ = Math.min(minZ, positions[i]);
      const startC = new THREE.Vector3(toC.x, toC.y, com.z - minZ);
      g.quaternion.identity();
      g.position.copy(startC).sub(com);
      const start = performance.now() + 350;
      anim.current = {
        fromQ: new THREE.Quaternion(),
        toQ,
        fromC: startC,
        toC,
        start,
        duration: hero,
      };
      grow.current = { start: start + hero, duration: durationMs(tokens['--lw-dur-base']) * 2 };
      const bg = beforeGroup.current;
      if (bg && before) {
        // The support was measured for the part centred on the bed; it stands at startC here.
        const t = before.placement.translation;
        bg.position.set(startC.x - com.x - t[0], startC.y - com.y - t[1], -minZ - t[2]);
        bg.scale.set(1, 1, 1);
        bg.visible = true;
        shrink.current = { start, duration: hero };
      }
    } else if (isNew || duration === 0 || samePose) {
      // A new part, reduced motion, or nothing to move: no journey, just the pose.
      placedFor.current = positions;
      anim.current = null;
      g.quaternion.copy(toQ);
      g.position.copy(toC).sub(com.clone().applyQuaternion(toQ));
      grow.current = {
        start: performance.now(),
        duration: durationMs(tokens['--lw-dur-base']) * 2,
      };
    } else {
      anim.current = {
        fromQ: g.quaternion.clone(),
        toQ,
        fromC,
        toC,
        start: performance.now(),
        duration,
      };
      grow.current = {
        start: performance.now() + duration,
        duration: durationMs(tokens['--lw-dur-base']) * 2,
      };
    }
    supportGroup.current?.scale.set(1, 1, grow.current.duration > 0 ? 0.001 : 1);
    invalidate();
    // `before` is read only when a new part arrives, with the pose it came with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement, positions, com, tokens, invalidate, replay]);

  useFrame(() => {
    const sh = shrink.current;
    const bg = beforeGroup.current;
    if (sh && bg) {
      // In step with the turn and the support saved counting up, faster at first.
      const e = Math.min(1, Math.max(0, (performance.now() - sh.start) / sh.duration));
      bg.scale.set(1, 1, Math.max(0.001, (1 - e) ** 2));
      if (e < 1) invalidate();
      else {
        bg.visible = false;
        shrink.current = null;
      }
    }
    const gr = grow.current;
    const sg = supportGroup.current;
    if (gr && sg) {
      const e =
        gr.duration > 0
          ? Math.min(1, Math.max(0, (performance.now() - gr.start) / gr.duration))
          : 1;
      sg.scale.set(1, 1, Math.max(0.001, 1 - (1 - e) ** 3)); // ease out
      if (e < 1) invalidate();
      else grow.current = null;
    }
    const a = anim.current;
    const g = group.current;
    if (!a || !g) return;
    const e = Math.min(1, Math.max(0, (performance.now() - a.start) / a.duration));
    const k = e < 0.5 ? 4 * e * e * e : 1 - (-2 * e + 2) ** 3 / 2; // ease in-out cubic
    g.quaternion.slerpQuaternions(a.fromQ, a.toQ, k);
    const c = new THREE.Vector3().lerpVectors(a.fromC, a.toC, k);
    c.z += Math.sin(Math.PI * k) * diagonal * 0.18; // lift off the bed while turning
    g.position.copy(c).sub(com.clone().applyQuaternion(g.quaternion));
    if (e < 1) invalidate();
    else anim.current = null;
  });

  const d = Math.max(diagonal, 10);
  return (
    <>
      <CameraRig diagonal={d} />
      <hemisphereLight intensity={1.1} />
      <directionalLight position={[d, d * 2, d * 1.5]} intensity={2.2} />
      <directionalLight position={[-d * 1.5, d, -d]} intensity={0.6} />
      <Grid
        position={[0, -0.02, 0]}
        args={[256, 256]}
        cellSize={10}
        sectionSize={50}
        cellThickness={0.6}
        sectionThickness={1.1}
        cellColor={tokens['--lw-bed-cell']}
        sectionColor={tokens['--lw-bed-section']}
        fadeDistance={d * 12}
        fadeStrength={1.5}
      />
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group ref={group} visible={placement !== null}>
          <mesh geometry={geometry} material={plastic} />
        </group>
        <group ref={beforeGroup} visible={false}>
          {before && before.supports.length > 0 && (
            <Supports
              data={before.supports}
              cell={before.supportCell}
              color={tokens['--lw-support']}
            />
          )}
        </group>
        <group ref={supportGroup}>
          {supports && supports.length > 0 && (
            <Supports data={supports} cell={supportCell} color={tokens['--lw-support']} />
          )}
        </group>
      </group>
      <OrbitControls makeDefault target={[0, d * 0.25, 0]} />
    </>
  );
}

/** The support the engine measured: one thin box per grid column, instanced. */
function Supports({ data, cell, color }: { data: Float32Array; cell: number; color: string }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const count = data.length / 4;
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const size = new THREE.Vector3();
    for (let k = 0; k < count; k++) {
      const bottom = data[k * 4 + 2];
      const top = data[k * 4 + 3];
      position.set(data[k * 4], data[k * 4 + 1], (bottom + top) / 2);
      size.set(cell, cell, Math.max(top - bottom, 1e-3));
      m.setMatrixAt(k, matrix.compose(position, rotation, size));
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [data, cell, count]);
  return (
    <instancedMesh key={count} ref={mesh} args={[undefined, undefined, count]}>
      <boxGeometry />
      <meshStandardMaterial color={color} roughness={0.85} transparent opacity={0.85} />
    </instancedMesh>
  );
}

/** Frames the part when a new one is loaded. */
function CameraRig({ diagonal }: { diagonal: number }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const d = diagonal;
    camera.position.set(d * 1.3, d * 1.05, d * 1.75);
    camera.lookAt(0, d * 0.25, 0);
    invalidate();
  }, [camera, diagonal, invalidate]);
  return null;
}
