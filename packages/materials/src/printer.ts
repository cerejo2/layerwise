/**
 * The little the rules need to know about the printer (WORKFLOW §1.1 step 1): nozzle,
 * enclosure, nozzle hardness, and the bed size that decides when a part has to be split.
 */
import type { Bed } from '@layerwise/core';
import { MATERIALS, type Material, type MaterialId } from './materials';

export const NOZZLE_SIZES = [0.2, 0.4, 0.6, 0.8] as const;
export type NozzleMm = (typeof NOZZLE_SIZES)[number];

export interface Printer {
  nozzleMm: NozzleMm;
  /** A closed box that keeps the warm air in (or a printer with a hood). */
  enclosure: boolean;
  /** Hardened steel (or similar) instead of brass: survives carbon fibre. */
  hardenedNozzle: boolean;
  /** Build volume, mm. */
  bed: Bed;
}

/** Common build volumes, small to large. Any other size can be typed in. */
export const BED_PRESETS: readonly Bed[] = [
  { x: 180, y: 180, z: 180 },
  { x: 220, y: 220, z: 250 },
  { x: 250, y: 210, z: 210 },
  { x: 256, y: 256, z: 256 },
  { x: 350, y: 350, z: 350 },
];

/** A bed side outside this range (mm) is a typo, not a printer. */
export const BED_MIN = 50;
export const BED_MAX = 1000;

/**
 * The most common printer: open, 0.4 mm brass nozzle, a 220 × 220 × 250 bed (the smaller of
 * the common sizes, so a split is offered rather than missed).
 */
export const DEFAULT_PRINTER: Printer = {
  nozzleMm: 0.4,
  enclosure: false,
  hardenedNozzle: false,
  bed: BED_PRESETS[1],
};

export const sameBed = (a: Bed, b: Bed): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

/** What can stand between a printer and a material. */
export const PRINTER_ISSUES = [
  'needsEnclosure',
  'enclosureHelps',
  'needsHardenedNozzle',
  'nozzleTooSmall',
] as const;
export type PrinterIssue = (typeof PRINTER_ISSUES)[number];

/** Fibres clog nozzles narrower than this. */
const MIN_FIBRE_NOZZLE = 0.4;

export function printerIssues(material: Material | MaterialId, p: Printer): PrinterIssue[] {
  const m = typeof material === 'string' ? MATERIALS[material] : material;
  const out: PrinterIssue[] = [];
  if (!p.enclosure && m.enclosure === 'needed') out.push('needsEnclosure');
  if (!p.enclosure && m.enclosure === 'helps') out.push('enclosureHelps');
  if (m.abrasive && !p.hardenedNozzle) out.push('needsHardenedNozzle');
  if (m.abrasive && p.nozzleMm < MIN_FIBRE_NOZZLE) out.push('nozzleTooSmall');
  return out;
}

/** These ruin the printer or the print, not just make it harder. */
export const blocks = (issue: PrinterIssue): boolean =>
  issue === 'needsHardenedNozzle' || issue === 'nozzleTooSmall';

/** A printer read back from storage, each field checked on its own. */
export function parsePrinter(raw: unknown): Printer {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const nozzle = NOZZLE_SIZES.find((n) => n === o.nozzleMm);
  return {
    bed: parseBed(o.bed) ?? DEFAULT_PRINTER.bed,
    nozzleMm: nozzle ?? DEFAULT_PRINTER.nozzleMm,
    enclosure: typeof o.enclosure === 'boolean' ? o.enclosure : DEFAULT_PRINTER.enclosure,
    hardenedNozzle:
      typeof o.hardenedNozzle === 'boolean' ? o.hardenedNozzle : DEFAULT_PRINTER.hardenedNozzle,
  };
}

/** A bed side typed or stored: whole mm within BED_MIN–BED_MAX, or null. */
export function parseBedSide(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const mm = Math.round(n);
  return mm >= BED_MIN && mm <= BED_MAX ? mm : null;
}

function parseBed(raw: unknown): Bed | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const x = parseBedSide(o.x);
  const y = parseBedSide(o.y);
  const z = parseBedSide(o.z);
  return x !== null && y !== null && z !== null ? { x, y, z } : null;
}
