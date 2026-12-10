/**
 * The seven views an AI looks at (WORKFLOW §1.1 step 3): the six sides and a three-quarter
 * view, drawn with the page's own WebGL renderer into an off-screen target, so the tool keeps
 * one WebGL context. Only these images and a few numbers ever leave the browser, and only when
 * the user has picked a cloud provider and said yes.
 */
import { SHEET_CELL, SHEET_LAYOUT, type RenderedImage, type RenderedView } from '@layerwise/ai';
import { VIEW_NAMES, viewBasis, type ViewName } from '@layerwise/core';
import * as THREE from 'three';

export const VIEW_SIZE = 512;
/** Rendered at twice the size and scaled down: cheap anti-aliasing that works everywhere. */
const SUPERSAMPLE = 2;
/** Each view leaves this much room around the part. */
const MARGIN = 1.15;
/** Edge lines make shapes readable; past this size they cost more than they help. */
const EDGES_MAX_TRIANGLES = 200_000;

/**
 * The model sees these images, not the user, so the colours are fixed: a light background and
 * a mid-grey part with dark edges read well whatever the page theme is.
 */
const PAPER = 0xf4f3f0;
const PART = 0xb9b5ae;
const EDGE = 0x2a2825;
const LABEL = '#2a2825';

const AXIS_LABEL: [THREE.Vector3, string][] = [
  [new THREE.Vector3(1, 0, 0), '+X'],
  [new THREE.Vector3(-1, 0, 0), '-X'],
  [new THREE.Vector3(0, 1, 0), '+Y'],
  [new THREE.Vector3(0, -1, 0), '-Y'],
  [new THREE.Vector3(0, 0, 1), '+Z'],
  [new THREE.Vector3(0, 0, -1), '-Z'],
];
const axisLabel = (v: THREE.Vector3) => AXIS_LABEL.find(([a]) => a.dot(v) > 0.999)?.[1] ?? '';

function labelFor(name: ViewName, right: THREE.Vector3, up: THREE.Vector3): string {
  return name === 'iso' ? 'iso' : `${name}   → ${axisLabel(right)}   ↑ ${axisLabel(up)}`;
}

/** Draws the seven views of a part (triangle soup, the part's own frame, mm). */
export function renderViews(gl: THREE.WebGLRenderer, positions: Float32Array): RenderedView[] {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals(); // flat: the soup has no shared vertices
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as THREE.Box3;
  const center = box.getCenter(new THREE.Vector3());
  const diagonal = box.getSize(new THREE.Vector3()).length() || 1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER);
  const material = new THREE.MeshStandardMaterial({ color: PART, roughness: 0.75, metalness: 0 });
  scene.add(new THREE.Mesh(geometry, material));
  let edges: THREE.LineSegments | null = null;
  if (positions.length / 9 <= EDGES_MAX_TRIANGLES) {
    edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 25),
      new THREE.LineBasicMaterial({ color: EDGE }),
    );
    scene.add(edges);
  }
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  scene.add(key, key.target);
  key.target.position.copy(center);

  const W = VIEW_SIZE * SUPERSAMPLE;
  const target = new THREE.WebGLRenderTarget(W, W);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const pixels = new Uint8Array(W * W * 4);
  const big = document.createElement('canvas');
  big.width = W;
  big.height = W;
  const bigCtx = big.getContext('2d') as CanvasRenderingContext2D;
  const out = document.createElement('canvas');
  out.width = VIEW_SIZE;
  out.height = VIEW_SIZE;
  const ctx = out.getContext('2d') as CanvasRenderingContext2D;

  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) =>
      new THREE.Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      ),
  );

  const previousTarget = gl.getRenderTarget();
  const views: RenderedView[] = [];
  try {
    for (const name of VIEW_NAMES) {
      const b = viewBasis(name);
      const from = new THREE.Vector3(...b.from);
      const up = new THREE.Vector3(...b.up);
      const right = new THREE.Vector3(...b.right);
      // Fit this view: the part's extent across the screen, with a margin.
      let half = 0;
      for (const c of corners) {
        const d = c.clone().sub(center);
        half = Math.max(half, Math.abs(d.dot(right)), Math.abs(d.dot(up)));
      }
      half = Math.max(half, 1e-3) * MARGIN;
      const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, diagonal * 4);
      camera.position.copy(center).addScaledVector(from, diagonal * 2);
      camera.up.copy(up);
      camera.lookAt(center);
      // Light from over the viewer's shoulder, so every side shows its shape.
      key.position
        .copy(center)
        .addScaledVector(
          from.clone().add(up.clone().multiplyScalar(0.6)).add(right.clone().multiplyScalar(0.35)),
          diagonal * 2,
        );

      gl.setRenderTarget(target);
      gl.render(scene, camera);
      gl.readRenderTargetPixels(target, 0, 0, W, W, pixels);

      // WebGL reads bottom row first; images go top row first.
      const image = bigCtx.createImageData(W, W);
      for (let y = 0; y < W; y++) {
        image.data.set(pixels.subarray((W - 1 - y) * W * 4, (W - y) * W * 4), y * W * 4);
      }
      bigCtx.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(big, 0, 0, VIEW_SIZE, VIEW_SIZE);
      ctx.fillStyle = LABEL;
      ctx.font = '500 15px system-ui, sans-serif';
      ctx.fillText(labelFor(name, right, up), 12, 24);

      views.push({
        name,
        mediaType: 'image/png',
        base64: out.toDataURL('image/png').slice('data:image/png;base64,'.length),
        width: VIEW_SIZE,
        height: VIEW_SIZE,
      });
    }
  } finally {
    gl.setRenderTarget(previousTarget);
    target.dispose();
    geometry.dispose();
    material.dispose();
    if (edges) {
      edges.geometry.dispose();
      (edges.material as THREE.Material).dispose();
    }
  }
  return views;
}

