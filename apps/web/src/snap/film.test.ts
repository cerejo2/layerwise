import { describe, expect, it } from 'vitest';
import { computeFilm } from './film';
import { unpack, type Film, type Meshes } from './filmData';
import savedFilm from './film.json';
import savedMeshes from './meshes.json';

const film = savedFilm as unknown as Film;
const meshes = savedMeshes as unknown as Meshes;

describe("the film's data", () => {
  it('is what the engine says today (run `pnpm showroom` when this fails)', async () => {
    expect({ film, meshes }).toEqual(await computeFilm());
  }, 60000);

  it('has its lesson: as drawn the pull crosses the layers; my pick lays it along them, flat', () => {
    const drawn = film.poses[film.asDrawn];
    const pick = film.poses[film.pick];
    expect(drawn.across).toBeGreaterThan(0.9);
    expect(pick.across).toBeLessThan(0.05);
    expect(pick.support).toBeLessThan(drawn.support / 10);
    expect(pick.height).toBeLessThan(drawn.height / 5);
    expect(pick.kind).toBe('onSide');
    expect(film.reasons.map((r) => r.code)).toContain('layersAlongLoad');
  });

  it('unpacks into the same hook, to a hundredth of a millimetre', () => {
    const { positions, index } = unpack(meshes.whole);
    expect(index.length % 3).toBe(0);
    let top = -Infinity;
    for (let i = 2; i < positions.length; i += 3) top = Math.max(top, positions[i]);
    expect(top).toBeCloseTo(102.5, 2);
  });
});
