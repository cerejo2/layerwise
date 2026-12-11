/**
 * The foundry's scene, as plain three.js: the bed, the nozzle, the motor mount and its study,
 * the ring of showpieces, the lamp shade. Scene.tsx mounts it and calls frame() every frame;
 * everything it reads from the page comes through the director (director.ts).
 */
import type { Vec3 } from '@layerwise/core';
import * as THREE from 'three';
import type { BuiltPiece, Study } from '../showpieces/load';
import type { ShowpieceId } from '../showpieces/recipes';
import { makeBedMaterial } from './bedMaterial';
import { director } from './director';
import { makePartMaterial } from './partMaterial';
import { geometryOf, placeOnBed, type Placed } from './parts';
import { readToken } from './variant';
export const RING_IDS: ShowpieceId[] = [
  'spurGear',
  'impeller',
  'enclosure',
  'droneFrame',
  'knurledKnob',
  'pillowBlock',
  'latticeShade',
  'nemaMount',
];

const AS_DRAWN: Vec3 = [0, 0, -1];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));

interface Palette {
  bg: THREE.Color;
  plastic: THREE.Color;
  hot: THREE.Color;
  core: THREE.Color;
  danger: THREE.Color;
  sky: THREE.Color;
  ground: THREE.Color;
  bed: THREE.Color;
  grid: THREE.Color;
  silkA: THREE.Color;
  silkB: THREE.Color;
  metal: number;
  silk: number;
}

function readPalette(): Palette {
  const c = (n: string) => new THREE.Color(readToken(n));
  const n = (k: string) => Number.parseFloat(readToken(k)) || 0;
  return {
    bg: c('--mo-bg'),
    plastic: c('--mo-plastic'),
    hot: c('--mo-hot'),
    core: c('--mo-core'),
    danger: c('--mo-danger'),
    sky: c('--mo-sky'),
    ground: c('--mo-ground'),
    bed: c('--mo-bed'),
    grid: c('--mo-grid'),
    silkA: c('--mo-silk-a'),
    silkB: c('--mo-silk-b'),
    metal: n('--mo-metal'),
    silk: n('--mo-silk'),
  };
}

/** A part that can be printed: its mesh, material, and the poses it has been placed in. */
class Printable {
  readonly id: ShowpieceId;
  readonly mesh: THREE.Mesh;
  readonly material = makePartMaterial();
  readonly geometry: THREE.BufferGeometry;
  readonly radius: number;
  heat = 0;
  private last = -1;
  private poses = new Map<string, Placed>();

  constructor(piece: BuiltPiece) {
    this.id = piece.id;
    this.geometry = geometryOf(piece.positions);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.radius = Math.max(...piece.size) / 2;
  }

  pose(down: Vec3): Placed {
    const key = down.map((v) => v.toFixed(4)).join(',');
    let p = this.poses.get(key);
    if (!p) {
      p = placeOnBed(this.geometry, down);
      this.poses.set(key, p);
    }
    return p;
  }

  /** Progress 0..1 of the print: the cut, and the heat that follows it. */
  print(p: number, baseY: number, heightWorld: number, layer: number) {
    const u = this.material.uniforms;
    const moving = Math.abs(p - this.last) > 1e-5;
    this.last = p;
    if (p < 0.999 && (moving || p > 0)) this.heat = Math.min(1, this.heat + 0.12);
    if (!moving || p >= 0.999) this.heat *= 0.975;
    u.uCut.value = p >= 0.999 ? baseY + heightWorld + 10 : baseY + heightWorld * p;
    u.uBase.value = baseY;
    u.uLayer.value = layer;
    u.uHeat.value = this.heat;
  }

  paint(c: Palette) {
    const u = this.material.uniforms;
    u.uPlastic.value.copy(c.plastic);
    u.uHot.value.copy(c.hot);
    u.uCore.value.copy(c.core);
    u.uDanger.value.copy(c.danger);
    u.uSky.value.copy(c.sky);
    u.uGround.value.copy(c.bg);
    u.uSilkA.value.copy(c.silkA);
    u.uSilkB.value.copy(c.silkB);
    u.uMetal.value = c.metal;
    u.uSilk.value = c.silk;
  }
}

