/**
 * The shop's quote (WORKFLOW §1.2, docs/phase7-plan.md): filament by weight, machine time by the
 * hour, a handling fee once per job, then the shop's margin, never under its minimum. The
 * estimate is a range, so the quote is too; the shop sets the final price when it accepts.
 */
import type { MaterialId } from '@layerwise/materials';

/** The shop's prices, in its own currency. */
export interface ShopPrices {
  /** Per kg of each filament the shop offers. A filament missing here is not offered. */
  perKg: Partial<Record<MaterialId, number>>;
  /** Per hour of machine time. */
  perHour: number;
  /** Once per job: preparing the file, removing supports, packing. */
  handling: number;
  /** On top of everything, as a fraction (0.25 is 25%). */
  margin: number;
  /** The least a job costs. */
  minimum: number;
}

/** One thing to print: the whole part, a piece of a split, or a set of dowels. */
export interface QuoteLine {
  grams: [number, number];
  minutes: [number, number];
  /** Copies of it in one job (dowels come several to a split). */
  copies: number;
}

export interface Quote {
  /** For all copies and the whole quantity, low and high. */
  filament: [number, number];
  machine: [number, number];
  handling: number;
  margin: [number, number];
  /** What the client is quoted: the sum, widened to 10 cents, and at least the minimum. */
  total: [number, number];
  /** Which end the minimum raised. */
  atMinimum: [boolean, boolean];
}

export const MAX_QUANTITY = 100;

/** The quote, or null when the shop doesn't offer that filament. */
export function quote(
  lines: readonly QuoteLine[],
  material: MaterialId,
  prices: ShopPrices,
  quantity: number,
): Quote | null {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY)
    throw new RangeError(`A quantity is a whole number from 1 to ${MAX_QUANTITY}.`);
  const perKg = prices.perKg[material];
  if (perKg === undefined) return null;
  const sum = (end: 0 | 1, key: 'grams' | 'minutes') =>
    lines.reduce((s, l) => s + l[key][end] * l.copies, 0) * quantity;
  const filament: [number, number] = [
    (sum(0, 'grams') * perKg) / 1000,
    (sum(1, 'grams') * perKg) / 1000,
  ];
  const machine: [number, number] = [
    (sum(0, 'minutes') / 60) * prices.perHour,
    (sum(1, 'minutes') / 60) * prices.perHour,
  ];
  const before = (end: 0 | 1) => filament[end] + machine[end] + prices.handling;
  const margin: [number, number] = [before(0) * prices.margin, before(1) * prices.margin];
  // Widened, not rounded: the low end down and the high end up, so the range holds the sums.
  const low = Math.floor((before(0) + margin[0]) * 10 + 1e-6) / 10;
  const high = Math.ceil((before(1) + margin[1]) * 10 - 1e-6) / 10;
  return {
    filament,
    machine,
    handling: prices.handling,
    margin,
    total: [Math.max(prices.minimum, low), Math.max(prices.minimum, high)],
    atMinimum: [low < prices.minimum, high < prices.minimum],
  };
}

/**
 * The part the shop page quotes as a preview: a small bracket of 32–40 g and 1½–2 hours, about
 * what a client sends most. Round figures for the preview, not an estimate of a real file.
 */
export const SAMPLE_LINE: QuoteLine = { grams: [32, 40], minutes: [95, 125], copies: 1 };
