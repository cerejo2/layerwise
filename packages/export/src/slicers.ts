/**
 * The recommended settings in each slicer's own words, for the per-object settings a 3MF carries.
 *
 * Read from the slicers' source at pinned releases (WORKFLOW §8: vendor formats change, so each
 * writer is kept apart and tested against these versions):
 * - PrusaSlicer 2.9.7 reads Metadata/Slic3r_PE_model.config, its own key names.
 * - OrcaSlicer 2.5.3 and Bambu Studio 2.9.2 read Metadata/model_settings.config and share the key
 *   names used here (Orca grew out of Bambu Studio): one family.
 *
 * All three apply per-object settings from any 3MF, whoever wrote it, but take a project's
 * whole configuration only from their own files. Temperatures, fan and speeds belong to the
 * filament or the printer, not to an object: those go on the sheet instead (SHEET_ONLY).
 */
import type { Setting, SettingKey } from '@layerwise/materials';

export const SLICER_FAMILIES = ['prusa', 'bambu'] as const;
/** prusa: PrusaSlicer. bambu: Bambu Studio and OrcaSlicer. */
export type SlicerFamily = (typeof SLICER_FAMILIES)[number];

/** The releases the formats were read from. */
export const PINNED_SLICERS = ['PrusaSlicer 2.9.7', 'OrcaSlicer 2.5.3', 'Bambu Studio 2.9.2'];

/** Settings no slicer takes per object. */
export const SHEET_ONLY: readonly SettingKey[] = ['nozzleTemp', 'bedTemp', 'fan', 'speed'];

export interface SlicerSetting {
  key: string;
  value: string;
  /** The recommended setting it comes from. */
  from: SettingKey;
}

/** Plain decimals, no float noise or exponent: 0.1 + 0.2 → "0.3". */
const num = (v: number | string): string => String(Number(Number(v).toFixed(4)));
const pct = (v: number | string): string => `${num(v)}%`;

type Writer = (value: number | string) => [string, string][];

const WRITERS: Record<SlicerFamily, Partial<Record<SettingKey, Writer>>> = {
  prusa: {
    layerHeight: (v) => [['layer_height', num(v)]],
    walls: (v) => [['perimeters', num(v)]],
    topLayers: (v) => [['top_solid_layers', num(v)]],
    bottomLayers: (v) => [['bottom_solid_layers', num(v)]],
    infill: (v) => [['fill_density', pct(v)]],
    infillPattern: (v) => [['fill_pattern', String(v)]],
    supports: (v) =>
      v === 'off'
        ? [['support_material', '0']]
        : [
            ['support_material', '1'],
            ['support_material_auto', '1'],
            ['support_material_style', v === 'tree' ? 'organic' : 'grid'],
          ],
    brim: (v) =>
      Number(v) > 0
        ? [
            ['brim_type', 'outer_only'],
            ['brim_width', num(v)],
          ]
        : [['brim_type', 'no_brim']],
    ironing: (v) =>
      v === 'on'
        ? [
            ['ironing', '1'],
            ['ironing_type', 'top'],
          ]
        : [['ironing', '0']],
  },
  bambu: {
    layerHeight: (v) => [['layer_height', num(v)]],
    walls: (v) => [['wall_loops', num(v)]],
    topLayers: (v) => [['top_shell_layers', num(v)]],
    bottomLayers: (v) => [['bottom_shell_layers', num(v)]],
    infill: (v) => [['sparse_infill_density', pct(v)]],
    infillPattern: (v) => [['sparse_infill_pattern', String(v)]],
    supports: (v) =>
      v === 'off'
        ? [['enable_support', '0']]
        : [
            ['enable_support', '1'],
            ['support_type', v === 'tree' ? 'tree(auto)' : 'normal(auto)'],
          ],
    brim: (v) =>
      Number(v) > 0
        ? [
            ['brim_type', 'outer_only'],
            ['brim_width', num(v)],
          ]
        : [['brim_type', 'no_brim']],
    ironing: (v) => [['ironing_type', v === 'on' ? 'top' : 'no ironing']],
  },
};

/** The per-object settings for one slicer family, in the order the app lists them. */
export function objectSettings(
  settings: readonly Setting[],
  family: SlicerFamily,
): SlicerSetting[] {
  const out: SlicerSetting[] = [];
  for (const s of settings) {
    const write = WRITERS[family][s.key];
    if (!write) continue;
    for (const [key, value] of write(s.value)) out.push({ key, value, from: s.key });
  }
  return out;
}
