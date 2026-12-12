/**
 * The film, in plain three.js. Stage.frame() poses everything from the director: the break (by
 * the story's clock), then the beats the scroll walks through: why it broke (the layers in x-ray,
 * the pull), the engine turning it (every pose it tried, as dots round it), printing it again on
 * its side, hanging the spool back on it; then your turn, a fresh hook on the bed you can lay any
 * of those ways. The hook and the study come from `pnpm showroom` (film.json, meshes.json): no
 * Manifold, no engine at load. Scene.tsx mounts it in a canvas.
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { director } from './director';
import { FILM, unpack, type Meshes, type PackedMesh } from './filmData';
import { BAR, BOLTS_X, LEVER } from './hook';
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
import { LOOKS, type Look } from './looks';
import savedMeshes from './meshes.json';
import { makePlastic } from './plastic';
import { makeBeam, makeBolt, makeFilament, makeSpool } from './props';
import { makeBed, makeCove, makeCoveMaterial } from './set';

const MESHES = savedMeshes as unknown as Meshes;
const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#ffffff';
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
const HOOK_Q = new THREE.Quaternion().setFromEuler(HOOK_ROTATION);
const Y = new THREE.Vector3(0, 1, 0);

/** Where the bed sits on the bench, and where the spool waits while the hook is away. */
const BED_AT = new THREE.Vector3(-0.35, FLOOR_Y + 0.0125, 1.05);
const PARK_AT = new THREE.Vector3(1.75, FLOOR_Y + R, -0.5);
/** Your turn's bed: along the bench, clear of the spool hanging on the new hook. */
const PLAY_BED_AT = new THREE.Vector3(2.9, FLOOR_Y + 0.0125, 1.6);
/** The poses tried, as dots on a sphere over the bed: each where that pose's top would point. */
const SPHERE_UP = 0.9;
const SPHERE_R = 0.85;
const SPHERE_AT = new THREE.Vector3(BED_AT.x, BED_AT.y + SPHERE_UP, BED_AT.z);
const PLAY_SPHERE_AT = new THREE.Vector3(PLAY_BED_AT.x, PLAY_BED_AT.y + SPHERE_UP, PLAY_BED_AT.z);
/** Seconds the hook takes to turn to the pose you pick. */
const MOVE = 0.75;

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
  [3.3, shot(-1.3, 0.12, 2.0, -0.6, -0.24, 0)],
  [3.92, shot(-1.0, -0.04, 1.15, -0.6, -0.2, 0)],
  [4.15, shot(-0.35, -0.55, 4.1, -0.15, -1.05, 0)],
  [4.6, shot(1.9, -0.95, 5.9, 0, -1.9, 0.35)],
  [T.end, shot(3.3, -0.4, 8.2, 0.05, -1.75, 0.6)],
];
const INSPECT = shot(-1.05, -0.62, -0.42, -0.6, -0.19, 0);
const WHY = shot(-1.9, -0.3, 2.5, -0.58, -0.5, 0);
const BED = shot(
  BED_AT.x + 1.9,
  BED_AT.y + 1.75,
  BED_AT.z + 4.4,
  SPHERE_AT.x,
  SPHERE_AT.y - 0.2,
  SPHERE_AT.z,
);
const BED_CLOSE = shot(1.0, FLOOR_Y + 0.95, 3.3, BED_AT.x, FLOOR_Y + 0.08, BED_AT.z);
const HOLD = shot(3.0, -0.45, 7.6, 0.05, -1.25, 0);
const PLAY = shot(
  PLAY_BED_AT.x + 1.5,
  PLAY_BED_AT.y + 2.05,
  PLAY_BED_AT.z + 4.6,
  PLAY_SPHERE_AT.x,
  PLAY_SPHERE_AT.y - 0.12,
  PLAY_SPHERE_AT.z,
);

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

function geometryFrom(mesh: PackedMesh): THREE.BufferGeometry {
  const { positions, index } = unpack(mesh);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const creased = toCreasedNormals(g, (32 * Math.PI) / 180);
  creased.computeBoundingBox();
  return creased;
}