let capture: (() => RenderedView[]) | null = null;

/** The scene that owns the renderer registers how to draw the views. */
export function setViewCapture(fn: (() => RenderedView[]) | null): void {
  capture = fn;
}

export function captureViews(): RenderedView[] {
  if (!capture) throw new Error('The 3D view is not ready.');
  return capture();
}

const SHEET_GAP = 4;

/**
 * The seven views on one image, for the free AI's fallback models, which take only a few
 * images per request. Each view keeps its label; the server tells the model the layout.
 */
export async function composeSheet(views: readonly RenderedView[]): Promise<RenderedImage> {
  const columns = Math.max(...SHEET_LAYOUT.map((row) => row.length));
  const canvas = document.createElement('canvas');
  canvas.width = columns * SHEET_CELL + (columns - 1) * SHEET_GAP;
  canvas.height = SHEET_LAYOUT.length * SHEET_CELL + (SHEET_LAYOUT.length - 1) * SHEET_GAP;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  const byName = new Map(views.map((v) => [v.name, v]));
  await Promise.all(
    SHEET_LAYOUT.flatMap((row, r) =>
      row.map(async (name, c) => {
        const view = byName.get(name);
        if (!view) return;
        const image = new Image();
        image.src = `data:${view.mediaType};base64,${view.base64}`;
        await image.decode();
        ctx.drawImage(
          image,
          c * (SHEET_CELL + SHEET_GAP),
          r * (SHEET_CELL + SHEET_GAP),
          SHEET_CELL,
          SHEET_CELL,
        );
      }),
    ),
  );
  const prefix = 'data:image/jpeg;base64,';
  return {
    mediaType: 'image/jpeg',
    base64: canvas.toDataURL('image/jpeg', 0.88).slice(prefix.length),
    width: canvas.width,
    height: canvas.height,
  };
}

// --- The report's pictures -------------------------------------------------------------------

let renderer: THREE.WebGLRenderer | null = null;

/** The scene on screen hands over its renderer, so the report draws with the same context. */
export function setRenderer(gl: THREE.WebGLRenderer | null): void {
  renderer = gl;
}

/** The canvas the 3D view draws in, for the share clip to copy. */
export function rendererCanvas(): HTMLCanvasElement | null {
  return renderer?.domElement ?? null;
}

const SHOT_W = 1000;
const SHOT_H = 750;
/** The bed under the part, a step darker than the paper. */
const PLATE = 0xdedbd5;
/** Seen from the front, a little to the right and above, like standing at the printer. */
const SHOT_FROM = new THREE.Vector3(0.55, -1, 0.75).normalize();