const tmp = {
  v: new THREE.Vector3(),
  w: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  q2: new THREE.Quaternion(),
  tumble: new THREE.Quaternion(),
  axis: new THREE.Vector3(1, 0.4, 0.3).normalize(),
  y: new THREE.Vector3(0, 1, 0),
  bed: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
  front: new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.2),
  camA: new THREE.Vector3(0, 1.45, 5.8),
  camB: new THREE.Vector3(0, 2.6, 8.8),
  camC: new THREE.Vector3(0, 2.3, 6.4),
  lookA: new THREE.Vector3(0, 0.8, 0),
  lookB: new THREE.Vector3(0, 0.5, 0),
  lookC: new THREE.Vector3(0, 1.05, 0),
  look: new THREE.Vector3(),
  ndc: new THREE.Vector2(),
};

export class Foundry {
  readonly root = new THREE.Group();
  private readonly bedMat = makeBedMaterial();
  private readonly metal = new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.32 });
  private readonly tipMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly pointLight = new THREE.PointLight(0xffffff, 6, 7, 1.6);
  private readonly stage = new THREE.Group();
  private readonly ringGroup = new THREE.Group();
  private readonly nozzle = new THREE.Group();
  private readonly tip: THREE.Mesh;
  private readonly ray = new THREE.Raycaster();
  private palette = readPalette();
  private hero: Printable | null = null;
  private finale: Printable | null = null;
  private ring: (Printable | null)[] = RING_IDS.map(() => null);
  private study: Study | null = null;
  private started: number | null = null;
  private nozzlePlaced = false;
  wide = true;

  constructor() {
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), this.bedMat);
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = -0.002;
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(-3, 5, 4);
    this.root.add(new THREE.AmbientLight(0xffffff, 0.35), key, this.pointLight, bed);
    this.root.add(this.stage, this.ringGroup, this.nozzle);

    // heater block, heat break, the nozzle and its hot tip
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.2), this.metal);
    block.position.y = 0.2;
    const heatBreak = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 16), this.metal);
    heatBreak.position.y = 0.42;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 24), this.metal);
    cone.position.y = 0.08;
    cone.rotation.x = Math.PI;
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), this.tipMat);
    this.tip.position.y = 0.015;
    this.nozzle.add(block, heatBreak, cone, this.tip);
    this.nozzle.visible = false;
  }

  setPieces(pieces: Partial<Record<ShowpieceId, BuiltPiece>>) {
    const make = (
      piece: BuiltPiece | undefined,
      current: Printable | null,
      parent: THREE.Object3D,
    ) => {
      if (!piece || current?.id === piece.id) return current;
      const p = new Printable(piece);
      p.paint(this.palette);
      parent.add(p.mesh);
      return p;
    };
    this.hero = make(pieces.nemaMount, this.hero, this.stage);
    this.finale = make(pieces.latticeShade, this.finale, this.root);
    this.ring = RING_IDS.map((id, i) => make(pieces[id], this.ring[i], this.ringGroup));
  }

  setWide(wide: boolean) {
    this.wide = wide;
  }

  setStudy(study: Study | null) {
    this.study = study;
  }

  /** The mood: every material takes the variant's tokens. */
  paint(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
    const c = readPalette();
    this.palette = c;
    for (const p of [this.hero, this.finale, ...this.ring]) p?.paint(c);
    const u = this.bedMat.uniforms;
    u.uBed.value.copy(c.bed);
    u.uGrid.value.copy(c.grid);
    u.uHot.value.copy(c.hot);
    u.uRoom.value.copy(c.bg);
    this.metal.color.copy(c.sky).multiplyScalar(0.55);
    this.tipMat.color.copy(c.core).multiplyScalar(3);
    gl.setClearColor(c.bg);
    scene.fog = new THREE.Fog(c.bg, 9, 18);
  }

  frame(camera: THREE.Camera, t: number, dt: number) {
    const d = director;
    const live = d.live;
    const { hero, finale, ring, study, wide } = this;
    if (this.started === null && hero) this.started = t;

    // The drag's spin, with the momentum it was given; a slow idle turn of the bed.
    d.spin += d.spinVelocity * dt;
    d.spinVelocity *= Math.pow(0.04, dt);
    const idle = live ? t * 0.12 : 0;

    const ringIn = smooth(d.ring);
    const ringOut = smooth(d.ring - 1);

    // Camera: the hero's close view, back for the ring, in for the lamp shade.
    const cam = tmp.v.copy(tmp.camA).lerp(tmp.camB, ringIn).lerp(tmp.camC, ringOut);
    cam.x += d.px * 0.25;
    cam.y += d.py * 0.15;
    camera.position.copy(cam);
    tmp.look.copy(tmp.lookA).lerp(tmp.lookB, ringIn).lerp(tmp.lookC, ringOut);
    camera.lookAt(tmp.look);
    camera.updateMatrixWorld();

    // The pointer's lamp, in front of the parts; and where the pointer meets the bed.
    this.ray.setFromCamera(tmp.ndc.set(d.px, d.py), camera);
    const lamp = this.ray.ray.intersectPlane(tmp.front, tmp.w);
    const lampAt = lamp
      ? lamp.clone().add(new THREE.Vector3(0, 0.6, 0))
      : new THREE.Vector3(1, 2, 2);
    this.pointLight.position.copy(lampAt);
    const onBed = this.ray.ray.intersectPlane(tmp.bed, new THREE.Vector3());
    if (onBed) this.bedMat.uniforms.uPointer.value.set(onBed.x, 1, onBed.z);
    this.bedMat.uniforms.uTime.value = t;

    let nozzleAt: THREE.Vector3 | null = null;
    let nozzleHeat = 0;

    // The hero: the motor mount, printed, studied, printed again.
    if (hero) {
      const s = d.study;
      const g = this.stage;
      const size = wide ? 1.75 : 1.5;
      const scale = size / (hero.radius * 2);
      const show = 1 - ringIn;
      g.visible = show > 0.01;
      g.position.set(
        (wide ? 1.35 : 0) - (wide ? 0.35 : 0) * smooth(span(s, 0, 0.15)),
        -ringIn * 1.2,
        0,
      );
      g.scale.setScalar(scale * (1 - 0.3 * ringIn));
      g.rotation.y = d.spin + idle + Math.PI * 0.18;

      // Which pose, and how far between: as drawn → tumbling through the search → my pick.
      const pick = study?.pick.down ?? AS_DRAWN;
      const a = hero.pose(AS_DRAWN);
      const b = hero.pose(pick);
      const toPick = live ? smooth(span(s, 0.32, 0.6)) : s > 0.5 ? 1 : 0;
      const tumble = live ? Math.sin(Math.PI * span(s, 0.28, 0.62)) : 0;
      tmp.q.copy(a.quaternion).slerp(b.quaternion, toPick);
      tmp.tumble.setFromAxisAngle(tmp.axis, tumble * Math.PI * 4 * span(s, 0.28, 0.62));
      tmp.q.premultiply(tmp.tumble);
      hero.mesh.quaternion.copy(tmp.q);
      const off = tmp.v.copy(a.offset).lerp(b.offset, toPick);
      const lift = tumble * hero.radius * 1.4;
      hero.mesh.position.set(off.x, off.y + lift, off.z);
      const heightMm = a.size.y + (b.size.y - a.size.y) * toPick;

      // The print: on load, then again for my pick (scrubbed by the scroll).
      let p: number;
      if (!live) p = 1;
      else if (s < 0.6) {
        const intro = clamp01((t - (this.started ?? t)) / 8);
        p = s < 0.02 ? intro : 1;
      } else p = smooth(span(s, 0.62, 0.95));
      const worldScale = g.scale.x;
      const baseY = g.position.y + lift * worldScale;
      hero.print(p, baseY, heightMm * worldScale, 0.4 * worldScale);
      d.printZ = heightMm * p;
      d.printHeight = heightMm;
      const u = hero.material.uniforms;
      u.uOverhang.value = live
        ? smooth(span(s, 0.04, 0.12)) * (1 - smooth(span(s, 0.26, 0.32)))
        : s < 0.3
          ? 1
          : 0;
      u.uDim.value = ringIn * 0.9;
      u.uLight.value.copy(lampAt);
      u.uTime.value = t;

      if (hero.heat > 0.08 && p < 0.999 && show > 0.5) {
        // The nozzle rasters over the layer it prints, in the part's turned frame.
        const sx = b.size.x * 0.42;
        const sz = b.size.z * 0.42;
        tmp.w.set(Math.sin(t * 6.3) * sx, heightMm * p + 1.2, Math.sin(t * 2.1 + 1) * sz);
        nozzleAt = g.localToWorld(tmp.w.clone());
        nozzleHeat = hero.heat;
      }
    }

    // The ring of showpieces: each prints itself in as you arrive, the front one in full light.
    this.ringGroup.visible = d.ring > 0.02 && d.ring < 1.98;
    const R = 3.3;
    let best = -2;
    let bestI = 0;
    ring.forEach((piece, i) => {
      if (!piece) return;
      const a = (i / ring.length) * Math.PI * 2 + d.spin * 0.6;
      const facing = Math.cos(a);
      if (facing > best) {
        best = facing;
        bestI = i;
      }
      const scale = 1.35 / (piece.radius * 2);
      const place = piece.pose(AS_DRAWN);
      const sink = ringOut * 1.5;
      piece.mesh.scale.setScalar(scale);
      tmp.q2.setFromAxisAngle(tmp.y, (live ? t * 0.35 : 0) + i);
      piece.mesh.quaternion.copy(place.quaternion).premultiply(tmp.q2);
      const off = place.offset.clone().applyQuaternion(tmp.q2).multiplyScalar(scale);
      piece.mesh.position.set(
        Math.sin(a) * R + off.x,
        off.y - sink,
        Math.cos(a) * R - R * 0.55 + off.z,
      );
      const p = live ? smooth(d.ring * 1.5 - i * 0.06) : 1;
      piece.print(p, -sink, place.size.y * scale, 0.55 * scale);
      const u = piece.material.uniforms;
      u.uDim.value = clamp01(0.62 - facing * 0.75) + ringOut * 0.8;
      u.uLight.value.copy(lampAt);
      u.uTime.value = t;
    });
    if (bestI !== d.front) {
      d.front = bestI;
      d.onFront?.(bestI);
    }

    // The lamp shade under the last screen.
    if (finale) {
      const m = finale.mesh;
      m.visible = ringOut > 0.02;
      const scale = 2.5 / (finale.radius * 2);
      const place = finale.pose(AS_DRAWN);
      tmp.q2.setFromAxisAngle(tmp.y, d.spin + (live ? t * 0.2 : 0));
      m.quaternion.copy(place.quaternion).premultiply(tmp.q2);
      m.scale.setScalar(scale);
      const off = place.offset.clone().applyQuaternion(tmp.q2).multiplyScalar(scale);
      m.position.set(off.x, off.y, off.z);
      const p = live ? smooth(d.final * 1.15) : 1;
      finale.print(p, 0, place.size.y * scale, 0.6 * scale);
      const u = finale.material.uniforms;
      u.uDim.value = 1 - ringOut;
      u.uLight.value.copy(lampAt);
      u.uTime.value = t;
      if (finale.heat > 0.08 && p < 0.999 && ringOut > 0.5) {
        const rr = place.size.x * 0.5 * scale * 0.95;
        const ang = t * 5;
        nozzleAt = new THREE.Vector3(
          Math.cos(ang) * rr,
          place.size.y * scale * p + 0.05,
          Math.sin(ang) * rr,
        );
        nozzleHeat = finale.heat;
      }
    }

    const n = this.nozzle;
    n.visible = nozzleAt !== null;
    if (nozzleAt) {
      n.position.lerp(nozzleAt, this.nozzlePlaced ? 0.35 : 1);
      this.nozzlePlaced = true;
      this.bedMat.uniforms.uNozzle.value.set(n.position.x, nozzleHeat, n.position.z);
    } else {
      this.nozzlePlaced = false;
      this.bedMat.uniforms.uNozzle.value.y *= 0.95;
    }
    this.tip.scale.setScalar(0.8 + Math.sin(t * 40) * 0.08);
  }
}
