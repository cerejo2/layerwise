/**
 * A recipe: a part described as a list of simple solids, each added, cut away or kept as the
 * overlap, in order. It is what Claude writes when it makes a part in the chat (WORKFLOW §3.5),
 * small enough to travel inside a link, and built here with Manifold the same way in the MCP
 * server and in the app's engine worker.
 *
 * Units are millimetres, angles degrees. Boxes, cylinders and spheres are centred on their own
 * origin; a cylinder stands along Z. Profiles (extrude, revolve) are drawn in their own XY plane.
 * Each solid is turned (X, then Y, then Z), then moved by `at`, then repeated, then mirrored.
 */
import { decodeUtf8, encodeUtf8 } from '@layerwise/core';
import type { Manifold } from 'manifold-3d';
import type { ManifoldWasm } from './cut';

export type Vec3Tuple = [number, number, number];
export type Point2 = [number, number];

export const RECIPE_VERSION = 1;
/** Largest size or distance in a recipe, mm. */
export const RECIPE_MAX_MM = 1000;
/** Smallest size, mm: below a nozzle's width nothing prints anyway. */
export const RECIPE_MIN_MM = 0.1;
export const MAX_STEPS = 200;
/** Solids once repeats and mirrors are counted. */
export const MAX_SOLIDS = 500;
const MAX_REPEAT = 100;
const MAX_POINTS = 500;
const MAX_NAME = 80;

/** add: union. cut: take it away. keep: only what overlaps it stays. */
export type RecipeOp = 'add' | 'cut' | 'keep';

interface StepBase {
  op?: RecipeOp;
  /** Degrees about X, then Y, then Z, about the solid's own origin. */
  rotate?: Vec3Tuple;
  /** Where the solid's origin goes, mm. */
  at?: Vec3Tuple;
  /** More copies, each `step` further on. `count` includes the first. */
  repeat?: { count: number; step: Vec3Tuple };
  /** Also a mirror copy across the plane through the origin normal to this axis. */
  mirror?: 'x' | 'y' | 'z';
}

export type RecipeStep = StepBase &
  (
    | { shape: 'box'; size: Vec3Tuple; /** Radius of the four upright edges, mm. */ round?: number }
    | {
        shape: 'cylinder';
        diameter: number;
        height: number;
        /** A cone: the top's diameter. */ top_diameter?: number;
      }
    | { shape: 'sphere'; diameter: number }
    | { shape: 'extrude'; points: Point2[]; height: number }
    | {
        shape: 'revolve';
        /** [distance from the axis, height] */ points: Point2[];
        degrees?: number;
      }
  );

export interface Recipe {
  v: typeof RECIPE_VERSION;
  name: string;
  steps: RecipeStep[];
}

export interface RecipeIssue {
  level: 'error' | 'warning';
  /** Index of the step, when the issue is about one. */
  step?: number;
  code: string;
  /** For the model that wrote the recipe; the app shows its own words. */
  message: string;
}

export type RecipeCheck =
  { ok: true; issues: RecipeIssue[]; recipe: Recipe } | { ok: false; issues: RecipeIssue[] };

const SHAPES = ['box', 'cylinder', 'sphere', 'extrude', 'revolve'] as const;
const OPS: readonly RecipeOp[] = ['add', 'cut', 'keep'];

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isSize = (v: unknown) => isNum(v) && v >= RECIPE_MIN_MM && v <= RECIPE_MAX_MM;
const isCoord = (v: unknown) => isNum(v) && Math.abs(v) <= RECIPE_MAX_MM;
const isVec = (v: unknown, each: (x: unknown) => boolean) =>
  Array.isArray(v) && v.length === 3 && v.every(each);

