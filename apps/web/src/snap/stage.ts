/**
 * The film, in plain three.js. Stage.frame() poses everything from the director: the break (by
 * the story's clock), then the beats the scroll walks through: why it broke (the layers in x-ray,
 * the pull), the engine turning it (every pose it tried, as dots around it), printing it again on
 * its side, and hanging the spool back on it. Scene.tsx mounts it in a canvas.
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HookParts, HookStudy } from './build';
import { director } from './director';
import { BOLTS_X, CRACK_Z, LOAD } from './hook';
import {
  chipAt,
  CRACK_POINT,
  FLOOR_Y,
  HOOK_ORIGIN,
  HOOK_ROTATION,
  introAt,
  makeChips,
  R,
  smooth,
  SPOOL_CENTRE,
  T,
  type Chip,
} from './intro';
import { LOOKS, type Variant } from './looks';
import { makePlastic, type PlasticUniforms } from './plastic';
import { makeBeam, makeBolt, makeFilament, makeSpool, SPOOL } from './props';
import { makeBed, makeCove, makeCoveMaterial } from './set';

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#ffffff';
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
const HOOK_Q = new THREE.Quaternion().setFromEuler(HOOK_ROTATION);
const Y = new THREE.Vector3(0, 1, 0);

/** Where the bed sits on the bench, and where the spool waits while the hook is away. */
const BED_AT = new THREE.Vector3(-0.35, FLOOR_Y + 0.0125, 1.05);
const PARK_AT = new THREE.Vector3(1.75, FLOOR_Y + R, -0.5);

interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}
const shot = (px: number, py: number, pz: number, lx: number, ly: number, lz: number): Shot => ({
  pos: new THREE.Vector3(px, py, pz),
  look: new THREE.Vector3(lx, ly, lz),
});

// The break's camera: wide, in on the layer that fails, back out as it falls.
const INTRO: [number, Shot][] = [
  [0, shot(4.6, 0.5, 9.6, 0.1, -1.15, 0)],
  [2.2, shot(2.6, 0.15, 6.4, -0.15, -0.75, 0)],
  [3.3, shot(-1.25, 0.12, 2.15, -0.5, -0.24, 0)],
  [3.92, shot(-0.95, -0.02, 1.3, -0.5, -0.2, 0)],
  [4.15, shot(-0.35, -0.55, 4.1, -0.15, -1.05, 0)],
  [4.6, shot(1.9, -0.95, 5.9, 0, -1.9, 0.35)],
  [T.end, shot(3.3, -0.4, 8.2, 0.05, -1.75, 0.6)],
];
const INSPECT = shot(-1.05, -0.72, -0.55, -0.5, -0.2, 0);
const WHY = shot(-1.85, -0.28, 2.6, -0.48, -0.5, 0);
const BED = shot(1.6, FLOOR_Y + 1.55, 4.6, BED_AT.x, FLOOR_Y + 0.25, BED_AT.z);
const BED_CLOSE = shot(1.0, FLOOR_Y + 0.95, 3.3, BED_AT.x, FLOOR_Y + 0.08, BED_AT.z);
const HOLD = shot(3.0, -0.45, 7.6, 0.05, -1.25, 0);

function introShot(s: number): Shot {
  let i = 0;
  while (i < INTRO.length - 2 && s > INTRO[i + 1][0]) i++;
  const [s0, a] = INTRO[i];
  const [s1, b] = INTRO[i + 1];
  const k = smooth((s - s0) / (s1 - s0));
  return { pos: a.pos.clone().lerp(b.pos, k), look: a.look.clone().lerp(b.look, k) };
}

function lerpShot(a: Shot, b: Shot, k: number): Shot {
  return { pos: a.pos.clone().lerp(b.pos, k), look: a.look.clone().lerp(b.look, k) };
}

/** The scene rotation that lays the hook on `down` (its own frame), as the engine would print it. */
function printQuaternion(down: Vec3): THREE.Quaternion {
  const r = rotationToBed(down);
  const m = new THREE.Matrix4().set(
    r[0],
    r[1],
    r[2],
    0,
    r[3],
    r[4],
    r[5],
    0,
    r[6],
    r[7],
    r[8],
    0,
    0,
    0,
    0,
    1,
  );
  return HOOK_Q.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(m));
}

