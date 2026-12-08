/**
 * Opens the exported 3MF files in the real slicers, through their command lines, and writes what
 * they did to docs/slicer-check.md.
 *
 *   pnpm bench --3mf <files>
 *   pnpm slicer-check --in <files> --work <dir> --prusa <prusa-slicer-console.exe>
 *                     --orca <orca-slicer.exe> --bambu <bambu-studio.exe>
 *
 * For each file and each slicer:
 * - load and save it again (--export-3mf), then read the slicer's own file: one object per print,
 *   no rotation added, and every per-object setting we wrote still there with the same value;
 * - slice it on a printer with the file's bed, then read the G-code: the layer height is the
 *   object's, not the profile's, and ironing is there when the object asks for it.
 *
 * The slicers need no account and no network for this. PrusaSlicer slices on its built-in
 * defaults with the file's bed; OrcaSlicer on its defaults with the file's bed and the layer reset
 * its own checks ask for; Bambu Studio only slices for a printer of its own, so on its A1 mini or X1 Carbon.
 *
 * Add --report to write the doc again from the last run's results (<work>/runs.json).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { decodeUtf8, listZip, readZipEntry, type Bed } from '../packages/core/src/index';

const root = resolve(import.meta.dirname, '..');
const today = new Date().toISOString().slice(0, 10);

type Family = 'prusa' | 'bambu';
interface Slicer {
  id: 'prusa' | 'orca' | 'bambu';
  name: string;
  exe: string;
  family: Family;
}
const SLICER_NAMES: Omit<Slicer, 'exe'>[] = [
  { id: 'prusa', name: 'PrusaSlicer 2.9.7', family: 'prusa' },
  { id: 'orca', name: 'OrcaSlicer 2.5.3', family: 'bambu' },
  { id: 'bambu', name: 'Bambu Studio 2.9.2', family: 'bambu' },
];
interface ManifestEntry {
  file: string;
  bed: Bed;
  objects: number;
}

const inflate = async (d: Uint8Array) => new Uint8Array(inflateRawSync(d));

async function unzip(path: string): Promise<Map<string, string>> {
  const bytes = new Uint8Array(readFileSync(path));
  const out = new Map<string, string>();
  for (const e of listZip(bytes)) {
    if (!/\.(model|config|xml|rels)$/.test(e.name)) continue;
    out.set(e.name, decodeUtf8(await readZipEntry(bytes, e, inflate)));
  }
  return out;
}

const attrs = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

/** Object id → its own key/value settings, from a Prusa or Bambu model config. */
function objectConfig(xml: string, family: Family): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const m of xml.matchAll(/<object ([^>]*)>([\s\S]*?)<\/object>/g)) {
    const body =
      family === 'prusa'
        ? m[2].replace(/<volume[\s\S]*?<\/volume>/g, '')
        : m[2].replace(/<part[\s\S]*?<\/part>/g, '');
    const keys = new Map<string, string>();
    for (const t of body.matchAll(/<metadata ([^>]*)\/>/g)) {
      const a = attrs(t[1]);
      if (family === 'prusa' && a.type !== 'object') continue;
      keys.set(a.key, a.value);
    }
    out.set(attrs(m[1]).id, keys);
  }
  return out;
}

const ROTATION_EPS = 1e-6;
function rotationFree(transform: string | undefined): boolean {
  if (!transform) return true;
  const n = transform.trim().split(/\s+/).map(Number);
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return id.every((v, i) => Math.abs(n[i] - v) < ROTATION_EPS);
}

interface Run {
  file: string;
  slicer: Slicer['id'];
  loaded: boolean;
  objects: boolean;
  noRotation: boolean;
  settingsKept: boolean;
  missing: string[];
  sliced: boolean;
  layer: { want: number; got: number | null };
  ironing: { want: boolean; got: boolean };
  exitCode: number | null;
  notes: string[];
}

function run(exe: string, args: string[]): { code: number | null; out: string } {
  const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 300_000, windowsHide: true });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** The most common layer height after the first layer, from the G-code's own comments. */