/**
 * Parts in the bed frame (z up, mm) on a light plate, as a JPEG for the PDF. The same fixed
 * colours as the AI's views: the report is printed and read on paper, whatever the page theme.
 */
export async function renderShot(meshes: Float32Array[]): Promise<Uint8Array> {
  const gl = renderer;
  if (!gl) throw new Error('The 3D view is not ready.');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER);
  const material = new THREE.MeshStandardMaterial({ color: PART, roughness: 0.75, metalness: 0 });
  const edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE });
  const box = new THREE.Box3();
  const disposables: { dispose(): void }[] = [material, edgeMaterial];
  for (const positions of meshes) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox as THREE.Box3);
    scene.add(new THREE.Mesh(geometry, material));
    disposables.push(geometry);
    if (positions.length / 9 <= EDGES_MAX_TRIANGLES) {
      const edges = new THREE.EdgesGeometry(geometry, 25);
      scene.add(new THREE.LineSegments(edges, edgeMaterial));
      disposables.push(edges);
    }
  }
  const size = box.getSize(new THREE.Vector3());
  const pad = Math.max(6, 0.12 * Math.max(size.x, size.y));
  const plate = new THREE.PlaneGeometry(size.x + 2 * pad, size.y + 2 * pad);
  const plateMaterial = new THREE.MeshStandardMaterial({ color: PLATE, roughness: 1 });
  const plateMesh = new THREE.Mesh(plate, plateMaterial);
  plateMesh.position.set(
    (box.min.x + box.max.x) / 2,
    (box.min.y + box.max.y) / 2,
    box.min.z - 0.05,
  );
  scene.add(plateMesh);
  disposables.push(plate, plateMaterial);
  box.expandByPoint(new THREE.Vector3(box.min.x - pad, box.min.y - pad, box.min.z));
  box.expandByPoint(new THREE.Vector3(box.max.x + pad, box.max.y + pad, box.min.z));

  const center = box.getCenter(new THREE.Vector3());
  const diagonal = box.getSize(new THREE.Vector3()).length() || 1;
  const up = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(up, SHOT_FROM).normalize();
  const screenUp = new THREE.Vector3().crossVectors(SHOT_FROM, right).normalize();
  let hw = 1e-3;
  let hh = 1e-3;
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Vector3(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z,
    ).sub(center);
    hw = Math.max(hw, Math.abs(c.dot(right)));
    hh = Math.max(hh, Math.abs(c.dot(screenUp)));
  }
  const aspect = SHOT_W / SHOT_H;
  if (hw / hh > aspect) hh = hw / aspect;
  else hw = hh * aspect;
  hw *= 1.06;
  hh *= 1.06;
  const camera = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 0.1, diagonal * 4);
  camera.position.copy(center).addScaledVector(SHOT_FROM, diagonal * 2);
  camera.up.copy(up);
  camera.lookAt(center);

  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position
    .copy(center)
    .addScaledVector(new THREE.Vector3(-0.3, -0.8, 1).normalize(), diagonal * 2);
  key.target.position.copy(center);
  scene.add(key, key.target);

  const W = SHOT_W * SUPERSAMPLE;
  const H = SHOT_H * SUPERSAMPLE;
  const target = new THREE.WebGLRenderTarget(W, H);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const previous = gl.getRenderTarget();
  const pixels = new Uint8Array(W * H * 4);
  try {
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, W, H, pixels);
  } finally {
    gl.setRenderTarget(previous);
    target.dispose();
    for (const d of disposables) d.dispose();
  }

  const big = document.createElement('canvas');
  big.width = W;
  big.height = H;
  const bigCtx = big.getContext('2d') as CanvasRenderingContext2D;
  const image = bigCtx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    image.data.set(pixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  }
  bigCtx.putImageData(image, 0, 0);
  const out = document.createElement('canvas');
  out.width = SHOT_W;
  out.height = SHOT_H;
  const ctx = out.getContext('2d') as CanvasRenderingContext2D;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(big, 0, 0, SHOT_W, SHOT_H);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) throw new Error('The picture could not be encoded.');
  return new Uint8Array(await blob.arrayBuffer());
}
