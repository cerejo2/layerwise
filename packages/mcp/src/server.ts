/**
 * Layerwise as MCP tools (WORKFLOW §3.5). The chat model does the AI card's job: it looks at
 * the views, says what the part is for and where the forces go. The engine decides the pose,
 * the settings, the cuts and the files. A part comes from a file on disk, or the chat makes it
 * from a recipe (make_part). Nothing leaves the computer except what the chat itself is shown.
 */
import {
  GOALS,
  rotationToBed,
  SIDES,
  simplifyByClustering,
  VIEW_NAMES,
  type Vec3,
} from '@layerwise/core';
import { describeGeometry, describeView, summariseGeometry } from '@layerwise/ai';
import { blocks, MATERIAL_IDS, type Estimate } from '@layerwise/materials';
import { sheetBytes, writeSheet, CURA_PINNED, type Sheet } from '@layerwise/export';
import {
  CLEARANCE,
  MAX_SOLIDS,
  MAX_STEPS,
  RECIPE_MAX_MM,
  checkRecipe,
  recipeLink,
  type Recipe,
} from '@layerwise/cut';
import {
  registerAppResource,
  RESOURCE_MIME_TYPE,
  RESOURCE_URI_META_KEY,
} from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import {
  DEFAULT_ANSWERS,
  exportPieces,
  exportWhole,
  defaultFolder,
  loadPart,
  MADE_PREFIX,
  makePart,
  orientPart,
  splitPart,
  type Answers,
  type Orientation,
  type PosePlan,
  type Split,
  type Written,
} from './engine';
import {
  CARD_MAX_TRIANGLES,
  CARD_URI,
  encodeMesh,
  type CardData,
  type CardOption,
} from './card/data';
import { CARD_HTML } from './card/html';
import { LANGS, textFor, type Text } from './text';
import { renderViewsNode } from './views';

export const VERSION = '0.5.0';

const vec = z.object({ x: z.number(), y: z.number(), z: z.number() });
const toVec = (v: { x: number; y: number; z: number }): Vec3 => [v.x, v.y, v.z];

const localPath = z
  .string()
  .min(1)
  .describe(
    'Full path to an STL, OBJ or 3MF file on this computer, or the part_id make_part gave (made:…)',
  );
const remotePath = z.string().min(1).describe('The part_id make_part gave');

/** Where "Open in Layerwise" points: the app on this computer, unless told otherwise. */
export const LOCAL_APP_URL =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.LAYERWISE_APP_URL ?? 'http://localhost:5173/';

/** Where the parts made in the chat are kept between calls. */
export interface PartStore {
  /** Keeps a recipe and gives back the id the chat passes to the other tools. */
  save(recipe: Recipe): Promise<string>;
  /** The recipe behind an id, or null when there is none for this user. */
  get(id: string): Promise<Recipe | null>;
}

export type ServerOptions =
  /** On the user's computer, started by the chat app: files on disk, parts made in memory. */
  | { mode: 'local'; appUrl?: string }
  /** Behind the connector: no disk, parts kept in the user's account. */
  | { mode: 'remote'; appUrl: string; store: PartStore };

const triple = (what: string) => z.array(z.number()).length(3).describe(what);
const outline = z
  .array(z.array(z.number()).length(2))
  .min(3)
  .describe('Corners of a closed outline, in order, as [x, y] in mm');

const recipeStep = z.object({
  shape: z
    .enum(['box', 'cylinder', 'sphere', 'extrude', 'revolve'])
    .describe(
      'box: centred on its origin. cylinder: stands along Z, centred. sphere: centred. extrude: an outline in XY pushed up Z from 0 to height. revolve: an outline of [distance from the Z axis, height] turned around Z',
    ),
  op: z
    .enum(['add', 'cut', 'keep'])
    .optional()
    .describe(
      'add (default) joins it; cut takes it away (holes, slots); keep leaves only the overlap',
    ),
  size: triple('box: [x, y, z] in mm').optional(),
  round: z.number().optional().describe('box: radius of the four upright edges, mm'),
  diameter: z.number().optional().describe('cylinder, sphere: mm'),
  top_diameter: z.number().optional().describe('cylinder: the top, for a cone; 0 for a point'),
  height: z.number().optional().describe('cylinder, extrude: mm'),
  points: outline.optional().describe('extrude, revolve: the outline'),
  degrees: z.number().optional().describe('revolve: how far round, 360 by default'),
  rotate: triple("Degrees about X, then Y, then Z, about the solid's own origin").optional(),
  at: triple("Where the solid's origin goes, [x, y, z] in mm").optional(),
  repeat: z
    .object({ count: z.number().int(), step: triple('mm between copies') })
    .optional()
    .describe('More copies in a row; count includes the first'),
  mirror: z
    .enum(['x', 'y', 'z'])
    .optional()
    .describe('Also a mirror copy across the plane through the origin normal to this axis'),
});
const lang = z
  .enum(LANGS)
  .default('en')
  .describe('Language for the reasons and settings: en or pt (Portuguese, Portugal)');

