/**
 * The Phase 5 export check: each part exported as the app exports it, then read back from the
 * bytes with nothing shared with the writer but the zip reader.
 *
 * For every 3MF it checks that
 * - the core 3MF reader (the one the app loads files with) opens it, with one object per print;
 * - each object has the part's triangles and volume, so turning it changed nothing but the pose;
 * - each object stands on z = 0 inside the bed, BED_MARGIN in from the edges;
 * - PrusaSlicer's and Bambu Studio's per-object settings name the object and carry exactly the
 *   keys `objectSettings` gives for the recommended settings, and Prusa's volume covers every
 *   triangle;
 * - there is no project configuration that would replace the user's printer profile;
 * and that the STL of the same pose reads back with the same triangles and volume.
 *
 * This is the file against the formats as read from the slicers' source. Whether the slicers
 * themselves open it is checked by opening it in them (docs/export-check.md).
 */
import {
  BED_MARGIN,
  FIXTURES,
  analyse,
  decodeUtf8,
  evaluate,
  listZip,
  orient,
  parse3mf,
  parseStl,
  rank,
  readZipEntry,
  transformMesh,
  type Bed,
  type FixtureId,
  type Goal,
  type Mesh,
  type Vec3,
} from '@layerwise/core';
import {
  DEFAULT_PRINTER,
  overhangDegFor,
  recommendSettings,
  type MaterialId,
  type Setting,
} from '@layerwise/materials';
import { layoutRow, onBed, placeForPrint } from './place';
import { printStl } from './sheet';
import { objectSettings } from './slicers';
import { writeSlicer3mf, type PrintObject } from './threemf';

/** The bed the fixtures are exported for: the app's default printer. */
export const CHECK_BED: Bed = DEFAULT_PRINTER.bed;
/** The gap between copies on one plate, mm, as in the app. */
export const COPY_GAP = 6;
const APPLICATION = 'Layerwise';

export interface ExportCase {
  name: string;
  bed: Bed;
  /** The plate, in the bed frame. */
  objects: PrintObject[];
  /** The part each object was made from, before it was turned. */
  sources: Mesh[];
  /** One copy in the print pose, centred on the origin: what the STL holds. */
  turned: Mesh;
  goal: Goal;
  material: MaterialId;
}

export interface ExportCheckRow {
  name: string;
  bed: Bed;
  goal: Goal;
  material: MaterialId;
  objects: number;
  triangles: number;
  /** Size of the 3MF, bytes. */
  bytes: number;
  /** Largest share any object's volume moved by, turned and written against the part. */
  volumeError: number;
  /** The recommended settings, short: "0.2 mm · 3 walls · 20% gyroid · supports off". */
  settings: string;
  /** Empty when it passes. */
  failures: string[];
  passed: boolean;
  /** The 3MF itself, for opening in the slicers. */
  file: Uint8Array;
}

export interface PartToPlace {
  mesh: Mesh;
  /** The side that goes down, in the part's own frame. */
  down: Vec3;
}

export interface PlateOptions {
  copies?: number;
  goal?: Goal;
  material?: MaterialId;
}

const ID: [number, number, number, number, number, number, number, number, number] = [
  1, 0, 0, 0, 1, 0, 0, 0, 1,
];

/** Settings for a part as it sits on the bed, from the same rules the app uses. */
function settingsFor(turned: Mesh, bed: Bed, goal: Goal, material: MaterialId): Setting[] {
  const a = analyse(turned);
  const metrics = evaluate(a, [0, 0, -1], { overhangAngleDeg: overhangDegFor(material) });
  return recommendSettings({
    goal,
    material,
    printer: { ...DEFAULT_PRINTER, bed },
    environment: null,
    metrics,
    partVolume: a.volume,
  }).settings;
}

