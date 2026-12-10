/**
 * A shop's settings (docs/phase7-plan.md): its link, what clients read, its printer and its
 * prices. `checkShop` says what is wrong field by field, for the form; `parseShop` reads a row
 * back from the database, keeping only what it knows.
 */
import {
  DEFAULT_PRINTER,
  MATERIAL_IDS,
  PRICE_PER_KG,
  blocks,
  isMaterialId,
  parsePrinter,
  printerIssues,
  type MaterialId,
  type Printer,
} from '@layerwise/materials';
import type { ShopPrices } from './quote';

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'BRL'] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface ShopSettings {
  /** The link: `#s=<slug>`. */
  slug: string;
  name: string;
  /** For clients: turnaround, where to pick up. */
  note: string;
  currency: Currency;
  printer: Printer;
  prices: ShopPrices;
  /** A closed shop's link says so and takes no jobs. */
  open: boolean;
}

/** 3 to 40 characters: lowercase letters, digits, hyphens inside. */
export const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const NAME_MAX = 60;
export const NOTE_MAX = 500;

/** Where the shop form starts: PLA and PETG at the app's starting prices. */
export const DEFAULT_SHOP: ShopSettings = {
  slug: '',
  name: '',
  note: '',
  currency: 'EUR',
  printer: DEFAULT_PRINTER,
  prices: {
    perKg: { PLA: PRICE_PER_KG.PLA, PETG: PRICE_PER_KG.PETG },
    perHour: 1.5,
    handling: 2,
    margin: 0.25,
    minimum: 5,
  },
  open: true,
};

/** Bounds past which a price is a typo, not a choice. */
export const SHOP_BOUNDS = {
  perKg: [1, 1000],
  perHour: [0, 100],
  handling: [0, 1000],
  margin: [0, 3],
  minimum: [0, 10_000],
} as const;

export type ShopField =
  'slug' | 'name' | 'note' | 'perKg' | 'perHour' | 'handling' | 'margin' | 'minimum';
export type ShopIssue =
  'slugFormat' | 'nameLength' | 'noteLength' | 'noFilament' | 'priceRange' | 'filamentBlocked';
export interface ShopProblem {
  field: ShopField;
  issue: ShopIssue;
  material?: MaterialId;
}

const within = (v: number, [lo, hi]: readonly [number, number]) =>
  Number.isFinite(v) && v >= lo && v <= hi;

export function checkShop(s: ShopSettings): ShopProblem[] {
  const out: ShopProblem[] = [];
  if (!SLUG.test(s.slug)) out.push({ field: 'slug', issue: 'slugFormat' });
  const name = s.name.trim();
  if (name.length < 1 || name.length > NAME_MAX) out.push({ field: 'name', issue: 'nameLength' });
  if (s.note.length > NOTE_MAX) out.push({ field: 'note', issue: 'noteLength' });
  const offered = MATERIAL_IDS.filter((m) => s.prices.perKg[m] !== undefined);
  if (offered.length === 0) out.push({ field: 'perKg', issue: 'noFilament' });
  for (const m of offered) {
    if (!within(s.prices.perKg[m]!, SHOP_BOUNDS.perKg))
      out.push({ field: 'perKg', issue: 'priceRange', material: m });
    if (printerIssues(m, s.printer).some(blocks))
      out.push({ field: 'perKg', issue: 'filamentBlocked', material: m });
  }
  for (const f of ['perHour', 'handling', 'margin', 'minimum'] as const)
    if (!within(s.prices[f], SHOP_BOUNDS[f])) out.push({ field: f, issue: 'priceRange' });
  return out;
}

/** A link name from the shop's name: accents dropped, anything else a hyphen. May be empty. */
export function slugFrom(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s.length >= 3 ? s : '';
}

/** A shop row read back, or null when its link or name is missing. */
export function parseShop(raw: unknown): ShopSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.slug !== 'string' || typeof o.name !== 'string') return null;
  const p =
    typeof o.prices === 'object' && o.prices !== null ? (o.prices as Record<string, unknown>) : {};
  const rawKg =
    typeof p.perKg === 'object' && p.perKg !== null ? (p.perKg as Record<string, unknown>) : {};
  const perKg: Partial<Record<MaterialId, number>> = {};
  for (const [k, v] of Object.entries(rawKg))
    if (isMaterialId(k) && typeof v === 'number') perKg[k] = v;
  const num = (key: keyof typeof SHOP_BOUNDS) =>
    typeof p[key] === 'number' ? (p[key] as number) : (DEFAULT_SHOP.prices[key] as number);
  return {
    slug: o.slug,
    name: o.name,
    note: typeof o.note === 'string' ? o.note : '',
    currency: CURRENCIES.find((c) => c === o.currency) ?? 'EUR',
    printer: parsePrinter(o.printer),
    prices: {
      perKg,
      perHour: num('perHour'),
      handling: num('handling'),
      margin: num('margin'),
      minimum: num('minimum'),
    },
    open: o.open !== false,
  };
}