const answerFields = {
  goal: z
    .enum(GOALS)
    .default('balanced')
    .describe(
      'What matters most: strength, looks, speed, material (least filament) or balanced. Balanced if the user did not say',
    ),
  material: z
    .enum(MATERIAL_IDS)
    .default('PLA')
    .describe('The filament. PLA if the user has no preference'),
  bed: z
    .object({
      x: z.number().min(50).max(1000),
      y: z.number().min(50).max(1000),
      z: z.number().min(50).max(1000),
    })
    .optional()
    .describe("The printer's build volume in mm. 220 × 220 × 250 if not given"),
  loads: z
    .array(
      z.object({
        direction: vec.describe(
          'Which way the force pushes on the part, in the frame of the file as loaded (+Z is up in the views)',
        ),
        at: vec
          .optional()
          .describe(
            'Where it acts, as fractions of the bounding box: 0 = min, 1 = max on each axis. Leave out if unsure',
          ),
      }),
    )
    .max(3)
    .default([])
    .describe('Up to three forces the part takes in use. Leave empty when nobody knows'),
  cosmetic_sides: z
    .array(z.enum(SIDES))
    .default([])
    .describe('Sides of the part, as loaded, that people will see and must look good'),
};

function answersFrom(a: {
  goal: Answers['goal'];
  material: Answers['material'];
  bed?: { x: number; y: number; z: number };
  loads: {
    direction: { x: number; y: number; z: number };
    at?: { x: number; y: number; z: number };
  }[];
  cosmetic_sides: Answers['cosmeticSides'];
}): Answers {
  return {
    goal: a.goal,
    material: a.material,
    bed: a.bed ?? DEFAULT_ANSWERS.bed,
    loads: a.loads.map((l) => ({ direction: toVec(l.direction), at: l.at ? toVec(l.at) : null })),
    cosmeticSides: a.cosmetic_sides,
  };
}

const LABELS = {
  en: {
    asLoaded: 'As loaded (for comparison)',
    option: (n: number) => `Option ${n}`,
    support: 'support',
    height: 'height',
    contact: 'on the bed',
    doesNotFit: "doesn't fit the bed in this pose",
    estimate: 'Estimate (a range, not a slicer)',
    filament: 'filament',
    time: 'time',
    cost: 'cost',
    loadsPlaced: 'Forces placed on the part',
    noLoads: 'No forces given: for strength I assume the load runs along the longest axis',
    poses: (n: number, ms: number) => `I tested ${n} orientations in ${ms} ms.`,
    needsSplit:
      'No pose fits the bed. Call split to see where to cut it; export then writes the pieces.',
    issues: 'The printer',
    before: 'Before you print',
    wrote: 'Wrote',
    nothingLeft: 'Nothing left the computer: the file was read and written here.',
  },
  pt: {
    asLoaded: 'Como foi carregada (para comparar)',
    option: (n: number) => `Opção ${n}`,
    support: 'suporte',
    height: 'altura',
    contact: 'na mesa',
    doesNotFit: 'não cabe na mesa nesta posição',
    estimate: 'Estimativa (um intervalo, não um fatiador)',
    filament: 'filamento',
    time: 'tempo',
    cost: 'custo',
    loadsPlaced: 'Forças colocadas na peça',
    noLoads: 'Sem forças: para a resistência assumo que a carga vai ao longo do eixo mais comprido',
    poses: (n: number, ms: number) => `Testei ${n} orientações em ${ms} ms.`,
    needsSplit:
      'Nenhuma posição cabe na mesa. Chama split para ver onde a cortar; o export escreve depois os pedaços.',
    issues: 'A impressora',
    before: 'Antes de imprimir',
    wrote: 'Escrevi',
    nothingLeft: 'Nada saiu do computador: o ficheiro foi lido e escrito aqui.',
  },
} as const;

