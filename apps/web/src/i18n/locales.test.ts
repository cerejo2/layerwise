import {
  CANDIDATE_SOURCES,
  FIXTURE_IDS,
  GOALS,
  METRIC_KEYS,
  POSE_KINDS,
  REASON_CODES,
} from '@layerwise/core';
import { CHOICE_REASONS, MATERIAL_IDS, PRINTER_ISSUES } from '@layerwise/materials';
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
});
