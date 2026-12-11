/**
 * Printed plastic, as close to the real thing as a shader gets:
 * - layer lines you can see and feel in the light, running across the part's print direction;
 * - stress whitening: before PLA lets go, the layer that will fail turns milky, with fine crazes;
 * - the crack itself, running across the section as it opens;
 * - the fracture face: the layer it broke along, with its two walls and the sparse infill inside,
 *   air between the lines;
 * - a print in progress: nothing above the layer being laid, the newest layer hot;
 * - an x-ray of the layers, two-tone bands, to show which way they're stacked.
 * A MeshPhysicalMaterial underneath (clearcoat, the room's reflections, soft shadows).
 */
import * as THREE from 'three';
import { CRACK_Z, SHANK } from './hook';

export interface PlasticUniforms {
  /** The direction the layers stack in, in the part's frame (its print "up"). */
  uAxis: { value: THREE.Vector3 };
  /** Layer height, mm. */
  uLayer: { value: number };
  /** 0..1: how milky the failing layer is. */
  uStress: { value: number };
  /** The crack's front across the shank, mm along x (-6 → 6), and how open it is, 0..1. */
  uFront: { value: number };
  uOpen: { value: number };
  /** Above this height (mm, along uAxis) nothing is printed yet; uHeat makes the newest layer glow. */
  uCut: { value: number };
  uHeat: { value: number };
  uXray: { value: number };
  uHot: { value: THREE.Color };
  uBand: { value: THREE.Color };
  uTime: { value: number };
}

const VERT_DECL = /* glsl */ `
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAxisV;
uniform vec3 uAxis;
`;

const VERT_BODY = /* glsl */ `
vObj = position;
vObjN = normal;
vAxisV = normalize(normalMatrix * uAxis);
`;

const FRAG_DECL = /* glsl */ `
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAxisV;
uniform vec3 uAxis;
uniform float uLayer;
uniform float uStress;
uniform float uFront;
uniform float uOpen;
uniform float uCut;
uniform float uHeat;
uniform float uXray;
uniform vec3 uHot;
uniform vec3 uBand;
uniform float uTime;
const float CRACK_Z = ${CRACK_Z.toFixed(3)};
const vec2 HALF = vec2(${(SHANK.w / 2).toFixed(3)}, ${(SHANK.d / 2).toFixed(3)});

float snapHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snapNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(snapHash(i), snapHash(i + vec2(1, 0)), u.x), mix(snapHash(i + vec2(0, 1)), snapHash(i + vec2(1, 1)), u.x), u.y);
}
`;

// After color_fragment: whitening, the crack, the fracture face, the x-ray bands.
const FRAG_COLOR = /* glsl */ `
float snapH = dot(vObj, uAxis);
float snapZ = vObj.z; // the as-drawn height: where the layer that fails is
vec3 snapN = normalize(vObjN);
bool snapFace = abs(snapN.z) > 0.97 && abs(snapZ - CRACK_Z) < 0.02;
float snapFrac = 0.0;
vec3 snapMilk = vec3(0.93, 0.92, 0.9);

// stress whitening around the failing layer, with crazes along it
float snapBand = exp(-pow((snapZ - CRACK_Z) / 1.1, 2.0));
float snapCraze = step(0.62, snapNoise(vec2(vObj.x * 1.6 + vObj.y * 1.6, snapZ * 9.0)));
float snapWhite = uStress * snapBand * (0.55 + 0.45 * snapNoise(vObj.xy * 2.5 + snapZ)) + uStress * snapCraze * snapBand * 0.5;
diffuseColor.rgb = mix(diffuseColor.rgb, snapMilk, clamp(snapWhite, 0.0, 0.85));

// the crack: a dark line along the layer, as far across as the front has got
float snapAcross = vObj.x;
float snapLine = 1.0 - smoothstep(0.03 + uOpen * 0.12, 0.08 + uOpen * 0.16, abs(snapZ - CRACK_Z));
snapLine *= step(snapAcross, uFront) * step(0.001, uOpen);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), snapLine);

if (snapFace) {
  // the fracture face: two walls, then 20% rectilinear infill with air between the lines
  snapFrac = 1.0;
  vec2 q = vObj.xy;
  float edge = min(HALF.x - abs(q.x), HALF.y - abs(q.y));
  float wall = 0.45;
  vec3 torn = mix(diffuseColor.rgb, snapMilk, 0.55);
  vec3 c;
  if (edge < wall * 2.0) {
    float bead = abs(fract(edge / wall) - 0.5) * 2.0;
    c = torn * (0.78 + 0.22 * bead);
  } else {
    float u = (q.x + q.y) * 0.70710678;
    float d = abs(fract(u / 2.25) - 0.5) * 2.25;
    float line = 1.0 - smoothstep(0.2, 0.26, d);
    c = mix(vec3(0.03, 0.028, 0.026), torn * (0.82 + 0.18 * snapNoise(q * 9.0)), line);
  }
  // torn plastic: a speckle of white where the bond pulled out
  c = mix(c, snapMilk, step(0.82, snapNoise(q * 14.0)) * 0.35);
  diffuseColor.rgb = c;
}

// printing: from above you see the newest layer, solid, its infill lines catching the light
if (!gl_FrontFacing && uCut < 1e5) {
  vec3 a = abs(uAxis);
  vec2 q = a.y > 0.5 ? vObj.xz : (a.x > 0.5 ? vObj.yz : vObj.xy);
  float d = abs(fract((q.x + q.y) * 0.70710678 / 0.9) - 0.5);
  diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.05, 0.25, d);
}

// the x-ray: layers in two tones, four to a band, so you can see which way they stack
float snapBands = step(0.5, fract(snapH / (uLayer * 8.0)));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.55, uBand, 0.6), uXray * snapBands);
`;

