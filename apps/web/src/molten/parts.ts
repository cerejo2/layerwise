/**
 * The real test parts as three.js geometry, built once from core's fixtures. The part frame is
 * Z up in millimetres; the scene is Y up. A pose is the engine's "down" direction: the face that
 * goes on the bed.
 */
import { fixture, type FixtureId, type Vec3 } from '@layerwise/core';
import * as THREE from 'three';
import { quaternionFor } from '../showroom/stages';

const cache = new Map<FixtureId, THREE.BufferGeometry>();

/** Part frame (Z up) to scene frame (Y up). */
const Z_UP_TO_Y_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

export function partGeometry(id: FixtureId): THREE.BufferGeometry {
  const hit = cache.get(id);
  if (hit) return hit;
  const mesh = fixture(id).build();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.positions), 3));
  g.computeVertexNormals();
  cache.set(id, g);
  return g;
}

/**
 * The rotation (scene frame) that puts `down` on the bed, and the offset that sits the part on
 * y = 0, centred on x and z. Units stay millimetres; the caller scales.
 */
export function poseOf(id: FixtureId, down: Vec3): { quaternion: THREE.Quaternion; offset: THREE.Vector3; size: THREE.Vector3 } {
  const inPart = quaternionFor(down);
  const m = new THREE.Matrix4().multiplyMatrices(Z_UP_TO_Y_UP, new THREE.Matrix4().makeRotationFromQuaternion(inPart));
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(m);
  const pos = partGeometry(id).getAttribute('position') as THREE.BufferAttribute;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyQuaternion(quaternion));
  const size = box.getSize(new THREE.Vector3());
  const offset = new THREE.Vector3(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  return { quaternion, offset, size };
}
