/**
 * The three sets the film is shot on. Colours come from the page's tokens (snap.css), so the
 * words and the 3D agree; the numbers that aren't colours live here.
 */
export const VARIANTS = ['studio', 'workshop', 'night'] as const;
export type Variant = (typeof VARIANTS)[number];

export interface LookNumbers {
  /** Translucent PETG (0 for opaque PLA). */
  hookTransmission: number;
  flangeRoughness: number;
  flangeTransmission: number;
  filamentTransmission: number;
  floorRoughness: number;
  key: number;
  fill: number;
  rim: number;
  env: number;
  exposure: number;
  /** Pegboard on the wall, wood grain on the bench. */
  pegs: number;
  wood: number;
  material: 'PLA' | 'PETG';
}

export const LOOKS: Record<Variant, LookNumbers> = {
  studio: {
    hookTransmission: 0,
    flangeRoughness: 0.88,
    flangeTransmission: 0,
    filamentTransmission: 0,
    floorRoughness: 0.95,
    key: 2.4,
    fill: 0.35,
    rim: 0.5,
    env: 0.42,
    exposure: 0.88,
    pegs: 0,
    wood: 0,
    material: 'PLA',
  },
  workshop: {
    hookTransmission: 0,
    flangeRoughness: 0.25,
    flangeTransmission: 0,
    filamentTransmission: 0,
    floorRoughness: 0.7,
    key: 4.2,
    fill: 0.1,
    rim: 1.4,
    env: 0.22,
    exposure: 1.0,
    pegs: 1,
    wood: 1,
    material: 'PETG',
  },
  night: {
    hookTransmission: 0.55,
    flangeRoughness: 0.12,
    flangeTransmission: 0.85,
    filamentTransmission: 0.35,
    floorRoughness: 0.5,
    key: 1.7,
    fill: 0.15,
    rim: 1.5,
    env: 0.3,
    exposure: 1.05,
    pegs: 0,
    wood: 0,
    material: 'PETG',
  },
};
