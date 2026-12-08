/**
 * What the tools do, without MCP: read a part from disk or build one from a recipe, search it,
 * recommend settings, split it and write the files, the same way the app's engine worker does.
 * Everything stays on this computer; nothing here opens a network connection.
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import {
  analyse,
  describePose,
  evaluate,
  faceRegions,
  fitsBed,
  halvesSupport,
  loadMeshFile,
  maskFromRegions,
  neckCuts,
  orient,
  pieceRegions,
  placeLoad,
  planBedSplit,
  rank,
  regionsFacing,
  repairMesh,
  wantsSupportSplit,
  type Analysis,
  type Bed,
  type FaceRegions,
  type Goal,
  type HalfSpace,
  type Load,
  type Mesh,
  type Metrics,
  type OrientResult,
  type PlacedLoad,
  type PoseDescription,
  type RankedOption,
  type RepairReport,
  type Side,
  type SplitPlan,
  type Vec3,
} from '@layerwise/core';
import {
  buildRecipe,
  cutPart,
  encodeRecipe,
  loadManifold,
  maskFor,
  type BuiltRecipe,
  type CutResult,
  type Recipe,
} from '@layerwise/cut';
import { layoutRow, onBed, placeForPrint, printStl, writeSlicer3mf } from '@layerwise/export';
import {
  DEFAULT_PRINTER,
  PRICE_PER_KG,
  estimatePrint,
  goalWeights,
  overhangDegFor,
  recommendSettings,
  type Estimate,
  type MaterialId,
  type SettingsAdvice,
} from '@layerwise/materials';

/** What the app asks before it searches. The chat fills these in, the way the AI card does. */
export interface Answers {
  goal: Goal;
  material: MaterialId;
  bed: Bed;
  /**
   * Forces on the part, in its own frame: which way each pushes and, if known, where, as
   * fractions of the bounding box (0 = min, 1 = max on each axis).
   */
  loads: { direction: Vec3; at: Vec3 | null }[];
  /** Sides of the part, as loaded, that must look good. */
  cosmeticSides: Side[];
}

export const DEFAULT_ANSWERS: Omit<Answers, 'goal'> = {
  material: 'PLA',
  bed: DEFAULT_PRINTER.bed,
  loads: [],
  cosmeticSides: [],
};

const EXTENSIONS = ['.stl', '.obj', '.3mf'];
/** Bigger than any part a hobby printer takes; keeps a wrong path from filling the memory. */
const MAX_BYTES = 500 * 1024 * 1024;

export interface LoadedPart {
  path: string;
  name: string;
  format: string;
  objects: number;
  analysis: Analysis;
  report: RepairReport;
  regions: FaceRegions;
}

const parts = new Map<string, { key: string; part: LoadedPart }>();
const searches = new Map<string, OrientResult>();
const inflateRaw = async (data: Uint8Array) => new Uint8Array(inflateRawSync(data));

/** Parts made from a recipe have this instead of a path. */
export const MADE_PREFIX = 'made:';
/** How many made parts are kept, newest last. */
const MAX_MADE = 50;
const made = new Map<string, LoadedPart>();

function analysed(
  path: string,
  name: string,
  format: string,
  objects: number,
  mesh: Mesh,
): LoadedPart {
  const { mesh: fixed, report } = repairMesh(mesh);
  const analysis = analyse(fixed);
  return { path, name, format, objects, analysis, report, regions: faceRegions(analysis) };
}

/** FNV-1a, enough to tell recipes apart. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface MadeOutcome {
  /** "made:…", to pass as the path to the other tools. Null when the build has errors. */
  id: string | null;
  built: BuiltRecipe;
  part: LoadedPart | null;
}

/** Builds a checked recipe with Manifold and keeps the part for the other tools. */
export async function makePart(recipe: Recipe): Promise<MadeOutcome> {
  const built = buildRecipe(await loadManifold(), recipe);
  if (built.issues.some((i) => i.level === 'error')) return { id: null, built, part: null };
  const id = `${MADE_PREFIX}${hash(encodeRecipe(recipe))}`;
  const part =
    made.get(id) ??
    analysed(id, recipe.name, 'recipe', built.bodies, { positions: built.positions });
  made.delete(id);
  made.set(id, part);
  if (made.size > MAX_MADE) made.delete(made.keys().next().value as string);
  return { id, built, part };
}

