/**
 * The landing page's 3D (WORKFLOW §5.1): the shelf bracket on the bed, driven by how far the story
 * has been scrolled. As drawn it prints in layer by layer, the faces that need support turn red,
 * the support the engine measured rises under the arm and the shelf's weight presses on it. Then
 * it turns through the poses the story stops at, each with its own overhangs, and settles on its
 * side, the layers striped along the load. Every shape and colour comes from the engine (core):
 * the part, its overhangs, its support pillars, where the load sits.
 *
 * Still (reduced motion): the part lies in the pose I pick, striped, with the load on it.
 * Loaded on its own, after the page; one canvas, which never takes the wheel.
 */
import {
  analyse,
  fixture,
  overhangMask,
  placeOnBed,
  repairMesh,
  supportPillars,
} from '@layerwise/core';
import { overhangDegFor } from '@layerwise/materials';
import { Grid } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { durationMs, useCssVars } from '../lib/cssVars';
import { PRINT_IN_OF_HERO } from '../lib/motion';
import { quaternionFor } from '../showroom/stages';
import type { StoryProgress } from './progress';
import { STORY_PART, type Story } from './story';
import saved from './story.json';
import { cameraAt, poseAt, span, STRIPES, TURNS } from './timeline';

const story = saved as unknown as Story;

const TOKENS = [
  '--lw-part',
  '--lw-overhang',
  '--lw-support',
  '--lw-info',
  '--lw-bed-cell',
  '--lw-bed-section',
  '--lw-dur-hero',
] as const;

/** Bands in the print-in, as in the tool. */
const PRINT_LAYERS = 36;
/** Where the camera looks, mm above the bed. */
const TARGET_Y = 24;
const FOV = 30;
/** The print-in keeps what lies below its plane. */
const DOWN = new THREE.Vector3(0, -1, 0);
/** A support pillar's width, as a share of the grid cell it stands for. */
const PILLAR = 0.5;

export interface StorySceneProps {
  progress: StoryProgress;
  /** Reduced motion: the pick, still. */
  still: boolean;
  onReady: () => void;
}

export default function StoryScene({ progress, still, onReady }: StorySceneProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.75]}
      gl={{ alpha: true, antialias: true }}
      camera={{ fov: FOV, near: 5, far: 4000, position: [300, 200, 300] }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        onReady();
      }}
      aria-hidden="true"
    >
      <Bench progress={progress} still={still} />
    </Canvas>
  );
}

