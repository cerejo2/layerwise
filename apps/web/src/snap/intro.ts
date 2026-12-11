/**
 * The break, as a function of time: everything here is worked out from the story's clock `s`
 * (seconds of physical time), so the film can be played, slowed, scrubbed and run backwards.
 *
 * Scene units: 1 = 100 mm, y up. The hook's frame (mm, z up) maps to the scene with
 * x → x - 0.5, z → y - 1.025, y → -z (see HOOK_TO_SCENE).
 */
import * as THREE from 'three';
import { BAR, CRACK_Z, LEVER, PLATE_TOP, SHANK } from './hook';
import { IMPACT, smooth, SPIN, span, T } from './clock';
import { FLOOR_Y, G, MM, R, SPOOL } from './dims';

export { FLOOR_Y, IMPACT, R, smooth, T };

/** Where the hook's frame sits in the scene: the plate's top against the extrusion at y = 0. */
export const HOOK_ORIGIN = new THREE.Vector3(-LEVER * MM, -PLATE_TOP * MM, 0);
export const HOOK_ROTATION = new THREE.Euler(-Math.PI / 2, 0, 0);

const toScene = (x: number, y: number, z: number) =>
  new THREE.Vector3(x * MM, z * MM, -y * MM).add(HOOK_ORIGIN);

/** The spool hangs from the top of the bar by the top of its hole. */
export const SPOOL_CENTRE = toScene((BAR.from + BAR.to) / 2, 0, BAR.top - SPOOL.hole);
export const PIVOT = toScene((BAR.from + BAR.to) / 2, 0, BAR.top);
export const CRACK_POINT = toScene(0, 0, CRACK_Z);

export interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export interface IntroState {
  stress: number;
  front: number;
  open: number;
  snapped: boolean;
  /** The spool, the hook's top (bolted on) and bottom, and the whole hook before the break. */
  spool: Pose;
  top: Pose;
  bottom: Pose;
  /** 0..1 strength of the shakes the camera feels. */
  shake: number;
  /** Seconds since impact (negative before). */
  sinceImpact: number;
  /** Seconds since the break (negative before). */
  sinceSnap: number;
}

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const HOOK_Q = new THREE.Quaternion().setFromEuler(HOOK_ROTATION);

/** The spool's roll after landing: how far it has gone towards you, and its turn. */
function roll(u: number) {
  const k = 1.25;
  const v0 = 1.05;
  const d = (v0 / k) * (1 - Math.exp(-k * Math.max(0, u)));
  return { d, angle: d / R };
}

