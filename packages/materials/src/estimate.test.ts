import type { Metrics } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import {
  PRICE_PER_KG,
  estimatePrint,
  parsePrice,
  parsePrices,
  type EstimateInput,
} from './estimate';
import { MATERIAL_IDS, type MaterialId } from './materials';
import { DEFAULT_PRINTER, type NozzleMm } from './printer';
import { recommendSettings, type SettingKey, type SettingsAdvice } from './settings';
import type { Goal } from '@layerwise/core';

/** A 20 mm cube standing on a face. */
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

function input(
  over: { goal?: Goal; material?: MaterialId; nozzle?: NozzleMm } = {},
  m: Partial<Metrics> = {},
  part = { volume: 8000, surfaceArea: 2400 },
): EstimateInput {
  const material = over.material ?? 'PLA';
  const printer = { ...DEFAULT_PRINTER, nozzleMm: over.nozzle ?? DEFAULT_PRINTER.nozzleMm };
  const metrics = { ...cube, ...m };
  const advice = recommendSettings({
    goal: over.goal ?? 'balanced',
    material,
    printer,
    environment: null,
    metrics,
    partVolume: part.volume,
  });
  return { ...part, metrics, advice, material, printer, pricePerKg: PRICE_PER_KG[material] };
}

function withSetting(advice: SettingsAdvice, key: SettingKey, value: number | string) {
  return {
    ...advice,
    settings: advice.settings.map((s) => (s.key === key ? { ...s, value } : s)),
  };
}

const mid = (r: readonly [number, number]) => (r[0] + r[1]) / 2;

describe('estimatePrint', () => {
  it('a 20 mm cube in PLA comes out at a few grams and a quarter of an hour or so', () => {
    const e = estimatePrint(input());
    expect(e.grams[0]).toBeGreaterThan(3);
    expect(e.grams[1]).toBeLessThan(8);
    expect(e.minutes[0]).toBeGreaterThan(5);
    expect(e.minutes[1]).toBeLessThan(45);
  });

  it('is always a range, low below high', () => {
    for (const material of MATERIAL_IDS) {
      const e = estimatePrint(input({ material }));
      for (const r of [e.grams, e.minutes, e.cost]) {
        expect(r[0]).toBeGreaterThan(0);
        expect(r[1]).toBeGreaterThan(r[0]);
      }
    }
  });

  it('more infill, more walls or more support mean more filament', () => {
    const base = input();
    const g = (x: EstimateInput) => mid(estimatePrint(x).grams);
    expect(g({ ...base, advice: withSetting(base.advice, 'infill', 40) })).toBeGreaterThan(g(base));
    expect(g({ ...base, advice: withSetting(base.advice, 'walls', 6) })).toBeGreaterThan(g(base));
    expect(g(input({}, { supportVolume: 5000 }))).toBeGreaterThan(g(base));
  });

  it('never weighs more than the part would solid, plus its support', () => {
    // A small solid lump: walls and skins fill it all.
    const lump = input({ goal: 'strength' }, { skinArea: 25 }, { volume: 125, surfaceArea: 150 });
    expect(estimatePrint(lump).grams[1]).toBeLessThanOrEqual((125 / 1000) * 1.24 * 1.2 + 1e-9);
  });

  it('more layers take longer, even for the same filament', () => {
    const flat = estimatePrint(input({}, { buildHeight: 10 }));
    const tall = estimatePrint(input({}, { buildHeight: 80 }));
    expect(mid(tall.minutes)).toBeGreaterThan(mid(flat.minutes));
  });

  it('TPU is slower than PLA, and a bigger nozzle is faster', () => {
    expect(mid(estimatePrint(input({ material: 'TPU' })).minutes)).toBeGreaterThan(
      mid(estimatePrint(input()).minutes),
    );
    const big = { volume: 200_000, surfaceArea: 25_000 };
    expect(mid(estimatePrint(input({ nozzle: 0.6 }, {}, big)).minutes)).toBeLessThan(
      mid(estimatePrint(input({ nozzle: 0.4 }, {}, big)).minutes),
    );
  });

  it('cost is the filament at the price per kg', () => {
    const x = { ...input(), pricePerKg: 25 };
    const e = estimatePrint(x);
    expect(e.cost[0]).toBeCloseTo((e.grams[0] * 25) / 1000, 9);
    expect(e.cost[1]).toBeCloseTo((e.grams[1] * 25) / 1000, 9);
  });
});

describe('filament prices', () => {
  it('has a starting price for every filament', () => {
    for (const id of MATERIAL_IDS) expect(PRICE_PER_KG[id]).toBeGreaterThan(0);
  });

  it('reads saved prices back, keeping the defaults for anything odd', () => {
    expect(parsePrices({ PLA: 18, PETG: '23.5', TPU: -4, XYZ: 10, PC: 'cheap' })).toEqual({
      ...PRICE_PER_KG,
      PLA: 18,
      PETG: 23.5,
    });
    expect(parsePrices(null)).toEqual(PRICE_PER_KG);
  });

  it('reads a typed price, with a comma or a point, and refuses nonsense', () => {
    expect(parsePrice('24')).toBe(24);
    expect(parsePrice('22,5')).toBe(22.5);
    expect(parsePrice(' 19.90 ')).toBe(19.9);
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('0')).toBeNull();
    expect(parsePrice('-3')).toBeNull();
    expect(parsePrice('1000')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });
});