function layerHeight(gcode: string): number | null {
  const counts = new Map<string, number>();
  const re = /^;\s?(?:HEIGHT|LAYER_HEIGHT):\s*([\d.]+)/gm;
  let first = true;
  for (const m of gcode.matchAll(re)) {
    if (first) {
      first = false;
      continue;
    }
    counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [k, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = k;
  return best === null ? null : Number(best);
}

const hasIroning = (gcode: string): boolean => /^;\s?(?:TYPE|FEATURE):\s?Ironing/im.test(gcode);

function machineJson(dir: string, bed: Bed): string {
  const path = join(dir, `machine-${bed.x}x${bed.y}x${bed.z}.json`);
  if (!existsSync(path))
    writeFileSync(
      path,
      `${JSON.stringify(
        {
          type: 'machine',
          name: `Layerwise check ${bed.x}x${bed.y}x${bed.z}`,
          from: 'User',
          instantiation: 'true',
          printable_area: ['0x0', `${bed.x}x0`, `${bed.x}x${bed.y}`, `0x${bed.y}`],
          printable_height: String(bed.z),
          layer_change_gcode: 'G92 E0',
        },
        null,
        2,
      )}\n`,
    );
  return path;
}

function processJson(dir: string): string {
  const path = join(dir, 'process.json');
  if (!existsSync(path))
    writeFileSync(
      path,
      `${JSON.stringify(
        {
          type: 'process',
          name: 'Layerwise check',
          from: 'User',
          instantiation: 'true',
          // Bambu Studio checks a process against the printer: this one is for any printer.
          compatible_printers: [],
          compatible_printers_condition: '',
        },
        null,
        2,
      )}\n`,
    );
  return path;
}

function orcaProfile(work: string, bed: Bed): string[] {
  return ['--load-settings', `${machineJson(work, bed)};${processJson(work)}`];
}

/**
 * A system preset with its `inherits` chain merged in, leaf last. Bambu Studio's command line
 * reads only the file it is given: without this the X1 Carbon keeps the built-in 100 mm height.
 */
function flatPreset(dir: string, file: string, out: string): string {
  const merged: Record<string, unknown> = {};
  const chain: Record<string, unknown>[] = [];
  let name: string | undefined = file;
  while (name) {
    const preset = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Record<
      string,
      unknown
    >;
    chain.unshift(preset);
    name = typeof preset.inherits === 'string' && preset.inherits ? preset.inherits : undefined;
  }
  for (const preset of chain) Object.assign(merged, preset);
  delete merged.inherits;
  const path = join(out, `${file}.json`);
  writeFileSync(
    path,
    `${JSON.stringify(merged, null, 2)}
`,
  );
  return path;
}

/** Bambu's own printers, smallest first: each file slices on the first whose bed holds it. */
const BAMBU_PRINTERS = [
  // 180 × 180 × 180 mm.
  { machine: 'Bambu Lab A1 mini 0.4 nozzle', tag: 'A1M', x: 180, y: 180, z: 180 },
  // 256 × 256 × 250 mm, less a front-left corner kept for its cutter.
  { machine: 'Bambu Lab X1 Carbon 0.4 nozzle', tag: 'X1C', x: 256, y: 256, z: 250 },
];

/**
 * Bambu Studio only slices for a printer of its own: the A1 mini for the 180 mm bed, the
 * X1 Carbon for the others, each with its standard 0.20 mm process and Bambu PLA Basic.
 */
function bambuProfile(exe: string, work: string, bed: Bed): string[] {
  const printer =
    BAMBU_PRINTERS.find((p) => bed.x <= p.x && bed.y <= p.y && bed.z <= p.z) ??
    BAMBU_PRINTERS[BAMBU_PRINTERS.length - 1];
  const bbl = join(dirname(exe), 'resources', 'profiles', 'BBL');
  const out = join(work, 'bambu-presets');
  mkdirSync(out, { recursive: true });
  const machine = flatPreset(join(bbl, 'machine'), printer.machine, out);
  const process = flatPreset(join(bbl, 'process'), `0.20mm Standard @BBL ${printer.tag}`, out);
  const filament = flatPreset(join(bbl, 'filament'), `Bambu PLA Basic @BBL ${printer.tag}`, out);
  return ['--load-settings', `${machine};${process}`, '--load-filaments', filament];
}

/** The printer each slicer loads, for saving and slicing alike: with no printer, they arrange. */
const profileFor = (s: Slicer, work: string, bed: Bed): string[] =>
  s.id === 'orca' ? orcaProfile(work, bed) : bambuProfile(s.exe, work, bed);

/** G-code writes heights rounded to the micron or so: 0.200001 is 0.2. */
const LAYER_EPS = 1e-3;
const sameLayer = (r: Run): boolean =>
  r.layer.got !== null && Math.abs(r.layer.got - r.layer.want) < LAYER_EPS;

async function checkOne(
  s: Slicer,
  entry: ManifestEntry,
  inDir: string,
  work: string,
): Promise<Run> {
  const src = join(inDir, entry.file);
  const stem = basename(entry.file, '.3mf');
  const out = join(work, s.id, stem);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const data = join(work, `${s.id}-data`);
  const ours = await unzip(src);
  const want = objectConfig(
    ours.get(
      s.family === 'prusa' ? 'Metadata/Slic3r_PE_model.config' : 'Metadata/model_settings.config',
    ) ?? '',
    s.family,
  );
  const first = [...want.values()][0] ?? new Map<string, string>();
  const layer = Number(first.get('layer_height'));
  const ironing =
    s.family === 'prusa' ? first.get('ironing') === '1' : first.get('ironing_type') === 'top';

  const r: Run = {
    file: entry.file,
    slicer: s.id,
    loaded: false,
    objects: false,
    noRotation: false,
    settingsKept: false,
    missing: [],
    sliced: false,
    layer: { want: layer, got: null },
    ironing: { want: ironing, got: false },
    exitCode: null,
    notes: [],
  };

  // 1. Load and save again.
  const resaved = join(out, 'resaved.3mf');
  const saveArgs =
    s.id === 'prusa'
      ? ['--datadir', data, '--export-3mf', '--dont-arrange', '-o', resaved, src]
      : [
          '--datadir',
          data,
          '--outputdir',
          out,
          ...profileFor(s, work, entry.bed),
          '--arrange',
          '0',
          '--export-3mf',
          'resaved.3mf',
          src,
        ];
  const saved = run(s.exe, saveArgs);
  if (existsSync(resaved)) {
    r.loaded = true;
    const back = await unzip(resaved);
    const config = objectConfig(
      back.get(
        s.family === 'prusa' ? 'Metadata/Slic3r_PE_model.config' : 'Metadata/model_settings.config',
      ) ?? '',
      s.family,
    );
    r.objects = config.size === entry.objects;
    const transforms: (string | undefined)[] = [];
    for (const text of back.values())
      for (const m of text.matchAll(/<(?:item|component) ([^>]*)\/>/g))
        transforms.push(attrs(m[1]).transform);
    r.noRotation = transforms.every(rotationFree);
    // Their ids may differ from ours: compare object by object, in order.
    const theirs = [...config.values()];
    [...want.values()].forEach((keys, i) => {
      for (const [k, v] of keys) {
        if (k === 'name') continue;
        const got = theirs[i]?.get(k);
        if (got !== v && !r.missing.includes(`${k}=${v}`))
          r.missing.push(`${k}=${v} (got ${got ?? 'nothing'})`);
      }
    });
    r.settingsKept = r.missing.length === 0;
  } else r.notes.push(`load failed (exit ${saved.code})`);

  // 2. Slice on a printer with the file's bed.
  const bed = entry.bed;
  let gcodePath: string;
  let sliced: { code: number | null; out: string };
  if (s.id === 'prusa') {
    gcodePath = join(out, 'plate.gcode');
    sliced = run(s.exe, [
      '--datadir',
      data,
      '--export-gcode',
      '--dont-arrange',
      '--bed-shape',
      `0x0,${bed.x}x0,${bed.x}x${bed.y},0x${bed.y}`,
      '--max-print-height',
      String(bed.z),
      '-o',
      gcodePath,
      src,
    ]);
  } else {
    gcodePath = join(out, 'plate_1.gcode');
    sliced = run(s.exe, [
      '--datadir',
      data,
      '--outputdir',
      out,
      ...profileFor(s, work, bed),
      '--arrange',
      '0',
      '--slice',
      '0',
      src,
    ]);
  }
  r.exitCode = sliced.code;
  if (existsSync(gcodePath)) {
    const g = readFileSync(gcodePath, 'utf8');
    r.sliced = true;
    r.layer.got = layerHeight(g);
    r.ironing.got = hasIroning(g);
    if (sliced.code !== 0) r.notes.push(`wrote the G-code, then exited with ${sliced.code}`);
  } else {
    const why = sliced.out.trim().split('\n').filter(Boolean).at(-1);
    r.notes.push(`no G-code (exit ${sliced.code}${why ? `: ${why.trim()}` : ''})`);
  }
  return r;
}

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function doc(
  slicers: readonly Omit<Slicer, 'exe'>[],
  runs: Run[],
  manifest: ManifestEntry[],
): string {
  const summary = slicers.map((s) => {
    const mine = runs.filter((r) => r.slicer === s.id);
    const count = (f: (r: Run) => boolean) => mine.filter(f).length;
    const layerOk = sameLayer;
    return `| ${s.name} | ${count((r) => r.loaded)} | ${count((r) => r.objects)} | ${count((r) => r.noRotation)} | ${count((r) => r.settingsKept)} | ${count((r) => r.sliced)} | ${count(layerOk)} | ${count((r) => r.ironing.want === r.ironing.got)} |`;
  });
  const issues = runs
    .filter(
      (r) =>
        !r.loaded ||
        !r.objects ||
        !r.noRotation ||
        !r.settingsKept ||
        !r.sliced ||
        !sameLayer(r) ||
        r.ironing.want !== r.ironing.got ||
        r.notes.length > 0,
    )
    .map((r) => {
      const what = [
        r.loaded ? null : 'did not load',
        r.loaded && !r.objects ? 'object count changed' : null,
        r.loaded && !r.noRotation ? 'rotated' : null,
        r.missing.length ? `settings changed: ${r.missing.join(', ')}` : null,
        r.sliced && !sameLayer(r)
          ? `layer ${r.layer.got ?? '?'} mm, the object asks for ${r.layer.want}`
          : null,
        r.sliced && r.ironing.want !== r.ironing.got
          ? r.ironing.want
            ? 'no ironing in the G-code, though the object asks for it'
            : 'ironing in the G-code, though the object does not ask for it'
          : null,
        ...r.notes,
      ].filter(Boolean);
      return `| ${r.file} | ${slicers.find((s) => s.id === r.slicer)?.name} | ${what.join('; ')} |`;
    });
  const n = manifest.length;
  return `# Phase 5 slicer check

> Generated by \`pnpm slicer-check\` on ${today}, on this development PC (${cpus()[0]?.model.trim() ?? 'unknown CPU'}, Windows). Real runs of the slicers, not a simulation.

The ${n} 3MF files of the [export check](export-check.md) (the 20 test parts and every split piece and dowel plate), each opened in ${slicers.map((s) => s.name).join(', ')} through their command lines.

## What was run

- **Load and save:** each slicer opens the file and saves it as its own 3MF. Read back: one object per print, no rotation added to any object, and every per-object setting we wrote is still there with the same value.
- **Slice:** each slicer slices the file on a printer with the file's bed. Read back from the G-code: the layer height is the object's, not the profile's (the profiles default to 0.2 or 0.3 mm), and ironing is there when the object asks for it.
- **The printers.** PrusaSlicer: its built-in defaults, with the bed set to the file's. OrcaSlicer: the same, plus the layer reset (\`G92 E0\`) its own checks ask for before they let it slice. Bambu Studio only slices for a printer of its own: the A1 mini (180 mm) for the files made for a 180 mm bed, the X1 Carbon (256 × 256 × 250 mm) for the others, each with its standard 0.20 mm process and Bambu PLA Basic. Its command line doesn't follow a preset's \`inherits\`, so the script merges each preset with its parents first. Arranging is off in OrcaSlicer and Bambu Studio, so the parts stay where the file puts them.

## Results

Files out of ${n}, per slicer.

| Slicer | Loaded | Objects | No rotation | Settings kept | Sliced | Object's layer height | Ironing as asked |
| --- | --- | --- | --- | --- | --- | --- | --- |
${summary.join('\n')}

${issues.length === 0 ? 'Nothing to report: every file loaded, kept its settings and sliced as asked in all three.' : `## What did not go as written\n\n| File | Slicer | What happened |\n| --- | --- | --- |\n${issues.join('\n')}`}

## Not checked here

- **The GUI.** The command line loads files through the same code, but nobody has looked at these files in the slicers' windows yet.
- **Printing.** A G-code that slices is not a print. The real prints are still owed (WORKFLOW §6).
- **Settings that never reach the file.** Temperatures, fan and speeds belong to the user's filament and printer profiles; they go on the settings sheet, not in the 3MF.
`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const inDir = resolve(arg(args, '--in') ?? 'export-3mf');
  const work = resolve(arg(args, '--work') ?? 'slicer-check-work');
  const slicers: Slicer[] = [];
  const prusa = arg(args, '--prusa');
  const orca = arg(args, '--orca');
  const bambu = arg(args, '--bambu');
  for (const [n, exe] of [
    [SLICER_NAMES[0], prusa],
    [SLICER_NAMES[1], orca],
    [SLICER_NAMES[2], bambu],
  ] as const)
    if (exe) slicers.push({ ...n, exe });
  if (slicers.length === 0) throw new Error('give at least one of --prusa, --orca, --bambu');
  const manifest = JSON.parse(
    readFileSync(join(inDir, 'manifest.json'), 'utf8'),
  ) as ManifestEntry[];
  const present = new Set(readdirSync(inDir));
  mkdirSync(work, { recursive: true });
  const only = arg(args, '--only');
  const saved = join(work, 'runs.json');
  if (args.includes('--report')) {
    const runs = JSON.parse(readFileSync(saved, 'utf8')) as Run[];
    writeFileSync(join(root, 'docs', 'slicer-check.md'), doc(slicers, runs, manifest));
    console.log('Wrote docs/slicer-check.md from', saved);
    return;
  }
  const runs: Run[] = [];
  for (const entry of manifest) {
    if (!present.has(entry.file) || (only && !entry.file.includes(only))) continue;
    for (const s of slicers) {
      const r = await checkOne(s, entry, inDir, work);
      runs.push(r);
      console.log(
        `${s.id.padEnd(6)} ${entry.file.padEnd(32)} load ${r.loaded ? 'ok' : 'NO'}  settings ${r.settingsKept ? 'ok' : 'NO'}  layer ${r.layer.got}/${r.layer.want}  ironing ${r.ironing.got}/${r.ironing.want}${r.notes.length ? `  ${r.notes.join('; ')}` : ''}`,
      );
    }
  }
  // With --only, the new runs replace theirs in the last full run, and the doc is written again.
  const all =
    only && existsSync(saved)
      ? (JSON.parse(readFileSync(saved, 'utf8')) as Run[]).map(
          (old) => runs.find((r) => r.file === old.file && r.slicer === old.slicer) ?? old,
        )
      : only
        ? null
        : runs;
  if (all) {
    writeFileSync(
      saved,
      `${JSON.stringify(all, null, 2)}
`,
    );
    const ran = SLICER_NAMES.filter((n) => all.some((r) => r.slicer === n.id));
    writeFileSync(join(root, 'docs', 'slicer-check.md'), doc(ran, all, manifest));
    console.log('Wrote docs/slicer-check.md');
  }
}

void main();