export function introAt(s: number): IntroState {
  const tau = s - T.snap;
  const stress = Math.pow(span(s, T.stress, T.snap), 1.4);
  const front = -6 + 12 * Math.pow(span(s, T.crack, T.snap), 2.2);
  const open = span(s, T.crack, T.snap);
  const snapped = tau >= 0;

  // before the break: the spool swings a little on the bar, the shank stretches, everything trembles
  const sway = 0.06 * Math.exp(-0.45 * Math.max(0, s)) * Math.sin((2 * Math.PI * s) / 0.95);
  const tremble = stress * stress * 0.0016;
  const jitter = new THREE.Vector3(
    Math.sin(s * 91) * tremble,
    Math.sin(s * 77 + 1) * tremble,
    Math.sin(s * 83 + 2) * tremble * 0.5,
  );
  const sink = stress * 0.005;

  const spool: Pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  const bottom: Pose = { position: HOOK_ORIGIN.clone(), quaternion: HOOK_Q.clone() };
  const top: Pose = { position: HOOK_ORIGIN.clone(), quaternion: HOOK_Q.clone() };

  if (!snapped) {
    const swing = new THREE.Quaternion().setFromAxisAngle(X, sway);
    spool.position.copy(SPOOL_CENTRE).sub(PIVOT).applyQuaternion(swing).add(PIVOT);
    spool.position.y -= sink;
    spool.position.add(jitter);
    spool.quaternion.copy(swing);
    bottom.position.y -= sink;
    bottom.position.add(jitter);
    return {
      stress,
      front,
      open,
      snapped,
      spool,
      top,
      bottom,
      shake: stress * 0.15,
      sinceImpact: -1,
      sinceSnap: tau,
    };
  }

  // the stub left on the extrusion rings for a moment
  const ring = 0.03 * Math.exp(-9 * tau) * Math.sin(55 * tau);
  top.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(X, ring));

  const u = tau - IMPACT;
  let centre: THREE.Vector3;
  let tilt: number;
  let spin = 0;
  let hookSwing = 0;
  if (u < 0) {
    // falling: one rigid body, spool and bottom piece
    centre = SPOOL_CENTRE.clone();
    centre.y -= 0.5 * G * tau * tau + sink;
    tilt = SPIN * tau;
  } else {
    // landed: a small bounce, the tilt rocks out, then it rolls towards you
    const th0 = SPIN * IMPACT;
    tilt = th0 * Math.exp(-5.5 * u) * Math.cos(13 * u);
    const bounce = 0.07 * Math.abs(Math.sin((Math.PI * u) / 0.24)) * Math.exp(-7 * u);
    const r = roll(u);
    centre = new THREE.Vector3(
      SPOOL_CENTRE.x + 0.1 * r.d * r.d,
      FLOOR_Y + R + bounce,
      SPOOL_CENTRE.z + r.d,
    );
    spin = r.angle;
    // the bottom piece, still through the hole, swings round to hang from the bar
    const w = Math.max(0, u - 0.09);
    hookSwing = Math.PI - Math.PI * Math.exp(-1.5 * w) * Math.cos(4.2 * w);
  }
  const qTilt = new THREE.Quaternion().setFromAxisAngle(Z, tilt);
  spool.position.copy(centre);
  spool.quaternion.copy(qTilt).multiply(new THREE.Quaternion().setFromAxisAngle(X, spin));

  // the bottom piece rides with the spool: its bar rests at the bottom of the hole while falling
  // (the top of the hole before), then swings about the bar
  const halfBar = (BAR.height / 2) * MM;
  const barCentre = PIVOT.clone().sub(SPOOL_CENTRE);
  barCentre.y -= halfBar;
  // once the spool has landed, the hook keeps falling inside the hole until its bar hits bottom
  const travel = 2 * SPOOL.hole * MM - BAR.height * MM;
  if (u > 0) barCentre.y -= Math.min(travel, 0.5 * G * u * u);
  const pivotNow = barCentre.clone().applyQuaternion(qTilt).add(centre);
  const swingQ = new THREE.Quaternion().setFromAxisAngle(X, -hookSwing);
  const hookFromBar = HOOK_ORIGIN.clone().sub(PIVOT.clone().setY(PIVOT.y - halfBar));
  bottom.position.copy(hookFromBar.applyQuaternion(swingQ).applyQuaternion(qTilt).add(pivotNow));
  bottom.quaternion.copy(qTilt).multiply(swingQ).multiply(HOOK_Q);

  const shake = Math.exp(-10 * tau) * 1 + (u >= 0 ? Math.exp(-9 * u) * 1.2 : 0);
  return {
    stress: 1,
    front: 6,
    open: 1,
    snapped,
    spool,
    top,
    bottom,
    shake,
    sinceImpact: u,
    sinceSnap: tau,
  };
}

// ---- the chips: bits of plastic thrown off the break, with two bounces on the bench ----

export interface Chip {
  p0: THREE.Vector3;
  v0: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  size: number;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

export function makeChips(n: number): Chip[] {
  const r = rng(7);
  return Array.from({ length: n }, () => {
    const x = (r() - 0.5) * SHANK.w * MM;
    const z = (r() - 0.5) * SHANK.d * MM;
    const p0 = CRACK_POINT.clone().add(new THREE.Vector3(x, 0, z));
    const dir = new THREE.Vector3(x || 0.001, 0, z || 0.001).normalize();
    const speed = 0.4 + r() * 1.4;
    const v0 = new THREE.Vector3(
      dir.x * speed,
      -0.2 + r() * 1.2,
      dir.z * speed + (r() - 0.3) * 0.6,
    );
    return {
      p0,
      v0,
      axis: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
      spin: 8 + r() * 30,
      size: 0.006 + r() * 0.013,
    };
  });
}

/** Where a chip is `t` seconds after the break: flying, then bouncing twice, then at rest. */
export function chipAt(c: Chip, t: number, out: THREE.Vector3): number {
  let p = c.p0.clone();
  let v = c.v0.clone();
  let left = Math.max(0, t);
  let turning = left;
  for (let bounce = 0; bounce < 3; bounce++) {
    // time to reach the bench from p with v: p.y + v.y t - G/2 t² = FLOOR_Y
    const a = -G / 2;
    const b = v.y;
    const cc = p.y - FLOOR_Y - c.size;
    const hit = (-b - Math.sqrt(Math.max(0, b * b - 4 * a * cc))) / (2 * a);
    if (left <= hit || bounce === 2) {
      const tt = Math.min(left, hit);
      out.set(p.x + v.x * tt, p.y + v.y * tt - (G / 2) * tt * tt, p.z + v.z * tt);
      if (bounce === 2 && left > hit) {
        out.y = FLOOR_Y + c.size;
        turning -= left - hit;
      }
      return Math.max(0, turning);
    }
    p = new THREE.Vector3(p.x + v.x * hit, FLOOR_Y + c.size, p.z + v.z * hit);
    v = new THREE.Vector3(v.x * 0.55, -(v.y - G * hit) * 0.32, v.z * 0.55);
    left -= hit;
  }
  return turning;
}