/** An arrow along +y, `length` long from its foot, in whatever units the parent uses. */
function makeArrow(length: number, radius: number, material: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const headLength = radius * 7;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length - headLength, 12),
    material,
  );
  shaft.position.y = (length - headLength) / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.8, headLength, 18), material);
  head.position.y = length - headLength / 2;
  g.add(shaft, head);
  return g;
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
  private readonly mine = makePlastic('#ff5a1f');
  private readonly chipMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  private readonly whole = new THREE.Group();
  private readonly top = new THREE.Group();
  private readonly bottom = new THREE.Group();
  private readonly reprint = new THREE.Group();
  /** Your turn's hook: a fresh print on the bed, laid the way you pick. */
  private readonly trial = new THREE.Group();
  private readonly spool = new THREE.Group();
  private spoolBody: THREE.Group | null = null;
  private flangeMat = new THREE.MeshPhysicalMaterial();
  private filamentMat = makeFilament('#ff5a1f');
  private readonly chips: Chip[] = makeChips(48);
  private readonly chipMesh: THREE.InstancedMesh;
  private readonly dust: THREE.Sprite[] = [];
  private readonly bed = makeBed(2.35);
  private readonly nozzle = new THREE.Group();
  private readonly sphere = new THREE.Group();
  private readonly dots: THREE.InstancedMesh;
  /** Each pose's dot in the sphere's frame (the hook's own frame, scene units). */
  private readonly dotAt: THREE.Vector3[];
  private readonly dotColour: THREE.Color[] = [];
  private readonly accent = new THREE.Color();
  private readonly pickedColour = new THREE.Color();
  private shownPick = -1;
  private readonly arrows = new THREE.Group();
  private readonly arrowMat = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false });
  private readonly pullMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly pickQ = printQuaternion(FILM.poses[FILM.pick].down);
  private readonly pickAxis: THREE.Vector3;
  private readonly wholeSize: THREE.Box3;
  private look: Look = 'workshop';
  private pullSpring = { y: 0, v: 0 };
  private trialChoice = -1;
  private trialK = 1;
  private readonly trialFrom = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private readonly trialTo = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private orbit = 0;
  /** The dot under the pointer in your turn, or -1. */
  hover = -1;
  /** Something is still moving by itself (a spring, a move, the nozzle): keep drawing. */
  busy = false;
  private readonly tmp = new THREE.Object3D();

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.key.position.set(-3.5, 6, 4.5);
    this.key.castShadow = true;
    // a phone gets a lighter shadow map: the same soft shadows, half the work
    const phone = window.matchMedia('(pointer: coarse)').matches;
    this.key.shadow.mapSize.setScalar(phone ? 1024 : 2048);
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

    // the hook, whole and in the two pieces it breaks into, as `pnpm showroom` built them
    const whole = geometryFrom(MESHES.whole);
    this.wholeSize = whole.boundingBox!.clone();
    const add = (group: THREE.Group, geometry: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geometry, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    };
    add(this.whole, whole, this.old.material);
    add(this.top, geometryFrom(MESHES.top), this.old.material);
    add(this.bottom, geometryFrom(MESHES.bottom), this.old.material);
    add(this.reprint, whole, this.fresh.material);
    add(this.trial, whole, this.mine.material);
    for (const g of [this.whole, this.top, this.bottom, this.reprint, this.trial]) {
      g.scale.setScalar(0.01);
      g.visible = false;
      this.root.add(g);
    }
    // the bolts hold whatever is on the extrusion
    for (const g of [this.top, this.whole]) {
      for (const x of [-BOLTS_X, BOLTS_X]) {
        const b = makeBolt(this.steel, this.socket);
        b.position.set(x, 0, 96);
        g.add(b);
      }
    }
    // your turn's hook shows its layers in two tones, and the spool's pull, down onto its bar
    this.mine.uniforms.uXray.value = 0.7;
    const pull = makeArrow(38, 0.9, this.pullMat);
    pull.rotation.x = -Math.PI / 2;
    pull.position.set(LEVER, 0, BAR.top + 40);
    this.trial.add(pull);
    const pick = FILM.poses[FILM.pick].down;
    this.pickAxis = new THREE.Vector3(-pick[0], -pick[1], -pick[2]);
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

    // every pose the engine tried, where its top would point, bigger and brighter where better
    this.dotAt = FILM.poses.map((p) =>
      new THREE.Vector3(-p.down[0], -p.down[1], -p.down[2]).normalize().multiplyScalar(SPHERE_R),
    );
    this.dots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 12, 10),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      FILM.poses.length,
    );
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.sphere.add(this.dots);
    this.sphere.position.copy(SPHERE_AT);
    this.sphere.visible = false;
    this.root.add(this.sphere);

    // the pull (down the shank) beside the x-ray
    const arrow = makeArrow(0.8, 0.006, this.arrowMat);
    arrow.rotation.z = Math.PI;
    arrow.position.set(CRACK_POINT.x - 0.18, -0.15, 0.12);
    this.arrows.add(arrow);
    this.arrows.visible = false;
    this.root.add(this.arrows);
  }

  /** The set's look: every colour from the tokens, the numbers from LOOKS. */
  paint(look: Look, renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.look = look;
    const L = LOOKS[look];
    const hook = token('--sn-hook');
    for (const p of [this.old, this.fresh, this.mine]) {
      p.material.color.set(hook);
      p.uniforms.uBand.value.set(token('--sn-band'));
    }
    this.chipMat.color.set(hook).lerp(new THREE.Color('#ffffff'), 0.35);
    this.coveMat.color.set(token('--sn-cove'));
    this.coveMat.roughness = L.floorRoughness;
    this.coveMat.userData.uniforms.uPegs.value = L.pegs;
    this.coveMat.userData.uniforms.uWood.value = L.wood;
    this.accent.set(token('--sn-accent'));
    this.arrowMat.color.copy(this.accent);
    this.pullMat.color.set(token('--sn-fg'));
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

    // the dots, from the set's quiet colour up to the accent
    const low = new THREE.Color(token('--sn-dot'));
    this.pickedColour.set(token('--sn-fg'));
    this.dotColour.length = 0;
    FILM.poses.forEach((p, i) => {
      const c = low.clone().lerp(this.accent, Math.pow(p.rating, 3));
      this.dotColour.push(c);
      this.dots.setColorAt(i, c);
    });
    this.shownPick = -1;
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;

    // the spool, rebuilt in the set's materials
    if (this.spoolBody) this.spool.remove(this.spoolBody);
    this.flangeMat = new THREE.MeshPhysicalMaterial({
      color: token('--sn-flange'),
      roughness: L.flangeRoughness,
      clearcoat: L.flangeRoughness < 0.5 ? 0.6 : 0,
    });
    this.filamentMat = makeFilament(token('--sn-filament'));
    this.spoolBody = makeSpool({
      flange: this.flangeMat,
      filament: this.filamentMat,
      label: {
        ink: token('--sn-label-ink'),
        paper: token('--sn-label-paper'),
        accent: token('--sn-hook'),
        lines: ['PLA', '1.75 mm · 1 kg', 'Ø 200 × 70 mm'],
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
    const play = d.play;
    const inStory = turn > 0 || print > 0 || back > 0;

    // ---- the hooks ----
    const u = this.old.uniforms;
    u.uStress.value = st.stress;
    u.uFront.value = st.front;
    u.uOpen.value = st.open;
    u.uXray.value = smooth(d.why * 2) * (1 - smooth(turn * 3));
    u.uCut.value = 1e6;
    u.uFresh.value = 0;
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
    // still wet while it prints, cooling to its usual sheen in a second after the last layer
    f.uFresh.value =
      back > 0 ? 0 : grow > 0 && grow < 1 ? 1 : Math.max(0, f.uFresh.value - dt * 1.2);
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
        this.look === 'studio' ? '#ffffff' : '#bbb2a6',
      );
    });

    // ---- the bed and the nozzle ----
    const storyBed = smooth(span(turn, 0.15, 0.4)) * (1 - smooth(span(back, 0.4, 0.7)));
    const playBed = smooth(span(play, 0.04, 0.3));
    const bedIn = Math.max(storyBed, playBed);
    this.bed.visible = bedIn > 0.001;
    this.bed.position.copy(playBed > storyBed ? PLAY_BED_AT : BED_AT);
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

    // ---- your turn: a fresh hook on the bed, laid the way you pick ----
    this.frameTrial(play, dt);

    // ---- the poses tried, round the bed ----
    const storyDots = turn > 0.4 && print < 0.2 && play < 0.05;
    this.sphere.visible = storyDots || play > 0.25;
    if (storyDots) {
      const count = Math.floor(FILM.poses.length * smooth(span(turn, 0.45, 0.95)));
      this.sphere.position.copy(SPHERE_AT);
      this.sphere.quaternion.copy(this.pickQ);
      this.paintDots(count, 1 - smooth(span(print, 0.05, 0.2)), -1);
    } else if (this.sphere.visible) {
      this.sphere.position.copy(PLAY_SPHERE_AT);
      this.sphere.quaternion.copy(this.trial.quaternion);
      this.paintDots(FILM.poses.length, smooth(span(play, 0.25, 0.55)), this.trialChoice, true);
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
    const playCam = smooth(span(play, 0, 0.4));
    cam = lerpShot(cam, PLAY, playCam);
    // dragging in your turn walks you round the bed
    this.orbit += (d.orbit - this.orbit) * Math.min(1, dt * 7);
    const offset = cam.pos.clone().sub(cam.look);
    offset.applyAxisAngle(Y, this.orbit * playCam);
    // on a narrow screen, step back from the wide shots so the subject fits across (not from
    // the close-ups: the break, the fracture face, the x-ray)
    const storyWide = Math.max(smooth(span(turn, 0.15, 0.6)), smooth(span(back, 0, 0.6)), playCam);
    const closeUp = Math.max(
      smooth(span(d.s, 2.2, 3.3)) * (1 - smooth(span(d.s, 4.15, 4.6))),
      smooth(d.inspect) * (1 - smooth(d.rewind * 3)),
      smooth(d.why),
    );
    const wideShot = Math.max(storyWide, 0.6 * (1 - closeUp));
    const fit = 1 + (Math.max(1, Math.pow(1.05 / camera.aspect, 0.85)) - 1) * wideShot;
    offset.multiplyScalar(fit);
    const shake = st.shake * (inStory || d.rewind > 0 ? 0 : 1) * 0.012;
    const sway = d.live && play < 0.5 ? 1 : 0;
    camera.position.copy(cam.look).add(offset);
    camera.position.x += d.px * 0.12 * sway + Math.sin(t * 61) * shake;
    camera.position.y += d.py * 0.08 * sway + Math.sin(t * 53 + 1) * shake;
    const look = cam.look.clone();
    const dist = camera.position.distanceTo(look);
    if (d.wide) {
      // on a wide screen the words sit on the left: the subject moves right
      const right = new THREE.Vector3().subVectors(look, camera.position).cross(Y).normalize();
      look.addScaledVector(right, -0.13 * dist);
    } else {
      // on a phone the story's panel and your turn's take the lower half: the subject moves up
      const panel = Math.max(smooth(span(d.inspect, 0, 0.3)) * (1 - playCam), playCam);
      look.y -= 0.12 * dist * panel;
    }
    camera.lookAt(look);

    this.busy =
      this.arrows.visible ||
      this.nozzle.visible ||
      f.uFresh.value > 0 ||
      this.trialK < 1 ||
      Math.abs(this.orbit - d.orbit) > 1e-4 ||
      Math.abs(sp.v) > 1e-4 ||
      Math.abs(sp.y - target) > 1e-5;
  }

  /** Your turn: the fresh hook drops onto the bed, then turns to each pose you pick. */
  private frameTrial(play: number, dt: number) {
    const d = director;
    this.trial.visible = play > 0.04;
    if (!this.trial.visible) return;
    const choice = Math.min(FILM.poses.length - 1, Math.max(0, d.choice));
    if (choice !== this.trialChoice) {
      const q = printQuaternion(FILM.poses[choice].down);
      this.trialTo.q.copy(q);
      this.trialTo.p.copy(this.bedPosition(q, PLAY_BED_AT));
      if (this.trialChoice < 0 || !d.live) {
        this.trialFrom.p.copy(this.trialTo.p);
        this.trialFrom.q.copy(q);
        this.trialK = 1;
      } else {
        this.trialFrom.p.copy(this.trial.position);
        this.trialFrom.q.copy(this.trial.quaternion);
        this.trialK = 0;
      }
      this.trialChoice = choice;
      const up = FILM.poses[choice].down;
      this.mine.uniforms.uAxis.value.set(-up[0], -up[1], -up[2]);
    }
    this.trialK = Math.min(1, this.trialK + dt / MOVE);
    const k = smooth(this.trialK);
    this.trial.position.copy(this.trialFrom.p).lerp(this.trialTo.p, k);
    this.trial.position.y += Math.sin(Math.PI * k) * 0.35;
    this.trial.quaternion.copy(this.trialFrom.q).slerp(this.trialTo.q, k);
    // it comes down onto the bed as your turn comes on screen
    this.trial.position.y += (1 - smooth(span(play, 0.08, 0.4))) * 1.4;
  }

  /** The dots: `count` of them, `size` 0..1, the one you picked (or -1) and the hovered one. */
  private paintDots(count: number, size: number, picked: number, small = false) {
    this.dots.count = count;
    // the one you picked in the page's ink, the rest by how good they are
    if (picked !== this.shownPick && this.dotColour.length > 0) {
      if (this.shownPick >= 0) this.dots.setColorAt(this.shownPick, this.dotColour[this.shownPick]);
      if (picked >= 0) this.dots.setColorAt(picked, this.pickedColour);
      this.shownPick = picked;
      if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < count; i++) {
      const p = FILM.poses[i];
      let s = small ? 0.008 + 0.016 * Math.pow(p.rating, 4) : 0.012 + 0.02 * Math.pow(p.rating, 4);
      if (i === picked) s = 0.045;
      else if (i === this.hover) s *= 1.8;
      this.tmp.position.copy(this.dotAt[i]);
      this.tmp.quaternion.identity();
      this.tmp.scale.setScalar(s * size);
      this.tmp.updateMatrix();
      this.dots.setMatrixAt(i, this.tmp.matrix);
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }

  /**
   * The pose whose dot is under (x, y), in CSS pixels of a w × h canvas: the nearest within reach
   * of a fingertip, the near side of the sphere first. -1 when none is.
   */
  pick(x: number, y: number, camera: THREE.Camera, w: number, h: number): number {
    if (!this.sphere.visible || director.play < 0.5) return -1;
    this.sphere.updateMatrixWorld();
    const centre = this.sphere.position.clone().project(camera).z;
    const v = new THREE.Vector3();
    let best = -1;
    let bestD = 26 * 26;
    for (let i = 0; i < this.dots.count; i++) {
      v.copy(this.dotAt[i]).applyMatrix4(this.sphere.matrixWorld).project(camera);
      if (v.z > 1) continue;
      const dx = ((v.x + 1) / 2) * w - x;
      const dy = ((1 - v.y) / 2) * h - y;
      const dist = dx * dx + dy * dy + (v.z > centre ? 120 : 0);
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    }
    return best;
  }

  /** The spool dropping the last centimetre onto the new hook, then bouncing to rest. */
  private settle(back: number) {
    const k = span(back, 0.85, 1);
    return 0.012 * (1 - Math.exp(-6 * k) * Math.cos(18 * k));
  }

  /** Where the hook's frame goes so that, turned by q, it rests on the bed at `at`, centred. */
  private bedPosition(q: THREE.Quaternion, at = BED_AT): THREE.Vector3 {
    const box = this.wholeSize
      .clone()
      .applyMatrix4(
        new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(0.01, 0.01, 0.01)),
      );
    const c = box.getCenter(new THREE.Vector3());
    return new THREE.Vector3(at.x - c.x, at.y + 0.0125 - box.min.y, at.z - c.z);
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