/** Reads, repairs and analyses a part, once per version of the file; or a part made earlier. */
export async function loadPart(path: string): Promise<LoadedPart> {
  if (path.startsWith(MADE_PREFIX)) {
    const m = made.get(path);
    if (!m) throw new Error(`I no longer have ${path}: call make_part again with its recipe`);
    return m;
  }
  const full = resolve(path);
  const ext = extname(full).toLowerCase();
  if (!EXTENSIONS.includes(ext))
    throw new Error(`I read STL, OBJ and 3MF files; "${basename(full)}" is none of them`);
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw new Error(`There is no file at ${full}`);
  if (info.size > MAX_BYTES) throw new Error(`${basename(full)} is over 500 MB`);
  const key = `${info.size}:${info.mtimeMs}`;
  const cached = parts.get(full);
  if (cached?.key === key) return cached.part;

  const bytes = new Uint8Array(await readFile(full));
  const { mesh, format, objects } = await loadMeshFile(basename(full), bytes, inflateRaw);
  const part = analysed(full, basename(full, ext), format, objects, mesh);
  parts.set(full, { key, part });
  for (const k of searches.keys()) if (k.startsWith(`${full}|`)) searches.delete(k);
  return part;
}

/** The forces put on real faces, as the app does with the AI's hints. */
function placeLoads(part: LoadedPart, answers: Answers): PlacedLoad[] {
  return answers.loads
    .map((l) => placeLoad(part.analysis, part.regions, { direction: l.direction, at: l.at }))
    .filter((p): p is PlacedLoad => p !== null);
}

function cosmeticMask(part: LoadedPart, answers: Answers): Uint8Array | undefined {
  if (answers.cosmeticSides.length === 0) return undefined;
  const ids = regionsFacing(part.analysis, part.regions, answers.cosmeticSides);
  return ids.length > 0 ? maskFromRegions(part.regions, ids) : undefined;
}

export interface PosePlan {
  advice: SettingsAdvice;
  estimate: Estimate;
}

export function planFor(
  metrics: Metrics,
  body: { volume: number; surfaceArea: number },
  answers: Answers,
): PosePlan {
  const printer = { ...DEFAULT_PRINTER, bed: answers.bed };
  const advice = recommendSettings({
    goal: answers.goal,
    material: answers.material,
    printer,
    environment: null,
    metrics,
    partVolume: body.volume,
  });
  const estimate = estimatePrint({
    volume: body.volume,
    surfaceArea: body.surfaceArea,
    metrics,
    advice,
    material: answers.material,
    printer,
    pricePerKg: PRICE_PER_KG[answers.material],
  });
  return { advice, estimate };
}

export interface Option {
  rank: number;
  down: Vec3;
  pose: PoseDescription;
  metrics: Metrics;
  reasons: RankedOption['reasons'];
  fits: boolean;
  plan: PosePlan;
}

export interface Orientation {
  part: LoadedPart;
  answers: Answers;
  loads: PlacedLoad[];
  /** Up to three poses, best first, at least 20° apart. */
  options: Option[];
  /** The pose as loaded, for comparison. */
  asLoaded: { metrics: Metrics; plan: PosePlan };
  /** False when no pose fits the bed: the part needs splitting. */
  fits: boolean;
  poses: number;
  elapsedMs: number;
}

