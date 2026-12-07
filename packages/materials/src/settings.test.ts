import { GOALS, type Goal, type Metrics } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, MATERIAL_IDS, MATERIALS, type MaterialId } from './materials';
import { DEFAULT_PRINTER, NOZZLE_SIZES, type NozzleMm, type Printer } from './printer';
import {
  SETTING_KEYS,
  SETTING_OPTIONS,
  SETTING_REASONS,
  SETTING_WARNINGS,
  recommendSettings,
  type SettingKey,
  type SettingsAdvice,
  type SettingsInput,
} from './settings';

/** A 20 mm cube standing on a face: nothing to support, nothing to worry about. */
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

const input = (over: Partial<SettingsInput> = {}, m: Partial<Metrics> = {}): SettingsInput => ({
  goal: 'balanced',
  material: 'PLA',
  printer: DEFAULT_PRINTER,
  environment: null,
  metrics: { ...cube, ...m },
  partVolume: 8000,
  ...over,
});

function setting(a: SettingsAdvice, key: SettingKey) {
  const s = a.settings.find((x) => x.key === key);
  if (!s) throw new Error(`no ${key}`);
  return s;
}
const value = (a: SettingsAdvice, key: SettingKey) => setting(a, key).value;
const why = (a: SettingsAdvice, key: SettingKey) => setting(a, key).reason.code;
const warnings = (a: SettingsAdvice) => a.warnings.map((w) => w.code);
const nozzle = (nozzleMm: NozzleMm): Printer => ({ ...DEFAULT_PRINTER, nozzleMm });

