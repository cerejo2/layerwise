import { describe, expect, it } from 'vitest';
import { MATERIAL_IDS, MATERIALS, WARP_LEVELS, baseOf, isMaterialId, warpRank } from './materials';

describe('the material table', () => {
  it('has one entry per id, under its own id', () => {
    expect(Object.keys(MATERIALS).sort()).toEqual([...MATERIAL_IDS].sort());
    for (const id of MATERIAL_IDS) expect(MATERIALS[id].id).toBe(id);
  });

  it('keeps every value in a printable range', () => {
    for (const m of Object.values(MATERIALS)) {
      const [n0, n1] = m.nozzleC;
      const [b0, b1] = m.bedC;
      expect(n0, m.id).toBeLessThan(n1);
      expect(n0, m.id).toBeGreaterThanOrEqual(180);
      expect(n1, m.id).toBeLessThanOrEqual(320);
      expect(b0, m.id).toBeLessThan(b1);
      expect(b0, m.id).toBeGreaterThanOrEqual(0);
      expect(b1, m.id).toBeLessThanOrEqual(130);
      expect(m.overhangDeg, m.id).toBeGreaterThanOrEqual(30);
      expect(m.overhangDeg, m.id).toBeLessThanOrEqual(60);
      expect(m.densityGcm3, m.id).toBeGreaterThan(1);
      expect(m.densityGcm3, m.id).toBeLessThan(1.4);
      expect(m.fanPct[0], m.id).toBeLessThanOrEqual(m.fanPct[1]);
      expect(m.heatC, m.id).toBeGreaterThan(40);
      expect(WARP_LEVELS).toContain(m.warp);
    }
  });

  // WORKFLOW §2.5, the starting values.
  it('matches the plan: overhang limits', () => {
    expect(MATERIALS.PLA.overhangDeg).toBe(50);
    expect(MATERIALS.TPU.overhangDeg).toBe(35);
    for (const id of ['PETG', 'ABS', 'ASA', 'PA', 'PC'] as const) {
      expect(MATERIALS[id].overhangDeg, id).toBe(45);
    }
  });

  it('matches the plan: enclosures, drying and warping', () => {
    for (const id of ['ABS', 'ASA', 'PA', 'PC'] as const) {
      expect(MATERIALS[id].enclosure, id).toBe('needed');
      expect(warpRank(MATERIALS[id].warp), id).toBeGreaterThanOrEqual(warpRank('high'));
    }
    expect(MATERIALS.PC.warp).toBe('veryHigh');
    expect(MATERIALS.PA.dry).toBe('required');
    expect(MATERIALS.PLA.enclosure).toBe('no');
    expect(MATERIALS.PLA.warp).toBe('low');
    expect(MATERIALS.TPU.flexible).toBe(true);
    expect(MATERIALS.ASA.uv).toBe('good');
    expect(MATERIALS.PLA.uv).toBe('poor');
  });

  it('makes each carbon-fibre blend its base, stiffer, abrasive and a bit hotter', () => {
    const blends = MATERIAL_IDS.filter((id) => MATERIALS[id].base !== id);
    expect(blends.sort()).toEqual(['PA-CF', 'PETG-CF', 'PLA-CF']);
    for (const id of blends) {
      const m = MATERIALS[id];
      const b = MATERIALS[baseOf(id)];
      expect(m.abrasive, id).toBe(true);
      expect(m.stiff, id).toBe(true);
      expect(m.overhangDeg, id).toBe(b.overhangDeg);
      expect(m.nozzleC[0], id).toBe(b.nozzleC[0] + 5);
      expect(m.bedC, id).toEqual(b.bedC);
      expect(warpRank(m.warp), id).toBeLessThanOrEqual(warpRank(b.warp));
    }
    for (const id of MATERIAL_IDS.filter((x) => MATERIALS[x].base === x)) {
      expect(MATERIALS[id].abrasive, id).toBe(false);
    }
  });

  it('tells ids from other strings', () => {
    expect(isMaterialId('PETG')).toBe(true);
    expect(isMaterialId('PA-CF')).toBe(true);
    expect(isMaterialId('petg')).toBe(false);
    expect(isMaterialId('wood')).toBe(false);
  });
});
