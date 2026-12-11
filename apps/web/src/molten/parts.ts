/**
 * Parts as three.js geometry. The part frame is Z up in millimetres; the scene is Y up. A pose is
 * the engine's "down" direction: the face that goes on the bed.
 */
import type { Vec3 } from '@layerwise/core';
import * as THREE from 'three';
import { quaternionFor } from '../showroom/stages';

const cache = new WeakMap<Float32Array, THREE.BufferGeometry>();

export function geometryOf(positions: Float32Array): THREE.BufferGeometry {
  const hit = cache.get(positions);
  if (hit) return hit;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  cache.set(positions, g);
  return g;
}

/** Part frame (Z up) to scene frame (Y up). */
const Z_UP_TO_Y_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

export interface Placed {
  quaternion: THREE.Quaternion;
  /** Moves the turned part onto y = 0, centred on x and z, mm. */
  offset: THREE.Vector3;
  size: THREE.Vector3;
}

/** The rotation (scene frame) that puts `down` on the bed, and where it then sits. */
export function placeOnBed(g: THREE.BufferGeometry, down: Vec3): Placed {
  const inPart = quaternionFor(down);
  const m = new THREE.Matrix4().multiplyMatrices(
    Z_UP_TO_Y_UP,
    new THREE.Matrix4().makeRotationFromQuaternion(inPart),
  );
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(m);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++)
    box.expandByPoint(v.fromBufferAttribute(pos, i).applyQuaternion(quaternion));
  const size = box.getSize(new THREE.Vector3());
  const offset = new THREE.Vector3(
    -(box.min.x + box.max.x) / 2,
    -box.min.y,
    -(box.min.z + box.max.z) / 2,
  );
  return { quaternion, offset, size };
}