describe('recommendSettings', () => {
  it('follows the goal table on a 0.4 mm nozzle (WORKFLOW §2.6)', () => {
    const table: Record<Goal, [number, number, number, string]> = {
      strength: [0.2, 5, 30, 'gyroid'],
      looks: [0.16, 3, 15, 'gyroid'],
      speed: [0.28, 2, 12, 'grid'],
      material: [0.2, 2, 10, 'lightning'],
      balanced: [0.2, 3, 20, 'gyroid'],
    };
    for (const goal of GOALS) {
      const a = recommendSettings(input({ goal }));
      const [layer, walls, infill, pattern] = table[goal];
      expect([goal, value(a, 'layerHeight')]).toEqual([goal, layer]);
      expect([goal, value(a, 'walls')]).toEqual([goal, walls]);
      expect([goal, value(a, 'infill')]).toEqual([goal, infill]);
      expect([goal, value(a, 'infillPattern')]).toEqual([goal, pattern]);
    }
  });

  it('lists every setting once, in order', () => {
    const a = recommendSettings(input());
    expect(a.settings.map((s) => s.key)).toEqual([...SETTING_KEYS]);
  });

  it('uses thinner layers for looks when gentle slopes would show steps', () => {
    const a = recommendSettings(input({ goal: 'looks' }, { stairStep: 60 }));
    expect(value(a, 'layerHeight')).toBe(0.12);
    expect(setting(a, 'layerHeight').reason).toEqual({ code: 'layerStairs', params: { cm2: 0.6 } });
  });

  it('keeps the layer height between a quarter and three quarters of the nozzle', () => {
    for (const mm of NOZZLE_SIZES) {
      for (const goal of GOALS) {
        for (const stairStep of [0, 1000]) {
          const h = value(
            recommendSettings(input({ goal, printer: nozzle(mm) }, { stairStep })),
            'layerHeight',
          );
          expect(typeof h).toBe('number');
          expect(h as number).toBeGreaterThanOrEqual(0.25 * mm - 1e-9);
          expect(h as number).toBeLessThanOrEqual(0.75 * mm + 1e-9);
          expect(Math.abs((h as number) / 0.02 - Math.round((h as number) / 0.02))).toBeLessThan(
            1e-6,
          );
        }
      }
    }
  });

  it('says so when the nozzle limits the layer height', () => {
    const small = recommendSettings(input({ goal: 'looks', printer: nozzle(0.2) }));
    expect(value(small, 'layerHeight')).toBe(0.14);
    expect(setting(small, 'layerHeight').reason).toEqual({
      code: 'nozzleLimit',
      params: { nozzle: 0.2, min: 0.06, max: 0.14 },
    });
    const big = recommendSettings(input({ goal: 'looks', printer: nozzle(0.8) }));
    expect(value(big, 'layerHeight')).toBe(0.2);
    expect(why(big, 'layerHeight')).toBe('nozzleLimit');
  });

  it('scales the layer height with a bigger nozzle', () => {
    expect(value(recommendSettings(input({ printer: nozzle(0.6) })), 'layerHeight')).toBe(0.3);
    expect(
      value(recommendSettings(input({ goal: 'speed', printer: nozzle(0.6) })), 'layerHeight'),
    ).toBe(0.42);
  });

  it('gives about 0.8 mm of solid top and 0.6 mm of bottom (1 mm for strength)', () => {
    for (const goal of GOALS) {
      for (const mm of NOZZLE_SIZES) {
        const a = recommendSettings(input({ goal, printer: nozzle(mm) }));
        const h = value(a, 'layerHeight') as number;
        const top = value(a, 'topLayers') as number;
        const bottom = value(a, 'bottomLayers') as number;
        const [wantTop, wantBottom] = goal === 'strength' ? [1, 1] : [0.8, 0.6];
        expect(top * h).toBeGreaterThanOrEqual(wantTop - 1e-9);
        expect((top - 1) * h).toBeLessThan(wantTop - 1e-9);
        expect(bottom * h).toBeGreaterThanOrEqual(wantBottom - 1e-9);
        expect((bottom - 1) * h).toBeLessThan(wantBottom - 1e-9);
      }
    }
  });

  it('turns supports off when nothing overhangs, and picks the kind when something does', () => {
    const none = recommendSettings(input());
    expect(value(none, 'supports')).toBe('off');
    expect(why(none, 'supports')).toBe('noOverhangs');

    const overhang = { supportVolume: 2400, overhangArea: 300 };
    const strong = recommendSettings(input({ goal: 'strength' }, overhang));
    expect(value(strong, 'supports')).toBe('normal');
    expect(setting(strong, 'supports').reason).toEqual({
      code: 'supportsNormal',
      params: { cm3: 2.4 },
    });
    expect(value(recommendSettings(input({ goal: 'material' }, overhang)), 'supports')).toBe(
      'tree',
    );
    expect(value(recommendSettings(input({ goal: 'looks' }, overhang)), 'supports')).toBe('tree');
    const tpu = recommendSettings(input({ material: 'TPU', goal: 'strength' }, overhang));
    expect([value(tpu, 'supports'), why(tpu, 'supports')]).toEqual(['tree', 'supportsTpu']);
  });

  it('ignores a few stray support columns', () => {
    const a = recommendSettings(input({}, { supportVolume: 5, overhangArea: 2 }));
    expect(value(a, 'supports')).toBe('off');
  });

  it('adds a brim for warping filaments, tall parts and parts resting on an edge', () => {
    expect(value(recommendSettings(input()), 'brim')).toBe(0);
    expect(why(recommendSettings(input()), 'brim')).toBe('brimNone');

    const abs = recommendSettings(input({ material: 'ABS' }));
    expect(value(abs, 'brim')).toBe(5);
    expect(setting(abs, 'brim').reason).toEqual({ code: 'brimWarp', params: { material: 'ABS' } });
    expect(value(recommendSettings(input({ material: 'PC' })), 'brim')).toBe(8);

    // PA-CF warps less: only a long first layer needs the brim.
    expect(value(recommendSettings(input({ material: 'PA-CF' })), 'brim')).toBe(0);
    expect(
      value(recommendSettings(input({ material: 'PA-CF' }, { footprintSpan: 140 })), 'brim'),
    ).toBe(5);

    const tall = recommendSettings(input({}, { tippingRisk: 4 }));
    expect([value(tall, 'brim'), why(tall, 'brim')]).toEqual([5, 'brimTall']);
    const edge = recommendSettings(input({}, { tippingRisk: 10, contactArea: 0 }));
    expect([value(edge, 'brim'), why(edge, 'brim')]).toEqual([8, 'brimUnstable']);
  });

  it('keeps temperatures and fan inside the filament ranges', () => {
    for (const material of MATERIAL_IDS) {
      const m = MATERIALS[material];
      for (const goal of GOALS) {
        const a = recommendSettings(input({ goal, material }));
        const nozzleC = value(a, 'nozzleTemp') as number;
        const bedC = value(a, 'bedTemp') as number;
        const fan = value(a, 'fan') as number;
        expect(nozzleC).toBeGreaterThanOrEqual(m.nozzleC[0]);
        expect(nozzleC).toBeLessThanOrEqual(m.nozzleC[1]);
        expect(bedC).toBeGreaterThanOrEqual(m.bedC[0]);
        expect(bedC).toBeLessThanOrEqual(m.bedC[1]);
        expect(fan).toBeGreaterThanOrEqual(m.fanPct[0]);
        expect(fan).toBeLessThanOrEqual(m.fanPct[1]);
      }
    }
  });

  it('prints hotter and with less fan for strength, cooler and with more fan for looks', () => {
    const strong = recommendSettings(input({ goal: 'strength', material: 'PETG' }));
    const pretty = recommendSettings(input({ goal: 'looks', material: 'PETG' }));
    expect(value(strong, 'nozzleTemp')).toBe(245);
    expect(value(pretty, 'nozzleTemp')).toBe(235);
    expect(value(strong, 'fan')).toBe(30);
    expect(value(pretty, 'fan')).toBe(50);
    expect(value(recommendSettings(input({ material: 'PETG' })), 'nozzleTemp')).toBe(240);
    // PLA has one fan value: no story about it.
    expect(why(recommendSettings(input({ goal: 'strength' })), 'fan')).toBe('fanFixed');
  });

  it('slows down for TPU and for tall, narrow parts', () => {
    expect(value(recommendSettings(input({ material: 'TPU', goal: 'speed' })), 'speed')).toBe(
      'slow',
    );
    const tall = recommendSettings(input({ goal: 'speed' }, { tippingRisk: 4 }));
    expect([value(tall, 'speed'), why(tall, 'speed')]).toEqual(['slow', 'speedTall']);
    const ball = recommendSettings(input({ goal: 'speed' }, { tippingRisk: 10, contactArea: 0 }));
    expect([value(ball, 'speed'), why(ball, 'speed')]).toEqual(['slow', 'speedUnstable']);
    expect(value(recommendSettings(input({ goal: 'speed' })), 'speed')).toBe('fast');
    expect(value(recommendSettings(input({ goal: 'looks' })), 'speed')).toBe('slowOuter');
    expect(value(recommendSettings(input()), 'speed')).toBe('normal');
  });

  it('irons a flat top only when the goal is looks', () => {
    const on = recommendSettings(input({ goal: 'looks' }));
    expect(value(on, 'ironing')).toBe('on');
    expect(setting(on, 'ironing').reason).toEqual({ code: 'ironingOn', params: { cm2: 4 } });
    const noTop = recommendSettings(input({ goal: 'looks' }, { flatTopArea: 20 }));
    expect([value(noTop, 'ironing'), why(noTop, 'ironing')]).toEqual(['off', 'ironingNoTop']);
    const strong = recommendSettings(input({ goal: 'strength' }));
    expect([value(strong, 'ironing'), why(strong, 'ironing')]).toEqual(['off', 'ironingNotLooks']);
  });

  it('warns about drying, fumes, heat, sun and the printer', () => {
    expect(warnings(recommendSettings(input()))).toEqual([]);
    expect(warnings(recommendSettings(input({ material: 'PA' })))).toContain('dryRequired');
    expect(warnings(recommendSettings(input({ material: 'PETG' })))).toContain('dryRecommended');
    expect(warnings(recommendSettings(input({ material: 'ABS' })))).toContain('fumes');
    expect(recommendSettings(input({ environment: 'hot' })).warnings).toContainEqual({
      code: 'heatLimit',
      params: { material: 'PLA', c: 55 },
    });
    expect(warnings(recommendSettings(input({ environment: 'outdoors' })))).toEqual([
      'heatLimit',
      'uvPoor',
    ]);
    expect(
      warnings(recommendSettings(input({ environment: 'outdoors', material: 'ASA' }))),
    ).not.toContain('uvPoor');
    expect(warnings(recommendSettings(input({ environment: 'flexes' })))).toContain('brittle');
    expect(
      warnings(recommendSettings(input({ environment: 'flexes', material: 'PETG' }))),
    ).not.toContain('brittle');
    expect(recommendSettings(input({}, { cosmeticExposure: 250 })).warnings).toContainEqual({
      code: 'cosmeticOnSupports',
      params: { cm2: 2.5 },
    });

    expect(recommendSettings(input({ material: 'ABS' })).issues).toEqual(['needsEnclosure']);
    expect(recommendSettings(input({ material: 'PLA-CF' })).issues).toEqual([
      'needsHardenedNozzle',
    ]);
    expect(recommendSettings(input()).issues).toEqual([]);
  });

  it('gives every setting a known reason, for every goal, filament, place and printer', () => {
    const printers: Printer[] = NOZZLE_SIZES.flatMap((nozzleMm) =>
      [false, true].flatMap((enclosure) =>
        [false, true].map((hardenedNozzle) => ({
          ...DEFAULT_PRINTER,
          nozzleMm,
          enclosure,
          hardenedNozzle,
        })),
      ),
    );
    const shapes: Partial<Metrics>[] = [
      {},
      { supportVolume: 3000, overhangArea: 400, stairStep: 600, cosmeticExposure: 80 },
      { tippingRisk: 10, contactArea: 0, flatTopArea: 0, footprintSpan: 160 },
    ];
    const options = SETTING_OPTIONS as Record<string, readonly string[]>;
    const reasons = new Set<string>(SETTING_REASONS);
    const warnings = new Set<string>(SETTING_WARNINGS);
    // 15 000 combinations: collect what's wrong and assert once, or the asserts take the time.
    const wrong: string[] = [];
    for (const goal of GOALS)
      for (const material of MATERIAL_IDS)
        for (const environment of [null, ...ENVIRONMENTS])
          for (const printer of printers)
            for (const shape of shapes) {
              const a = recommendSettings(input({ goal, material, environment, printer }, shape));
              const at = `${goal}/${material}/${environment}/${printer.nozzleMm}`;
              if (a.settings.length !== SETTING_KEYS.length) wrong.push(`${at}: count`);
              for (const s of a.settings) {
                if (!reasons.has(s.reason.code)) wrong.push(`${at}: ${s.reason.code}`);
                const ok =
                  typeof s.value === 'string'
                    ? options[s.key].includes(s.value)
                    : Number.isFinite(s.value);
                if (!ok) wrong.push(`${at}: ${s.key}=${s.value}`);
              }
              for (const w of a.warnings) if (!warnings.has(w.code)) wrong.push(`${at}: ${w.code}`);
            }
    expect(wrong).toEqual([]);
  });

  it('only uses params the app knows how to show', () => {
    const allowed = new Set(['material', 'c', 'cm2', 'cm3', 'mm', 'min', 'max', 'nozzle']);
    const ids = new Set<string>(MATERIAL_IDS);
    for (const material of MATERIAL_IDS as readonly MaterialId[]) {
      const a = recommendSettings(
        input(
          { material, environment: 'outdoors' },
          { supportVolume: 900, stairStep: 400, cosmeticExposure: 50 },
        ),
      );
      for (const n of [...a.settings.map((s) => s.reason), ...a.warnings]) {
        for (const [k, v] of Object.entries(n.params ?? {})) {
          expect(allowed).toContain(k);
          if (k === 'material') expect(ids).toContain(v);
          else expect(typeof v).toBe('number');
        }
      }
    }
  });
});
