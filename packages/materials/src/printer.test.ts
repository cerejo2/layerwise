import { describe, expect, it } from 'vitest';
import { MATERIAL_IDS, MATERIALS } from './materials';
import { DEFAULT_PRINTER, blocks, parsePrinter, printerIssues, type Printer } from './printer';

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
    const p: Printer = { nozzleMm: 0.6, enclosure: true, hardenedNozzle: true };
    expect(parsePrinter(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('falls back field by field on anything odd', () => {
    expect(parsePrinter(null)).toEqual(DEFAULT_PRINTER);
    expect(parsePrinter('x')).toEqual(DEFAULT_PRINTER);
    expect(parsePrinter({ nozzleMm: 0.5, enclosure: 'yes', hardenedNozzle: true })).toEqual({
      ...DEFAULT_PRINTER,
      hardenedNozzle: true,
    });
  });
});
