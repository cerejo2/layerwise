import { GOALS } from '@layerwise/core';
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
});
