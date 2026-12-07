/**
 * The part in its own frame, for answering "what is it for?": click a face to put a force on
 * it or to mark it as visible, drag an arrow's tail to turn it. Picking goes through a BVH so it
 * stays instant on big meshes (WORKFLOW §4). The engine is Z-up, three.js is Y-up: the part's
 * group is turned −90° about X, so part (x, y, z) is world (x, z, −y).
 */
import { loadTargets, snapDirection, SNAP_DEG, type Vec3 } from '@layerwise/core';
import { OrbitControls } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { useCssVars } from '../lib/cssVars';
import type { PartSummary, RegionsView } from '../engine/client';
import { renderViews, setViewCapture } from './capture';
import {
  addLoadAt,
  selectLoad,
  setHovered,
  setLoadDirection,
  toggleCosmetic,
  useTool,
  type AnswerLoad,
  type PickMode,
} from './store';

const TOKENS = ['--lw-part', '--lw-accent', '--lw-info'] as const;
type Tokens = Record<(typeof TOKENS)[number], string>;

/** How much of a highlight colour mixes into the plastic. */
const MIX = { hover: 0.35, cosmetic: 0.6, cosmeticHover: 0.8 } as const;

export function AskScene({ part, regions }: { part: PartSummary; regions: RegionsView | null }) {
  const tokens = useCssVars(TOKENS);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const pickMode = useTool((s) => s.pickMode);
  const hovered = useTool((s) => s.hovered);
  const cosmetic = useTool((s) => s.cosmetic);
  const loads = useTool((s) => s.loads);
  const selectedLoad = useTool((s) => s.selectedLoad);

  const { positions, diagonal } = part;
  const center = useMemo(() => boxCenter(positions), [positions]);
  const d = Math.max(diagonal, 10);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(positions.length), 3));
    g.computeVertexNormals();
    // Indirect: the BVH keeps the triangle order, so a hit's face is the engine's triangle.
    g.boundsTree = new MeshBVH(g, { indirect: true });
    return g;
  }, [positions]);
  useEffect(
    () => () => {
      geometry.boundsTree = undefined;
      geometry.dispose();
    },
    [geometry],
  );

  // Triangles of each region, so a highlight repaints one face, not the whole part.
  const byRegion = useMemo(() => (regions ? groupByRegion(regions) : null), [regions]);

  // Colours: repaint everything when the part, its faces or the theme change; otherwise only
  // the faces whose look changed.
  const painted = useRef<{ deps: unknown[]; tone: Map<number, Tone> }>({
    deps: [],
    tone: new Map(),
  });
  useEffect(() => {
    const colors = geometry.getAttribute('color') as THREE.BufferAttribute;
    const arr = colors.array as Float32Array;
    const palette = makePalette(tokens);
    const p = painted.current;
    const deps = [geometry, byRegion, tokens];
    if (deps.some((v, i) => v !== p.deps[i])) {
      fill(arr, 0, arr.length / 9, palette.base);
      p.tone = new Map();
      p.deps = deps;
    }
    if (byRegion) {
      const want = new Map<number, Tone>();
      for (const r of cosmetic) want.set(r, 'cosmetic');
      if (hovered !== null && pickMode) {
        const isCosmetic = want.has(hovered);
        want.set(
          hovered,
          pickMode === 'looks' ? (isCosmetic ? 'cosmeticHover' : 'looksHover') : 'loadHover',
        );
      }
      const touched = new Set([...p.tone.keys(), ...want.keys()]);
      for (const r of touched) {
        const tone = want.get(r) ?? 'base';
        if ((p.tone.get(r) ?? 'base') === tone) continue;
        const c = palette[tone];
        for (let k = byRegion.start[r]; k < byRegion.start[r + 1]; k++) {
          fill(arr, byRegion.tris[k], 1, c);
        }
        if (tone === 'base') p.tone.delete(r);
        else p.tone.set(r, tone);
      }
    }
    colors.needsUpdate = true;
    invalidate();
  }, [geometry, byRegion, tokens, cosmetic, hovered, pickMode, invalidate]);

  // The AI's camera: the same renderer, drawing off-screen.
  useEffect(() => {
    setViewCapture(() => renderViews(gl, positions));
    return () => setViewCapture(null);
  }, [gl, positions]);

  // Picking cursor.
  useEffect(() => {
    setCursor(gl.domElement, pickMode && hovered !== null ? 'crosshair' : '');
  }, [gl, pickMode, hovered]);

  const partGroup = useRef<THREE.Group>(null);
  const toPart = (world: THREE.Vector3): Vec3 => {
    const v = partGroup.current ? partGroup.current.worldToLocal(world.clone()) : world;
    return [v.x, v.y, v.z];
  };

  const regionAt = (e: ThreeEvent<PointerEvent | MouseEvent>): number | null => {
    if (!regions || !e.face) return null;
    const triangle = Math.floor(e.face.a / 3);
    return regions.regionOf[triangle] ?? null;
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!pickMode) return;
    e.stopPropagation();
    setHovered(regionAt(e));
  };

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    // A drag that rotated the view is not a pick.
    if (!pickMode || e.delta > 4) return;
    e.stopPropagation();
    const region = regionAt(e);
    if (region === null) return;
    if (pickMode === 'load') addLoadAt(region, toPart(e.point));
    else toggleCosmetic(region);
  };

  return (
    <>
      <CameraRig diagonal={d} />
      <hemisphereLight intensity={1.1} />
      <directionalLight position={[d, d * 2, d * 1.5]} intensity={2.2} />
      <directionalLight position={[-d * 1.5, d, -d]} intensity={0.6} />
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group ref={partGroup} position={[-center[0], -center[1], -center[2]]}>
          <mesh
            geometry={geometry}
            raycast={acceleratedRaycast}
            onPointerMove={onMove}
            onPointerOut={() => setHovered(null)}
            onClick={onClick}
          >
            <meshStandardMaterial vertexColors roughness={0.6} metalness={0.05} />
          </mesh>
          {regions &&
            loads.map((load, i) => (
              <LoadArrow
                key={i}
                index={i}
                load={load}
                normal={regions.regions[load.region]?.normal ?? [0, 0, 1]}
                length={d * 0.28}
                selected={selectedLoad === i}
                color={selectedLoad === i ? tokens['--lw-accent'] : tokens['--lw-info']}
                pickMode={pickMode}
                partGroup={partGroup}
              />
            ))}
        </group>
      </group>
      <OrbitControls makeDefault target={[0, 0, 0]} />
    </>
  );
}

