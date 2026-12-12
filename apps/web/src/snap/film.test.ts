import { describe, expect, it } from 'vitest';
import { computeFilm } from './film';
import { FILM as film, unpack, type Meshes } from './filmData';
import savedMeshes from './meshes.json';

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

  it('says why not lean it ("de bico"): it would hold, with less to spare, much taller', () => {
    const drawn = film.poses[film.asDrawn];
    const pick = film.poses[film.pick];
    const tilted = film.poses[film.tilted];
    expect(drawn.strength).toBeLessThan(film.stress);
    expect(pick.strength).toBeGreaterThan(film.stress * 1.5);
    expect(tilted.kind).toBe('tilted');
    expect(tilted.strength).toBeGreaterThan(film.stress);
    expect(tilted.strength).toBeLessThan(pick.strength);
    expect(tilted.height).toBeGreaterThan(pick.height * 5);
    expect(tilted.rating).toBeLessThan(pick.rating);
  });

  it('unpacks into the same hook, to a hundredth of a millimetre', () => {
    const { positions, index } = unpack(meshes.whole);
    expect(index.length % 3).toBe(0);
    let top = -Infinity;
    for (let i = 2; i < positions.length; i += 3) top = Math.max(top, positions[i]);
    expect(top).toBeCloseTo(102.5, 2);
  });
});
