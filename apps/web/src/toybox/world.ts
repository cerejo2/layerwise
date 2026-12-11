/**
 * The toy box: real rigid-body physics (cannon-es) for the showpieces. They tumble onto the bed,
 * knock into each other, and can be grabbed and thrown. Boxes and cylinders stand in for the
 * parts' shapes, which is how they stack and roll the way you'd expect.
 */
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import type { BuiltPiece } from '../showpieces/load';
import type { ShowpieceId } from '../showpieces/recipes';

const ROUND: ShowpieceId[] = ['spurGear', 'impeller', 'knurledKnob', 'latticeShade'];
const MAX_TOYS = 34;

interface Template {
  id: ShowpieceId;
  geometry: THREE.BufferGeometry;
  shape: CANNON.Shape;
}

interface Toy {
  body: CANNON.Body;
  mesh: THREE.Mesh;
  born: number;
}

export class ToyWorld {
  readonly root = new THREE.Group();
  private readonly world = new CANNON.World({ gravity: new CANNON.Vec3(0, -22, 0) });
  private readonly templates: Template[] = [];
  private readonly toys: Toy[] = [];
  private readonly walls: CANNON.Body[] = [];
  private readonly hand = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
  private joint: CANNON.PointToPointConstraint | null = null;
  private held: Toy | null = null;
  private readonly dragPlane = new THREE.Plane();
  private colours: THREE.Color[] = [new THREE.Color('white')];
  private readonly shadowMat = new THREE.ShadowMaterial({ opacity: 0.16 });
  private spawned = 0;
  private time = 0;
  halfW = 5;
  halfD = 2.4;
  private onCount: ((n: number) => void) | null = null;
  private dropped = 0;
  private nextDrop = 0;
  private visible = true;

  setOnCount(fn: (n: number) => void) {
    this.onCount = fn;
  }

  setVisible(v: boolean) {
    this.visible = v;
  }

  /** The opening: toys dropped in one by one, every 160 ms, until there are `count`. */
  dropIn(t: number, count: number) {
    if (this.dropped < count && t > this.nextDrop) {
      this.spawn();
      this.dropped++;
      this.nextDrop = t + 0.16;
    }
  }

  /** With reduced motion: the pile as it would have settled, all at once. */
  fillSettled(count: number) {
    while (this.dropped < count) {
      this.spawn();
      this.dropped++;
    }
    this.settle(900);
  }

  get running() {
    return this.visible && this.ready;
  }