function Bench({ progress, still }: { progress: StoryProgress; still: boolean }) {
  const tokens = useCssVars(TOKENS);
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  useEffect(() => progress.listen(() => invalidate()), [progress, invalidate]);

  // The engine's view of the part: once.
  const part = useMemo(() => {
    const analysis = analyse(repairMesh(fixture(STORY_PART).build()).mesh);
    const settings = { overhangAngleDeg: overhangDegFor(story.material) };
    const masks = story.poses.map((p) => overhangMask(analysis, p.down, settings));
    const quats = story.poses.map((p) => quaternionFor(p.down));
    // The support as drawn, standing on the bed where the part stands (as the tool's worker puts it).
    const asDrawn = story.poses[0].down;
    const placement = placeOnBed(analysis, asDrawn);
    const pillars = supportPillars(analysis, asDrawn, settings);
    const r = placement.rotation;
    const [tx, ty, tz] = placement.translation;
    const n = pillars.data.length / 4;
    const supports = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const d = pillars.data;
      const x = d[k * 4];
      const y = d[k * 4 + 1];
      const z = d[k * 4 + 2];
      const bz = r[6] * x + r[7] * y + r[8] * z + tz;
      supports[k * 4] = r[0] * x + r[1] * y + r[2] * z + tx;
      supports[k * 4 + 1] = r[3] * x + r[4] * y + r[5] * z + ty;
      supports[k * 4 + 2] = bz;
      supports[k * 4 + 3] = bz + d[k * 4 + 3];
    }
    return { analysis, masks, quats, supports, cell: pillars.cell };
  }, []);
  const { analysis, masks, quats, supports, cell } = part;
  const positions = analysis.positions;
  const diagonal = analysis.diagonal;

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(positions.length), 3));
    return g;
  }, [positions]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // The plastic, with the layers striped across it (bands level with the bed, thicker than real
  // layers so they read at a glance, as in the tool) faded in by lwStripes.
  const stripes = useRef({ value: still ? 1 : 0 });
  const plastic = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const band = Math.max(diagonal, 10) / 40;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.lwBand = { value: band };
      shader.uniforms.lwStripes = stripes.current;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLwUp;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvLwUp = (modelMatrix * vec4(transformed, 1.0)).y;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vLwUp;\nuniform float lwBand;\nuniform float lwStripes;',
        )
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.8, lwStripes * step(0.5, fract(vLwUp / lwBand)));',
        );
    };
    return m;
  }, [diagonal]);
  useEffect(() => () => plastic.dispose(), [plastic]);

  // Overhang colours for a pose, or between two while turning.
  const colours = useMemo(() => {
    const base = new THREE.Color(tokens['--lw-part']);
    const hot = new THREE.Color(tokens['--lw-overhang']);
    return { base, hot };
  }, [tokens]);
  const painted = useRef('');
  const paint = (a: number, b: number, k: number) => {
    const key = `${a}:${b}:${k.toFixed(3)}:${tokens['--lw-part']}`;
    if (painted.current === key) return;
    painted.current = key;
    const attr = geometry.getAttribute('color') as THREE.BufferAttribute;
    const c = attr.array as Float32Array;
    const { base, hot } = colours;
    for (let t = 0; t < analysis.triangles; t++) {
      const w = masks[a][t] * (1 - k) + masks[b][t] * k;
      const r = base.r + (hot.r - base.r) * w;
      const g = base.g + (hot.g - base.g) * w;
      const bl = base.b + (hot.b - base.b) * w;
      for (let v = 0; v < 3; v++) {
        c[t * 9 + v * 3] = r;
        c[t * 9 + v * 3 + 1] = g;
        c[t * 9 + v * 3 + 2] = bl;
      }
    }
    attr.needsUpdate = true;
  };

  // Turns the part to q and stands it on the bed, centred, `lift` mm above it.
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const place = (g: THREE.Group, q: THREE.Quaternion, lift: number) => {
    m4.makeRotationFromQuaternion(q);
    const e = m4.elements;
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
    g.position.set(-(minX + maxX) / 2, -(minY + maxY) / 2, -minZ + lift);
  };

  // The way in: printed layer by layer, then the support rises, then the load arrives.
  const hero = durationMs(tokens['--lw-dur-hero']);
  const intro = useRef<{ start: number; print: number } | null>(null);
  useEffect(() => {
    if (still || hero <= 0) return;
    intro.current = { start: performance.now(), print: hero * PRINT_IN_OF_HERO };
    invalidate();
  }, [still, hero, invalidate]);

  const pose = useRef<THREE.Group>(null);
  const pillars = useRef<THREE.Group>(null);
  const arrow = useRef<THREE.Group>(null);
  const arrowMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const arrowShaft = useRef<THREE.MeshStandardMaterial>(null);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const cut = useMemo(() => new THREE.Plane(), []);
  const partMesh = useRef<THREE.Mesh>(null);
  const target = useMemo(() => new THREE.Vector3(0, TARGET_Y, 0), []);
  const length = diagonal * 0.42;

  // The part sits right of the copy on a wide screen, under it on a tall one.
  useLayoutEffect(() => {
    const wide = size.width >= 1024 && size.width / size.height > 1.15;
    const x = wide ? 0.66 : 0.5;
    const y = wide ? 0.55 : 0.5;
    camera.setViewOffset(
      size.width,
      size.height,
      (0.5 - x) * size.width,
      (0.5 - y) * size.height,
      size.width,
      size.height,
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  useFrame(() => {
    const p = still ? 1 : progress.p;
    const now = performance.now();
    let moving = false;

    // Camera: far enough that the part and its arrow fit, whatever the screen's shape.
    const aspect = size.width / Math.max(size.height, 1);
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const view = cameraAt(p);
    const { azimuth, elevation } = view;
    const distance = view.distance * Math.max(200 / (2 * tan), 175 / aspect / (2 * tan));
    camera.position.set(
      distance * Math.cos(elevation) * Math.sin(azimuth),
      TARGET_Y + distance * Math.sin(elevation),
      distance * Math.cos(elevation) * Math.cos(azimuth),
    );
    camera.lookAt(target);

    // Pose: as drawn, a turn (lifted off the bed and set down), or at rest.
    const { a, b, k } = still ? { a: 3, b: 3, k: 0 } : poseAt(p);
    const g = pose.current;
    if (g)
      place(g, q.slerpQuaternions(quats[a], quats[b], k), Math.sin(Math.PI * k) * diagonal * 0.16);
    paint(a, b, k);

    // The layers, on the pick.
    stripes.current.value = still ? 1 : span(p, STRIPES);

    // The way in.
    let printed = 1;
    let grown = 1;
    let arrived = 1;
    const i = intro.current;
    if (i) {
      const t = now - i.start;
      printed = Math.min(1, t / i.print);
      grown = Math.min(1, Math.max(0, (t - i.print - 120) / 520));
      arrived = Math.min(1, Math.max(0, (t - i.print - 420) / 520));
      if (arrived >= 1) intro.current = null;
      else moving = true;
    }
    const mat = partMesh.current?.material as THREE.MeshStandardMaterial | undefined;
    if (printed < 1 && g && mat) {
      // Keeps what lies below the layers printed so far.
      g.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromBufferAttribute(
        geometry.getAttribute('position') as THREE.BufferAttribute,
      );
      box.applyMatrix4(g.matrixWorld);
      const h = (Math.ceil(printed * PRINT_LAYERS) / PRINT_LAYERS) * box.max.y;
      mat.clippingPlanes = [cut.set(DOWN, h)];
    } else if (mat?.clippingPlanes?.length) {
      mat.clippingPlanes = [];
    }

    // Support: grows in once the part has printed, shrinks to the bed as it leaves the pose.
    const s = pillars.current;
    if (s) {
      const t0 = TURNS[0];
      const leave = still ? 1 : span(p, { from: t0.from, to: t0.from + (t0.to - t0.from) * 0.55 });
      const h = (1 - (1 - grown) ** 3) * (1 - leave) ** 2;
      s.visible = h > 0.001;
      s.scale.set(1, 1, Math.max(h, 0.001));
    }

    // The shelf's weight arrives along its own direction.
    const ar = arrow.current;
    if (ar) {
      const e = 1 - (1 - arrived) ** 3;
      ar.visible = e > 0.001;
      ar.position.y = -length * 0.5 * (1 - e);
      for (const mat of [arrowMaterial.current, arrowShaft.current]) if (mat) mat.opacity = e;
    }

    if (moving) invalidate();
  });

  const arrowQ = useMemo(
    () =>
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(...story.load.direction).normalize(),
      ),
    [],
  );
  const head = length * 0.28;
  const radius = length * 0.035;

  return (
    <>
      <hemisphereLight intensity={0.75} />
      {/* A low light from the front-left rakes across the layers; a fill from the right. */}
      <directionalLight position={[-260, 160, 320]} intensity={2.4} />
      <directionalLight position={[300, 420, 80]} intensity={0.9} />
      <directionalLight position={[0, 120, -400]} intensity={0.5} />
      <Bed cell={tokens['--lw-bed-cell']} section={tokens['--lw-bed-section']} />
      {/* The bed's frame: Z up, as the engine's. */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group ref={pose}>
          <mesh ref={partMesh} geometry={geometry} material={plastic} />
          <group position={story.load.point} quaternion={arrowQ}>
            <group ref={arrow}>
              <mesh position={[0, -head / 2, 0]}>
                <coneGeometry args={[radius * 2.6, head, 24]} />
                <meshStandardMaterial
                  ref={arrowMaterial}
                  color={tokens['--lw-info']}
                  roughness={0.5}
                  transparent
                />
              </mesh>
              <mesh position={[0, -head - (length - head) / 2, 0]}>
                <cylinderGeometry args={[radius, radius, length - head, 16]} />
                <meshStandardMaterial
                  ref={arrowShaft}
                  color={tokens['--lw-info']}
                  roughness={0.5}
                  transparent
                />
              </mesh>
            </group>
          </group>
        </group>
        <group ref={pillars} visible={false}>
          <Supports data={supports} cell={cell} color={tokens['--lw-support']} />
        </group>
      </group>
    </>
  );
}

/**
 * The bed's grid, drawn first and never hiding what's under it: the support's feet stand on
 * it, and when the load comes from below, its arrow reads through it.
 */
function Bed({ cell, section }: { cell: string; section: string }) {
  const grid = useRef<THREE.Mesh>(null);
  useLayoutEffect(() => {
    const material = grid.current?.material as THREE.Material | undefined;
    if (material) material.depthWrite = false;
  }, []);
  return (
    <Grid
      ref={grid}
      renderOrder={-1}
      position={[0, -0.02, 0]}
      args={[600, 600]}
      cellSize={10}
      sectionSize={50}
      cellThickness={0.6}
      sectionThickness={1.1}
      cellColor={cell}
      sectionColor={section}
      fadeDistance={900}
      fadeStrength={2.2}
      followCamera={false}
      infiniteGrid
    />
  );
}

/**
 * The support the engine measured: one box per grid column, instanced as in the tool, but
 * thinner than the column so it reads as pillars from across the room, not as a block.
 */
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
      size.set(cell * PILLAR, cell * PILLAR, Math.max(top - bottom, 1e-3));
      m.setMatrixAt(k, matrix.compose(position, rotation, size));
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [data, cell, count]);
  if (count === 0) return null;
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]}>
      <boxGeometry />
      <meshStandardMaterial color={color} roughness={0.85} transparent opacity={0.85} />
    </instancedMesh>
  );
}
