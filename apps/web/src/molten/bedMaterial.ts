/**
 * The bed: textured PEI with its fine speckle, the 10 mm grid printed on it, a warm spot under the
 * nozzle and another where the pointer is, fading into the room at the edges.
 */
import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uBed;
  uniform vec3 uGrid;
  uniform vec3 uHot;
  uniform vec3 uRoom;
  uniform vec3 uNozzle;   // xz of the nozzle, y = heat 0..1
  uniform vec3 uPointer;  // xz of the pointer on the bed, y = strength
  uniform float uCell;    // grid cell, world units
  uniform float uFade;    // 0..1 how far the bed is shown
  uniform float uTime;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

  void main() {
    vec2 p = vWorld.xz;
    float speck = hash(floor(p * 260.0));
    vec3 col = uBed * (0.86 + speck * 0.28);
    vec2 g = abs(fract(p / uCell) - 0.5);
    float line = 1.0 - smoothstep(0.0, 0.025, min(g.x, g.y));
    vec2 g5 = abs(fract(p / (uCell * 5.0)) - 0.5);
    float major = 1.0 - smoothstep(0.0, 0.01, min(g5.x, g5.y));
    col = mix(col, uGrid, line * 0.35 + major * 0.5);

    float dn = length(p - uNozzle.xz);
    col += uHot * exp(-dn * dn * 3.0) * 0.35 * uNozzle.y;
    float dp = length(p - uPointer.xz);
    col += uHot * exp(-dp * dp * 1.6) * 0.18 * uPointer.y;

    float r = length(p);
    float edge = smoothstep(6.5, 1.2, r) * uFade;
    gl_FragColor = vec4(mix(uRoom, col, edge), 1.0);
    #include <colorspace_fragment>
  }
`;

export function makeBedMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBed: { value: new THREE.Color() },
      uGrid: { value: new THREE.Color() },
      uHot: { value: new THREE.Color() },
      uRoom: { value: new THREE.Color() },
      uNozzle: { value: new THREE.Vector3() },
      uPointer: { value: new THREE.Vector3() },
      uCell: { value: 0.25 },
      uFade: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
  });
}
