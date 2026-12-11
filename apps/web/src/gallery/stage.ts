/**
 * The collection's WebGL layer: one transparent canvas over the grid of frames, drawing every
 * visible part in its frame, turning slowly, and the open plate's part large. An orthographic
 * camera in CSS pixels, so a part sits exactly where its frame is. Three ways to print the
 * pictures: plaster casts (Museum), gold rim light in the dark (Noir), two-ink halftone (Riso).
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';
import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform int uMode;
  uniform vec3 uBase;
  uniform vec3 uPaper;
  uniform vec3 uInkA;
  uniform vec3 uInkB;
  uniform vec3 uRim;
  uniform float uDim;
  uniform float uDpr;
  varying vec3 vN;
  varying vec3 vLocal;

  float halftone(vec2 p, float angle, float cellPx, float coverage) {
    float c = cos(angle), s = sin(angle);
    vec2 q = mat2(c, -s, s, c) * p / cellPx;
    float d = length(fract(q) - 0.5);
    float r = sqrt(clamp(coverage, 0.0, 1.0)) * 0.62;
    return 1.0 - smoothstep(r - 0.06, r + 0.06, d);
  }

  void main() {
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L = normalize(vec3(-0.45, 0.75, 0.55));
    // layer lines, 0.2 mm, faded where they'd be finer than a pixel
    float phase = vLocal.y / 0.2 * 6.2831853;
    float aa = clamp(1.4 - fwidth(phase) / 2.0, 0.0, 1.0);
    float ridge = sin(phase) * 0.12 * aa * (1.0 - abs(N.y));
    float wrap = clamp((dot(N, L) + 0.45) / 1.45 + ridge, 0.0, 1.0);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);
    vec3 col;
    if (uMode == 0) {
      // plaster: warm white, soft light, a touch of cool in the shadows
      col = mix(uBase * vec3(0.55, 0.57, 0.64), uBase * 1.04, wrap);
      col += pow(max(dot(reflect(-L, N), V), 0.0), 18.0) * 0.08;
      col *= 0.86 + 0.14 * (1.0 - fres);
    } else if (uMode == 1) {
      // noir: a dark cast, lit from above, a gold rim from behind
      float key = pow(max(dot(N, normalize(vec3(0.1, 1.0, 0.35))), 0.0), 1.6);
      col = uBase * (0.12 + key * 0.9) + uRim * fres * 1.25;
      col += uRim * pow(max(dot(reflect(-L, N), V), 0.0), 40.0) * 0.6;
    } else {
      // riso: two inks in halftone on paper, a little out of register
      vec2 p = gl_FragCoord.xy / uDpr;
      float tone = 1.0 - wrap;
      float a = halftone(p, 0.26, 5.0, tone * 0.95 + 0.08);
      float b = halftone(p + vec2(1.6, -1.1), 1.31, 5.0, smoothstep(0.45, 1.0, tone) * 1.1);
      col = uPaper;
      col *= mix(vec3(1.0), uInkA, a * 0.92);
      col *= mix(vec3(1.0), uInkB, b * 0.88);
    }
    col = mix(col, uPaper, uDim);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export type Mode = 0 | 1 | 2;

export interface Palette {
  mode: Mode;
  base: string;
  paper: string;
  inkA: string;
  inkB: string;
  rim: string;
}

export interface Cell {
  key: string;
  item: string;
  /** Screen centre and size of the picture area, CSS px. */
  x: number;
  y: number;
  size: number;
  hover: boolean;
}

export interface Focus {
  item: string;
  x: number;
  y: number;
  size: number;
  /** 0 → 1 from as drawn to the engine's pick. */
  turn: number;
  from: Vec3;
  to: Vec3;
}

interface Piece {
  geometry: THREE.BufferGeometry;
  radius: number;
}

const Z_UP_TO_Y_UP = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -Math.PI / 2,
);

function bedQuaternion(down: Vec3): THREE.Quaternion {
  const r = rotationToBed(down);
  const m = new THREE.Matrix4().set(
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
  );
  const inPart = new THREE.Quaternion().setFromRotationMatrix(m);
  // conjugated into the scene frame (Y up)
  return Z_UP_TO_Y_UP.clone().multiply(inPart).multiply(Z_UP_TO_Y_UP.clone().invert());
}

