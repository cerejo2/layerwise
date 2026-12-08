import { GOALS, type Metrics } from '@layerwise/core';
import {
  DEFAULT_PRINTER,
  MATERIAL_IDS,
  NOZZLE_SIZES,
  SETTING_KEYS,
  recommendSettings,
  type Setting,
} from '@layerwise/materials';
import { describe, expect, it } from 'vitest';
import { SHEET_ONLY, SLICER_FAMILIES, objectSettings, type SlicerFamily } from './slicers';

// Copied from each slicer's src/libslic3r/PrintConfig.cpp and PrintConfig.hpp at the pinned
// releases (prusa3d/PrusaSlicer version_2.9.7, SoftFever/OrcaSlicer v2.5.3,
// bambulab/BambuStudio v02.09.02.62). If a slicer renames one, this is where it shows.
const PINNED = {
  prusa: {
    keys: {
      // PrintObjectConfig or PrintRegionConfig: settable per object.
      layer_height: 'float',
      perimeters: 'int',
      top_solid_layers: 'int',
      bottom_solid_layers: 'int',
      fill_density: 'percent',
      fill_pattern: 'enum',
      support_material: 'bool',
      support_material_auto: 'bool',
      support_material_style: 'enum',
      brim_type: 'enum',
      brim_width: 'float',
      ironing: 'bool',
      ironing_type: 'enum',
    },
    enums: {
      fill_pattern: [
        'rectilinear',
        'monotonic',
        'monotoniclines',
        'alignedrectilinear',
        'grid',
        'triangles',
        'stars',
        'cubic',
        'line',
        'concentric',
        'honeycomb',
        '3dhoneycomb',
        'gyroid',
        'hilbertcurve',
        'archimedeanchords',
        'octagramspiral',
        'adaptivecubic',
        'supportcubic',
        'lightning',
        'zigzag',
      ],
      support_material_style: ['grid', 'snug', 'tree', 'organic'],
      brim_type: ['no_brim', 'outer_only', 'inner_only', 'outer_and_inner'],
      ironing_type: ['top', 'topmost', 'solid'],
    },
  },
  orca: {
    keys: {
      layer_height: 'float',
      wall_loops: 'int',
      top_shell_layers: 'int',
      bottom_shell_layers: 'int',
      sparse_infill_density: 'percent',
      sparse_infill_pattern: 'enum',
      enable_support: 'bool',
      support_type: 'enum',
      brim_type: 'enum',
      brim_width: 'float',
      ironing_type: 'enum',
    },
    enums: {
      sparse_infill_pattern: [
        'monotonic',
        'monotonicline',
        'rectilinear',
        'alignedrectilinear',
        'zigzag',
        'crosszag',
        'lockedzag',
        'line',
        'grid',
        'triangles',
        'tri-hexagon',
        'cubic',
        'adaptivecubic',
        'quartercubic',
        'supportcubic',
        'lightning',
        'honeycomb',
        '3dhoneycomb',
        'lateral-honeycomb',
        'lateral-lattice',
        'crosshatch',
        'tpmsd',
        'tpmsfk',
        'gyroid',
        'concentric',
        'spiralinset',
        'hilbertcurve',
        'archimedeanchords',
        'octagramspiral',
      ],
      support_type: ['normal(auto)', 'tree(auto)', 'normal(manual)', 'tree(manual)'],
      brim_type: [
        'no_brim',
        'outer_only',
        'inner_only',
        'outer_and_inner',
        'auto_brim',
        'brim_ears',
        'painted',
        'leading_edge_only',
      ],
      ironing_type: ['no ironing', 'top', 'topmost', 'solid'],
    },
  },
  bambu: {
    keys: {
      layer_height: 'float',
      wall_loops: 'int',
      top_shell_layers: 'int',
      bottom_shell_layers: 'int',
      sparse_infill_density: 'percent',
      sparse_infill_pattern: 'enum',
      enable_support: 'bool',
      support_type: 'enum',
      brim_type: 'enum',
      brim_width: 'float',
      ironing_type: 'enum',
    },
    enums: {
      sparse_infill_pattern: [
        'concentric',
        'zig-zag',
        'grid',
        'line',
        'cubic',
        'triangles',
        'tri-hexagon',
        'gyroid',
        'honeycomb',
        'adaptivecubic',
        'monotonic',
        'monotonicline',
        'alignedrectilinear',
        '3dhoneycomb',
        'hilbertcurve',
        'archimedeanchords',
        'octagramspiral',
        'supportcubic',
        'lightning',
        'crosshatch',
        'zigzag',
        'crosszag',
        'lockedzag',
        '2dlattice',
        'ironingarchimedeanspiral',
        'globalmonotonicline',
      ],
      support_type: ['normal(auto)', 'tree(auto)', 'normal(manual)', 'tree(manual)'],
      brim_type: [
        'no_brim',
        'outer_only',
        'inner_only',
        'outer_and_inner',
        'auto_brim',
        'brim_ears',
      ],
      ironing_type: ['no ironing', 'top', 'topmost', 'solid'],
    },
  },
} as const;

/** Which pinned slicers read each family's file. */
const READERS: Record<SlicerFamily, (keyof typeof PINNED)[]> = {
  prusa: ['prusa'],
  bambu: ['orca', 'bambu'],
};

const cube: Metrics = {
  supportVolume: 0,
  overhangArea: 0,
  buildHeight: 20,
  contactArea: 400,
  stairStep: 0,
  tippingRisk: 1,
  loadAcrossLayers: 0.5,
  cosmeticExposure: 0,
  footprintSpan: 28.3,
  flatTopArea: 400,
  skinArea: 400,
  bedLong: 20,
  bedShort: 20,
};
/** Poses that switch every rule: supports, tree supports, a brim, ironing. */
const POSES: Partial<Metrics>[] = [
  {},
  { supportVolume: 2000 },
  { supportVolume: 2000, cosmeticExposure: 50 },
  { tippingRisk: 12 },
  { tippingRisk: 4, flatTopArea: 0 },
  { footprintSpan: 180 },
];

