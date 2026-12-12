/**
 * Your turn, under the story: lay the hook any of the ways I tried and see what each one costs
 * and whether it holds. Pure, so the page and the tests read the same rules.
 */
import type { Film, FilmPose } from './filmData';

/** Every pose, best first for this job; ties keep the engine's order. */
export function byRank(film: Film): number[] {
  return film.poses
    .map((_, i) => i)
    .sort((a, b) => film.poses[b].rating - film.poses[a].rating || a - b);
}

export type PresetKey = 'asDrawn' | 'tilted' | 'pick';

/** The three I'd show first: the one that broke, leaning it ("de bico"), and mine. */
export function presets(film: Film): { key: PresetKey; index: number }[] {
  return [
    { key: 'asDrawn', index: film.asDrawn },
    { key: 'tilted', index: film.tilted },
    { key: 'pick', index: film.pick },
  ];
}

/** Holds when what the print takes there is more than the spool puts on it. */
export function verdict(pose: Pick<FilmPose, 'strength'>, stress: number) {
  const margin = pose.strength / stress;
  return { holds: margin > 1, margin };
}

/** How the spool's pull meets the layers, in words. */
export function pullOf(across: number): 'across' | 'along' | 'angle' {
  if (across >= 0.9) return 'across';
  if (across <= 0.1) return 'along';
  return 'angle';
}
