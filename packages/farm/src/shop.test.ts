import { DEFAULT_PRINTER } from '@layerwise/materials';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SHOP, checkShop, parseShop, slugFrom, type ShopSettings } from './shop';

const shop = (over: Partial<ShopSettings> = {}): ShopSettings => ({
  ...DEFAULT_SHOP,
  slug: 'nerd-prints',
  name: 'NERD prints',
  ...over,
});

describe('shop settings', () => {
  it('starts from settings that pass', () => {
    expect(checkShop(shop())).toEqual([]);
  });

  it('wants a link name of 3 to 40 lowercase letters, digits and inner hyphens', () => {
    for (const bad of ['ab', '-abc', 'abc-', 'Abc', 'a b c', 'ação', 'x'.repeat(41)])
      expect(checkShop(shop({ slug: bad }))).toContainEqual({ field: 'slug', issue: 'slugFormat' });
    for (const good of ['abc', 'nerd-3d', 'x'.repeat(40)])
      expect(checkShop(shop({ slug: good }))).toEqual([]);
  });

  it('suggests a link name from the shop name', () => {
    expect(slugFrom('Impressões do João, Lda.')).toBe('impressoes-do-joao-lda');
    expect(slugFrom('  3D  Farm!! ')).toBe('3d-farm');
    expect(slugFrom('é')).toBe('');
    expect(slugFrom('a'.repeat(60))).toHaveLength(40);
  });

  it('wants a name and keeps the note short', () => {
    expect(checkShop(shop({ name: '  ' }))).toContainEqual({ field: 'name', issue: 'nameLength' });
    expect(checkShop(shop({ note: 'x'.repeat(501) }))).toContainEqual({
      field: 'note',
      issue: 'noteLength',
    });
  });

  it('wants at least one filament, each at a price that is not a typo', () => {
    const none = shop({ prices: { ...DEFAULT_SHOP.prices, perKg: {} } });
    expect(checkShop(none)).toContainEqual({ field: 'perKg', issue: 'noFilament' });
    const free = shop({ prices: { ...DEFAULT_SHOP.prices, perKg: { PLA: 0 } } });
    expect(checkShop(free)).toContainEqual({
      field: 'perKg',
      issue: 'priceRange',
      material: 'PLA',
    });
  });

  it('keeps the other prices within sane bounds', () => {
    const p = DEFAULT_SHOP.prices;
    expect(checkShop(shop({ prices: { ...p, perHour: -1 } }))).toContainEqual({
      field: 'perHour',
      issue: 'priceRange',
    });
    expect(checkShop(shop({ prices: { ...p, margin: 4 } }))).toContainEqual({
      field: 'margin',
      issue: 'priceRange',
    });
    expect(checkShop(shop({ prices: { ...p, minimum: Number.NaN } }))).toContainEqual({
      field: 'minimum',
      issue: 'priceRange',
    });
  });

  it('does not offer a filament the printer would be ruined by', () => {
    // Carbon fibre on a brass nozzle.
    const cf = shop({ prices: { ...DEFAULT_SHOP.prices, perKg: { PLA: 20, 'PLA-CF': 35 } } });
    expect(checkShop(cf)).toContainEqual({
      field: 'perKg',
      issue: 'filamentBlocked',
      material: 'PLA-CF',
    });
    const hardened = { ...cf, printer: { ...DEFAULT_PRINTER, hardenedNozzle: true } };
    expect(checkShop(hardened)).toEqual([]);
  });

  it('reads settings back from the database, dropping what it does not know', () => {
    const raw = {
      slug: 'nerd-prints',
      name: 'NERD prints',
      note: 'Pick-up at DETI',
      currency: 'EUR',
      open: true,
      printer: {
        nozzleMm: 0.4,
        enclosure: true,
        hardenedNozzle: false,
        bed: { x: 256, y: 256, z: 256 },
      },
      prices: { perKg: { PLA: 18, WOOD: 30 }, perHour: 2, handling: 1, margin: 0.2, minimum: 4 },
    };
    const s = parseShop(raw);
    expect(s).not.toBeNull();
    expect(s!.prices.perKg).toEqual({ PLA: 18 });
    expect(s!.printer.enclosure).toBe(true);
    expect(parseShop({ ...raw, currency: 'XYZ' })!.currency).toBe('EUR');
    expect(parseShop(null)).toBeNull();
    expect(parseShop({ ...raw, slug: 42 })).toBeNull();
  });
});
