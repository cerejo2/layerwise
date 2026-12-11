/**
 * Everything on set that isn't the hook: a length of 2020 aluminium extrusion (what printers are
 * built from), the two M5 bolts, a 1 kg spool of filament with its windows and label, and the
 * floor and backdrop. Millimetres in, scene units (1 = 100 mm) out where noted.
 */
import * as THREE from 'three';
import { SPOOL } from './dims';

export { SPOOL };

/** The 2020 profile: 20 × 20 mm, a T-slot on each side, the centre bore. */
function profile2020(): THREE.Shape {
  const side: [number, number][] = [
    [-9, -10],
    [-3.1, -10],
    [-3.1, -8.2],
    [-5.6, -8.2],
    [-5.6, -6.6],
    [-3, -4.4],
    [3, -4.4],
    [5.6, -6.6],
    [5.6, -8.2],
    [3.1, -8.2],
    [3.1, -10],
    [9, -10],
  ];
  const pts: THREE.Vector2[] = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (const [x, y] of side) pts.push(new THREE.Vector2(c * x - s * y, s * x + c * y));
  }
  const shape = new THREE.Shape(pts);
  const bore = new THREE.Path();
  bore.absarc(0, 0, 2.1, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  return shape;
}

/** The extrusion, `length` mm along x, centred, its underside at y = 0 (scene units). */
export function makeBeam(length: number, material: THREE.Material): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(profile2020(), {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.3,
    bevelSegments: 1,
    curveSegments: 16,
  });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2);
  g.scale(0.01, 0.01, 0.01);
  g.translate(0, 0.1, 0);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** An M3 socket head cap screw's head, seen from below: in the hook's frame (mm, Z up). */
export function makeBolt(steel: THREE.Material, socket: THREE.Material): THREE.Group {
  const head = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 3, 32), steel);
  head.rotation.x = Math.PI / 2;
  const hex = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.5, 6), socket);
  hex.rotation.x = Math.PI / 2;
  hex.position.z = -1.55;
  const g = new THREE.Group();
  g.add(head, hex);
  head.castShadow = true;
  return g;
}

/** The label on the spool's flange: a sticker, drawn once. */
function labelTexture(
  ink: string,
  paper: string,
  accent: string,
  lines: string[],
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 36, 256);
  ctx.fillStyle = ink;
  ctx.font = '700 64px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(lines[0], 64, 98);
  ctx.font = '500 34px ui-monospace, monospace';
  lines.slice(1).forEach((l, i) => ctx.fillText(l, 64, 152 + i * 44));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface SpoolLook {
  flange: THREE.Material;
  filament: THREE.Material;
  label: { ink: string; paper: string; accent: string; lines: string[] };
}

/**
 * A 1 kg spool, axis along x, centred, in scene units. Two flanges with five windows each, the
 * hub, the filament wound between them (its turns run around the axis) and a label.
 */
export function makeSpool(look: SpoolLook): THREE.Group {
  const g = new THREE.Group();
  const flange = new THREE.Shape();
  flange.absarc(0, 0, SPOOL.radius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, SPOOL.hole, 0, Math.PI * 2, true);
  flange.holes.push(hole);
  for (let k = 0; k < 5; k++) {
    const a0 = (k * 2 * Math.PI) / 5 + 0.12;
    const a1 = a0 + (2 * Math.PI) / 5 - 0.5;
    const w = new THREE.Path();
    w.absarc(0, 0, 92, a1, a0, true);
    w.absarc(0, 0, 58, a0, a1, false);
    w.closePath();
    flange.holes.push(w);
  }
  const fg = new THREE.ExtrudeGeometry(flange, {
    depth: 2.4,
    bevelEnabled: true,
    bevelThickness: 0.5,
    bevelSize: 0.5,
    bevelSegments: 2,
    curveSegments: 48,
  });
  fg.translate(0, 0, -1.2);
  fg.rotateY(Math.PI / 2);
  for (const x of [-SPOOL.width / 2 + 1.7, SPOOL.width / 2 - 1.7]) {
    const m = new THREE.Mesh(fg, look.flange);
    m.position.x = x;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  // the hub: a tube between the flanges
  const hub = new THREE.LatheGeometry(
    [
      new THREE.Vector2(SPOOL.hole, -SPOOL.width / 2 + 2),
      new THREE.Vector2(SPOOL.hub, -SPOOL.width / 2 + 2),
      new THREE.Vector2(SPOOL.hub, SPOOL.width / 2 - 2),
      new THREE.Vector2(SPOOL.hole, SPOOL.width / 2 - 2),
      new THREE.Vector2(SPOOL.hole, -SPOOL.width / 2 + 2),
    ],
    64,
  );
  hub.rotateZ(-Math.PI / 2);
  g.add(new THREE.Mesh(hub, look.flange));
  // the filament: the outside of the coil, and its two sides seen through the windows
  const len = SPOOL.width - 6.8;
  const coil = new THREE.CylinderGeometry(SPOOL.wound, SPOOL.wound, len, 128, 1, true);
  coil.rotateZ(Math.PI / 2);
  const coilMesh = new THREE.Mesh(coil, look.filament);
  coilMesh.castShadow = true;
  g.add(coilMesh);
  const side = new THREE.RingGeometry(SPOOL.hub, SPOOL.wound, 128, 1);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(side, look.filament);
    m.rotation.y = (s * Math.PI) / 2;
    m.position.x = (s * len) / 2;
    g.add(m);
  }
  // the label, on the outer face of one flange
  const tex = labelTexture(look.label.ink, look.label.paper, look.label.accent, look.label.lines);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 28),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }),
  );
  label.rotation.y = Math.PI / 2;
  label.position.set(SPOOL.width / 2 + 0.1, 72, 0);
  label.rotation.x = 0;
  g.add(label);
  g.scale.setScalar(0.01);
  return g;
}

/**
 * The filament's look: its turns as fine grooves around the axis (1.75 mm apart), glossy, a hint
 * of the colour passing through at the edges.
 */
export function makeFilament(colour: THREE.ColorRepresentation): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: colour,
    roughness: 0.3,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSpool;\nvarying vec3 vSpoolAxis;\nvarying vec3 vSpoolRadial;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSpool = position;
        vSpoolAxis = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
        vSpoolRadial = normalize(normalMatrix * vec3(0.0, position.y, position.z) + 1e-5);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSpool;\nvarying vec3 vSpoolAxis;\nvarying vec3 vSpoolRadial;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // on the coil's outside the turns run around x; on its sides, they're rings
        float r = length(vSpool.yz);
        float onSide = step(0.9, abs(dot(normalize(vNormal), vSpoolAxis)));
        float phase = mix(vSpool.x, r, onSide) / 1.75 * 6.2831853;
        float aa = clamp(1.6 - fwidth(phase) / 2.4, 0.0, 1.0);
        normal = normalize(normal + mix(vSpoolAxis, vSpoolRadial, onSide) * sin(phase) * 0.35 * aa);`,
      );
  };
  m.customProgramCacheKey = () => 'snap-filament';
  return m;
}
