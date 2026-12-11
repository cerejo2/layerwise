/**
 * The landing page's 3D (WORKFLOW §5.1): the shelf bracket on the bed, driven by how far the story
 * has been scrolled. As drawn it prints in layer by layer, the faces that need support turn red,
 * the support the engine measured rises under the arm and the shelf's weight presses on it. Then
 * it turns through the poses the story stops at, each with its own overhangs, and settles on its
 * side, the layers striped along the load. Every shape and colour comes from the engine (core):
 * the part, its overhangs, its support pillars, where the load sits.
 *
 * Your turn (on a computer, in the first screen, play.ts): drag the part to turn it, or click a
 * face to lay it on the bed. The engine measures your pose as you go (its overhangs, its support,
 * its height, how the weight meets the layers). Ask me and I run my search here: every pose I try
 * shows as a dot on the side of the part it would put down, coloured by how it scored, and the
 * part turns until my pick's dot touches the bed.
 *
 * Still (reduced motion): the part lies in the pose I pick, striped, with the load on it.
 * Loaded on its own, after the page; one canvas, which never takes the wheel.
 */
import {
  analyse,
  createScratch,
  evaluate,
  fixture,
  orient,
  overhangMask,
  placeOnBed,
  rank,
  ratePoses,
  repairMesh,
  scoreMetrics,
  supportPillars,
  type Analysis,
  type Metrics,
  type Vec3,
} from '@layerwise/core';
import { DEFAULT_PRINTER, goalWeights, overhangDegFor } from '@layerwise/materials';
import { Grid } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { durationMs, useCssVars } from '../lib/cssVars';
import { PRINT_IN_OF_HERO } from '../lib/motion';
import { quaternionFor } from '../showroom/stages';
import { INITIAL_PLAY, standing, type Play, type PoseReadout, type SearchResult } from './play';
import type { StoryProgress } from './progress';
import { STORY_GOAL, STORY_PART, type Story } from './story';
import saved from './story.json';
import { cameraAt, easeInOut, HERO_OUT, poseAt, span, STRIPES, TURNS } from './timeline';

const story = saved as unknown as Story;

const TOKENS = [
  '--lw-part',
  '--lw-overhang',
  '--lw-support',
  '--lw-info',
  '--lw-accent',
  '--lw-heat-0',
  '--lw-heat-1',
  '--lw-heat-2',
  '--lw-heat-3',
  '--lw-heat-4',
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
/** The bed's down, in the bed's own frame (Z up, as the engine's). */
const BED_DOWN = new THREE.Vector3(0, 0, -1);
/** A support pillar's width, as a share of the grid cell it stands for. */
const PILLAR = 0.5;
/** Across the layers past this share of the load, the weight pries them apart (as story.ts). */
const ACROSS = 0.5;
/** Pixels the pointer moves before a press becomes a drag. */
const DRAG_PX = 4;
/** Radians the part turns per pixel dragged. */
const TURN_PER_PX = 0.011;
/** The search, replayed so you can watch it: dots appear over this long, then the part turns. */
const REVEAL_MS = 1200;
const TURN_MS = 1000;
const HOLD_MS = 1100;
const FADE_MS = 700;
/** Room for every pose a search tries, and every pillar a pose needs. */
const MAX_DOTS = 512;
const MAX_PILLARS = 4096;

export interface StorySceneProps {
  progress: StoryProgress;
  /** Reduced motion: the pick, still. */
  still: boolean;
  /** Your turn: on a computer with motion allowed, else null. */
  play: Play | null;
  onReady: () => void;
}

export default function StoryScene({ progress, still, play, onReady }: StorySceneProps) {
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
      <Bench progress={progress} still={still} play={still ? null : play} />
    </Canvas>
  );
}

/** Triangles lying in one plane: a flat face you can lay the part on. */
function faceGroups(a: Analysis): { of: Int32Array; normals: Vec3[] } {
  const of = new Int32Array(a.triangles);
  const keys = new Map<string, number>();
  const normals: Vec3[] = [];
  const N = a.normals;
  const P = a.positions;
  for (let t = 0; t < a.triangles; t++) {
    const n: Vec3 = [N[t * 3], N[t * 3 + 1], N[t * 3 + 2]];
    const d = n[0] * P[t * 9] + n[1] * P[t * 9 + 1] + n[2] * P[t * 9 + 2];
    const key = `${n.map((x) => x.toFixed(3)).join()},${d.toFixed(1)}`;
    let g = keys.get(key);
    if (g === undefined) {
      g = normals.length;
      keys.set(key, g);
      normals.push(n);
    }
    of[t] = g;
  }
  return { of, normals };
}