function polygonArea(points: Point2[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

function solidsIn(s: Record<string, unknown>): number {
  const r = isObj(s.repeat) && isNum(s.repeat.count) ? Math.max(1, Math.floor(s.repeat.count)) : 1;
  return s.mirror ? r * 2 : r;
}

/** Checks a recipe as it arrives (from a tool call or a link), before anything is built. */
export function checkRecipe(input: unknown): RecipeCheck {
  const issues: RecipeIssue[] = [];
  const err = (code: string, message: string, step?: number) =>
    issues.push({ level: 'error', code, message, ...(step === undefined ? {} : { step }) });

  if (!isObj(input)) {
    err('notRecipe', 'A recipe is an object with v, name and steps.');
    return { ok: false, issues };
  }
  if (input.v !== RECIPE_VERSION) err('version', `v must be ${RECIPE_VERSION}.`);
  if (typeof input.name !== 'string' || input.name.trim() === '' || input.name.length > MAX_NAME)
    err('name', `name is the part's name, 1 to ${MAX_NAME} characters.`);
  const steps = Array.isArray(input.steps) ? input.steps : [];
  if (steps.length === 0) err('noSteps', 'steps needs at least one solid.');
  if (steps.length > MAX_STEPS) err('tooManySteps', `At most ${MAX_STEPS} steps.`);

  let solids = 0;
  steps.forEach((raw: unknown, i) => {
    if (!isObj(raw)) {
      err('step', 'Each step is an object with a shape.', i);
      return;
    }
    const s = raw;
    solids += solidsIn(s);
    if (!SHAPES.includes(s.shape as (typeof SHAPES)[number])) {
      err('shape', `shape must be one of ${SHAPES.join(', ')}.`, i);
      return;
    }
    if (s.op !== undefined && !OPS.includes(s.op as RecipeOp))
      err('op', 'op is add, cut or keep.', i);
    else if (i === 0 && s.op !== undefined && s.op !== 'add')
      err('firstStep', 'The first step adds a solid: there is nothing to cut or keep yet.', i);
    if (s.rotate !== undefined && !isVec(s.rotate, (v) => isNum(v) && Math.abs(v) <= 360))
      err('rotate', 'rotate is [x, y, z] in degrees, each within ±360.', i);
    if (s.at !== undefined && !isVec(s.at, isCoord))
      err('at', `at is [x, y, z] in mm, each within ±${RECIPE_MAX_MM}.`, i);
    if (s.mirror !== undefined && !['x', 'y', 'z'].includes(s.mirror as string))
      err('mirror', 'mirror is x, y or z.', i);
    if (s.repeat !== undefined) {
      const r = s.repeat;
      if (
        !isObj(r) ||
        !Number.isInteger(r.count) ||
        (r.count as number) < 2 ||
        (r.count as number) > MAX_REPEAT ||
        !isVec(r.step, isCoord)
      )
        err('repeat', `repeat is { count: 2 to ${MAX_REPEAT}, step: [x, y, z] in mm }.`, i);
    }

    switch (s.shape) {
      case 'box':
        if (!isVec(s.size, isSize))
          err('size', `size is [x, y, z] in mm, each ${RECIPE_MIN_MM} to ${RECIPE_MAX_MM}.`, i);
        else if (s.round !== undefined) {
          const [x, y] = s.size as Vec3Tuple;
          if (!isNum(s.round) || s.round < 0 || s.round * 2 >= Math.min(x, y))
            err(
              'round',
              'round is the radius of the upright edges, under half the smaller side.',
              i,
            );
        }
        break;
      case 'cylinder':
        if (!isSize(s.diameter)) err('diameter', 'diameter is in mm, more than 0.1.', i);
        if (!isSize(s.height)) err('height', 'height is in mm, more than 0.1.', i);
        if (
          s.top_diameter !== undefined &&
          !(isNum(s.top_diameter) && s.top_diameter >= 0 && s.top_diameter <= RECIPE_MAX_MM)
        )
          err('top_diameter', 'top_diameter is in mm, 0 for a point.', i);
        break;
      case 'sphere':
        if (!isSize(s.diameter)) err('diameter', 'diameter is in mm, more than 0.1.', i);
        break;
      case 'extrude':
      case 'revolve': {
        const pts = s.points;
        const okPts =
          Array.isArray(pts) &&
          pts.length >= 3 &&
          pts.length <= MAX_POINTS &&
          pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(isCoord));
        if (!okPts || Math.abs(polygonArea(pts as Point2[])) < RECIPE_MIN_MM ** 2)
          err(
            'points',
            `points is a closed outline of 3 to ${MAX_POINTS} [x, y] corners, in mm, with an area.`,
            i,
          );
        else if (s.shape === 'revolve' && (pts as Point2[]).some(([r]) => r < 0))
          err(
            'points',
            'A revolve outline stays on the positive side: [distance from the axis ≥ 0, height].',
            i,
          );
        if (s.shape === 'extrude' && !isSize(s.height))
          err('height', 'height is in mm, more than 0.1.', i);
        if (
          s.shape === 'revolve' &&
          s.degrees !== undefined &&
          !(isNum(s.degrees) && s.degrees > 0 && s.degrees <= 360)
        )
          err('degrees', 'degrees is more than 0 and at most 360.', i);
        break;
      }
    }
  });
  if (solids > MAX_SOLIDS)
    err(
      'tooManySolids',
      `At most ${MAX_SOLIDS} solids, counting repeats and mirrors (this has ${solids}).`,
    );

  return issues.length === 0
    ? { ok: true, issues, recipe: input as unknown as Recipe }
    : { ok: false, issues };
}

// --- The link ------------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += B64[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) n = (n << 6) | (k < chunk.length ? B64.indexOf(chunk[k]) : 0);
    out.push((n >> 16) & 255);
    if (chunk.length > 2) out.push((n >> 8) & 255);
    if (chunk.length > 3) out.push(n & 255);
  }
  return Uint8Array.from(out);
}