/** The search and the top three for a goal, as the results screen shows them. */
export async function orientPart(path: string, answers: Answers): Promise<Orientation> {
  const part = await loadPart(path);
  const loads = placeLoads(part, answers);
  const mask = cosmeticMask(part, answers);
  const key = `${part.path}|${answers.material}|${JSON.stringify(loads.map((l) => l.direction))}|${answers.cosmeticSides.join(',')}`;
  let result = searches.get(key);
  if (!result) {
    result = orient(part.analysis, {
      overhangAngleDeg: overhangDegFor(answers.material),
      loads: loads.map((l): Load => ({ direction: l.direction })),
      cosmeticMask: mask,
    });
    searches.set(key, result);
  }
  const ranked = rank(result, answers.goal, {
    weights: goalWeights(answers.goal, answers.material),
    bed: answers.bed,
  });
  const body = { volume: part.analysis.volume, surfaceArea: part.analysis.surfaceArea };
  const baseline = result.evaluations[result.baselineIndex];
  return {
    part,
    answers,
    loads,
    options: ranked.options.map((o, i) => ({
      rank: i + 1,
      down: o.evaluation.down,
      pose: o.pose,
      metrics: o.evaluation.metrics,
      reasons: o.reasons,
      fits: fitsBed(o.evaluation.metrics, answers.bed),
      plan: planFor(o.evaluation.metrics, body, answers),
    })),
    asLoaded: { metrics: baseline.metrics, plan: planFor(baseline.metrics, body, answers) },
    fits: ranked.fits,
    poses: result.evaluations.length,
    elapsedMs: result.elapsedMs,
  };
}

export interface Piece {
  positions: Float32Array;
  volume: number;
  surfaceArea: number;
  down: Vec3;
  pose: PoseDescription;
  metrics: Metrics;
  fits: boolean;
  plan: PosePlan;
}

export interface DowelPlate {
  diameter: number;
  length: number;
  count: number;
  /** One dowel lying on its flat. */
  positions: Float32Array;
  plan: PosePlan;
}

export interface Split {
  reason: 'bed' | 'support';
  pieces: Piece[];
  cuts: number;
  dowels: DowelPlate[];
  /** Cuts with no room for a dowel: glued. */
  glueOnly: number;
  /** Support of the pieces together, and of the whole part in its best pose, mm³. */
  support: number;
  wholeSupport: number;
}

export type SplitOutcome =
  | { kind: 'split'; split: Split }
  /** It fits and doesn't take much support: nothing to cut. */
  | { kind: 'notNeeded'; wholeSupport: number }
  /** It needs cutting, but no plan of up to 3 pieces works. */
  | { kind: 'none'; reason: 'bed' | 'support' };

const inside = (region: readonly HalfSpace[], p: Vec3): boolean =>
  region.every((h) => {
    const d = p[0] * h.normal[0] + p[1] * h.normal[1] + p[2] * h.normal[2];
    return h.below ? d < h.offset : d > h.offset;
  });

/**
 * Cuts a part that doesn't fit the bed, or one whose best pose takes over a quarter of its
 * volume in support (kept only when the pieces need half the support or less), as the app does.
 */
export async function splitPart(path: string, answers: Answers): Promise<SplitOutcome> {
  const o = await orientPart(path, answers);
  const { part } = o;
  const best = o.options[0];
  const wholeSupport = best?.metrics.supportVolume ?? 0;
  const reason: 'bed' | 'support' | null = !o.fits
    ? 'bed'
    : wantsSupportSplit(wholeSupport, part.analysis.volume)
      ? 'support'
      : null;
  if (!reason) return { kind: 'notNeeded', wholeSupport };

  const mask = cosmeticMask(part, answers);
  const planOpts = { loadPoints: o.loads.map((l) => l.point), cosmeticMask: mask };
  let plans: SplitPlan[];
  if (reason === 'bed') {
    const plan = planBedSplit(part.analysis, { ...planOpts, bed: answers.bed });
    plans = plan && plan.cuts.length > 0 ? [plan] : [];
  } else plans = neckCuts(part.analysis, planOpts, 3);
  if (plans.length === 0) return { kind: 'none', reason };

  const wasm = await loadManifold();
  const searched = plans.map((plan) => {
    const cut = cutPart(wasm, part.analysis.positions, plan);
    const pieces = searchPieces(plan, cut, o, mask);
    return { plan, cut, pieces, support: pieces.reduce((s, p) => s + p.metrics.supportVolume, 0) };
  });
  const usable =
    reason === 'bed'
      ? searched
      : searched.filter((s) =>
          halvesSupport(
            wholeSupport,
            s.pieces.map((p) => p.metrics.supportVolume),
          ),
        );
  if (usable.length === 0) return { kind: 'none', reason };
  const chosen = usable.reduce((b, s) => (s.support < b.support ? s : b));
  return {
    kind: 'split',
    split: {
      reason,
      pieces: chosen.pieces,
      cuts: chosen.plan.cuts.length,
      dowels: chosen.cut.dowels.map((d) => {
        // Lying on its flat, as it prints.
        const a = analyse({ positions: d.positions });
        const metrics = evaluate(a, [0, 0, -1], {
          overhangAngleDeg: overhangDegFor(answers.material),
        });
        return {
          diameter: d.diameter,
          length: d.length,
          count: d.count,
          positions: d.positions,
          plan: planFor(metrics, { volume: a.volume, surfaceArea: a.surfaceArea }, answers),
        };
      }),
      glueOnly: chosen.cut.joints.filter((j) => j.diameter === 0).length,
      support: chosen.support,
      wholeSupport,
    },
  };
}