  constructor() {
    this.world.allowSleep = true;
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    const contact = new CANNON.ContactMaterial(
      this.world.defaultMaterial,
      this.world.defaultMaterial,
      {
        friction: 0.35,
        restitution: 0.32,
      },
    );
    this.world.addContactMaterial(contact);
    const floor = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floor);
    for (let i = 0; i < 4; i++) {
      const w = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
      this.walls.push(w);
      this.world.addBody(w);
    }
    this.placeWalls();
    this.hand.collisionFilterGroup = 0;
    this.hand.collisionFilterMask = 0;
    this.world.addBody(this.hand);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), this.shadowMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-4, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.radius = 6;
    sun.shadow.bias = -0.0008;
    this.root.add(new THREE.HemisphereLight(0xffffff, 0xb0a8a0, 1.5), sun, ground);
  }

  /** Walls just inside the edges of what the camera sees, so nothing leaves the picture. */
  setBounds(halfW: number, halfD: number) {
    this.halfW = halfW;
    this.halfD = halfD;
    this.placeWalls();
  }

  private placeWalls() {
    const [left, right, back, front] = this.walls;
    left.position.set(-this.halfW, 0, 0);
    left.quaternion.setFromEuler(0, Math.PI / 2, 0);
    right.position.set(this.halfW, 0, 0);
    right.quaternion.setFromEuler(0, -Math.PI / 2, 0);
    back.position.set(0, 0, -this.halfD);
    back.quaternion.setFromEuler(0, 0, 0);
    front.position.set(0, 0, this.halfD);
    front.quaternion.setFromEuler(0, Math.PI, 0);
  }

  addTemplate(piece: BuiltPiece) {
    if (this.templates.some((t) => t.id === piece.id)) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(piece.positions.slice(), 3));
    g.rotateX(-Math.PI / 2);
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const centre = box.getCenter(new THREE.Vector3());
    g.translate(-centre.x, -centre.y, -centre.z);
    const size = box.getSize(new THREE.Vector3());
    const scale = 1.25 / Math.max(size.x, size.y, size.z);
    g.scale(scale, scale, scale);
    g.computeVertexNormals();
    size.multiplyScalar(scale);
    const shape = ROUND.includes(piece.id)
      ? new CANNON.Cylinder(Math.max(size.x, size.z) / 2, Math.max(size.x, size.z) / 2, size.y, 14)
      : new CANNON.Box(new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2));
    this.templates.push({ id: piece.id, geometry: g, shape });
  }

  get ready() {
    return this.templates.length > 0;
  }

  /** A new toy, dropped from above at x (or anywhere), turned at random. */
  spawn(x?: number) {
    if (!this.templates.length) return;
    const t = this.templates[this.spawned % this.templates.length];
    const colour = this.colours[this.spawned % this.colours.length];
    this.spawned++;
    const mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.46, metalness: 0 });
    const mesh = new THREE.Mesh(t.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.colour = this.spawned - 1;
    const body = new CANNON.Body({
      mass: 1,
      shape: t.shape,
      linearDamping: 0.04,
      angularDamping: 0.08,
    });
    body.allowSleep = true;
    body.sleepSpeedLimit = 0.15;
    const px = x ?? (Math.random() * 2 - 1) * (this.halfW - 1);
    body.position.set(
      Math.max(-this.halfW + 0.8, Math.min(this.halfW - 0.8, px)),
      6 + Math.random() * 2,
      (Math.random() * 2 - 1) * (this.halfD - 0.8),
    );
    body.quaternion.setFromEuler(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    body.angularVelocity.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3);
    this.world.addBody(body);
    this.root.add(mesh);
    const toy = { body, mesh, born: this.time };
    this.toys.push(toy);
    if (this.toys.length > MAX_TOYS) this.remove(this.toys[0]);
    this.onCount?.(this.toys.length);
  }

  private remove(toy: Toy) {
    if (this.held === toy) this.release();
    this.world.removeBody(toy.body);
    this.root.remove(toy.mesh);
    (toy.mesh.material as THREE.Material).dispose();
    this.toys.splice(this.toys.indexOf(toy), 1);
  }

  /** Everything jumps. */
  shake() {
    for (const toy of this.toys) {
      toy.body.wakeUp();
      toy.body.applyImpulse(
        new CANNON.Vec3(
          (Math.random() - 0.5) * 6,
          9 + Math.random() * 6,
          (Math.random() - 0.5) * 4,
        ),
        new CANNON.Vec3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4),
      );
    }
  }

  /** Takes hold of the toy under the ray, if any. */
  grab(ray: THREE.Raycaster, camera: THREE.Camera): boolean {
    const hits = ray.intersectObjects(
      this.toys.map((t) => t.mesh),
      false,
    );
    if (!hits.length) return false;
    const hit = hits[0];
    const toy = this.toys.find((t) => t.mesh === hit.object);
    if (!toy) return false;
    this.held = toy;
    const p = hit.point;
    const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
    this.dragPlane.setFromNormalAndCoplanarPoint(normal, p);
    this.hand.position.set(p.x, p.y, p.z);
    const local = toy.body.pointToLocalFrame(new CANNON.Vec3(p.x, p.y, p.z));
    this.joint = new CANNON.PointToPointConstraint(
      toy.body,
      local,
      this.hand,
      new CANNON.Vec3(0, 0, 0),
      60,
    );
    this.world.addConstraint(this.joint);
    toy.body.wakeUp();
    toy.body.angularDamping = 0.5;
    return true;
  }

  move(ray: THREE.Raycaster) {
    if (!this.joint) return;
    const p = ray.ray.intersectPlane(this.dragPlane, new THREE.Vector3());
    if (!p) return;
    p.y = Math.max(0.3, p.y);
    p.x = Math.max(-this.halfW + 0.3, Math.min(this.halfW - 0.3, p.x));
    this.hand.position.set(p.x, p.y, p.z);
  }

  release() {
    if (this.joint) this.world.removeConstraint(this.joint);
    if (this.held) this.held.body.angularDamping = 0.08;
    this.joint = null;
    this.held = null;
  }

  get holding() {
    return this.held !== null;
  }

  /** Runs the world on without drawing it: the pile as it would have settled. */
  settle(steps: number) {
    for (let i = 0; i < steps; i++) this.world.step(1 / 60);
    this.sync();
  }

  step(dt: number) {
    this.time += dt;
    this.world.step(1 / 60, dt, 4);
    // Anything that slipped out of the box comes back in from above.
    for (const toy of this.toys) {
      if (toy.body.position.y < -3) {
        toy.body.position.set(0, 6, 0);
        toy.body.velocity.set(0, 0, 0);
      }
    }
    this.sync();
  }

  private sync() {
    for (const toy of this.toys) {
      toy.mesh.position.copy(toy.body.position as unknown as THREE.Vector3);
      toy.mesh.quaternion.copy(toy.body.quaternion as unknown as THREE.Quaternion);
    }
  }

  paint(colours: THREE.Color[], shadow: THREE.Color) {
    this.colours = colours;
    for (const toy of this.toys) {
      (toy.mesh.material as THREE.MeshStandardMaterial).color.copy(
        colours[toy.mesh.userData.colour % colours.length],
      );
    }
    this.shadowMat.color.copy(shadow);
  }
}