/** The recipe as URL-safe text. */
export function encodeRecipe(recipe: Recipe): string {
  return toBase64Url(encodeUtf8(JSON.stringify(recipe)));
}

/** Whatever JSON the text holds (check it with checkRecipe), or null. */
export function decodeRecipe(text: string): unknown {
  const bytes = fromBase64Url(text);
  if (!bytes) return null;
  try {
    return JSON.parse(decodeUtf8(bytes)) as unknown;
  } catch {
    return null;
  }
}

const LINK_KEY = '#make=';

/** The app's address with the recipe in the hash, so it never reaches a server. */
export function recipeLink(appUrl: string, recipe: Recipe): string {
  return `${appUrl.replace(/#.*$/, '')}${LINK_KEY}${encodeRecipe(recipe)}`;
}

/** The checked recipe in a location hash, or null when there is none or it doesn't check out. */
export function readRecipeLink(hash: string): Recipe | null {
  if (!hash.startsWith(LINK_KEY)) return null;
  const c = checkRecipe(decodeRecipe(hash.slice(LINK_KEY.length)));
  return c.ok ? c.recipe : null;
}

// --- Building ------------------------------------------------------------------------------

export interface BuiltRecipe {
  /** Triangle soup, mm, the recipe's own frame. Empty when nothing is left. */
  positions: Float32Array;
  volume: number;
  /** Bounding box size, mm. */
  size: Vec3Tuple;
  min: Vec3Tuple;
  /** Separate solids: more than one means pieces that don't touch. */
  bodies: number;
  triangles: number;
  issues: RecipeIssue[];
}

/** Segments around a circle: edges about 0.5 mm long, 24 to 128 of them. */
const segmentsFor = (diameter: number) =>
  Math.min(128, Math.max(24, 4 * Math.ceil((Math.PI * diameter) / 0.5 / 4)));