function searchPieces(
  plan: SplitPlan,
  cut: CutResult,
  o: Orientation,
  mask: Uint8Array | undefined,
): Piece[] {
  const regions = pieceRegions(plan);
  const { answers } = o;
  const weights = goalWeights(answers.goal, answers.material);
  return cut.pieces.map((p) => {
    const a = analyse({ positions: p.positions });
    const own = mask ? maskFor(p, mask) : undefined;
    const loads = o.loads
      .filter((l) => inside(regions[p.region], l.point))
      .map((l) => ({ direction: l.direction }));
    const found = orient(a, {
      overhangAngleDeg: overhangDegFor(answers.material),
      loads,
      cosmeticMask: own?.some(Boolean) ? own : undefined,
    });
    const r = rank(found, answers.goal, { weights, bed: answers.bed, count: 1 });
    const best = r.options[0]?.evaluation ?? found.evaluations[found.baselineIndex];
    const baseline = found.evaluations[found.baselineIndex].down;
    return {
      positions: p.positions,
      volume: a.volume,
      surfaceArea: a.surfaceArea,
      down: best.down,
      pose: describePose(best.down, baseline),
      metrics: best.metrics,
      fits: fitsBed(best.metrics, answers.bed),
      plan: planFor(best.metrics, { volume: a.volume, surfaceArea: a.surfaceArea }, answers),
    };
  });
}

/** The gap between copies on one plate, mm, as in the app. */
const COPY_GAP = 6;

export interface Written {
  path: string;
  bytes: number;
  what: string;
}

export interface ExportJob {
  format: '3mf' | 'stl';
  /** Written next to the part unless given. */
  folder?: string;
  /** Filled in by the caller: a sheet per STL (the settings in plain text). */
  sheet?: (label: string, plan: PosePlan) => Uint8Array;
}

/** Next to the file; a part made from a recipe has no file, so it goes to ~/Layerwise. */
export function defaultFolder(part: LoadedPart): string {
  return part.path.startsWith(MADE_PREFIX) ? join(homedir(), 'Layerwise') : dirname(part.path);
}

