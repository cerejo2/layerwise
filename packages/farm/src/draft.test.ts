import { describe, expect, it } from 'vitest';
import { fromDraft, readNumber, toDraft } from './draft';
import { DEFAULT_SHOP, checkShop } from './shop';

describe('the shop form draft', () => {
  it('reads numbers with a comma or a point, and nothing else', () => {
    expect(readNumber('1,5')).toBe(1.5);
    expect(readNumber(' 22.40 ')).toBe(22.4);
    expect(readNumber('')).toBeNaN();
    expect(readNumber('12a')).toBeNaN();
    expect(readNumber('1.000,5')).toBeNaN();
  });

  it('goes to the form and back unchanged, the margin as a percentage', () => {
    const d = toDraft(DEFAULT_SHOP);
    expect(d.margin).toBe('25');
    expect(d.perKg.PLA).toEqual({ on: true, text: '20' });
    expect(d.perKg.ASA).toEqual({ on: false, text: '28' });
    expect(fromDraft(d)).toEqual(DEFAULT_SHOP);
    expect(fromDraft(toDraft({ ...DEFAULT_SHOP, id: 'shop-1' } as typeof DEFAULT_SHOP))).toEqual(
      DEFAULT_SHOP,
    );
  });

  it('keeps an unticked filament out of the prices, whatever its text', () => {
    const d = toDraft(DEFAULT_SHOP);
    d.perKg.PETG = { on: false, text: 'oops' };
    d.perKg.ASA = { on: true, text: '30,5' };
    expect(fromDraft(d).prices.perKg).toEqual({ PLA: 20, ASA: 30.5 });
  });

  it('turns a typo into a number checkShop catches', () => {
    const d = { ...toDraft({ ...DEFAULT_SHOP, slug: 'ana-prints', name: 'Ana' }), perHour: 'x' };
    expect(checkShop(fromDraft(d))).toEqual([{ field: 'perHour', issue: 'priceRange' }]);
  });
});
