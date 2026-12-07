/**
 * The little the rules need to know about the printer (WORKFLOW §1.1 step 1). The bed size
 * joins in Phase 4, when parts too big for it get split.
 */
import { MATERIALS, type Material, type MaterialId } from './materials';

export const NOZZLE_SIZES = [0.2, 0.4, 0.6, 0.8] as const;
export type NozzleMm = (typeof NOZZLE_SIZES)[number];

export interface Printer {
  nozzleMm: NozzleMm;
  /** A closed box that keeps the warm air in (or a printer with a hood). */
  enclosure: boolean;
  /** Hardened steel (or similar) instead of brass: survives carbon fibre. */
  hardenedNozzle: boolean;
}

/** The most common printer: open, 0.4 mm brass nozzle. */
export const DEFAULT_PRINTER: Printer = { nozzleMm: 0.4, enclosure: false, hardenedNozzle: false };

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
    nozzleMm: nozzle ?? DEFAULT_PRINTER.nozzleMm,
    enclosure: typeof o.enclosure === 'boolean' ? o.enclosure : DEFAULT_PRINTER.enclosure,
    hardenedNozzle:
      typeof o.hardenedNozzle === 'boolean' ? o.hardenedNozzle : DEFAULT_PRINTER.hardenedNozzle,
  };
}
