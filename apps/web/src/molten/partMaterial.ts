/**
 * The plastic: one shader for every part on the page. It does what a slicer preview would if it
 * were lit like a photograph:
 * - layer lines you can see, catching a light that follows the pointer;
 * - everything above the layer being printed is not there yet (uCut), and the newest layer glows
 *   hot, white at the core;
 * - looking into the cut part you see the cap at the cut height with its infill, still hot;
 * - faces that would need support blush red when uOverhang is on.
 * Three moods (variants) change the plastic: matte ember PLA, polished chrome, and silk.
 */
import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragment = /* glsl */ `
  uniform float uCut;        // world y above which nothing is printed yet
  uniform float uBase;       // world y of the bed under this part
  uniform float uLayer;      // layer height, world units
  uniform float uTime;
  uniform float uOverhang;   // 0..1, how strongly to show faces that need support
  uniform float uMetal;      // 0 matte PLA, 1 chrome
  uniform float uSilk;       // 0..1, silk PLA's sheen that shifts with the angle
  uniform float uHeat;       // 0..1, how hot the newest layer still is
  uniform float uDim;        // 0..1, fades a part into the dark
  uniform vec3 uPlastic;
  uniform vec3 uHot;
  uniform vec3 uCore;
  uniform vec3 uDanger;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform vec3 uLight;       // world position of the pointer's light
  uniform vec3 uSilkA;
  uniform vec3 uSilkB;
  varying vec3 vWorld;
  varying vec3 vNormal;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  vec3 env(vec3 r) {
    float t = clamp(r.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 c = mix(uGround, uSky, smoothstep(0.35, 0.75, t));
    // a soft studio strip overhead, and the bed's warm bounce below
    c += smoothstep(0.92, 0.99, t) * 0.9;
    c += uHot * smoothstep(0.3, 0.0, t) * 0.25 * uHeat;
    return c;
  }

  void main() {
    if (vWorld.y > uCut) discard;
    vec3 V = normalize(cameraPosition - vWorld);
    float above = uCut - vWorld.y;

    if (!gl_FrontFacing) {
      // The cap: where the view ray meets the cut plane, the infill at that height.
      vec3 d = -V;
      float t = (uCut - cameraPosition.y) / d.y;
      vec3 p = cameraPosition + d * t;
      float s = uLayer * 6.0;
      vec2 q = vec2(p.x + p.z, p.x - p.z) / s;
      vec2 g = abs(fract(q) - 0.5);
      float line = 1.0 - smoothstep(0.0, 0.09, min(g.x, g.y));
      vec3 cap = mix(uPlastic * 0.35, uPlastic * 0.6, line);
      cap = mix(cap, mix(uHot, uCore, line * 0.6), uHeat * (0.55 + 0.45 * line));
      gl_FragColor = vec4(clamp(mix(cap, uGround, clamp(uDim, 0.0, 1.0)), 0.0, 6.0), 1.0);
      #include <colorspace_fragment>
      return;
    }

    // Layer lines: the wall's normal tilts up and down with every bead of plastic.
    vec3 N = normalize(vNormal);
    float side = 1.0 - abs(N.y);
    float phase = (vWorld.y - uBase) / uLayer * 6.2831853;
    // Fade the ridges out where a layer is thinner than a few pixels: no moiré far away.
    float aa = clamp(1.6 - fwidth(phase) / 2.2, 0.0, 1.0);
    N = normalize(N + vec3(0.0, sin(phase) * 0.45 * side * aa, 0.0));

    vec3 L1 = normalize(vec3(-0.6, 0.9, 0.5));
    vec3 Lp = uLight - vWorld;
    float dp = length(Lp);
    vec3 L2 = Lp / dp;
    float fall = 1.0 / (1.0 + dp * dp * 0.25);

    float diff = max(dot(N, L1), 0.0) * 0.75 + max(dot(N, L2), 0.0) * 1.6 * fall;
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    float gloss = mix(24.0, 90.0, uMetal);
    float spec = pow(max(dot(N, H1), 0.0), gloss) * 0.5 + pow(max(dot(N, H2), 0.0), gloss) * mix(1.4, 0.55, uMetal) * fall;
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    vec3 base = uPlastic;
    // silk: the colour slides between two dyes with the viewing angle
    float ang = dot(N, V);
    base = mix(base, mix(uSilkA, uSilkB, 0.5 + 0.5 * sin(ang * 5.0 + vWorld.y * 3.0)), uSilk);

    vec3 R = reflect(-V, N);
    vec3 matte = base * (0.16 + diff) + spec * 0.35 + fres * uSky * 0.25;
    vec3 chrome = env(R) * mix(vec3(1.0), base, 0.35) * (0.55 + 0.6 * diff) + spec * 1.2;
    vec3 col = mix(matte, chrome, uMetal);
    col += uSilk * spec * 0.6;

    // Overhangs: faces looking down more than 45°, not on the bed.
    float down = smoothstep(-0.55, -0.85, vNormal.y) * step(uBase + uLayer * 1.5, vWorld.y);
    col = mix(col, uDanger * (0.4 + diff * 0.6), down * uOverhang);

    // The newest layers: hot plastic cooling as it goes down.
    float hot = exp(-above / (uLayer * 5.0)) * uHeat;
    col = mix(col, uHot * 1.4, clamp(hot, 0.0, 1.0));
    col += uCore * pow(hot, 3.0) * 1.6;
    // a little sparkle where the nozzle has just passed
    col += uCore * step(0.985, hash(floor(vWorld.xz * 90.0) + floor(uTime * 20.0))) * hot * 0.8;

    // Never below zero: bloom's averaging divides by (1 + brightness).
    col = clamp(mix(col, uGround, clamp(uDim, 0.0, 1.0)), 0.0, 6.0);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface PartUniforms {
  [name: string]: THREE.IUniform;
  uCut: { value: number };
  uBase: { value: number };
  uLayer: { value: number };
  uTime: { value: number };
  uOverhang: { value: number };
  uMetal: { value: number };
  uSilk: { value: number };
  uHeat: { value: number };
  uDim: { value: number };
  uPlastic: { value: THREE.Color };
  uHot: { value: THREE.Color };
  uCore: { value: THREE.Color };
  uDanger: { value: THREE.Color };
  uSky: { value: THREE.Color };
  uGround: { value: THREE.Color };
  uLight: { value: THREE.Vector3 };
  uSilkA: { value: THREE.Color };
  uSilkB: { value: THREE.Color };
}

export function makePartMaterial(): THREE.ShaderMaterial & { uniforms: PartUniforms } {
  const uniforms: PartUniforms = {
    uCut: { value: 100 },
    uBase: { value: 0 },
    uLayer: { value: 0.012 },
    uTime: { value: 0 },
    uOverhang: { value: 0 },
    uMetal: { value: 0 },
    uSilk: { value: 0 },
    uHeat: { value: 0 },
    uDim: { value: 0 },
    uPlastic: { value: new THREE.Color() },
    uHot: { value: new THREE.Color() },
    uCore: { value: new THREE.Color() },
    uDanger: { value: new THREE.Color() },
    uSky: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uLight: { value: new THREE.Vector3(1, 2, 2) },
    uSilkA: { value: new THREE.Color() },
    uSilkB: { value: new THREE.Color() },
  };
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
  }) as THREE.ShaderMaterial & { uniforms: PartUniforms };
}
