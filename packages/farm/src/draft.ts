/**
 * The shop form's draft: what the owner types, as text, so a half-typed price stays on screen.
 * `fromDraft` turns it into settings; a number that doesn't read becomes NaN, which `checkShop`
 * reports as out of range on that field.
 */
import { MATERIAL_IDS, PRICE_PER_KG, type MaterialId } from '@layerwise/materials';
import type { ShopPrices } from './quote';
import type { ShopSettings } from './shop';

export interface ShopDraft extends Omit<ShopSettings, 'prices'> {
  /** Every filament, offered or not, so unticking one keeps its price for later. */
  perKg: Record<MaterialId, { on: boolean; text: string }>;
  perHour: string;
  handling: string;
  /** A percentage: "25" is a margin of 0.25. */
  margin: string;
  minimum: string;
}

/** A plain decimal, with a point or a comma: "1,5" and "1.5" both read 1.5. */
export function readNumber(text: string): number {
  const t = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : NaN;
}

const show = (n: number) => String(Math.round(n * 100) / 100);

/** Only the settings' own fields: a row read back may carry more (its id). */
export function toDraft(s: ShopSettings): ShopDraft {
  const { slug, name, note, currency, printer, open, prices } = s;
  const rest = { slug, name, note, currency, printer, open };
  const perKg = Object.fromEntries(
    MATERIAL_IDS.map((m) => {
      const price = prices.perKg[m];
      return [m, { on: price !== undefined, text: show(price ?? PRICE_PER_KG[m]) }];
    }),
  ) as ShopDraft['perKg'];
  return {
    ...rest,
    perKg,
    perHour: show(prices.perHour),
    handling: show(prices.handling),
    margin: show(prices.margin * 100),
    minimum: show(prices.minimum),
  };
}

export function fromDraft(d: ShopDraft): ShopSettings {
  const { perKg, perHour, handling, margin, minimum, ...rest } = d;
  const offered: ShopPrices['perKg'] = {};
  for (const m of MATERIAL_IDS) if (perKg[m].on) offered[m] = readNumber(perKg[m].text);
  return {
    ...rest,
    prices: {
      perKg: offered,
      perHour: readNumber(perHour),
      handling: readNumber(handling),
      margin: readNumber(margin) / 100,
      minimum: readNumber(minimum),
    },
  };
}
