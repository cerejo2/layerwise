/**
 * A part as a technical drawing, inside a drei <View>: visible edges in ink, hidden edges dashed
 * and faint, the faces filled with paper so they hide what's behind them, overhangs hatched in the
 * markup colour, and the overall dimensions with arrows and their size in mm. The edges draw
 * themselves in the first time the view is seen. An orthographic camera: iso, front, top or side.
 */
import type { Vec3 } from '@layerwise/core';
import { Html, OrbitControls, OrthographicCamera } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { quaternionFor } from '../showroom/stages';
import { readToken } from './variant';

export type Projection = 'iso' | 'front' | 'top' | 'side';

const Z_UP_TO_Y_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

const fillVertex = /* glsl */ `
  varying vec3 vN;
  varying float vY;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = w.y;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const fillFragment = /* glsl */ `
  uniform vec3 uPaper;
  uniform vec3 uHatch;
  uniform float uMinY;
  uniform float uHatchOn;
  varying vec3 vN;
  varying float vY;
  void main() {
    vec3 col = uPaper;
    float over = step(vN.y, -0.707) * step(uMinY + 0.6, vY) * uHatchOn;
    float line = step(0.62, fract((gl_FragCoord.x + gl_FragCoord.y) / 7.0));
    col = mix(col, uHatch, over * line);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

interface Props {
  positions: Float32Array;
  down?: Vec3;
  projection?: Projection;
  /** Fraction of the view the part fills. */
  fill?: number;
  hatch?: boolean;
  dims?: boolean;
  orbit?: boolean;
  variant: string;
  /** The element the view tracks: the drawing starts when it comes into sight. */
  track: RefObject<HTMLElement | null>;
  live: boolean;
}

const CAMERA: Record<Projection, THREE.Vector3> = {
  iso: new THREE.Vector3(1, 0.82, 1).normalize(),
  front: new THREE.Vector3(0, 0, 1),
  top: new THREE.Vector3(0, 1, 0.0001).normalize(),
  side: new THREE.Vector3(1, 0, 0),
};

export function Drawing({
  positions,
  down = [0, 0, -1],
  projection = 'iso',
  fill = 0.62,
  hatch = false,
  dims = false,
  orbit = false,
  variant,
  track,
  live,
}: Props) {
  const [seen, setSeen] = useState(!live);
  const progress = useRef(live ? 0 : 1);
  const edges = useRef<THREE.LineSegments>(null);
  const hidden = useRef<THREE.LineSegments>(null);
  const [size, setSize] = useState({ w: 400, h: 300 });
  const [dom, setDom] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setSeen(true);
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    const ro = new ResizeObserver(() => {
      setDom(el);
      setSize({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    });
    ro.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, [track]);

  // The part in its pose: Y up, sitting on y = 0, centred on x and z.
  const built = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
    const m = new THREE.Matrix4().multiplyMatrices(
      Z_UP_TO_Y_UP,
      new THREE.Matrix4().makeRotationFromQuaternion(quaternionFor(down)),
    );
    g.applyMatrix4(m);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.computeVertexNormals();
    g.computeBoundingBox();
    const box = g.boundingBox!.clone();
    const e = new THREE.EdgesGeometry(g, 28);
    const h = e.clone();
    const lines = new THREE.LineSegments(h);
    lines.computeLineDistances();
    return { g, e, h: lines.geometry as THREE.BufferGeometry, box };
  }, [positions, down]);

  const colours = useMemo(
    () => ({
      paper: new THREE.Color(readToken('--bp-paper')),
      edge: new THREE.Color(readToken('--bp-edge')),
      hidden: new THREE.Color(readToken('--bp-hidden')),
      hatch: new THREE.Color(readToken('--bp-mark')),
      dim: readToken('--bp-dim'),
    }),
    // the variant changes the tokens
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [variant],
  );

  const fillMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: fillVertex,
        fragmentShader: fillFragment,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
        uniforms: {
          uPaper: { value: colours.paper },
          uHatch: { value: colours.hatch },
          uMinY: { value: 0 },
          uHatchOn: { value: hatch ? 1 : 0 },
        },
      }),
    [colours, hatch],
  );
  const edgeMat = useMemo(() => new THREE.LineBasicMaterial({ color: colours.edge }), [colours]);
  const hiddenMat = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color: colours.hidden,
        dashSize: 2.2,
        gapSize: 1.8,
        depthFunc: THREE.GreaterDepth,
        depthWrite: false,
        transparent: true,
        opacity: 0.8,
      }),
    [colours],
  );

  const total = built.e.getAttribute('position').count;
  useFrame((_, dt) => {
    if (seen && progress.current < 1) progress.current = Math.min(1, progress.current + dt * 0.45);
    const n = Math.floor((total * Math.pow(progress.current, 0.8)) / 2) * 2;
    edges.current?.geometry.setDrawRange(0, n);
    hidden.current?.geometry.setDrawRange(0, n);
  });

  const s = built.box.getSize(new THREE.Vector3());
  const c = built.box.getCenter(new THREE.Vector3());
  const radius = s.length() / 2;
  const zoom = (Math.min(size.w, size.h) * fill) / (radius * 2);
  const camPos = CAMERA[projection]
    .clone()
    .multiplyScalar(radius * 6)
    .add(c);

  // dimension lines, offset from the box along its bottom-front and right edges
  const off = radius * 0.22;
  const dimLines = useMemo(() => {
    const { min, max } = built.box;
    const pts: number[] = [];
    const seg = (a: THREE.Vector3, b: THREE.Vector3) => pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const arrow = (tip: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3) => {
      const k = radius * 0.05;
      seg(
        tip,
        tip
          .clone()
          .addScaledVector(dir, k)
          .addScaledVector(side, k * 0.4),
      );
      seg(
        tip,
        tip
          .clone()
          .addScaledVector(dir, k)
          .addScaledVector(side, -k * 0.4),
      );
    };
    // width (x), along the front bottom edge
    const zf = max.z + off;
    const a = new THREE.Vector3(min.x, 0, zf);
    const b = new THREE.Vector3(max.x, 0, zf);
    seg(new THREE.Vector3(min.x, 0, max.z), a.clone().add(new THREE.Vector3(0, 0, off * 0.3)));
    seg(new THREE.Vector3(max.x, 0, max.z), b.clone().add(new THREE.Vector3(0, 0, off * 0.3)));
    seg(a, b);
    arrow(a, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1));
    arrow(b, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1));
    // depth (z), along the right bottom edge
    const xr = max.x + off;
    const d0 = new THREE.Vector3(xr, 0, min.z);
    const d1 = new THREE.Vector3(xr, 0, max.z);
    seg(new THREE.Vector3(max.x, 0, min.z), d0.clone().add(new THREE.Vector3(off * 0.3, 0, 0)));
    seg(d0, d1);
    arrow(d0, new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
    arrow(d1, new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0));
    // height (y), up the front right corner
    const h0 = new THREE.Vector3(max.x + off, 0, max.z + off);
    const h1 = new THREE.Vector3(max.x + off, max.y, max.z + off);
    seg(h0, h1);
    seg(new THREE.Vector3(max.x, max.y, max.z), h1);
    arrow(h0, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, -1).normalize());
    arrow(h1, new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, -1).normalize());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return {
      g,
      labels: [
        { at: new THREE.Vector3(c.x, 0, zf + off * 0.25), text: s.x },
        { at: new THREE.Vector3(xr + off * 0.25, 0, c.z), text: s.z },
        { at: new THREE.Vector3(max.x + off * 1.25, max.y / 2, max.z + off), text: s.y },
      ],
    };
  }, [built, radius, off, c, s]);
  const dimMat = useMemo(() => new THREE.LineBasicMaterial({ color: colours.dim }), [colours]);

  return (
    <>
      <OrthographicCamera
        makeDefault
        position={camPos}
        zoom={zoom}
        near={-radius * 20}
        far={radius * 40}
        onUpdate={(cam) => cam.lookAt(c)}
      />
      {orbit && dom && (
        <OrbitControls
          domElement={dom}
          target={c}
          enableZoom={false}
          enablePan={false}
          enableDamping
          rotateSpeed={0.7}
        />
      )}
      <mesh geometry={built.g} material={fillMat} />
      <lineSegments ref={edges} geometry={built.e} material={edgeMat} />
      <lineSegments ref={hidden} geometry={built.h} material={hiddenMat} />
      {dims && projection === 'iso' && (
        <>
          <lineSegments geometry={dimLines.g} material={dimMat} />
          {dimLines.labels.map((l, i) => (
            <Html
              key={i}
              position={l.at}
              center
              zIndexRange={[5, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span className="bp-dimlabel">{Math.round(l.text * 10) / 10}</span>
            </Html>
          ))}
        </>
      )}
    </>
  );
}
