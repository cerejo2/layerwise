/**
 * The seven views an AI looks at (WORKFLOW §1.1 step 3): the six sides and a three-quarter
 * view, drawn with the page's own WebGL renderer into an off-screen target, so the tool keeps
 * one WebGL context. Only these images and a few numbers ever leave the browser, and only when
 * the user has picked a cloud provider and said yes.
 */
import type { RenderedView } from '@layerwise/ai';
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