function roundedRect(x: number, y: number, r: number): Point2[] {
  const pts: Point2[] = [];
  const per = Math.max(4, segmentsFor(2 * r) / 4);
  const corners: Point2[] = [
    [x / 2 - r, y / 2 - r],
    [-x / 2 + r, y / 2 - r],
    [-x / 2 + r, -y / 2 + r],
    [x / 2 - r, -y / 2 + r],
  ];
  corners.forEach(([cx, cy], k) => {
    for (let j = 0; j <= per; j++) {
      const a = ((k + j / per) * Math.PI) / 2;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  });
  return pts;
}

/** Counter-clockwise, as Manifold wants its outlines. */
const ccw = (pts: Point2[]): Point2[] => (polygonArea(pts) < 0 ? [...pts].reverse() : pts);

/**
 * Builds a recipe that passed checkRecipe. Never throws for a checked recipe: what can still go
 * wrong (nothing left, pieces that don't touch, too big) comes back as issues.
 */
export function buildRecipe(wasm: ManifoldWasm, recipe: Recipe): BuiltRecipe {
  const { Manifold } = wasm;
  const made: Manifold[] = [];
  const keep = <T extends Manifold>(m: T): T => {
    made.push(m);
    return m;
  };

  const solid = (s: RecipeStep): Manifold => {
    switch (s.shape) {
      case 'box':
        return s.round
          ? keep(
              keep(
                Manifold.extrude([roundedRect(s.size[0], s.size[1], s.round)], s.size[2]),
              ).translate([0, 0, -s.size[2] / 2]),
            )
          : keep(Manifold.cube(s.size, true));
      case 'cylinder': {
        const d = Math.max(s.diameter, s.top_diameter ?? 0);
        return keep(
          Manifold.cylinder(
            s.height,
            s.diameter / 2,
            (s.top_diameter ?? s.diameter) / 2,
            segmentsFor(d),
            true,
          ),
        );
      }
      case 'sphere':
        return keep(Manifold.sphere(s.diameter / 2, segmentsFor(s.diameter)));
      case 'extrude':
        return keep(Manifold.extrude([ccw(s.points)], s.height));
      case 'revolve': {
        const r = Math.max(...s.points.map(([x]) => x));
        return keep(Manifold.revolve([ccw(s.points)], segmentsFor(2 * r), s.degrees ?? 360));
      }
    }
  };

  const placed = (s: RecipeStep): Manifold => {
    let m = solid(s);
    if (s.rotate) m = keep(m.rotate(s.rotate));
    if (s.at) m = keep(m.translate(s.at));
    const copies = [m];
    if (s.repeat)
      for (let k = 1; k < s.repeat.count; k++)
        copies.push(keep(m.translate(s.repeat.step.map((v) => v * k) as Vec3Tuple)));
    if (s.mirror) {
      const n: Vec3Tuple = [
        s.mirror === 'x' ? 1 : 0,
        s.mirror === 'y' ? 1 : 0,
        s.mirror === 'z' ? 1 : 0,
      ];
      for (const c of [...copies]) copies.push(keep(c.mirror(n)));
    }
    return copies.length === 1 ? m : keep(Manifold.union(copies));
  };

  let part: Manifold | null = null;
  for (const s of recipe.steps) {
    const m = placed(s);
    const op = s.op ?? 'add';
    if (!part) part = m;
    else if (op === 'add') part = keep(part.add(m));
    else if (op === 'cut') part = keep(part.subtract(m));
    else part = keep(part.intersect(m));
  }

  const issues: RecipeIssue[] = [];
  const empty = !part || part.isEmpty() || part.volume() < RECIPE_MIN_MM ** 3;
  let out: BuiltRecipe;
  if (empty || !part) {
    issues.push({
      level: 'error',
      code: 'empty',
      message: 'Nothing is left: the cuts take away every solid.',
    });
    out = {
      positions: new Float32Array(0),
      volume: 0,
      size: [0, 0, 0],
      min: [0, 0, 0],
      bodies: 0,
      triangles: 0,
      issues,
    };
  } else {
    const box = part.boundingBox();
    const min = [box.min[0], box.min[1], box.min[2]] as Vec3Tuple;
    const size = [0, 1, 2].map((k) => +(box.max[k] - box.min[k]).toFixed(6)) as Vec3Tuple;
    const pieces = part.decompose();
    made.push(...pieces);
    const bodies = pieces.length;
    if (bodies > 1)
      issues.push({
        level: 'warning',
        code: 'pieces',
        message: `${bodies} separate solids that don't touch. If they should be one part, overlap them a little.`,
      });
    if (size.some((v) => v > RECIPE_MAX_MM))
      issues.push({
        level: 'error',
        code: 'tooBig',
        message: `Over ${RECIPE_MAX_MM} mm on a side.`,
      });
    const mesh = part.getMesh();
    const V = mesh.vertProperties;
    const np = mesh.numProp;
    const tv = mesh.triVerts;
    const positions = new Float32Array(tv.length * 3);
    for (let i = 0; i < tv.length; i++)
      for (let k = 0; k < 3; k++) positions[i * 3 + k] = V[tv[i] * np + k];
    out = { positions, volume: part.volume(), size, min, bodies, triangles: tv.length / 3, issues };
  }
  for (const m of new Set(made)) m.delete();
  return out;
}