/**
 * A force: the tip touches the face, the shaft shows where it comes from. Drag it (or its tail)
 * to turn it; it snaps straight into the face or onto an axis when close (SNAP_DEG).
 */
function LoadArrow({
  index,
  load,
  normal,
  length,
  selected,
  color,
  pickMode,
  partGroup,
}: {
  index: number;
  load: AnswerLoad;
  normal: Vec3;
  length: number;
  selected: boolean;
  color: string;
  pickMode: PickMode;
  partGroup: RefObject<THREE.Group | null>;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  // drei's OrbitControls, registered with makeDefault; only `enabled` is needed here.
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const invalidate = useThree((s) => s.invalidate);

  const quaternion = useMemo(
    () =>
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(...load.direction).normalize(),
      ),
    [load.direction],
  );
  useEffect(() => invalidate(), [quaternion, color, invalidate]);

  const head = length * 0.28;
  const radius = length * 0.035;

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    selectLoad(index);
    setEnabled(controls, false);
    const g = partGroup.current;
    if (!g) return;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const centerWorld = g.localToWorld(new THREE.Vector3(...load.point));
    const sphere = new THREE.Sphere(centerWorld, length);
    const hit = new THREE.Vector3();

    const move = (ev: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      // The tail rides a sphere around the tip; off the sphere, the nearest point on it.
      if (!raycaster.ray.intersectSphere(sphere, hit)) {
        raycaster.ray.closestPointToPoint(centerWorld, hit);
        hit.sub(centerWorld).setLength(length).add(centerWorld);
      }
      const tail = g.worldToLocal(hit.clone());
      const d: Vec3 = [load.point[0] - tail.x, load.point[1] - tail.y, load.point[2] - tail.z];
      if (Math.hypot(...d) < 1e-6) return;
      setLoadDirection(index, snapDirection(d, loadTargets(normal), SNAP_DEG));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setEnabled(controls, true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <group position={load.point} quaternion={quaternion}>
      <group
        onPointerDown={onDown}
        onPointerOver={() => setCursor(gl.domElement, 'grab')}
        onPointerOut={() => setCursor(gl.domElement, pickMode ? 'crosshair' : '')}
      >
        <mesh position={[0, -head / 2, 0]}>
          <coneGeometry args={[radius * 2.6, head, 20]} />
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
        <mesh position={[0, -head - (length - head) / 2, 0]}>
          <cylinderGeometry args={[radius, radius, length - head, 12]} />
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
        {/* The handle: a bigger target than the shaft, shown on the selected arrow. */}
        <mesh position={[0, -length, 0]} visible={selected}>
          <sphereGeometry args={[radius * 2.4, 16, 12]} />
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

/** Frames the part from the front-right, a little above, when a new one is loaded. */
function CameraRig({ diagonal }: { diagonal: number }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const d = diagonal;
    // Part front (−Y) faces world +Z.
    camera.position.set(d * 1.05, d * 0.9, d * 1.7);
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, diagonal, invalidate]);
  return null;
}

// The canvas and the orbit controls belong to three.js, not to React state: changing them
// directly is how three.js is driven.
function setCursor(el: HTMLElement, cursor: string): void {
  el.style.cursor = cursor;
}

function setEnabled(controls: { enabled: boolean } | null, enabled: boolean): void {
  if (controls) controls.enabled = enabled;
}

function boxCenter(p: Float32Array): Vec3 {
  if (p.length === 0) return [0, 0, 0];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = p[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
}

/** Counting sort of triangles by region: region r owns tris[start[r] .. start[r+1]). */
function groupByRegion(regions: RegionsView): { start: Int32Array; tris: Int32Array } {
  const n = regions.regions.length;
  const start = new Int32Array(n + 1);
  for (const r of regions.regionOf) start[r + 1]++;
  for (let r = 0; r < n; r++) start[r + 1] += start[r];
  const next = start.slice(0, n);
  const tris = new Int32Array(regions.regionOf.length);
  regions.regionOf.forEach((r, t) => {
    tris[next[r]++] = t;
  });
  return { start, tris };
}

type Tone = 'base' | 'cosmetic' | 'cosmeticHover' | 'looksHover' | 'loadHover';

function makePalette(tokens: Tokens): Record<Tone, THREE.Color> {
  const base = new THREE.Color(tokens['--lw-part']);
  const accent = new THREE.Color(tokens['--lw-accent']);
  const info = new THREE.Color(tokens['--lw-info']);
  return {
    base,
    cosmetic: base.clone().lerp(accent, MIX.cosmetic),
    cosmeticHover: base.clone().lerp(accent, MIX.cosmeticHover),
    looksHover: base.clone().lerp(accent, MIX.hover),
    loadHover: base.clone().lerp(info, MIX.hover),
  };
}

/** Paints `count` triangles from `first` in one colour (three vertices each). */
function fill(arr: Float32Array, first: number, count: number, c: THREE.Color): void {
  for (let i = first * 9, end = (first + count) * 9; i < end; i += 3) {
    arr[i] = c.r;
    arr[i + 1] = c.g;
    arr[i + 2] = c.b;
  }
}
