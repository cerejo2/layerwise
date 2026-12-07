/**
 * The part's frame as the user, the views and the AI talk about it. The frame is the file's own:
 * +Z is up as exported, the front faces −Y (the default front view of CAD tools and slicers),
 * right is +X. The renderer, the AI prompt and the face snapping all read these, so a "front"
 * or a "top" means the same thing everywhere.
 */
import { cross, normalize, type Vec3 } from './math';

export const SIDES = ['top', 'bottom', 'front', 'back', 'left', 'right'] as const;
export type Side = (typeof SIDES)[number];

/** Outward direction of each side, in the part's frame. */
export const SIDE_DIRECTIONS: Readonly<Record<Side, Vec3>> = {
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
};

export function isSide(value: string): value is Side {
  return (SIDES as readonly string[]).includes(value);
}

/** The six sides plus one three-quarter view (front, right and top at once) for recognition. */
export const VIEW_NAMES = [...SIDES, 'iso'] as const;
export type ViewName = (typeof VIEW_NAMES)[number];

export interface ViewBasis {
  /** Unit vector from the part's centre towards the camera. */
  from: Vec3;
  /** Screen up, in the part's frame. */
  up: Vec3;
  /** Screen right, in the part's frame. */
  right: Vec3;
}

const ISO_FROM: Vec3 = normalize([1, -1, 1]);

/**
 * Where the camera sits for each view and which way is up on screen. Side views keep +Z up. The
 * top and bottom views both put the back (+Y) at the top of the image, so seen from below, left
 * and right swap.
 */
export function viewBasis(name: ViewName): ViewBasis {
  const from = name === 'iso' ? ISO_FROM : SIDE_DIRECTIONS[name];
  const up: Vec3 = name === 'top' || name === 'bottom' ? [0, 1, 0] : [0, 0, 1];
  // The camera looks along −from; screen right = look × up.
  const look: Vec3 = [-from[0], -from[1], -from[2]];
  const right = normalize(cross(look, up));
  const trueUp = normalize(cross(right, look));
  return { from, up: trueUp, right };
}
