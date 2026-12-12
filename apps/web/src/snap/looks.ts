/**
 * The two sets the film is shot on, one for each of the site's themes: Studio (light: orange PLA
 * on a paper cyclorama) and Workshop (dark: the same hook under a lamp, a pegboard, a wooden
 * bench). Colours come from the page's tokens (snap.css), so the words and the 3D agree; the
 * numbers that aren't colours live here.
 */
import type { Theme } from '../theme';

export type Look = 'studio' | 'workshop';

export const lookFor = (theme: Theme): Look => (theme === 'light' ? 'studio' : 'workshop');

export interface LookNumbers {
  flangeRoughness: number;
  floorRoughness: number;
  key: number;
  fill: number;
  rim: number;
  env: number;
  exposure: number;
  /** Pegboard on the wall, wood grain on the bench. */
  pegs: number;
  wood: number;
}

export const LOOKS: Record<Look, LookNumbers> = {
  studio: {
    flangeRoughness: 0.88,
    floorRoughness: 0.95,
    key: 2.4,
    fill: 0.35,
    rim: 0.5,
    env: 0.42,
    exposure: 0.88,
    pegs: 0,
    wood: 0,
  },
  workshop: {
    flangeRoughness: 0.25,
    floorRoughness: 0.7,
    key: 4.2,
    fill: 0.1,
    rim: 1.4,
    env: 0.22,
    exposure: 1.0,
    pegs: 1,
    wood: 1,
  },
};