function everyAdvice(): Setting[][] {
  const out: Setting[][] = [];
  for (const goal of GOALS)
    for (const material of MATERIAL_IDS)
      for (const nozzleMm of NOZZLE_SIZES)
        for (const pose of POSES)
          out.push(
            recommendSettings({
              goal,
              material,
              printer: { ...DEFAULT_PRINTER, nozzleMm },
              environment: null,
              metrics: { ...cube, ...pose },
              partVolume: 8000,
            }).settings,
          );
  return out;
}

const s = (key: Setting['key'], value: number | string): Setting => ({
  key,
  value,
  reason: { code: 'layerDefault' },
});
const asMap = (list: { key: string; value: string }[]) =>
  Object.fromEntries(list.map((k) => [k.key, k.value]));

describe('objectSettings', () => {
  it('writes only keys and values every pinned slicer of the family accepts per object', () => {
    for (const settings of everyAdvice())
      for (const family of SLICER_FAMILIES) {
        const out = objectSettings(settings, family);
        expect(new Set(out.map((k) => k.key)).size).toBe(out.length);
        for (const reader of READERS[family]) {
          const pinned = PINNED[reader];
          for (const { key, value } of out) {
            const type = (pinned.keys as Record<string, string>)[key];
            expect(type, `${reader} has no per-object ${key}`).toBeDefined();
            if (type === 'enum')
              expect((pinned.enums as Record<string, readonly string[]>)[key]).toContain(value);
            if (type === 'bool') expect(['0', '1']).toContain(value);
            if (type === 'int') expect(value).toMatch(/^\d+$/);
            if (type === 'float') expect(value).toMatch(/^\d+(\.\d+)?$/);
            if (type === 'percent') expect(value).toMatch(/^\d+(\.\d+)?%$/);
          }
        }
      }
  });

  it('carries every setting that a slicer takes per object, and nothing else', () => {
    const settings = SETTING_KEYS.map((k) => s(k, k === 'infillPattern' ? 'gyroid' : 1));
    expect(SHEET_ONLY).toEqual(['nozzleTemp', 'bedTemp', 'fan', 'speed']);
    for (const family of SLICER_FAMILIES) {
      const sources = objectSettings(settings, family).map((k) => k.from);
      for (const key of SETTING_KEYS) expect(sources.includes(key)).toBe(!SHEET_ONLY.includes(key));
    }
  });

  it('turns the numbers into what the slicers write', () => {
    const list = [
      s('layerHeight', 0.28),
      s('walls', 5),
      s('topLayers', 4),
      s('bottomLayers', 3),
      s('infill', 15),
      s('infillPattern', 'lightning'),
    ];
    expect(asMap(objectSettings(list, 'prusa'))).toEqual({
      layer_height: '0.28',
      perimeters: '5',
      top_solid_layers: '4',
      bottom_solid_layers: '3',
      fill_density: '15%',
      fill_pattern: 'lightning',
    });
    expect(asMap(objectSettings(list, 'bambu'))).toEqual({
      layer_height: '0.28',
      wall_loops: '5',
      top_shell_layers: '4',
      bottom_shell_layers: '3',
      sparse_infill_density: '15%',
      sparse_infill_pattern: 'lightning',
    });
  });

  it('switches supports on and picks their kind, or switches them off', () => {
    expect(asMap(objectSettings([s('supports', 'tree')], 'prusa'))).toEqual({
      support_material: '1',
      support_material_auto: '1',
      support_material_style: 'organic',
    });
    expect(asMap(objectSettings([s('supports', 'normal')], 'prusa'))).toEqual({
      support_material: '1',
      support_material_auto: '1',
      support_material_style: 'grid',
    });
    expect(asMap(objectSettings([s('supports', 'off')], 'prusa'))).toEqual({
      support_material: '0',
    });
    expect(asMap(objectSettings([s('supports', 'tree')], 'bambu'))).toEqual({
      enable_support: '1',
      support_type: 'tree(auto)',
    });
    expect(asMap(objectSettings([s('supports', 'normal')], 'bambu'))).toEqual({
      enable_support: '1',
      support_type: 'normal(auto)',
    });
    expect(asMap(objectSettings([s('supports', 'off')], 'bambu'))).toEqual({
      enable_support: '0',
    });
  });

  it('sets the brim type with its width, so a profile without a brim gets one', () => {
    for (const family of SLICER_FAMILIES) {
      expect(asMap(objectSettings([s('brim', 5)], family))).toEqual({
        brim_type: 'outer_only',
        brim_width: '5',
      });
      expect(asMap(objectSettings([s('brim', 0)], family))).toEqual({ brim_type: 'no_brim' });
    }
  });

  it('irons the top surfaces only when asked', () => {
    expect(asMap(objectSettings([s('ironing', 'on')], 'prusa'))).toEqual({
      ironing: '1',
      ironing_type: 'top',
    });
    expect(asMap(objectSettings([s('ironing', 'off')], 'prusa'))).toEqual({ ironing: '0' });
    expect(asMap(objectSettings([s('ironing', 'on')], 'bambu'))).toEqual({ ironing_type: 'top' });
    expect(asMap(objectSettings([s('ironing', 'off')], 'bambu'))).toEqual({
      ironing_type: 'no ironing',
    });
  });

  it('never writes float noise', () => {
    const out = asMap(objectSettings([s('layerHeight', 0.1 + 0.2)], 'prusa'));
    expect(out.layer_height).toBe('0.3');
  });
});
