import { describe, expect, it } from 'vitest';
import { FIXTURE_IDS, FIXTURES } from './fixtures';
import { analyse } from './mesh';
import { repairMesh } from './repair';

describe('fixture parts', () => {
  it('has 20 parts with unique ids, in the listed order', () => {
    expect(FIXTURES).toHaveLength(20);
    expect(FIXTURES.map((f) => f.id)).toEqual([...FIXTURE_IDS]);
  });

  it.each(FIXTURES.map((f) => [f.id, f] as const))(
    '%s is one clean closed shell, like a good CAD export',
    (_, f) => {
      const mesh = f.build();
      const a = analyse(mesh);
      expect(a.volume).toBeGreaterThan(0);
      expect(a.invertedWinding).toBe(false);
      expect(a.degenerateTriangles).toBe(0);

      const { report } = repairMesh(mesh);
      expect(report.watertight).toBe(true);
      expect(report.shells).toBe(1);
      expect(report.changed).toBe(false);
      expect(report.nonManifoldEdges).toBe(0);
    },
  );
});
