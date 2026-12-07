import { describe, expect, it } from 'vitest';
import { MATERIAL_IDS, MATERIALS } from './materials';
import {
  BED_PRESETS,
  DEFAULT_PRINTER,
  blocks,
  parseBedSide,
  parsePrinter,
  printerIssues,
  type Printer,
} from './printer';

const open: Printer = DEFAULT_PRINTER;
const closed: Printer = { ...DEFAULT_PRINTER, enclosure: true };
const hardened: Printer = { ...DEFAULT_PRINTER, hardenedNozzle: true };

describe('printer issues', () => {
  it('the common open printer with a 0.4 brass nozzle prints PLA, PETG and TPU with no issue', () => {
    for (const id of ['PLA', 'PETG', 'TPU'] as const)
      expect(printerIssues(id, open), id).toEqual([]);
  });

  it('says when a material needs an enclosure, and stops saying it once there is one', () => {
    for (const id of ['ABS', 'ASA', 'PA', 'PC'] as const) {
      expect(printerIssues(id, open), id).toContain('needsEnclosure');
      expect(printerIssues(id, closed), id).not.toContain('needsEnclosure');
    }
    expect(printerIssues('PA-CF', { ...hardened })).toEqual(['enclosureHelps']);
  });

  it('carbon fibre needs a hardened nozzle of at least 0.4 mm, and those two block it', () => {
    for (const id of MATERIAL_IDS.filter((x) => MATERIALS[x].abrasive)) {
      expect(printerIssues(id, open), id).toContain('needsHardenedNozzle');
      expect(printerIssues(id, hardened), id).not.toContain('needsHardenedNozzle');
      expect(printerIssues(id, { ...hardened, nozzleMm: 0.2 }), id).toContain('nozzleTooSmall');
    }
    expect(blocks('needsHardenedNozzle')).toBe(true);
    expect(blocks('nozzleTooSmall')).toBe(true);
    expect(blocks('needsEnclosure')).toBe(false);
    expect(printerIssues('PLA', { ...open, nozzleMm: 0.2 })).toEqual([]);
  });
});

describe('a saved printer', () => {
  it('comes back as saved', () => {
    const p: Printer = {
      nozzleMm: 0.6,
      enclosure: true,
      hardenedNozzle: true,
      bed: { x: 300, y: 250, z: 400 },
    };
    expect(parsePrinter(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('falls back field by field on anything odd', () => {
    expect(parsePrinter(null)).toEqual(DEFAULT_PRINTER);
    expect(parsePrinter('x')).toEqual(DEFAULT_PRINTER);
    expect(parsePrinter({ nozzleMm: 0.5, enclosure: 'yes', hardenedNozzle: true })).toEqual({
      ...DEFAULT_PRINTER,
      hardenedNozzle: true,
    });
    // A printer saved before the bed existed gets the default bed.
    expect(parsePrinter({ nozzleMm: 0.6, enclosure: false, hardenedNozzle: false }).bed).toEqual(
      DEFAULT_PRINTER.bed,
    );
    expect(parsePrinter({ bed: { x: 220, y: 'big', z: 250 } }).bed).toEqual(DEFAULT_PRINTER.bed);
  });

  it('takes bed sides in whole mm, within reason', () => {
    expect(parseBedSide('256')).toBe(256);
    expect(parseBedSide(219.6)).toBe(220);
    expect(parseBedSide('')).toBeNull();
    expect(parseBedSide('12')).toBeNull();
    expect(parseBedSide(5000)).toBeNull();
    expect(parseBedSide('abc')).toBeNull();
  });

  it('the default bed is one of the presets, the smaller common one', () => {
    expect(BED_PRESETS).toContainEqual(DEFAULT_PRINTER.bed);
    expect(DEFAULT_PRINTER.bed).toEqual({ x: 220, y: 220, z: 250 });
  });
});