function geometryFrom(positions: Float32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
  const creased = toCreasedNormals(g, (32 * Math.PI) / 180);
  creased.computeBoundingBox();
  return creased;
}

export class Stage {
  readonly root = new THREE.Group();
  private readonly key = new THREE.DirectionalLight(0xffffff, 2.5);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  private readonly rimA = new THREE.SpotLight(0xffffff, 0, 30, 0.38, 0.8, 1.2);
  private readonly rimB = new THREE.SpotLight(0xffffff, 0, 30, 0.38, 0.8, 1.2);
  private readonly coveMat = makeCoveMaterial();
  private readonly alu = new THREE.MeshPhysicalMaterial({
    color: 0xc9ced4,
    metalness: 1,
    roughness: 0.34,
    anisotropy: 0.7,
  });
  private readonly steel = new THREE.MeshStandardMaterial({
    color: 0x2a2c30,
    metalness: 1,
    roughness: 0.3,
  });
  private readonly socket = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.8 });
  private readonly old = makePlastic('#ff5a1f');
  private readonly fresh = makePlastic('#ff5a1f');
  private readonly chipMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  private readonly whole = new THREE.Group();
  private readonly top = new THREE.Group();
  private readonly bottom = new THREE.Group();
  private readonly reprint = new THREE.Group();
  private readonly spool = new THREE.Group();
  private spoolBody: THREE.Group | null = null;
  private flangeMat: THREE.MeshPhysicalMaterial = new THREE.MeshPhysicalMaterial();
  private filamentMat = makeFilament('#ff5a1f');
  private readonly chips: Chip[] = makeChips(48);
  private readonly chipMesh: THREE.InstancedMesh;
  private readonly dust: THREE.Sprite[] = [];
  private readonly bed = makeBed(2.35);
  private readonly nozzle = new THREE.Group();
  private readonly dots: THREE.InstancedMesh;
  private readonly arrows = new THREE.Group();
  private readonly arrowMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
  private study: HookStudy | null = null;
  private pickQ = printQuaternion([0, 1, 0]);
  private pickAxis = new THREE.Vector3(0, -1, 0);
  private wholeSize = new THREE.Box3();
  private variant: Variant = 'studio';
  private pullSpring = { y: 0, v: 0 };
  private readonly tmp = new THREE.Object3D();

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.key.position.set(-3.5, 6, 4.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -4;
    sc.right = 4;
    sc.top = 4;
    sc.bottom = -4;
    sc.near = 1;
    sc.far = 20;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    this.key.target.position.set(0, -1.4, 0);
    // rims from behind and above, aimed at the hook and spool, not at the floor
    this.rimA.position.set(3.5, 2.5, -4);
    this.rimB.position.set(-4, 2, -3.5);
    for (const r of [this.rimA, this.rimB]) r.target.position.set(0, -0.9, 0);
    this.root.add(
      this.key,
      this.key.target,
      this.fill,
      this.rimA,
      this.rimA.target,
      this.rimB,
      this.rimB.target,
    );

    const cove = makeCove(FLOOR_Y, this.coveMat);
    this.coveMat.userData.uniforms.uFloorY.value = FLOOR_Y;
    this.root.add(cove);
    this.root.add(makeBeam(900, this.alu));

    for (const g of [this.whole, this.top, this.bottom, this.reprint]) {
      g.scale.setScalar(0.01);
      g.visible = false;
      this.root.add(g);
    }
    // the bolts hold whatever is on the extrusion
    for (const x of [-BOLTS_X, BOLTS_X]) {
      const b = makeBolt(this.steel, this.socket);
      b.position.set(x, 0, 95);
      this.top.add(b);
      const b2 = makeBolt(this.steel, this.socket);
      b2.position.set(x, 0, 95);
      this.whole.add(b2);
    }
    this.root.add(this.spool);

    this.chipMesh = new THREE.InstancedMesh(
      new THREE.TetrahedronGeometry(1, 0),
      this.chipMat,
      this.chips.length,
    );
    this.chipMesh.castShadow = true;
    this.chipMesh.visible = false;
    this.root.add(this.chipMesh);

    const puff = new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const ctx = c.getContext('2d')!;
        const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, 'rgba(255,255,255,0.9)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 64, 64);
        return c;
      })(),
    );
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0 }),
      );
      sp.visible = false;
      this.dust.push(sp);
      this.root.add(sp);
    }

    this.bed.position.copy(BED_AT);
    this.bed.visible = false;
    this.root.add(this.bed);

    // a hotend: the heater block, the brass nozzle, a finned heatsink, the cooling duct
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.16), this.alu);
    block.position.y = 0.13;
    const brass = new THREE.MeshStandardMaterial({
      color: 0xc9a14a,
      metalness: 1,
      roughness: 0.22,
    });
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 6), brass);
    nut.position.y = 0.065;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 24), brass);
    tip.position.y = 0.025;
    tip.rotation.x = Math.PI;
    const fins = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 32), this.alu);
      fin.position.y = 0.22 + i * 0.022;
      fins.add(fin);
    }
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 16), this.alu);
    core.position.y = 0.3;
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.2), this.steel);
    duct.position.set(0.14, 0.12, 0);
    this.nozzle.add(block, nut, tip, fins, core, duct);
    this.nozzle.visible = false;
    this.root.add(this.nozzle);

    this.dots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      400,
    );
    this.dots.count = 0;
    this.dots.visible = false;
    this.root.add(this.dots);

    // the pull (down the shank) and the way the layers stack (up beside it)
    const arrow = (dir: 1 | -1) => {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.5, 12),
        this.arrowMat,
      );
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.06, 16), this.arrowMat);
      head.position.y = 0.28;
      g.add(shaft, head);
      if (dir < 0) g.rotation.z = Math.PI;
      return g;
    };
    const pull = arrow(-1);
    pull.position.set(CRACK_POINT.x - 0.18, -0.55, 0.12);
    pull.scale.set(1, 1.6, 1);
    this.arrows.add(pull);
    this.arrows.visible = false;
    this.root.add(this.arrows);
  }

  setParts(parts: HookParts) {
    const add = (group: THREE.Group, positions: Float32Array, mat: THREE.Material) => {
      const m = new THREE.Mesh(geometryFrom(positions), mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    const w = add(this.whole, parts.whole, this.old.material);
    this.wholeSize = w.geometry.boundingBox!.clone();
    add(this.top, parts.top, this.old.material);
    add(this.bottom, parts.bottom, this.old.material);
    add(this.reprint, parts.whole, this.fresh.material);
  }

  setStudy(study: HookStudy) {
    this.study = study;
    this.pickQ = printQuaternion(study.pick.down);
    this.pickAxis.set(-study.pick.down[0], -study.pick.down[1], -study.pick.down[2]);
    const n = Math.min(400, study.poses.length);
    const accent = new THREE.Color(token('--sn-accent'));
    const low = new THREE.Color(token('--sn-muted'));
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      this.dots.setColorAt(i, c.copy(low).lerp(accent, Math.pow(study.poses[i].score, 3)));
    }
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
  }

  /** The set's look: every colour from the tokens, the numbers from LOOKS. */
  paint(variant: Variant, renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.variant = variant;
    const L = LOOKS[variant];
    const hook = token('--sn-hook');
    for (const p of [this.old, this.fresh]) {
      p.material.color.set(hook);
      p.material.transmission = L.hookTransmission;
      p.material.thickness = 8;
      p.material.ior = 1.5;
      p.uniforms.uHot.value.set(token('--sn-hot'));
      p.uniforms.uBand.value.set(token('--sn-band'));
    }
    this.chipMat.color.set(hook).lerp(new THREE.Color('#ffffff'), 0.35);
    this.coveMat.color.set(token('--sn-cove'));
    this.coveMat.roughness = L.floorRoughness;
    this.coveMat.userData.uniforms.uPegs.value = L.pegs;
    this.coveMat.userData.uniforms.uWood.value = L.wood;
    this.arrowMat.color.set(token('--sn-accent'));
    scene.background = new THREE.Color(token('--sn-cove'));
    scene.environmentIntensity = L.env;
    renderer.toneMappingExposure = L.exposure;
    this.key.color.set(token('--sn-key'));
    this.key.intensity = L.key;
    this.fill.color.set(token('--sn-key'));
    this.fill.groundColor.set(token('--sn-cove'));
    this.fill.intensity = L.fill;
    this.rimA.color.set(token('--sn-rim-a'));
    this.rimB.color.set(token('--sn-rim-b'));
    this.rimA.intensity = L.rim * 40;
    this.rimB.intensity = L.rim * 30;

    // the spool, rebuilt in the set's materials
    if (this.spoolBody) this.spool.remove(this.spoolBody);
    this.flangeMat = new THREE.MeshPhysicalMaterial({
      color: token('--sn-flange'),
      roughness: L.flangeRoughness,
      transmission: L.flangeTransmission,
      thickness: 2,
      clearcoat: L.flangeRoughness < 0.5 ? 0.6 : 0,
    });
    this.filamentMat = makeFilament(token('--sn-filament'));
    this.filamentMat.transmission = L.filamentTransmission;
    this.filamentMat.thickness = 20;
    this.spoolBody = makeSpool({
      flange: this.flangeMat,
      filament: this.filamentMat,
      label: {
        ink: token('--sn-label-ink'),
        paper: token('--sn-label-paper'),
        accent: token('--sn-hook'),
        lines: [L.material, '1.75 mm · 1 kg', 'Ø 200 × 70 mm'],
      },
    });
    this.spool.add(this.spoolBody);
  }

  frame(camera: THREE.PerspectiveCamera, t: number, dt: number) {
    const d = director;
    const st = introAt(d.s);
    const turn = d.turn;
    const print = d.print;
    const back = d.back;
    const inStory = turn > 0 || print > 0 || back > 0;

    // ---- the hooks ----
    const u = this.old.uniforms;
    u.uStress.value = st.stress;
    u.uFront.value = st.front;
    u.uOpen.value = st.open;
    u.uXray.value = smooth(d.why * 2) * (1 - smooth(turn * 3));
    u.uCut.value = 1e6;
    u.uHeat.value = 0;
    u.uAxis.value.set(0, 0, 1);

    const intact = !st.snapped || inStory;
    this.whole.visible = intact;
    this.top.visible = !intact;
    this.bottom.visible = !intact;
    this.top.position.copy(st.top.position);
    this.top.quaternion.copy(st.top.quaternion);
    this.bottom.position.copy(st.bottom.position);
    this.bottom.quaternion.copy(st.bottom.quaternion);
    this.whole.position.copy(st.bottom.position);
    this.whole.quaternion.copy(st.bottom.quaternion);

    // the turn: the old hook leaves the extrusion and lies down on the bed the way I'd print it
    const fly = smooth(span(turn, 0.3, 0.78));
    const bedPos = this.bedPosition(this.pickQ);
    if (turn > 0) {
      const lift = Math.sin(Math.PI * fly) * 0.9;
      this.whole.position.copy(HOOK_ORIGIN).lerp(bedPos, fly);
      this.whole.position.y += lift;
      const tumble = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0.3, 1, 0.2).normalize(),
        Math.sin(Math.PI * fly) * 2.4,
      );
      this.whole.quaternion.copy(HOOK_Q).slerp(this.pickQ, fly).premultiply(tumble);
    }
    // printing it again: the old one goes away along its own layers, the new one grows on its side
    this.reprint.visible = print > 0.08 || back > 0;
    if (print > 0) {
      u.uCut.value = 102.5 * (1 - smooth(span(print, 0, 0.14)));
      this.whole.visible = print < 0.14;
    }
    const f = this.fresh.uniforms;
    f.uAxis.value.copy(this.pickAxis);
    const lo = this.axisRange(this.pickAxis);
    const grow = span(print, 0.12, 0.88);
    f.uCut.value = back > 0 ? 1e6 : lo[0] + (lo[1] - lo[0]) * grow;
    f.uHeat.value = back > 0 ? 0 : grow > 0 && grow < 1 ? 1 : Math.max(0, f.uHeat.value - dt);
    f.uStress.value = 0;
    f.uFront.value = -100;
    f.uOpen.value = 0;

    // hanging it back: from the bed to the extrusion, the spool back on it, and your pull
    const home = smooth(span(back, 0, 0.55));
    this.reprint.position.copy(bedPos).lerp(HOOK_ORIGIN, home);
    this.reprint.position.y += Math.sin(Math.PI * home) * 0.9;
    this.reprint.quaternion.copy(this.pickQ).slerp(HOOK_Q, home);

    // ---- the spool ----
    const park = smooth(span(turn, 0, 0.32));
    const rehang = smooth(span(back, 0.45, 0.85));
    // your pull, on a spring: it stretches a hair and comes back
    const target = d.pull * 0.025;
    const sp = this.pullSpring;
    sp.v += (target - sp.y) * 220 * dt - sp.v * 9 * dt;
    sp.y += sp.v * dt;
    if (!inStory || turn < 0.32) {
      this.spool.position.copy(st.spool.position).lerp(PARK_AT, park);
      this.spool.position.y += Math.sin(Math.PI * park) * 0.35;
      this.spool.quaternion.copy(st.spool.quaternion);
    } else {
      const hang = SPOOL_CENTRE.clone();
      const drop = rehang >= 1 ? this.settle(back) : 0;
      hang.y -= drop + Math.max(0, sp.y);
      this.spool.position.copy(PARK_AT).lerp(hang, rehang);
      this.spool.position.y += Math.sin(Math.PI * rehang) * 0.45;
      this.spool.quaternion.identity();
      if (back >= 0.85) {
        this.reprint.position.y -= Math.max(0, sp.y) * 0.25 + this.settle(back) * 0.15;
      }
    }

    // ---- chips and dust ----
    const since = st.sinceSnap;
    this.chipMesh.visible = st.snapped && !inStory && d.rewind < 0.999;
    if (this.chipMesh.visible) {
      const p = new THREE.Vector3();
      this.chips.forEach((c, i) => {
        const turning = chipAt(c, since, p);
        this.tmp.position.copy(p);
        this.tmp.quaternion.setFromAxisAngle(c.axis, turning * c.spin);
        this.tmp.scale.setScalar(c.size);
        this.tmp.updateMatrix();
        this.chipMesh.setMatrixAt(i, this.tmp.matrix);
      });
      this.chipMesh.instanceMatrix.needsUpdate = true;
    }
    const ui = st.sinceImpact;
    this.dust.forEach((s, i) => {
      const k = ui >= 0 && ui < 1.4 && !inStory ? ui / 1.4 : -1;
      s.visible = k >= 0;
      if (k < 0) return;
      const a = (i / this.dust.length) * Math.PI * 2;
      const r = 0.25 + 1.1 * (1 - Math.pow(1 - k, 2));
      s.position.set(
        st.spool.position.x + Math.cos(a) * r * 0.9,
        FLOOR_Y + 0.08 + k * 0.25,
        st.spool.position.z + Math.sin(a) * r * 0.5,
      );
      s.scale.setScalar(0.35 + k * 0.9);
      (s.material as THREE.SpriteMaterial).opacity = 0.32 * (1 - k);
      (s.material as THREE.SpriteMaterial).color.set(
        this.variant === 'studio' ? '#ffffff' : '#bbb2a6',
      );
    });

    // ---- the bed, the nozzle, the poses tried ----
    this.bed.visible = turn > 0.2 && back < 0.7;
    const bedIn = smooth(span(turn, 0.15, 0.4)) * (1 - smooth(span(back, 0.4, 0.7)));
    this.bed.position.copy(BED_AT);
    this.bed.position.y -= (1 - bedIn) * 0.6;
    this.bed.scale.setScalar(Math.max(0.001, bedIn));
    this.nozzle.visible = print > 0.12 && print < 0.88 && back === 0;
    if (this.nozzle.visible) {
      const box = this.wholeSize
        .clone()
        .applyMatrix4(
          new THREE.Matrix4().compose(bedPos, this.pickQ, new THREE.Vector3(0.01, 0.01, 0.01)),
        );
      const layerTop = box.min.y + (box.max.y - box.min.y) * grow;
      this.nozzle.position.set(
        THREE.MathUtils.lerp(box.min.x, box.max.x, 0.5 + 0.48 * Math.sin(t * 5.3)),
        layerTop + 0.01,
        THREE.MathUtils.lerp(box.min.z, box.max.z, 0.5 + 0.46 * Math.sin(t * 2.2 + 1)),
      );
    }
    const study = this.study;
    const showDots = study && turn > 0.4 && print < 0.2;
    this.dots.visible = !!showDots;
    if (study && showDots) {
      const n = Math.min(400, study.poses.length);
      const count = Math.floor(n * smooth(span(turn, 0.45, 0.95)));
      this.dots.count = count;
      const centre = BED_AT.clone().add(new THREE.Vector3(0, 0.42, 0));
      const fade = 1 - smooth(span(print, 0.05, 0.2));
      for (let i = 0; i < count; i++) {
        const pd = study.poses[i];
        // each pose as the direction that ends up on top
        this.tmp.position
          .set(-pd.down[0], -pd.down[2], pd.down[1])
          .normalize()
          .multiplyScalar(0.85)
          .add(centre);
        this.tmp.scale.setScalar((0.012 + 0.02 * Math.pow(pd.score, 4)) * fade);
        this.tmp.quaternion.identity();
        this.tmp.updateMatrix();
        this.dots.setMatrixAt(i, this.tmp.matrix);
      }
      this.dots.instanceMatrix.needsUpdate = true;
    }

    // ---- the x-ray's arrow ----
    const why = d.why * (1 - smooth(turn * 4));
    this.arrows.visible = why > 0.02;
    this.arrowMat.opacity = smooth(why * 2.5);
    this.arrows.position.y = -0.04 * Math.sin(t * 3);

    // ---- the camera ----
    let cam = introShot(d.s);
    cam = lerpShot(cam, INSPECT, smooth(d.inspect) * (1 - smooth(d.rewind * 3)));
    cam = lerpShot(cam, WHY, smooth(d.why));
    cam = lerpShot(cam, BED, smooth(span(turn, 0.15, 0.6)));
    cam = lerpShot(cam, BED_CLOSE, smooth(span(print, 0, 0.3)));
    cam = lerpShot(cam, HOLD, smooth(span(back, 0, 0.6)));
    const shake = st.shake * (inStory || d.rewind > 0 ? 0 : 1) * 0.012;
    const sway = d.live ? 1 : 0;
    camera.position.copy(cam.pos);
    camera.position.x += d.px * 0.12 * sway + Math.sin(t * 61) * shake;
    camera.position.y += d.py * 0.08 * sway + Math.sin(t * 53 + 1) * shake;
    const look = cam.look.clone();
    if (d.wide) {
      // on a wide screen the words sit on the left: the subject moves right
      const right = new THREE.Vector3().subVectors(look, camera.position).cross(Y).normalize();
      look.addScaledVector(right, -0.13 * camera.position.distanceTo(look));
    }
    camera.lookAt(look);
    void CRACK_Z;
    void LOAD;
    void SPOOL;
  }

  /** The spool dropping the last centimetre onto the new hook, then bouncing to rest. */
  private settle(back: number) {
    const k = span(back, 0.85, 1);
    return 0.012 * (1 - Math.exp(-6 * k) * Math.cos(18 * k));
  }

  /** Where the hook's frame goes so that, turned by q, it rests on the bed, centred. */
  private bedPosition(q: THREE.Quaternion): THREE.Vector3 {
    const box = this.wholeSize
      .clone()
      .applyMatrix4(
        new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(0.01, 0.01, 0.01)),
      );
    const c = box.getCenter(new THREE.Vector3());
    return new THREE.Vector3(BED_AT.x - c.x, BED_AT.y + 0.0125 - box.min.y, BED_AT.z - c.z);
  }

  /** The heights the hook spans along a print direction, in its own frame (mm). */
  private axisRange(axis: THREE.Vector3): [number, number] {
    const b = this.wholeSize;
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of [b.min.x, b.max.x])
      for (const y of [b.min.y, b.max.y])
        for (const z of [b.min.z, b.max.z]) {
          const h = axis.x * x + axis.y * y + axis.z * z;
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
    return [lo, hi];
  }
}

export type { PlasticUniforms };
