/**
 * The set's sizes and the clock's constants, without three.js, so the page can read them without
 * pulling the 3D in. Scene units: 1 = 100 mm, y up; the extrusion's underside at y = 0.
 */
import { BAR, PLATE_TOP } from './hook';

export const G = 98.1;
export const MM = 0.01;
export const SPOOL = { radius: 100, width: 70, hole: 26.5, wound: 82, hub: 50 } as const;
export const R = SPOOL.radius * MM;
export const HALF_W = (SPOOL.width / 2) * MM;
/** The spool hangs from the top of the bar by the top of its hole. */
export const SPOOL_CENTRE_Y = (BAR.top - SPOOL.hole - PLATE_TOP) * MM;
/** The workbench, 35 cm under the spool. */
export const FLOOR_Y = SPOOL_CENTRE_Y - R - 0.35;
