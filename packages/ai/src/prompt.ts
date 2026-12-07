/**
 * The one prompt every provider sends. The system text never changes between parts (so a
 * provider can cache it); everything about this part goes in the user turn.
 */
import { VIEW_NAMES, viewBasis, type Vec3, type ViewName } from '@layerwise/core';
import type { GeometrySummary, Locale, RecogniseInput, RenderedView } from './types';

export const SYSTEM_PROMPT = `You look at a part someone wants to 3D print (FDM) and say what it is and how it will be used. A geometry engine picks the print orientation; you only tell it what the part is for. The user checks and edits everything you say.

The part's frame: millimetres, +Z up as the file was exported, the front faces -Y, right is +X. You get up to seven views (the six sides and one three-quarter view from front-right-top) and a short geometry summary. Every view is drawn to scale with the part centred; the line before each image says which view it is and which axes point right and up on screen.

Return:
- object: what the part most likely is, in a few words, in the user's language.
- confidence: 0 to 1, how sure you are of the object and its loads together. Use less than 0.6 when you are guessing; the app then asks the user instead of filling anything in. A confident wrong answer does more harm than an honest low one.
- loads: up to 3 forces the part carries in use. direction is the unit vector of the force acting on the part (a shelf pressing down on a bracket is {"x":0,"y":0,"z":-1}). applied_at is where it acts, as fractions of the part's bounding box (0 = minimum, 1 = maximum on each axis), read off the views. where names that place in a few words, in the user's language. type is the main kind of stress the force causes. Leave loads empty for decorative parts or when you cannot tell.
- cosmetic_faces: the sides people see once the part is in use (top, bottom, front, back, left, right). Empty when looks do not matter.
- functional_features: holes, slots, clips, threads, snap fits and the like, a few words each.
- environment_guess: indoors, outdoors (sun and rain), hot (a car, near a motor), flexes (it bends in use), or unknown.
- suggested_goal: strength, looks, speed, material (least material) or balanced.
- suggested_material: PLA, PETG, ASA, ABS, TPU, PA (nylon), PC, a carbon-fibre blend (PLA-CF, PETG-CF, PA-CF) only when stiffness matters, or unknown.
- questions: up to 3 short questions whose answers would change how to print it, in the user's language. Ask about what the views cannot show (how heavy the load is, whether it sits in the sun), not about what they already show.

Use only what the views and the numbers show. Do not invent brands, names or dimensions.`;

const LANGUAGE: Record<Locale, string> = {
  en: 'English',
  pt: 'European Portuguese, addressing the user as «tu»',
};

const AXES: readonly [Vec3, string][] = [
  [[1, 0, 0], '+X'],
  [[-1, 0, 0], '-X'],
  [[0, 1, 0], '+Y'],
  [[0, -1, 0], '-Y'],
  [[0, 0, 1], '+Z'],
  [[0, 0, -1], '-Z'],
];

function axisName(v: Vec3): string | null {
  for (const [axis, name] of AXES) {
    if (axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2] > 0.999) return name;
  }
  return null;
}

/** "front: seen from -Y; screen right is +X, screen up is +Z". */
export function describeView(name: ViewName): string {
  if (name === 'iso') {
    return 'iso: three-quarter view from front-right-top (from +X, -Y, +Z); +Z points up on screen';
  }
  const b = viewBasis(name);
  return `${name}: seen from ${axisName(b.from)}; screen right is ${axisName(b.right)}, screen up is ${axisName(b.up)}`;
}

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));
const fmtVec = (v: Vec3) => `(${v.map(fmt).join(', ')})`;

export function describeGeometry(g: GeometrySummary): string {
  const lines = [
    `Size: ${fmt(g.sizeMm[0])} x ${fmt(g.sizeMm[1])} x ${fmt(g.sizeMm[2])} mm (X x Y x Z)`,
    g.closed
      ? `Volume: ${fmt(g.volumeCm3)} cm3; surface: ${fmt(g.surfaceAreaCm2)} cm2`
      : `Surface: ${fmt(g.surfaceAreaCm2)} cm2 (the mesh is open, so no reliable volume)`,
    `Bodies: ${g.shells}; triangles: ${g.triangles}`,
    `Centre of mass (bounding-box fractions): ${fmtVec(g.centerOfMass)}`,
  ];
  if (g.flatFaces.length > 0) {
    lines.push(
      `Largest flat faces (outward normal, area mm2): ${g.flatFaces
        .map((f) => `${fmtVec(f.normal)} ${f.areaMm2}`)
        .join('; ')}`,
    );
  }
  return lines.join('\n');
}

export type PromptPart = { type: 'text'; text: string } | { type: 'image'; view: RenderedView };

export interface Prompt {
  system: string;
  /** The user turn, in order: text, then each view after its own label. */
  parts: PromptPart[];
}

/** Views in a fixed order, whatever order the renderer produced them in. */
const ordered = (views: readonly RenderedView[]): RenderedView[] =>
  [...views].sort((a, b) => VIEW_NAMES.indexOf(a.name) - VIEW_NAMES.indexOf(b.name));

export function buildPrompt(input: RecogniseInput): Prompt {
  const parts: PromptPart[] = [
    {
      type: 'text',
      text: `Write object, where and questions in ${LANGUAGE[input.locale]}.\n\n${describeGeometry(input.geometry)}`,
    },
  ];
  for (const view of ordered(input.views)) {
    parts.push({ type: 'text', text: describeView(view.name) });
    parts.push({ type: 'image', view });
  }
  return { system: SYSTEM_PROMPT, parts };
}
