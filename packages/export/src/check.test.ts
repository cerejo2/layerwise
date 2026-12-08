import { FIXTURES, analyse } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { CHECK_BED, checkExport, fixtureCase, plateCase } from './check';

describe('export check', () => {
  it('passes a fixture exported as the app exports it', async () => {
    const row = await checkExport(fixtureCase('hook', 'strength', 'PETG'));
    expect(row.objects).toBe(1);
    expect(row.failures).toEqual([]);
    expect(row.passed).toBe(true);
    expect(row.volumeError).toBeLessThan(1e-4);
  });

  it('passes every fixture, goal and material it is given', async () => {
    for (const [i, f] of FIXTURES.slice(0, 5).entries()) {
      const goal = (['strength', 'looks', 'speed', 'material', 'balanced'] as const)[i];
      const row = await checkExport(fixtureCase(f.id, goal, 'PLA'));
      expect(row.failures, f.id).toEqual([]);
    }
  });

  it('passes a plate of copies, laid out as the app lays out dowels', async () => {
    const rod = FIXTURES.find((f) => f.id === 'rod');
    if (!rod) throw new Error('no rod fixture');
    const mesh = rod.build();
    const row = await checkExport(
      plateCase('rods', { mesh, down: [1, 0, 0] }, CHECK_BED, { copies: 4 }),
    );
    expect(row.objects).toBe(4);
    expect(row.failures).toEqual([]);
  });

  it('catches a part that hangs off the bed', async () => {
    const big = FIXTURES.find((f) => f.id === 'rod');
    if (!big) throw new Error('no rod fixture');
    const mesh = big.build();
    const long = analyse(mesh);
    const span = Math.max(...long.bboxMax.map((v, k) => v - long.bboxMin[k]));
    const tiny = { x: span / 2, y: span / 2, z: span / 2 };
    const row = await checkExport(plateCase('rod on a tiny bed', { mesh, down: [0, 0, -1] }, tiny));
    expect(row.passed).toBe(false);
    expect(row.failures.join(' ')).toMatch(/bed/);
  });
});