/** One part, or several copies of it in a row, on one plate: one 3MF in the app. */
export function plateCase(
  name: string,
  part: PartToPlace,
  bed: Bed,
  opts: PlateOptions = {},
): ExportCase {
  const goal = opts.goal ?? 'balanced';
  const material = opts.material ?? 'PLA';
  const copies = Math.max(1, opts.copies ?? 1);
  const turned = placeForPrint(part.mesh, part.down, bed).mesh;
  const settings = settingsFor(turned, bed, goal, material);
  const plate =
    copies > 1
      ? layoutRow(Array<Mesh>(copies).fill(turned), COPY_GAP).map((m) =>
          transformMesh(m, ID, [bed.x / 2, bed.y / 2, 0]),
        )
      : [onBed(turned, bed)];
  return {
    name,
    bed,
    goal,
    material,
    turned,
    sources: plate.map(() => part.mesh),
    objects: plate.map((mesh, k) => ({
      name: copies > 1 ? `${name} (${k + 1})` : name,
      mesh,
      settings,
    })),
  };
}

/** A fixture in the pose the engine picks for the goal, on the default bed, as the app picks it. */
export function fixtureCase(id: FixtureId, goal: Goal, material: MaterialId): ExportCase {
  const f = FIXTURES.find((x) => x.id === id);
  if (!f) throw new Error(`no fixture ${id}`);
  const mesh = f.build();
  const search = orient(analyse(mesh), {
    overhangAngleDeg: overhangDegFor(material),
    loads: f.loads,
  });
  const best = rank(search, goal, { bed: CHECK_BED }).options[0];
  return plateCase(id, { mesh, down: best.evaluation.down }, CHECK_BED, { goal, material });
}

const noInflate = async (): Promise<Uint8Array> => {
  throw new Error('the export stores every file');
};

const attrs = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

function blocks(xml: string): { attrs: Record<string, string>; body: string }[] {
  return [...xml.matchAll(/<object ([^>]*)>([\s\S]*?)<\/object>/g)].map((m) => ({
    attrs: attrs(m[1]),
    body: m[2],
  }));
}

const metadata = (body: string, type?: string): [string, string][] =>
  [...body.matchAll(/<metadata ([^>]*)\/>/g)]
    .map((m) => attrs(m[1]))
    .filter((a) => type === undefined || a.type === type)
    .map((a) => [a.key, a.value]);

interface ReadObject {
  name: string;
  triangles: number;
  volume: number;
  lo: number[];
  hi: number[];
}

/** One <object> of the model, read from its own vertices and triangles. */
function readObject(a: Record<string, string>, body: string): ReadObject {
  const v = [...body.matchAll(/<vertex ([^>]*)\/>/g)].map((m) => {
    const t = attrs(m[1]);
    return [Number(t.x), Number(t.y), Number(t.z)] as Vec3;
  });
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of v)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  let triangles = 0;
  let six = 0;
  for (const m of body.matchAll(/<triangle ([^>]*)\/>/g)) {
    const t = attrs(m[1]);
    const [p, q, r] = [v[Number(t.v1)], v[Number(t.v2)], v[Number(t.v3)]];
    six +=
      p[0] * (q[1] * r[2] - q[2] * r[1]) -
      p[1] * (q[0] * r[2] - q[2] * r[0]) +
      p[2] * (q[0] * r[1] - q[1] * r[0]);
    triangles++;
  }
  return { name: a.name ?? '', triangles, volume: six / 6, lo, hi };
}