const readout = (m: Metrics): PoseReadout => ({
  support: m.supportVolume,
  height: m.buildHeight,
  along: m.loadAcrossLayers < ACROSS,
});

interface Turn {
  from: THREE.Quaternion;
  to: THREE.Quaternion;
  start: number;
  ms: number;
  /** How high the part rises on the way, mm. */
  rise: number;
  done?: () => void;
}

interface SearchShow {
  start: number;
  count: number;
  best: number;
  bestDown: Vec3;
  result: SearchResult;
  /** When the part landed on my pick (the hold, then the fade, start from here). */
  landed: number | null;
}

function Bench({
  progress,
  still,
  play,
}: {
  progress: StoryProgress;
  still: boolean;
  play: Play | null;
}) {
  const tokens = useCssVars(TOKENS);
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  useEffect(() => progress.listen(() => invalidate()), [progress, invalidate]);
  // The canvas's box: it takes the pointer only while you can play.
  const wrap = useRef<HTMLElement | null>(null);
  useEffect(() => {
    wrap.current = gl.domElement.parentElement;
  }, [gl]);

  // The engine's view of the part: once.
  const part = useMemo(() => {
    const analysis = analyse(repairMesh(fixture(STORY_PART).build()).mesh);
    const settings = {
      overhangAngleDeg: overhangDegFor(story.material),
      loads: [{ direction: story.load.direction }],
    };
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
    const centre = new THREE.Vector3(
      (analysis.bboxMin[0] + analysis.bboxMax[0]) / 2,
      (analysis.bboxMin[1] + analysis.bboxMax[1]) / 2,
      (analysis.bboxMin[2] + analysis.bboxMax[2]) / 2,
    );
    return {
      analysis,
      settings,
      masks,
      quats,
      supports,
      cell: pillars.cell,
      groups: faceGroups(analysis),
      centre,
      weights: goalWeights(STORY_GOAL, story.material),
    };
  }, []);
  const { analysis, settings, masks, quats, supports, cell, groups, centre, weights } = part;
  const positions = analysis.positions;
  const diagonal = analysis.diagonal;
  const scratch = useMemo(() => createScratch(), []);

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

  const colours = useMemo(() => {
    const heat = (
      ['--lw-heat-0', '--lw-heat-1', '--lw-heat-2', '--lw-heat-3', '--lw-heat-4'] as const
    ).map((k) => new THREE.Color(tokens[k]));
    return {
      base: new THREE.Color(tokens['--lw-part']),
      hot: new THREE.Color(tokens['--lw-overhang']),
      accent: new THREE.Color(tokens['--lw-accent']),
      heat,
    };
  }, [tokens]);

  // Your turn's state: plain mutable data the frame loop and the pointer share.
  const live = useRef({
    /** Your pose stands in for the story's in the first screen. */
    active: false,
    q: new THREE.Quaternion(),
    turn: null as Turn | null,
    turnLift: 0,
    drag: null as { x: number; y: number; moved: number } | null,
    lift: 0,
    hover: -1,
    overPart: false,
    dirty: false,
    mask: new Uint8Array(0),
    maskVersion: 0,
    search: null as SearchShow | null,
  });

  // Overhang colours (the story's poses, or yours over them in the first screen), and the face
  // under the pointer.
  const painted = useRef('');
  const paint = (a: number, b: number, k: number, mine: number, tint: boolean) => {
    const L = live.current;
    const hover = tint ? L.hover : -1;
    const key = `${a}:${b}:${k.toFixed(3)}:${mine.toFixed(3)}:${L.maskVersion}:${hover}:${tokens['--lw-part']}`;
    if (painted.current === key) return;
    painted.current = key;
    const attr = geometry.getAttribute('color') as THREE.BufferAttribute;
    const c = attr.array as Float32Array;
    const { base, hot, accent } = colours;
    const yours = L.mask.length === analysis.triangles ? L.mask : null;
    for (let t = 0; t < analysis.triangles; t++) {
      let w = masks[a][t] * (1 - k) + masks[b][t] * k;
      if (yours) w = w * (1 - mine) + yours[t] * mine;
      let r = base.r + (hot.r - base.r) * w;
      let g = base.g + (hot.g - base.g) * w;
      let bl = base.b + (hot.b - base.b) * w;
      if (hover >= 0 && groups.of[t] === hover) {
        r += (accent.r - r) * 0.6;
        g += (accent.g - g) * 0.6;
        bl += (accent.b - bl) * 0.6;
      }
      for (let v = 0; v < 3; v++) {
        c[t * 9 + v * 3] = r;
        c[t * 9 + v * 3 + 1] = g;
        c[t * 9 + v * 3 + 2] = bl;
      }
    }
    attr.needsUpdate = true;
  };

  // Turns the part to q and stands it on the bed, centred, `lift` mm above it. Returns where it
  // put the part's origin, so the pillars of your pose can stand in the same place.
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const placed = useMemo(() => new THREE.Vector3(), []);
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
    return placed.set(-(minX + maxX) / 2, -(minY + maxY) / 2, -minZ);
  };

  // The part's own down for a pose: the bed's down seen from the part.
  const inverse = useMemo(() => new THREE.Quaternion(), []);
  const downVec = useMemo(() => new THREE.Vector3(), []);
  const downOf = useCallback(
    (q: THREE.Quaternion): Vec3 => {
      downVec.copy(BED_DOWN).applyQuaternion(inverse.copy(q).invert());
      return [downVec.x, downVec.y, downVec.z];
    },
    [downVec, inverse],
  );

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
  const yourPillars = useRef<THREE.InstancedMesh>(null);
  const dots = useRef<THREE.InstancedMesh>(null);
  const arrow = useRef<THREE.Group>(null);
  const arrowMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const arrowShaft = useRef<THREE.MeshStandardMaterial>(null);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const qStory = useMemo(() => new THREE.Quaternion(), []);
  const cut = useMemo(() => new THREE.Plane(), []);
  const partMesh = useRef<THREE.Mesh>(null);
  const target = useMemo(() => new THREE.Vector3(0, TARGET_Y, 0), []);
  const length = diagonal * 0.42;
  const dotRadius = diagonal * 0.62;

  // Scratch objects for the frame loop and the pointer.
  const tmp = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      rot: new THREE.Matrix4(),
      p: new THREE.Vector3(),
      s: new THREE.Vector3(),
      r: new THREE.Quaternion(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      c: new THREE.Color(),
      q1: new THREE.Quaternion(),
      q2: new THREE.Quaternion(),
    }),
    [],
  );

  // The part sits right of the copy on a wide screen, under it on a tall one.
  useLayoutEffect(() => {
    const wide = size.width >= 1024 && size.width / size.height > 1.15;
    const x = wide ? 0.64 : 0.5;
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

  // Your pose, measured: its overhangs, its pillars where the part stands, its readout.
  const remeasure = (at: THREE.Vector3) => {
    const L = live.current;
    const down = downOf(L.q);
    const m = evaluate(analysis, down, settings, scratch);
    L.mask = overhangMask(analysis, down, settings, scratch).slice();
    L.maskVersion += 1;
    const mesh = yourPillars.current;
    if (mesh) {
      const pl = supportPillars(analysis, down, settings, scratch);
      const n = Math.min(pl.data.length / 4, MAX_PILLARS);
      tmp.rot.makeRotationFromQuaternion(L.q);
      for (let k = 0; k < n; k++) {
        const d = pl.data;
        tmp.p
          .set(d[k * 4], d[k * 4 + 1], d[k * 4 + 2])
          .applyMatrix4(tmp.rot)
          .add(at);
        const h = d[k * 4 + 3];
        tmp.p.setZ(tmp.p.z + h / 2);
        tmp.s.set(pl.cell * PILLAR, pl.cell * PILLAR, Math.max(h, 1e-3));
        mesh.setMatrixAt(k, tmp.m.compose(tmp.p, tmp.r.identity(), tmp.s));
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    play?.set({ yours: readout(m) });
  };

  useFrame(() => {
    const p = still ? 1 : progress.p;
    const now = performance.now();
    let moving = false;
    const L = live.current;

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

    // The part answers the pointer only in the first screen.
    const box = wrap.current;
    if (box) {
      const events = play && p < HERO_OUT.from ? 'auto' : 'none';
      if (box.style.pointerEvents !== events) box.style.pointerEvents = events;
      const cursor = !L.overPart || L.search ? '' : L.drag ? 'grabbing' : 'grab';
      if (box.style.cursor !== cursor) box.style.cursor = cursor;
    }

    // Your pose: a turn under way (laying it on a face, or to my pick).
    if (L.turn) {
      const t = Math.min(1, (now - L.turn.start) / L.turn.ms);
      const e = easeInOut(t);
      L.q.slerpQuaternions(L.turn.from, L.turn.to, e);
      L.turnLift = Math.sin(Math.PI * e) * L.turn.rise;
      L.dirty = true;
      if (t >= 1) {
        const done = L.turn.done;
        L.turn = null;
        L.turnLift = 0;
        done?.();
      } else moving = true;
    }
    const floating = L.drag && L.drag.moved > DRAG_PX ? diagonal * 0.08 : 0;
    L.lift += (floating - L.lift) * 0.22;
    if (Math.abs(L.lift - floating) > 0.05) moving = true;

    // The story's pose, and yours over it while the first screen shows.
    const { a, b, k } = still ? { a: 3, b: 3, k: 0 } : poseAt(p);
    qStory.slerpQuaternions(quats[a], quats[b], k);
    let lift = Math.sin(Math.PI * k) * diagonal * 0.16;
    const mine = L.active ? 1 - span(p, HERO_OUT) : 0;
    if (mine > 0) {
      q.slerpQuaternions(qStory, L.q, mine);
      lift = lift * (1 - mine) + (L.lift + L.turnLift) * mine;
    } else q.copy(qStory);
    const g = pose.current;
    if (g) {
      if (L.active && L.dirty) {
        // Where your pose stands on the bed, for its pillars, then the pose shown now.
        remeasure(place(g, L.q, 0).clone());
        L.dirty = false;
      }
      place(g, q, lift);
    }
    paint(a, b, k, mine, !!play && p < HERO_OUT.from && !L.drag && !L.search);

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

    // The story's support: grows in once the part has printed, shrinks to the bed as it leaves
    // the pose, and gives way to your pose's while you play.
    const s = pillars.current;
    if (s) {
      const t0 = TURNS[0];
      const leave = still ? 1 : span(p, { from: t0.from, to: t0.from + (t0.to - t0.from) * 0.55 });
      const h = (1 - (1 - grown) ** 3) * (1 - leave) ** 2 * (1 - mine);
      s.visible = h > 0.001;
      s.scale.set(1, 1, Math.max(h, 0.001));
    }
    const ys = yourPillars.current;
    if (ys) {
      const h = mine * (L.lift + L.turnLift > 0.5 ? 0 : 1);
      ys.visible = h > 0.001 && ys.count > 0;
      ys.scale.set(1, 1, Math.max(h, 0.001));
    }

    // The shelf's weight arrives along its own direction.
    const ar = arrow.current;
    if (ar) {
      const e = 1 - (1 - arrived) ** 3;
      ar.visible = e > 0.001;
      ar.position.y = -length * 0.5 * (1 - e);
      for (const am of [arrowMaterial.current, arrowShaft.current]) if (am) am.opacity = e;
    }

    // My search, replayed: the dots come in one by one, then the part turns to my pick.
    const show = L.search;
    const d = dots.current;
    if (show && d) {
      const t = now - show.start;
      const fade = show.landed === null ? 0 : Math.max(0, now - show.landed - HOLD_MS) / FADE_MS;
      for (let n = 0; n < show.count; n++) {
        const appear = (n / show.count) * REVEAL_MS;
        let sc = Math.min(1, Math.max(0, (t - appear) / 140));
        sc = 1 - (1 - sc) ** 3;
        const best = n === show.best;
        const gone = best ? Math.max(0, fade - 0.4) / 0.6 : fade;
        sc *= Math.max(0, 1 - gone) * (best ? 2.4 : 1);
        d.getMatrixAt(n, tmp.m);
        tmp.m.decompose(tmp.p, tmp.r, tmp.s);
        tmp.s.setScalar(Math.max(sc, 1e-4));
        d.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.r, tmp.s));
      }
      d.instanceMatrix.needsUpdate = true;
      d.visible = true;
      if (t > REVEAL_MS + 300 && show.landed === null && !L.turn) {
        // Turn the least way that puts my pick's side on the bed.
        tmp.a.set(...show.bestDown).applyQuaternion(L.q);
        tmp.q1.setFromUnitVectors(tmp.a.normalize(), BED_DOWN);
        tmp.q2.copy(tmp.q1).multiply(L.q);
        if (tmp.q2.angleTo(L.q) < 1e-3) show.landed = now;
        else
          L.turn = {
            from: L.q.clone(),
            to: tmp.q2.clone(),
            start: now,
            ms: TURN_MS,
            rise: diagonal * 0.14,
            done: () => {
              show.landed = performance.now();
              play?.set({ result: show.result });
            },
          };
      }
      if (show.landed !== null && fade >= 1) {
        d.visible = false;
        L.search = null;
        play?.set({ searching: false, result: show.result });
      } else moving = true;
    }

    if (moving) invalidate();
  });

  // The page's asks: my search, and back to how it was drawn.
  useEffect(() => {
    if (!play) return;
    return play.handle({
      search: () => {
        const L = live.current;
        if (L.search) return;
        if (!L.active) {
          L.active = true;
          L.q.copy(quats[0]);
        }
        L.drag = null;
        if (L.turn) {
          L.q.copy(L.turn.to);
          L.turn = null;
          L.turnLift = 0;
        }
        const t0 = performance.now();
        const found = orient(analysis, settings);
        const ranked = rank(found, STORY_GOAL, { weights, bed: DEFAULT_PRINTER.bed });
        const ms = performance.now() - t0;
        const best = ranked.options[0];
        const rates = ratePoses(ranked.scores);
        let yours: SearchResult['yours'] = null;
        if (play.get().touched) {
          const m = evaluate(analysis, downOf(L.q), settings, scratch);
          const scores = scoreMetrics(
            [...found.evaluations.map((e) => e.metrics), m],
            STORY_GOAL,
            weights,
          );
          yours = standing(scores);
        }
        const count = Math.min(found.evaluations.length, MAX_DOTS);
        const d = dots.current;
        if (d) {
          const ramp = colours.heat;
          for (let n = 0; n < count; n++) {
            const dn = found.evaluations[n].down;
            tmp.p.set(dn[0], dn[1], dn[2]).multiplyScalar(dotRadius).add(centre);
            d.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.r.identity(), tmp.s.setScalar(1e-4)));
            if (n === best.index) tmp.c.copy(colours.accent);
            else {
              const x = (rates[n] / 100) * (ramp.length - 1);
              const lo = Math.min(ramp.length - 2, Math.floor(x));
              tmp.c.copy(ramp[lo]).lerp(ramp[lo + 1], x - lo);
            }
            d.setColorAt(n, tmp.c);
          }
          d.count = count;
          d.instanceMatrix.needsUpdate = true;
          if (d.instanceColor) d.instanceColor.needsUpdate = true;
          d.computeBoundingSphere();
        }
        L.search = {
          start: performance.now(),
          count,
          best: best.index,
          bestDown: best.evaluation.down,
          landed: null,
          result: {
            tried: found.evaluations.length,
            ms,
            mine: readout(best.evaluation.metrics),
            yours,
          },
        };
        L.dirty = true;
        play.set({ searching: true, result: null, hover: null });
        invalidate();
      },
      reset: () => {
        const L = live.current;
        if (L.search || !L.active) return;
        L.turn = {
          from: L.q.clone(),
          to: quats[0].clone(),
          start: performance.now(),
          ms: TURN_MS,
          rise: diagonal * 0.14,
          done: () => {
            L.active = false;
            play.set(INITIAL_PLAY);
            invalidate();
          },
        };
        play.set({ result: null });
        invalidate();
      },
    });
  }, [
    play,
    analysis,
    settings,
    weights,
    quats,
    colours,
    centre,
    dotRadius,
    diagonal,
    scratch,
    tmp,
    invalidate,
    downOf,
  ]);

  // Dragging the part: the pointer is followed across the whole page until it lets go.
  useEffect(() => {
    if (!play) return;
    const move = (e: PointerEvent) => {
      const L = live.current;
      const drag = L.drag;
      if (!drag || L.search) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved <= DRAG_PX) return;
      if (play.get().result) play.set({ result: null });
      play.set({ touched: true, dragging: true, hover: null });
      L.hover = -1;
      // Across: around the bed's up. Up and down: around the camera's right, seen from the bed.
      tmp.q1.setFromAxisAngle(tmp.a.set(0, 0, 1), dx * TURN_PER_PX);
      tmp.b.setFromMatrixColumn(camera.matrixWorld, 0);
      tmp.b.set(tmp.b.x, -tmp.b.z, tmp.b.y).normalize();
      tmp.q2.setFromAxisAngle(tmp.b, dy * TURN_PER_PX);
      L.q.premultiply(tmp.q1).premultiply(tmp.q2).normalize();
      L.dirty = true;
      invalidate();
    };
    const up = () => {
      const L = live.current;
      const drag = L.drag;
      if (!drag) return;
      L.drag = null;
      play.set({ dragging: false });
      // A press that didn't move: lay the part on the face under the pointer.
      if (drag.moved <= DRAG_PX && L.hover >= 0 && !L.search) {
        const n = groups.normals[L.hover];
        tmp.a.set(n[0], n[1], n[2]).applyQuaternion(L.q).normalize();
        tmp.q1.setFromUnitVectors(tmp.a, BED_DOWN);
        const to = tmp.q1.clone().multiply(L.q);
        L.turn = {
          from: L.q.clone(),
          to,
          start: performance.now(),
          ms: 640,
          rise: diagonal * 0.12,
        };
        if (play.get().result) play.set({ result: null });
        play.set({ touched: true });
      }
      invalidate();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [play, camera, groups, diagonal, invalidate, tmp]);

  const onPartMove = (e: ThreeEvent<PointerEvent>) => {
    if (!play) return;
    e.stopPropagation();
    const L = live.current;
    L.overPart = true;
    if (L.drag || L.search || e.faceIndex == null) return;
    const group = groups.of[e.faceIndex];
    if (group !== L.hover) {
      L.hover = group;
      invalidate();
    }
    play.set({ hover: 'face' });
  };
  const onPartOut = () => {
    if (!play) return;
    const L = live.current;
    L.overPart = false;
    if (L.hover !== -1) {
      L.hover = -1;
      invalidate();
    }
    if (play.get().hover === 'face') play.set({ hover: null });
  };
  const onPartDown = (e: ThreeEvent<PointerEvent>) => {
    if (!play || live.current.search || e.button !== 0) return;
    e.stopPropagation();
    const L = live.current;
    if (!L.active) {
      L.active = true;
      L.q.copy(quats[0]);
      L.dirty = true;
    }
    L.drag = { x: e.clientX, y: e.clientY, moved: 0 };
    invalidate();
  };
  const hoverAs = (kind: 'support' | 'arrow') => (e: ThreeEvent<PointerEvent>) => {
    if (!play || live.current.drag) return;
    e.stopPropagation();
    play.set({ hover: kind });
  };
  const hoverOff = (kind: 'support' | 'arrow') => () => {
    if (play?.get().hover === kind) play.set({ hover: null });
  };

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
          <mesh
            ref={partMesh}
            geometry={geometry}
            material={plastic}
            onPointerMove={onPartMove}
            onPointerOut={onPartOut}
            onPointerDown={onPartDown}
          />
          <group position={story.load.point} quaternion={arrowQ}>
            <group ref={arrow} onPointerMove={hoverAs('arrow')} onPointerOut={hoverOff('arrow')}>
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
          {/* My search: one dot per pose tried, on the side of the part it would put down. */}
          <instancedMesh
            ref={dots}
            args={[undefined, undefined, MAX_DOTS]}
            count={0}
            visible={false}
            raycast={() => null}
          >
            <sphereGeometry args={[diagonal * 0.016, 10, 8]} />
            <meshStandardMaterial roughness={0.4} />
          </instancedMesh>
        </group>
        <group
          ref={pillars}
          visible={false}
          onPointerMove={hoverAs('support')}
          onPointerOut={hoverOff('support')}
        >
          <Supports data={supports} cell={cell} color={tokens['--lw-support']} />
        </group>
        {/* Your pose's support, measured as you turn the part. */}
        <instancedMesh
          ref={yourPillars}
          args={[undefined, undefined, MAX_PILLARS]}
          count={0}
          visible={false}
          onPointerMove={hoverAs('support')}
          onPointerOut={hoverOff('support')}
        >
          <boxGeometry />
          <meshStandardMaterial
            color={tokens['--lw-support']}
            roughness={0.85}
            transparent
            opacity={0.85}
          />
        </instancedMesh>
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
      raycast={() => null}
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
