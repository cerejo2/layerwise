import { describe, expect, it } from 'vitest';
import { quote, type ShopPrices } from './quote';

const prices: ShopPrices = {
  perKg: { PLA: 20, PETG: 24 },
  perHour: 1.5,
  handling: 2,
  margin: 0.25,
  minimum: 5,
};

// The worked examples of docs/phase7-plan.md, done by hand before the code.
describe('quote', () => {
  it('prices one part: filament, machine time, handling, then the margin', () => {
    // filament 40–56 g × 20 €/kg = 0.80–1.12; machine 2–3 h × 1.5 = 3.00–4.50; + 2 handling
    // = 5.80–7.62; × 1.25 = 7.25–9.525, the range widened to 10 cents: 7.20–9.60.
    const q = quote([{ grams: [40, 56], minutes: [120, 180], copies: 1 }], 'PLA', prices, 1);
    expect(q).not.toBeNull();
    expect(q!.filament[0]).toBeCloseTo(0.8);
    expect(q!.filament[1]).toBeCloseTo(1.12);
    expect(q!.machine).toEqual([3, 4.5]);
    expect(q!.handling).toBe(2);
    expect(q!.margin[0]).toBeCloseTo(1.45);
    expect(q!.margin[1]).toBeCloseTo(1.905);
    expect(q!.total).toEqual([7.2, 9.6]);
    expect(q!.atMinimum).toEqual([false, false]);
  });

  it('multiplies by the quantity but charges the handling once', () => {
    // 3 copies: filament 2.40–3.36, machine 9.00–13.50, + 2 = 13.40–18.86, × 1.25 = 16.75–23.575.
    const q = quote([{ grams: [40, 56], minutes: [120, 180], copies: 1 }], 'PLA', prices, 3);
    expect(q!.total).toEqual([16.7, 23.6]);
  });

  it('adds the pieces of a split and their copies', () => {
    // Two pieces and four dowels: filament (30 + 20 + 4 × 1) × 24 / 1000 = 1.296 at the low end.
    const q = quote(
      [
        { grams: [30, 40], minutes: [60, 90], copies: 1 },
        { grams: [20, 30], minutes: [60, 60], copies: 1 },
        { grams: [1, 1], minutes: [5, 5], copies: 4 },
      ],
      'PETG',
      prices,
      1,
    );
    expect(q!.filament[0]).toBeCloseTo(1.296);
    expect(q!.machine[0]).toBeCloseTo((140 / 60) * 1.5);
  });

  it('never goes under the shop minimum', () => {
    // 2–3 g and 10–15 min come to 2.86–3.04 with the margin: the minimum, 5, both ends.
    const q = quote([{ grams: [2, 3], minutes: [10, 15], copies: 1 }], 'PLA', prices, 1);
    expect(q!.total).toEqual([5, 5]);
    expect(q!.atMinimum).toEqual([true, true]);
  });

  it('raises only the end that falls under the minimum', () => {
    const q = quote([{ grams: [10, 30], minutes: [30, 120], copies: 1 }], 'PLA', prices, 1);
    expect(q!.total[0]).toBe(5);
    expect(q!.atMinimum).toEqual([true, false]);
    expect(q!.total[1]).toBeGreaterThan(5);
  });

  it('has no quote for a filament the shop does not offer', () => {
    expect(quote([{ grams: [1, 2], minutes: [1, 2], copies: 1 }], 'ABS', prices, 1)).toBeNull();
  });

  it('keeps a range that holds the figures it rounds', () => {
    const q = quote([{ grams: [33.3, 47.7], minutes: [77, 131], copies: 2 }], 'PLA', prices, 7);
    const low = ((33.3 * 2 * 20) / 1000 + (77 * 2 * 1.5) / 60) * 7 + 2;
    const high = ((47.7 * 2 * 20) / 1000 + (131 * 2 * 1.5) / 60) * 7 + 2;
    expect(q!.total[0]).toBeLessThanOrEqual(low * 1.25);
    expect(q!.total[1]).toBeGreaterThanOrEqual(high * 1.25);
    expect(q!.total[1] - high * 1.25).toBeLessThan(0.1);
  });

  it('refuses a quantity that is not a whole number from 1 to 100', () => {
    const line = [
      { grams: [1, 2] as [number, number], minutes: [1, 2] as [number, number], copies: 1 },
    ];
    expect(() => quote(line, 'PLA', prices, 0)).toThrow();
    expect(() => quote(line, 'PLA', prices, 1.5)).toThrow();
    expect(() => quote(line, 'PLA', prices, 101)).toThrow();
  });
});