function summary(settings: readonly Setting[]): string {
  const get = (key: string) => settings.find((s) => s.key === key)?.value;
  const brim = Number(get('brim') ?? 0);
  return [
    `${get('layerHeight')} mm`,
    `${get('walls')} walls`,
    `${get('infill')}% ${get('infillPattern')}`,
    get('supports') === 'off' ? 'no supports' : `${get('supports')} supports`,
    brim > 0 ? `brim ${brim} mm` : null,
    get('ironing') === 'on' ? 'ironing' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const rel = (a: number, b: number) => Math.abs(a / b - 1);

export async function checkExport(c: ExportCase): Promise<ExportCheckRow> {
  const failures: string[] = [];
  const fail = (what: string) => {
    if (!failures.includes(what)) failures.push(what);
  };
  const file = writeSlicer3mf(c.objects, { application: APPLICATION, title: c.name });

  const text = new Map<string, string>();
  for (const e of listZip(file))
    text.set(e.name, decodeUtf8(await readZipEntry(file, e, noInflate)));

  // The app's own reader.
  const back = await parse3mf(file, noInflate).catch(() => null);
  if (!back) fail('the 3MF reader cannot open it');
  else if (back.objects !== c.objects.length) fail('the 3MF reader finds the wrong object count');

  if (text.has('Metadata/Slic3r_PE.config') || text.has('Metadata/project_settings.config'))
    fail('carries a project configuration');

  // The model, object by object.
  const model = blocks(text.get('3D/3dmodel.model') ?? '');
  if (model.length !== c.objects.length) fail('wrong number of objects in the model');
  let volumeError = 0;
  let triangles = 0;
  const eps = 1e-3;
  model.forEach((b, i) => {
    const o = readObject(b.attrs, b.body);
    const source = analyse(c.sources[i]);
    triangles += o.triangles;
    if (decodeXml(o.name) !== c.objects[i].name) fail('an object lost its name');
    if (o.triangles !== source.triangles) fail('an object lost triangles');
    if (o.volume <= 0) fail('an object is inside out');
    volumeError = Math.max(volumeError, rel(o.volume, source.volume));
    if (Math.abs(o.lo[2]) > eps) fail('an object is not on the bed (z = 0)');
    if (
      o.lo[0] < BED_MARGIN - eps ||
      o.lo[1] < BED_MARGIN - eps ||
      o.hi[0] > c.bed.x - BED_MARGIN + eps ||
      o.hi[1] > c.bed.y - BED_MARGIN + eps ||
      o.hi[2] > c.bed.z + eps
    )
      fail('an object is off the bed');
  });
  if (volumeError > 1e-4) fail('an object changed volume');

  // PrusaSlicer's per-object settings.
  const prusa = blocks(text.get('Metadata/Slic3r_PE_model.config') ?? '');
  if (prusa.length !== c.objects.length) fail('PrusaSlicer config: wrong object count');
  prusa.forEach((b, i) => {
    const o = c.objects[i];
    const want = [
      ['name', o.name],
      ...objectSettings(o.settings, 'prusa').map((k) => [k.key, k.value]),
    ];
    const got = metadata(b.body, 'object').map(([k, v]) => [k, decodeXml(v)]);
    if (JSON.stringify(got) !== JSON.stringify(want)) fail('PrusaSlicer config: wrong settings');
    const volume = attrs(/<volume ([^>]*)>/.exec(b.body)?.[1] ?? '');
    if (volume.firstid !== '0' || Number(volume.lastid) !== o.mesh.positions.length / 9 - 1)
      fail('PrusaSlicer config: the volume misses triangles');
  });

  // Bambu Studio's and OrcaSlicer's.
  const bambu = blocks(text.get('Metadata/model_settings.config') ?? '');
  if (bambu.length !== c.objects.length) fail('Bambu Studio config: wrong object count');
  bambu.forEach((b, i) => {
    const o = c.objects[i];
    const want = [
      ['name', o.name],
      ...objectSettings(o.settings, 'bambu').map((k) => [k.key, k.value]),
    ];
    const own = b.body.replace(/<part[\s\S]*<\/part>/, '');
    const got = metadata(own).map(([k, v]) => [k, decodeXml(v)]);
    if (JSON.stringify(got) !== JSON.stringify(want)) fail('Bambu Studio config: wrong settings');
    const part = attrs(/<part ([^>]*)>/.exec(b.body)?.[1] ?? '');
    if (part.id !== b.attrs.id || part.subtype !== 'normal_part')
      fail('Bambu Studio config: the part does not point at its object');
  });

  // The STL of the same pose.
  const stl = parseStl(printStl(c.turned, c.name));
  const turned = analyse(c.turned);
  const stlBack = analyse(stl);
  if (stlBack.triangles !== turned.triangles) fail('the STL lost triangles');
  if (rel(stlBack.volume, turned.volume) > 1e-4) fail('the STL changed volume');
  if (Math.abs(stlBack.bboxMin[2]) > eps) fail('the STL is not on z = 0');

  return {
    name: c.name,
    bed: c.bed,
    goal: c.goal,
    material: c.material,
    objects: model.length,
    triangles,
    bytes: file.length,
    volumeError,
    settings: summary(c.objects[0]?.settings ?? []),
    failures,
    passed: failures.length === 0,
    file,
  };
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}