function minutes(tx: Text, m: number): string {
  if (m < 60) return `${tx.int(m)} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(Math.round(m % 60)).padStart(2, '0')}`;
}

function estimateLine(tx: Text, e: Estimate): string {
  const L = LABELS[tx.lang];
  return (
    `${L.estimate}: ${L.filament} ${tx.int(e.grams[0])}–${tx.int(e.grams[1])} g, ` +
    `${L.time} ${minutes(tx, e.minutes[0])}–${minutes(tx, e.minutes[1])}, ` +
    `${L.cost} ${span(e.cost.map((c) => money(tx, c)))} €`
  );
}

/** Cents, as money is read; one figure when both ends of the range round the same. */
function money(tx: Text, v: number): string {
  return v.toLocaleString(tx.lang, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function span([a, b]: string[]): string {
  return a === b ? a : `${a}–${b}`;
}

function settingsLines(tx: Text, plan: PosePlan): string[] {
  return plan.advice.settings.map(
    (s) => `- ${tx.settingLabel(s)}: ${tx.settingValue(s)}. ${tx.settingReason(s)}`,
  );
}

function notesLines(tx: Text, plan: PosePlan, answers: Answers): string[] {
  return [
    ...[...plan.advice.issues]
      .sort((a, b) => +blocks(b) - +blocks(a))
      .map((i) => `- ${tx.issue(i, answers.material)}`),
    ...plan.advice.warnings.map((w) => `- ${tx.note(`print.warning.${w.code}`, w.params)}`),
  ];
}

function orientationText(tx: Text, o: Orientation): string {
  const L = LABELS[tx.lang];
  const figures = (m: Orientation['asLoaded']['metrics']) => figuresLine(tx, m);
  const lines = [
    `${o.part.name} · ${tx.goal(o.answers.goal)} · ${tx.materialName(o.answers.material)} · ${o.answers.bed.x} × ${o.answers.bed.y} × ${o.answers.bed.z} mm`,
    L.poses(o.poses, Math.round(o.elapsedMs)),
    '',
    o.loads.length > 0
      ? `${L.loadsPlaced}: ${o.loads.map((l) => `(${l.direction.map((v) => tx.one(v)).join(', ')})`).join('; ')}`
      : L.noLoads,
    '',
  ];
  for (const opt of o.options) {
    lines.push(
      `${L.option(opt.rank)}: ${tx.pose(opt.pose)}${opt.fits ? '' : ` (${L.doesNotFit})`}`,
    );
    lines.push(`  ${figures(opt.metrics)}`);
    for (const r of opt.reasons) lines.push(`  - ${tx.reason(r)}`);
    lines.push(`  ${estimateLine(tx, opt.plan.estimate)}`);
  }
  lines.push('', `${L.asLoaded}: ${figures(o.asLoaded.metrics)}`);
  if (!o.fits) lines.push('', L.needsSplit);
  return lines.join('\n');
}

function figuresLine(tx: Text, m: Orientation['asLoaded']['metrics']): string {
  const L = LABELS[tx.lang];
  return (
    `${L.support} ${tx.metric('supportVolume', m.supportVolume)}, ${L.height} ${tx.metric('buildHeight', m.buildHeight)}, ` +
    `${tx.metric('contactArea', m.contactArea)} ${L.contact}`
  );
}

/** The best three as the card shows them, in the user's language. */
function cardOptions(tx: Text, o: Orientation): CardOption[] {
  return o.options.map((opt) => ({
    option: opt.rank,
    title: tx.pose(opt.pose),
    figures: figuresLine(tx, opt.metrics),
    reasons: opt.reasons.map((r) => tx.reason(r)),
    estimate: estimateLine(tx, opt.plan.estimate),
    fits: opt.fits,
    rotation: rotationToBed(opt.down),
  }));
}

/** Ties a tool to the card; the second key is the older spelling some chat apps still read. */
const CARD_META = { ui: { resourceUri: CARD_URI }, [RESOURCE_URI_META_KEY]: CARD_URI };

function orientationData(o: Orientation) {
  return {
    part: o.part.name,
    goal: o.answers.goal,
    material: o.answers.material,
    bed: o.answers.bed,
    fits: o.fits,
    options: o.options.map((opt) => ({
      option: opt.rank,
      down: opt.down,
      pose: opt.pose.kind,
      supportCm3: opt.metrics.supportVolume / 1000,
      heightMm: opt.metrics.buildHeight,
      contactCm2: opt.metrics.contactArea / 100,
      fits: opt.fits,
      grams: opt.plan.estimate.grams,
      minutes: opt.plan.estimate.minutes,
    })),
  };
}

function splitText(tx: Text, s: Split): string {
  const lines = [
    tx.t(s.reason === 'bed' ? 'split.bed.done' : 'split.support.done', { n: s.pieces.length }),
    tx.t('split.intro'),
    '',
  ];
  s.pieces.forEach((p, i) => {
    lines.push(
      `${tx.t('split.piece', { n: i + 1 })}: ${tx.pose(p.pose)}, ${LABELS[tx.lang].support} ${tx.metric('supportVolume', p.metrics.supportVolume)}, ${LABELS[tx.lang].height} ${tx.metric('buildHeight', p.metrics.buildHeight)}` +
        (p.fits ? '' : ` (${tx.t('split.noFitPiece', { n: i + 1 })})`),
    );
  });
  lines.push('');
  for (const d of s.dowels)
    lines.push(
      tx.t('split.dowels', { count: d.count, d: tx.one(d.diameter), l: tx.one(d.length) }),
    );
  if (s.glueOnly > 0) lines.push(tx.t('split.glue', { count: s.glueOnly }));
  if (s.dowels.length > 0) lines.push(tx.note('split.join', { clearance: CLEARANCE }));
  lines.push(
    '',
    `${LABELS[tx.lang].support}: ${tx.metric('supportVolume', s.support)} (${tx.metric('supportVolume', s.wholeSupport)})`,
  );
  return lines.join('\n');
}

function sheetFor(tx: Text, answers: Answers, partLabel: string, about: string) {
  return (label: string, plan: PosePlan): Uint8Array => {
    const sheet: Sheet = {
      lang: tx.lang,
      title: tx.t('print.title', { material: tx.materialName(answers.material) }),
      about: [
        `${partLabel} · ${tx.goal(answers.goal)}`,
        ...(label !== partLabel ? [label] : []),
        tx.t('export.sheet.printer', {
          nozzle: tx.one(0.4),
          bed: `${answers.bed.x} × ${answers.bed.y} × ${answers.bed.z}`,
        }),
        about,
      ],
      intro: tx.t('print.intro'),
      inCura: tx.t('export.sheet.inCura'),
      rows: plan.advice.settings.map((s) => ({
        setting: s,
        label: tx.settingLabel(s),
        value: tx.settingValue(s),
        reason: tx.settingReason(s),
      })),
      before: {
        title: tx.t('print.before'),
        lines: notesLines(tx, plan, answers).map((l) => l.slice(2)),
      },
      notes: [tx.t('export.sheet.slicers'), tx.t('print.safety')],
    };
    return sheetBytes(writeSheet(sheet));
  };
}

function writtenText(tx: Text, files: Written[]): string {
  const L = LABELS[tx.lang];
  return [
    `${L.wrote}:`,
    ...files.map((f) => `- ${f.path} (${tx.int(f.bytes / 1024)} KB)`),
    '',
    L.nothingLeft,
  ].join('\n');
}

const text = (s: string) => ({ type: 'text' as const, text: s });

/** The seven views, each after its name, as the chat reads them. */
function viewBlocks(positions: Float32Array) {
  const byName = new Map(renderViewsNode(positions).map((v) => [v.name, v]));
  return VIEW_NAMES.flatMap((name) => {
    const v = byName.get(name);
    return v
      ? [
          text(describeView(name)),
          { type: 'image' as const, data: v.base64, mimeType: v.mediaType },
        ]
      : [];
  });
}

const MADE_TEXT = {
  en: {
    built: (name: string, size: string, cm3: string, bodies: number) =>
      `${name}: ${size} mm, ${cm3} cm³, ${bodies === 1 ? 'one solid' : `${bodies} separate solids`}.`,
    id: (id: string, remote: boolean) =>
      `part_id: ${id}. Pass it as the path to orient, recommend_settings${remote ? ' and split' : ', split and export'}.`,
    open: (link: string) => `Open in Layerwise: ${link}`,
    check:
      'Check the views against what the user asked; change the recipe and call make_part again if anything is off.',
  },
  pt: {
    built: (name: string, size: string, cm3: string, bodies: number) =>
      `${name}: ${size} mm, ${cm3} cm³, ${bodies === 1 ? 'um sólido' : `${bodies} sólidos separados`}.`,
    id: (id: string, remote: boolean) =>
      `part_id: ${id}. Passa-o como path ao orient, recommend_settings${remote ? ' e split' : ', split e export'}.`,
    open: (link: string) => `Abrir no Layerwise: ${link}`,
    check:
      'Compara as vistas com o que foi pedido; se algo estiver mal, muda a receita e chama make_part outra vez.',
  },
};

/** The public app, where the logo lives. */
const SITE = 'https://cerejo2.github.io/layerwise/';

export function createServer(options: ServerOptions = { mode: 'local' }): McpServer {
  const remote = options.mode === 'remote';
  const appUrl = options.appUrl ?? LOCAL_APP_URL;
  const path = remote ? remotePath : localPath;
  /** The "Open in Layerwise" link of each part made here, for the card after orient. */
  const links = new Map<string, string>();
  const keepLink = (id: string, link: string) => {
    links.delete(id);
    links.set(id, link);
    if (links.size > 200) links.delete(links.keys().next().value as string);
  };
  /** The id the engine knows: a file path, or a made part rebuilt from the user's account. */
  const resolvePart = async (p: string): Promise<string> => {
    if (options.mode === 'local' || p.startsWith(MADE_PREFIX)) return p;
    const recipe = await options.store.get(p);
    if (!recipe)
      throw new Error(`There is no part ${p} in this account: make it again with make_part`);
    keepLink(p, recipeLink(appUrl, recipe));
    const made = await makePart(recipe);
    if (!made.id) throw new Error(made.built.issues.map((i) => i.message).join(' '));
    return made.id;
  };
  const server = new McpServer(
    {
      name: 'layerwise',
      title: 'Layerwise',
      version: VERSION,
      websiteUrl: SITE,
      // The logo, for the chat app's list of connectors.
      icons: [
        { src: `${SITE}icon-512.png`, mimeType: 'image/png', sizes: ['512x512'] },
        { src: `${SITE}icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
        { src: `${SITE}favicon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
      ],
    },
    {
      instructions: remote
        ? 'Layerwise makes parts to 3D print (FDM) and picks how to print them: the orientation, the slicer settings, where to cut a part too big for the bed. ' +
          'To make a part from what the user describes, write a recipe and call make_part; check its views and fix the recipe until it is right. ' +
          'Then say what the part is for and where the forces go, ask the user what you cannot tell, and call orient with its part_id. ' +
          'The engine decides; you explain its reasons. Give the user the "Open in Layerwise" link: the app exports the file for their slicer.'
        : 'Layerwise picks how to 3D print (FDM) a part: the orientation, the slicer settings, where to cut it when it is too big, and the files for the slicer. ' +
          'For a file on disk, start with analyse_part. To make a new part from what the user describes, write a recipe and call make_part; check its views and fix the recipe until it is right. ' +
          'Then say what the part is for and where the forces go, ask the user what you cannot tell, and call orient. ' +
          'The engine decides; you explain its reasons. Files are read and written on this computer only.',
    },
  );

  // The card in the chat: the part in 3D, the best three poses, and "Open in Layerwise".
  registerAppResource(
    server,
    'Layerwise part',
    CARD_URI,
    { description: 'The part in 3D with its best poses, shown in the chat' },
    async () => ({
      contents: [{ uri: CARD_URI, mimeType: RESOURCE_MIME_TYPE, text: CARD_HTML }],
    }),
  );

  server.registerTool(
    'make_part',
    {
      title: 'Make a part',
      description:
        'Builds a part to 3D print from a recipe: simple solids (box, cylinder, sphere, extruded or revolved outline), each added, cut away or kept as the overlap, in order. Millimetres and degrees. ' +
        'Good for functional parts (brackets, hooks, boxes, spacers, adapters, lids, knobs); not for organic shapes. ' +
        'Returns the size, the volume, seven views to check it, a part_id for the other tools, and a link that opens it in the Layerwise app for the print. ' +
        `Limits: ${MAX_STEPS} steps, ${MAX_SOLIDS} solids counting repeats, ${RECIPE_MAX_MM} mm. Leave about 0.2 mm of play where parts fit together, and make holes for screws about 0.3 mm wider than the screw.`,
      inputSchema: z.object({
        name: z.string().min(1).max(80).describe("The part's name, in the user's language"),
        steps: z.array(recipeStep).min(1).describe('The solids, in order; the first adds'),
        lang,
      }),
      _meta: CARD_META,
      // In the connector the part is saved to the person's account, so it writes; locally it
      // is only kept in memory.
      annotations: remote
        ? {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
          }
        : { readOnlyHint: true, openWorldHint: false },
    },
    async ({ name, steps, lang: l }) => {
      const check = checkRecipe({ v: 1, name, steps });
      if (!check.ok)
        return {
          isError: true,
          content: [
            text(
              [
                'The recipe does not check out:',
                ...check.issues.map(
                  (i) =>
                    `- ${i.step === undefined ? '' : `step ${i.step + 1} (${String(steps[i.step]?.shape)}): `}${i.message}`,
                ),
              ].join('\n'),
            ),
          ],
        };
      const out = await makePart(check.recipe);
      const errors = out.built.issues.filter((i) => i.level === 'error');
      if (!out.id || !out.part)
        return { isError: true, content: [text(errors.map((i) => i.message).join('\n'))] };
      const partId = options.mode === 'remote' ? await options.store.save(check.recipe) : out.id;
      const tx = textFor(l);
      const M = MADE_TEXT[l];
      const b = out.built;
      const size = b.size.map((v) => tx.one(v)).join(' × ');
      const link = recipeLink(appUrl, check.recipe);
      keepLink(partId, link);
      const card: CardData = { lang: l, name, size: b.size };
      return {
        content: [
          text(
            [
              M.built(name, size, tx.one(b.volume / 1000), b.bodies),
              ...b.issues.map((i) => `- ${i.message}`),
              M.id(partId, remote),
              M.open(link),
              '',
              M.check,
            ].join('\n'),
          ),
          ...viewBlocks(out.part.analysis.positions),
        ],
        structuredContent: {
          part_id: partId,
          link,
          size: b.size,
          volume: b.volume,
          bodies: b.bodies,
          triangles: b.triangles,
          warnings: b.issues.map((i) => i.message),
          ...(remote ? {} : { folder: defaultFolder(out.part) }),
          card,
        },
      };
    },
  );

  // Files on disk: only where the server runs on the user's computer.
  if (!remote)
    server.registerTool(
      'analyse_part',
      {
        title: 'Look at a part',
        description:
          'Reads an STL, OBJ or 3MF file on this computer, repairs it and returns its size, its largest flat faces and seven views (six sides and a three-quarter view), so you can tell what the part is and how it is used. The file stays on this computer.',
        inputSchema: z.object({ path }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ path: p }) => {
        const part = await loadPart(p);
        const r = part.report;
        const g = summariseGeometry(part.analysis, { shells: r.shells, closed: r.watertight });
        const repaired = [
          r.flipped > 0 ? `${r.flipped} triangles turned the right way` : null,
          r.holesFilled > 0 ? `${r.holesFilled} holes closed` : null,
          r.duplicatesRemoved + r.collapsedRemoved > 0
            ? `${r.duplicatesRemoved + r.collapsedRemoved} broken triangles removed`
            : null,
        ].filter(Boolean);
        return {
          content: [
            text(
              [
                `${part.name} (${part.format.toUpperCase()}${part.objects > 1 ? `, ${part.objects} objects printed together` : ''})`,
                describeGeometry(g),
                repaired.length > 0
                  ? `Repaired: ${repaired.join(', ')}.`
                  : 'The mesh needed no repair.',
                '',
                'The views follow, each after its name. The frame is the file as loaded: +Z is up.',
              ].join('\n'),
            ),
            ...viewBlocks(part.analysis.positions),
          ],
          structuredContent: { part: part.name, format: part.format, ...g },
        };
      },
    );

  server.registerTool(
    'orient',
    {
      title: 'Find the best way up',
      description:
        "Searches about 200 orientations for the user's goal and returns the top 3, each with its support, height, bed contact, reasons and an estimate of filament, time and cost, plus the pose as loaded for comparison.",
      inputSchema: z.object({ path, ...answerFields, lang }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: CARD_META,
    },
    async (a) => {
      const o = await orientPart(await resolvePart(a.path), answersFrom(a));
      const tx = textFor(a.lang);
      const card: CardData = {
        lang: a.lang,
        name: o.part.name,
        options: cardOptions(tx, o),
        fits: o.fits,
      };
      const link = links.get(a.path);
      return {
        content: [text(orientationText(tx, o))],
        structuredContent: {
          ...orientationData(o),
          part_id: a.path,
          ...(link ? { link } : {}),
          card,
        },
      };
    },
  );

  // Only the card calls this (the chat app hides it from the model): the triangles to draw.
  server.registerTool(
    'part_mesh',
    {
      title: 'The part, for the card',
      description:
        "The part's triangles for the card in the chat to draw, simplified past " +
        `${CARD_MAX_TRIANGLES} triangles. Only the card uses it.`,
      inputSchema: z.object({ part_id: path }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: CARD_URI, visibility: ['app'] } },
    },
    async ({ part_id }) => {
      const part = await loadPart(await resolvePart(part_id));
      const { mesh, cell } = simplifyByClustering(
        { positions: part.analysis.positions },
        CARD_MAX_TRIANGLES,
      );
      const card = encodeMesh(mesh.positions);
      return {
        content: [text(`${card.triangles} triangles for the card.`)],
        structuredContent: { mesh: card, simplified: cell > 0 },
      };
    },
  );

  server.registerTool(
    'recommend_settings',
    {
      title: 'Slicer settings for a pose',
      description:
        'The slicer settings to start from for one of the options orient returned (1 = best), each with its reason, what the printer lacks for the filament, and what to check before printing.',
      inputSchema: z.object({
        path,
        ...answerFields,
        option: z.number().int().min(1).max(3).default(1).describe('Which of the three options'),
        lang,
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const answers = answersFrom(a);
      const o = await orientPart(await resolvePart(a.path), answers);
      const opt = o.options[a.option - 1] ?? o.options[0];
      const tx = textFor(a.lang);
      const notes = notesLines(tx, opt.plan, answers);
      return {
        content: [
          text(
            [
              `${tx.t('print.title', { material: tx.materialName(answers.material) })} · ${LABELS[tx.lang].option(opt.rank)}: ${tx.pose(opt.pose)}`,
              tx.t('print.intro'),
              '',
              ...settingsLines(tx, opt.plan),
              '',
              estimateLine(tx, opt.plan.estimate),
              ...(notes.length > 0 ? ['', `${LABELS[tx.lang].before}:`, ...notes] : []),
              '',
              tx.t('print.safety'),
            ].join('\n'),
          ),
        ],
        structuredContent: {
          option: opt.rank,
          settings: opt.plan.advice.settings.map((s) => ({ key: s.key, value: s.value })),
          issues: opt.plan.advice.issues,
          warnings: opt.plan.advice.warnings.map((w) => w.code),
        },
      };
    },
  );

  server.registerTool(
    'split',
    {
      title: 'Where to cut it',
      description:
        "When the part doesn't fit the bed, or its best pose needs a lot of support, finds where to cut it into 2 or 3 pieces (where it is narrowest, away from the forces and the visible sides), each with its own pose, and the dowels that join them.",
      inputSchema: z.object({ path, ...answerFields, lang }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const out = await splitPart(await resolvePart(a.path), answersFrom(a));
      const tx = textFor(a.lang);
      if (out.kind === 'notNeeded')
        return {
          content: [
            text(
              a.lang === 'pt'
                ? 'Cabe na mesa e não leva muito suporte: não há nada a cortar.'
                : "It fits the bed and doesn't take much support: there is nothing to cut.",
            ),
          ],
          structuredContent: { kind: out.kind },
        };
      if (out.kind === 'none')
        return {
          content: [
            text(
              out.reason === 'bed'
                ? `${tx.t('split.bed.none')}. ${tx.t('split.bed.noneNote')}`
                : tx.t('split.support.none'),
            ),
          ],
          structuredContent: { kind: out.kind, reason: out.reason },
        };
      return {
        content: [text(splitText(tx, out.split))],
        structuredContent: {
          kind: out.kind,
          reason: out.split.reason,
          pieces: out.split.pieces.length,
          dowels: out.split.dowels.map((d) => ({
            diameter: d.diameter,
            length: d.length,
            count: d.count,
          })),
          glueOnly: out.split.glueOnly,
        },
      };
    },
  );

  if (!remote)
    server.registerTool(
      'export',
      {
        title: 'Write the files for the slicer',
        description:
          'Writes the part, turned as it will print, next to the original file: a 3MF that PrusaSlicer, OrcaSlicer and Bambu Studio open with the settings on the part, or an STL with a settings sheet for Cura and others. A part that does not fit the bed is written as its pieces and a plate of dowels. Never overwrites a file.',
        inputSchema: z.object({
          path,
          ...answerFields,
          option: z.number().int().min(1).max(3).default(1).describe('Which of the three options'),
          format: z.enum(['3mf', 'stl']).default('3mf'),
          folder: z
            .string()
            .optional()
            .describe('A folder to write into instead of next to the part. Created if missing'),
          pieces: z
            .boolean()
            .default(false)
            .describe(
              'Write the split pieces even though the part fits (when split offered to save support). A part that does not fit is always written in pieces',
            ),
          lang,
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      async (a) => {
        const answers = answersFrom(a);
        const tx = textFor(a.lang);
        const o = await orientPart(await resolvePart(a.path), answers);
        const about = `Layerwise ${VERSION} · ${CURA_PINNED}`;
        const job = {
          format: a.format,
          folder: a.folder,
          sheet: a.format === 'stl' ? sheetFor(tx, answers, o.part.name, about) : undefined,
        };
        let files: Written[];
        if (!o.fits || a.pieces) {
          const out = await splitPart(await resolvePart(a.path), answers);
          if (out.kind !== 'split')
            return {
              isError: true,
              content: [
                text(
                  out.kind === 'none'
                    ? `${tx.t(out.reason === 'bed' ? 'split.bed.none' : 'split.support.none')}`
                    : tx.lang === 'pt'
                      ? 'Não há nada a cortar: exporta a peça inteira (pieces: false).'
                      : 'There is nothing to cut: export the whole part (pieces: false).',
                ),
              ],
            };
          files = await exportPieces(o.part, out.split, answers, job, {
            piece: (n) => `${o.part.name} · ${tx.t('split.piece', { n })}`,
            dowel: (d) => tx.t('export.dowel', { d: tx.one(d.diameter), l: tx.one(d.length) }),
          });
        } else files = await exportWhole(o, a.option, job, o.part.name);
        return {
          content: [text(writtenText(tx, files))],
          structuredContent: { files: files.map((f) => f.path) },
        };
      },
    );

  if (!remote)
    server.registerPrompt(
      'print_this_part',
      {
        title: 'Help me print a part',
        description: 'Look at a part on this computer and find the best way to print it',
        argsSchema: z.object({
          path: z.string().describe('Full path to the STL, OBJ or 3MF file'),
          goal: z
            .string()
            .optional()
            .describe('What matters most, if you know: strength, looks, speed, least material'),
        }),
      },
      ({ path: p, goal }) => ({
        messages: [
          {
            role: 'user' as const,
            content: text(
              [
                `I want to 3D print the part at ${p}${goal ? `, and ${goal} matters most` : ''}.`,
                '',
                'Use the Layerwise tools:',
                '1. analyse_part, and look at the seven views. Say what the part is and how it will be used.',
                '2. Work out where forces act on it in use (direction in the frame of the views, +Z up; where, as bounding-box fractions) and which sides people will see. If you are not sure, ask me, at most three short questions.',
                '3. orient with the goal, the material (PLA if I have none), my bed size if I gave one, the forces and the visible sides.',
                '4. Tell me the best option and why, in the words of its reasons. Mention the support, the time and the estimate as ranges.',
                '5. If no pose fits the bed, call split and explain the pieces and dowels.',
                '6. Offer export: a 3MF for PrusaSlicer, OrcaSlicer or Bambu Studio, or an STL with a settings sheet for Cura.',
                '',
                'The engine decides the orientation and the settings; do not invent your own numbers.',
              ].join('\n'),
            ),
          },
        ],
      }),
    );

  server.registerPrompt(
    'make_this_part',
    {
      title: 'Make me a part to print',
      description: 'Describe a part in words and get it ready to print',
      argsSchema: z.object({
        description: z
          .string()
          .describe(
            'What the part is and does, with any measures: "a hook for a backpack, M4 screw, 8 cm"',
          ),
      }),
    },
    ({ description }) => ({
      messages: [
        {
          role: 'user' as const,
          content: text(
            [
              `Make me a part to 3D print: ${description}`,
              '',
              'Use the Layerwise tools:',
              '1. If a measure that matters is missing (a screw size, what it holds, how big), ask me, at most three short questions. Otherwise pick sensible sizes and say which.',
              '2. Write a recipe and call make_part. Look at the seven views: does it match what I asked? Fix the recipe and call it again until it does.',
              '3. Work out how it is used: where the forces push, which sides people see. Call orient with its part_id, the goal (strength if it carries a load), PLA unless I said otherwise.',
              '4. Tell me the best orientation and why, in the words of its reasons, with the estimate as ranges.',
              '5. Give me the "Open in Layerwise" link, so I can open it in the app and export it for my slicer.',
              '',
              'The engine decides the orientation and the settings; do not invent your own numbers.',
            ].join('\n'),
          ),
        },
      ],
    }),
  );

  return server;
}
