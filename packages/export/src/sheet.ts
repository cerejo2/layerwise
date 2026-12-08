/**
 * The part for any slicer: an STL already turned to print, and a plain-text sheet with each
 * setting, its reason and where it lives in Cura, the slicer that reads no settings from a 3MF.
 *
 * The app writes the words it owns (labels, values, reasons) in the reader's language; this
 * module lays them out and adds Cura's own names for the same settings, in English or in the
 * Portuguese Cura ships. Read from Cura 5.14.0: resources/definitions/fdmprinter.def.json and
 * resources/i18n/pt_PT/fdmprinter.def.json.po.
 */
import { encodeUtf8, writeStlBinary, type Mesh } from '@layerwise/core';
import type { Setting } from '@layerwise/materials';

export const SHEET_LANGS = ['en', 'pt'] as const;
export type SheetLang = (typeof SHEET_LANGS)[number];

/** The release the Cura names were read from. */
export const CURA_PINNED = 'Cura 5.14';

type Words = readonly [en: string, pt: string];

const CATEGORY = {
  quality: ['Quality', 'Qualidade'],
  walls: ['Walls', 'Paredes'],
  topBottom: ['Top/Bottom', 'Superior / Inferior'],
  infill: ['Infill', 'Enchimento'],
  material: ['Material', 'Material'],
  speed: ['Speed', 'Velocidade'],
  cooling: ['Cooling', 'Arrefecimento'],
  support: ['Support', 'Suportes'],
  adhesion: ['Build Plate Adhesion', 'Aderência'],
} satisfies Record<string, Words>;

const NAME = {
  layerHeight: ['Layer Height', 'Espessura das Camadas'],
  wallCount: ['Wall Line Count', 'Número Linhas Paredes'],
  topLayers: ['Top Layers', 'Camadas Superiores'],
  bottomLayers: ['Bottom Layers', 'Camadas Inferiores'],
  infillDensity: ['Infill Density', 'Densidade do Enchimento'],
  infillPattern: ['Infill Pattern', 'Padrão de Enchimento'],
  supportEnable: ['Generate Support', 'Criar Suportes'],
  supportStructure: ['Support Structure', 'Estrutura de suporte'],
  adhesionType: ['Build Plate Adhesion Type', 'Modos de Aderência'],
  brimWidth: ['Brim Width', 'Largura da Aba'],
  printTemp: ['Printing Temperature', 'Temperatura de Impressão'],
  bedTemp: ['Build Plate Temperature', 'Temperatura Base de Construção'],
  fanSpeed: ['Fan Speed', 'Velocidade Ventiladores'],
  printSpeed: ['Print Speed', 'Velocidade de Impressão'],
  outerWallSpeed: ['Outer Wall Speed', 'Velocidade Parede Exterior'],
  ironing: ['Enable Ironing', 'Ativar Engomar (Ironing)'],
} satisfies Record<string, Words>;

const OPTION = {
  gyroid: ['Gyroid', 'Gyroid'],
  grid: ['Grid', 'Grelha'],
  lightning: ['Lightning', 'Relâmpago'],
  normal: ['Normal', 'Normal'],
  tree: ['Tree', 'Árvore'],
  brim: ['Brim', 'Aba'],
  skirt: ['Skirt', 'Contorno'],
} satisfies Record<string, Words>;

type Name = keyof typeof NAME;
type Option = keyof typeof OPTION;
/** A setting in Cura, with the option to pick when it is a list. */
type Field = readonly [Name, Option?];

function fields(s: Setting): [keyof typeof CATEGORY, Field[]] {
  const v = s.value;
  switch (s.key) {
    case 'layerHeight':
      return ['quality', [['layerHeight']]];
    case 'walls':
      return ['walls', [['wallCount']]];
    case 'topLayers':
      return ['topBottom', [['topLayers']]];
    case 'bottomLayers':
      return ['topBottom', [['bottomLayers']]];
    case 'infill':
      return ['infill', [['infillDensity']]];
    case 'infillPattern':
      return ['infill', [['infillPattern', v as Option]]];
    case 'supports':
      return [
        'support',
        v === 'off' ? [['supportEnable']] : [['supportEnable'], ['supportStructure', v as Option]],
      ];
    case 'brim':
      // Cura's adhesion types exclude each other; without a brim, its default skirt still
      // primes the nozzle.
      return [
        'adhesion',
        Number(v) > 0 ? [['adhesionType', 'brim'], ['brimWidth']] : [['adhesionType', 'skirt']],
      ];
    case 'nozzleTemp':
      return ['material', [['printTemp']]];
    case 'bedTemp':
      return ['material', [['bedTemp']]];
    case 'fan':
      return ['cooling', [['fanSpeed']]];
    case 'speed':
      return ['speed', [[v === 'slowOuter' ? 'outerWallSpeed' : 'printSpeed']]];
    case 'ironing':
      return ['topBottom', [['ironing']]];
  }
}

/** Where a setting lives in Cura, in Cura's words: "Infill › Infill Pattern: Gyroid". */
export function curaPlace(s: Setting, lang: SheetLang): string {
  const i = lang === 'pt' ? 1 : 0;
  const [category, list] = fields(s);
  const shown = list.map(([name, option]) =>
    option ? `${NAME[name][i]}: ${OPTION[option][i]}` : NAME[name][i],
  );
  return `${CATEGORY[category][i]} › ${shown.join(' · ')}`;
}

export interface SheetRow {
  setting: Setting;
  /** The setting's name, value and reason as the app shows them, already translated. */
  label: string;
  value: string;
  reason: string;
}

export interface Sheet {
  lang: SheetLang;
  title: string;
  /** Lines under the title: the part, the goal, the printer. */
  about: string[];
  intro: string;
  /** "In Cura", before each setting's Cura place. */
  inCura: string;
  rows: SheetRow[];
  /** Warnings and what the printer lacks; left out when empty. */
  before: { title: string; lines: string[] };
  /** Closing lines, one paragraph each. */
  notes: string[];
}

/** The sheet as plain text, blocks split by one blank line. */
export function writeSheet(sheet: Sheet): string {
  const blocks: string[][] = [[sheet.title, ...sheet.about], [sheet.intro]];
  for (const row of sheet.rows) {
    blocks.push([
      `${row.label}: ${row.value}`,
      `  ${row.reason}`,
      `  ${sheet.inCura}: ${curaPlace(row.setting, sheet.lang)}`,
    ]);
  }
  if (sheet.before.lines.length > 0)
    blocks.push([sheet.before.title, ...sheet.before.lines.map((l) => `- ${l}`)]);
  for (const note of sheet.notes) blocks.push([note]);
  return (
    blocks
      .map((b) => b.map((l) => l.trimEnd()).join('\n'))
      .filter((b) => b.length > 0)
      .join('\n\n') + '\n'
  );
}

/** UTF-8 with a byte order mark, so older editors read the accents right. */
export function sheetBytes(text: string): Uint8Array {
  const body = encodeUtf8(text);
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
}

/**
 * A binary STL of the part as it will print. Slicers drop an STL on the bed as it comes, so the
 * pose holds; the header stays ASCII and never starts with "solid", which some readers take for
 * a text STL.
 */
export function printStl(mesh: Mesh, name: string): ArrayBuffer {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_');
  return writeStlBinary(mesh, `Layerwise: ${ascii}, oriented to print`.slice(0, 80));
}