const FRAG_ROUGH = /* glsl */ `
roughnessFactor = mix(roughnessFactor, 0.92, snapFrac);
roughnessFactor = mix(roughnessFactor, 0.75, clamp(snapWhite, 0.0, 1.0) * 0.6);
`;

// After normal_fragment_maps: the ridge of every layer, faded where it's finer than a pixel.
const FRAG_NORMAL = /* glsl */ `
if (snapFrac < 0.5) {
  float phase = snapH / uLayer * 6.2831853;
  float aa = clamp(1.6 - fwidth(phase) / 2.4, 0.0, 1.0);
  float side = 1.0 - abs(dot(normal, vAxisV));
  normal = normalize(normal + vAxisV * sin(phase) * 0.42 * side * aa);
} else {
  vec2 g = vec2(snapNoise(vObj.xy * 6.0), snapNoise(vObj.yx * 6.0 + 3.1)) - 0.5;
  normal = normalize(normal + vec3(g, 0.0) * 0.6);
}
`;

const FRAG_EMISSIVE = /* glsl */ `
float snapAbove = uCut - snapH;
float snapGlow = exp(-max(snapAbove, 0.0) / (uLayer * 3.0));
// the top of a part being printed is the layer just laid: it glows across, not only at its edge
if (!gl_FrontFacing && uCut < 1e5) snapGlow = 0.55;
totalEmissiveRadiance += uHot * snapGlow * uHeat * 2.2;
`;

const FRAG_CLIP = /* glsl */ `
if (dot(vObj, uAxis) > uCut) discard;
`;

export function makePlastic(colour: THREE.ColorRepresentation): {
  material: THREE.MeshPhysicalMaterial;
  uniforms: PlasticUniforms;
} {
  const uniforms: PlasticUniforms = {
    uAxis: { value: new THREE.Vector3(0, 0, 1) },
    uLayer: { value: 0.25 },
    uStress: { value: 0 },
    uFront: { value: -100 },
    uOpen: { value: 0 },
    uCut: { value: 1e6 },
    uHeat: { value: 0 },
    uXray: { value: 0 },
    uHot: { value: new THREE.Color('#ff6a1a') },
    uBand: { value: new THREE.Color('#ffffff') },
    uTime: { value: 0 },
  };
  const material = new THREE.MeshPhysicalMaterial({
    color: colour,
    roughness: 0.38,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5,
    sheen: 0.08,
    sheenRoughness: 0.6,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_DECL}`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>\n${FRAG_CLIP}`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${FRAG_EMISSIVE}`,
      );
  };
  // Every hook shares one program; each keeps its own uniforms.
  material.customProgramCacheKey = () => 'snap-plastic';
  return { material, uniforms };
}