/** A part's name as a file name on any system. */
const fileStem = (name: string) =>
  [...name]
    .map((c) => (c.charCodeAt(0) < 32 ? '-' : c))
    .join('')
    .replace(/[<>:"/\\|?*]+/g, '-')
    .trim() || 'part';

/** Never overwrites: "hook-layerwise.3mf", then "hook-layerwise-2.3mf", and so on. */
async function freePath(path: string): Promise<string> {
  const ext = extname(path);
  const stem = path.slice(0, -ext.length);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? path : `${stem}-${n}${ext}`;
    if (!(await stat(candidate).catch(() => null))) return candidate;
  }
}

interface Target {
  file: string;
  label: string;
  mesh: Mesh;
  down: Vec3;
  plan: PosePlan;
  copies: number;
}

async function writeTargets(
  part: LoadedPart,
  targets: Target[],
  job: ExportJob,
  bed: Bed,
): Promise<Written[]> {
  const folder = job.folder ? resolve(job.folder) : defaultFolder(part);
  await mkdir(folder, { recursive: true });
  const out: Written[] = [];
  for (const tg of targets) {
    const turned = placeForPrint(tg.mesh, tg.down, bed).mesh;
    if (job.format === '3mf') {
      const plate =
        tg.copies > 1
          ? layoutRow(Array<Mesh>(tg.copies).fill(turned), COPY_GAP).map((m) =>
              transform(m, [bed.x / 2, bed.y / 2, 0]),
            )
          : [onBed(turned, bed)];
      const bytes = writeSlicer3mf(
        plate.map((mesh, k) => ({
          name: tg.copies > 1 ? `${tg.label} (${k + 1})` : tg.label,
          mesh,
          settings: tg.plan.advice.settings,
        })),
        { application: 'Layerwise', title: tg.label },
      );
      const path = await freePath(join(folder, `${tg.file}.3mf`));
      await writeFile(path, bytes);
      out.push({ path, bytes: bytes.length, what: tg.label });
    } else {
      const stl = new Uint8Array(printStl(turned, tg.label));
      const path = await freePath(join(folder, `${tg.file}.stl`));
      await writeFile(path, stl);
      out.push({ path, bytes: stl.length, what: tg.label });
      if (job.sheet) {
        const sheet = job.sheet(tg.label, tg.plan);
        const sheetPath = await freePath(join(folder, `${tg.file}-settings.txt`));
        await writeFile(sheetPath, sheet);
        out.push({ path: sheetPath, bytes: sheet.length, what: tg.label });
      }
    }
  }
  return out;
}

function transform(mesh: Mesh, t: Vec3): Mesh {
  const p = new Float32Array(mesh.positions.length);
  for (let i = 0; i < p.length; i += 3) {
    p[i] = mesh.positions[i] + t[0];
    p[i + 1] = mesh.positions[i + 1] + t[1];
    p[i + 2] = mesh.positions[i + 2] + t[2];
  }
  return { positions: p };
}

/** The whole part in one of the three poses (1 = best), next to the part. */
export async function exportWhole(
  o: Orientation,
  option: number,
  job: ExportJob,
  label: string,
): Promise<Written[]> {
  const chosen = o.options[option - 1];
  if (!chosen)
    throw new Error(`There are ${o.options.length} options; pick 1 to ${o.options.length}`);
  return writeTargets(
    o.part,
    [
      {
        file: `${fileStem(o.part.name)}-layerwise`,
        label,
        mesh: { positions: o.part.analysis.positions },
        down: chosen.down,
        plan: chosen.plan,
        copies: 1,
      },
    ],
    job,
    o.answers.bed,
  );
}

/** Each piece in its own pose, and one plate per dowel size, next to the part. */
export async function exportPieces(
  part: LoadedPart,
  split: Split,
  answers: Answers,
  job: ExportJob,
  labels: { piece: (n: number) => string; dowel: (d: DowelPlate) => string },
): Promise<Written[]> {
  const sizes = split.dowels.length;
  const targets: Target[] = [
    ...split.pieces.map((p, i) => ({
      file: `${fileStem(part.name)}-layerwise-piece-${i + 1}`,
      label: labels.piece(i + 1),
      mesh: { positions: p.positions },
      down: p.down,
      plan: p.plan,
      copies: 1,
    })),
    ...split.dowels.map((d) => ({
      file: `${fileStem(part.name)}-layerwise-dowels${sizes > 1 ? `-${String(d.diameter).replace('.', '_')}mm` : ''}`,
      label: labels.dowel(d),
      mesh: { positions: d.positions },
      down: [0, 0, -1] as Vec3,
      plan: d.plan,
      copies: d.count,
    })),
  ];
  return writeTargets(part, targets, job, answers.bed);
}