export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 4000);
  private readonly material: THREE.ShaderMaterial;
  private readonly focusMaterial: THREE.ShaderMaterial;
  private readonly pieces = new Map<string, Piece>();
  private readonly pool = new Map<string, THREE.Mesh>();
  private readonly focus: THREE.Mesh;
  private focusItem = '';
  private dim = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.DoubleSide,
      uniforms: {
        uMode: { value: 0 },
        uBase: { value: new THREE.Color() },
        uPaper: { value: new THREE.Color() },
        uInkA: { value: new THREE.Color() },
        uInkB: { value: new THREE.Color() },
        uRim: { value: new THREE.Color() },
        uDim: { value: 0 },
        uDpr: { value: 1 },
      },
    });
    this.focusMaterial = this.material.clone();
    this.focus = new THREE.Mesh(undefined, this.focusMaterial);
    this.focus.visible = false;
    this.scene.add(this.focus);
  }

  setSize(w: number, h: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.left = 0;
    this.camera.right = w;
    this.camera.top = 0;
    this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();
    for (const m of [this.material, this.focusMaterial]) m.uniforms.uDpr.value = dpr;
  }

  paint(p: Palette) {
    for (const m of [this.material, this.focusMaterial]) {
      const u = m.uniforms;
      u.uMode.value = p.mode;
      u.uBase.value.set(p.base);
      u.uPaper.value.set(p.paper);
      u.uInkA.value.set(p.inkA);
      u.uInkB.value.set(p.inkB);
      u.uRim.value.set(p.rim);
    }
  }

  has(item: string) {
    return this.pieces.has(item);
  }

  add(item: string, positions: Float32Array) {
    if (this.pieces.has(item)) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
    g.rotateX(-Math.PI / 2);
    g.computeBoundingBox();
    const c = g.boundingBox!.getCenter(new THREE.Vector3());
    g.translate(-c.x, -c.y, -c.z);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    this.pieces.set(item, { geometry: g, radius: g.boundingSphere!.radius });
  }

  frame(t: number, cells: Cell[], focus: Focus | null) {
    const seen = new Set<string>();
    for (const c of cells) {
      const piece = this.pieces.get(c.item);
      if (!piece) continue;
      seen.add(c.key);
      let mesh = this.pool.get(c.key);
      if (!mesh || mesh.userData.item !== c.item) {
        if (mesh) this.scene.remove(mesh);
        mesh = new THREE.Mesh(piece.geometry, this.material);
        mesh.userData.item = c.item;
        mesh.userData.seed = Math.random() * 6;
        mesh.userData.spin = 0;
        this.pool.set(c.key, mesh);
        this.scene.add(mesh);
      }
      const spin = (mesh.userData.spin as number) + (c.hover ? 0.035 : 0.006);
      mesh.userData.spin = spin;
      const scale = (c.size / (piece.radius * 2)) * (c.hover ? 1.08 : 1);
      mesh.scale.setScalar(scale);
      mesh.position.set(c.x, -c.y, 0);
      mesh.rotation.set(0.42, (mesh.userData.seed as number) + spin, 0, 'XYZ');
    }
    for (const [key, mesh] of this.pool) {
      if (!seen.has(key)) {
        this.scene.remove(mesh);
        this.pool.delete(key);
      }
    }

    this.dim += ((focus ? 0.82 : 0) - this.dim) * 0.12;
    this.material.uniforms.uDim.value = this.dim;
    const fp = focus ? this.pieces.get(focus.item) : undefined;
    this.focus.visible = !!fp;
    if (focus && fp) {
      if (this.focusItem !== focus.item) {
        this.focus.geometry = fp.geometry;
        this.focusItem = focus.item;
      }
      const k = focus.turn;
      const q = bedQuaternion(focus.from).slerp(bedQuaternion(focus.to), k * k * (3 - 2 * k));
      const view = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38, t * 0.25, 0, 'XYZ'));
      this.focus.quaternion.copy(view.multiply(q));
      this.focus.scale.setScalar(focus.size / (fp.radius * 2));
      this.focus.position.set(focus.x, -focus.y, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
  }
}
