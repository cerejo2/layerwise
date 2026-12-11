/**
 * The set: a cyclorama (the floor curving up into the wall, like a product shoot), optionally
 * a pegboard wall and a wooden bench top; and the print bed the hook is printed again on.
 */
import * as THREE from 'three';

/** A floor that bends up into a wall: floor from z = 9 to the curve, then up. */
export function makeCove(floorY: number, material: THREE.Material): THREE.Mesh {
  const rows = 96;
  const g = new THREE.PlaneGeometry(60, 1, 1, rows);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const floorLen = 10.5;
  const r = 3;
  const arc = (Math.PI / 2) * r;
  const wall = 9;
  const total = floorLen + arc + wall;
  for (let i = 0; i < pos.count; i++) {
    const v = pos.getY(i) + 0.5; // 0..1 along the profile
    const d = v * total;
    let y: number;
    let z: number;
    if (d < floorLen) {
      y = floorY;
      z = 9 - d;
    } else if (d < floorLen + arc) {
      const a = (d - floorLen) / r; // 0..π/2
      y = floorY + r - r * Math.cos(a);
      z = 9 - floorLen - r * Math.sin(a);
    } else {
      y = floorY + r + (d - floorLen - arc);
      z = 9 - floorLen - r;
    }
    pos.setXYZ(i, pos.getX(i), y, z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

/** The cove's paint: a soft fall-off of light, pegboard holes on the wall, grain on the bench. */
export function makeCoveMaterial(): THREE.MeshStandardMaterial & {
  userData: { uniforms: Record<string, THREE.IUniform> };
} {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  const uniforms = {
    uPegs: { value: 0 },
    uWood: { value: 0 },
    uFloorY: { value: 0 },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCove;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCove = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCove;
        uniform float uPegs;
        uniform float uWood;
        uniform float uFloorY;
        float coveHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float coveNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(coveHash(i), coveHash(i + vec2(1, 0)), u.x), mix(coveHash(i + vec2(0, 1)), coveHash(i + vec2(1, 1)), u.x), u.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float up = vCove.y - uFloorY;
        // a cyclorama's soft fall-off: the floor a shade under the wall, no horizon
        diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(-0.5, 4.5, up));
        // pegboard: 6 mm holes every 25 mm, on the wall only
        vec2 cell = fract(vec2(vCove.x, up) / 0.25) - 0.5;
        float hole = 1.0 - smoothstep(0.1, 0.13, length(cell));
        diffuseColor.rgb *= 1.0 - uPegs * hole * step(2.6, up) * 0.85;
        // the bench: long grain along x, boards 140 mm wide
        float onBench = 1.0 - step(0.02, up);
        float board = floor(vCove.z / 1.4);
        float grain = coveNoise(vec2(vCove.x * 0.6 + board * 7.0, vCove.z * 26.0));
        grain = 0.82 + 0.3 * grain + 0.06 * sin(vCove.z * 80.0 + grain * 6.0);
        float seam = smoothstep(0.0, 0.012, abs(fract(vCove.z / 1.4) - 0.0)) ;
        diffuseColor.rgb *= mix(1.0, grain * mix(0.7, 1.0, seam), uWood * onBench);`,
      );
  };
  m.customProgramCacheKey = () => 'snap-cove';
  return m as THREE.MeshStandardMaterial & {
    userData: { uniforms: Record<string, THREE.IUniform> };
  };
}

/** A textured PEI sheet: dark, with the fine flecks that give printed bottoms their texture. */
export function makeBed(size: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#26262a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const a = Math.random();
    ctx.fillStyle = a > 0.85 ? 'rgba(200,170,110,0.55)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 1.4, 1.4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(size, 0.025, size),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.25 }),
  );
  bed.receiveShadow = true;
  bed.castShadow = true;
  return bed;
}
