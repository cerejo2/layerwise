import {
  CANDIDATE_SOURCES,
  FIXTURE_IDS,
  GOALS,
  METRIC_KEYS,
  POSE_KINDS,
  REASON_CODES,
} from '@layerwise/core';
import type { Metrics } from '@layerwise/core';
import {
  CHOICE_REASONS,
  DEFAULT_PRINTER,
  ENVIRONMENTS,
  MATERIAL_IDS,
  NOZZLE_SIZES,
  PRINTER_ISSUES,
  SETTING_KEYS,
  SETTING_OPTIONS,
  SETTING_REASONS,
  SETTING_WARNINGS,
  recommendSettings,
} from '@layerwise/materials';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import pt from './locales/pt.json';

type Tree = { [key: string]: string | Tree };

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

describe('locales', () => {
  it('EN and PT have exactly the same keys', () => {
    expect(keys(pt).sort()).toEqual(keys(en).sort());
  });

  it('no string is empty', () => {
    const hasEmpty = (tree: Tree): boolean =>
      Object.values(tree).some((v) => (typeof v === 'string' ? v.trim() === '' : hasEmpty(v)));
    expect(hasEmpty(en)).toBe(false);
    expect(hasEmpty(pt)).toBe(false);
  });

  it('every engine goal has a label in both languages', () => {
    for (const goal of GOALS) {
      expect(en.goals[goal]).toBeTruthy();
      expect(pt.goals[goal]).toBeTruthy();
    }
  });

  // The engine speaks in codes; every code it can emit must have words in the app.
  it('every engine code has a translation', () => {
    const groups: [string, readonly string[]][] = [
      ['reasons', REASON_CODES],
      ['pose', POSE_KINDS],
      ['metrics', METRIC_KEYS],
      ['sources', CANDIDATE_SOURCES],
      ['fixtures', FIXTURE_IDS],
      ['materials.names', MATERIAL_IDS],
      ['printer.issue', PRINTER_ISSUES],
      ['choice.reason', CHOICE_REASONS],
      ['print.key', SETTING_KEYS],
      ['print.reason', SETTING_REASONS],
      ['print.warning', SETTING_WARNINGS],
      ...Object.entries(SETTING_OPTIONS).map(([key, options]): [string, readonly string[]] => [
        `print.option.${key}`,
        options,
      ]),
    ];
    const all = new Set(keys(en));
    for (const [group, codes] of groups) {
      for (const code of codes) expect(all.has(`${group}.${code}`), `${group}.${code}`).toBe(true);
    }
  });

  it('reasons use only the parameters the engine sends', () => {
    // supportsReduced → {{pct}}, supportsTradeoff → {{cm3}}, moreBedContact → {{cm2}}, ...
    const vars = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
    for (const code of REASON_CODES) {
      expect(vars(pt.reasons[code]), code).toEqual(vars(en.reasons[code]));
      for (const v of vars(en.reasons[code])) expect(['pct', 'cm2', 'cm3'], code).toContain(v);
    }
  });

  it('material reasons use only the parameters the rules send', () => {
    const vars = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
    for (const code of CHOICE_REASONS) {
      expect(vars(pt.choice.reason[code]), code).toEqual(vars(en.choice.reason[code]));
      for (const v of vars(en.choice.reason[code])) expect(['c', 'other'], code).toContain(v);
    }
  });

  it('settings notes use exactly the parameters the rules send', () => {
    // Every code the rules can give, with the params it came with, over a wide sweep.
    const sent = new Map<string, Set<string>>();
    const base: Metrics = {
      supportVolume: 0,
      overhangArea: 0,
      buildHeight: 20,
      contactArea: 400,
      stairStep: 0,
      tippingRisk: 1,
      loadAcrossLayers: 0.5,
      cosmeticExposure: 0,
      footprintSpan: 28,
      flatTopArea: 400,
      skinArea: 400,
      bedLong: 20,
      bedShort: 20,
    };
    const shapes: Partial<Metrics>[] = [
      {},
      { supportVolume: 3000, overhangArea: 400, stairStep: 600, cosmeticExposure: 80 },
      { supportVolume: 900, overhangArea: 120 },
      { tippingRisk: 4, footprintSpan: 140, flatTopArea: 0 },
      { tippingRisk: 10, contactArea: 0 },
    ];
    for (const goal of GOALS)
      for (const material of MATERIAL_IDS)
        for (const environment of [null, ...ENVIRONMENTS])
          for (const nozzleMm of NOZZLE_SIZES)
            for (const shape of shapes) {
              const a = recommendSettings({
                goal,
                material,
                environment,
                printer: { ...DEFAULT_PRINTER, nozzleMm },
                metrics: { ...base, ...shape },
                partVolume: 8000,
              });
              const notes = [
                ...a.settings.map((x) => ({ group: 'reason', ...x.reason })),
                ...a.warnings.map((w) => ({ group: 'warning', ...w })),
              ];
              for (const n of notes) {
                const key = `${n.group}.${n.code}`;
                const params = sent.get(key) ?? new Set<string>();
                for (const k of Object.keys(n.params ?? {})) params.add(k);
                sent.set(key, params);
              }
            }
    const vars = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
    const print = { en: en.print as Tree, pt: pt.print as Tree };
    const text = (lang: 'en' | 'pt', key: string) => {
      const [group, code] = key.split('.');
      return (print[lang][group] as Tree)[code] as string;
    };
    const codes = [
      ...SETTING_REASONS.map((c) => `reason.${c}`),
      ...SETTING_WARNINGS.map((c) => `warning.${c}`),
    ];
    for (const key of codes) {
      expect(sent.has(key), `${key} is never given`).toBe(true);
      const want = [...(sent.get(key) ?? [])].sort();
      expect(vars(text('en', key)), key).toEqual(want);
      expect(vars(text('pt', key)), key).toEqual(want);
    }
  });
});
