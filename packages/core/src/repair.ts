/**
 * Mesh repair: the fixes a slicer makes silently, made visibly. Welds vertices that should be
 * one, drops collapsed and duplicated triangles, makes the winding consistent per shell, and
 * closes small holes. Everything it did is counted in the report, so the app can say so.
 */
import type { Mesh } from './mesh';

export interface RepairOptions {
  /** Vertices closer than this are one vertex, mm. Default: 1e-5 × the bounding-box diagonal. */
  weldTolerance?: number;
  /** Holes with more boundary edges than this are left open. Default 200. */
  maxHoleEdges?: number;
}

export interface RepairReport {
  trianglesIn: number;
  trianglesOut: number;
  /** Vertex copies merged into one (STL stores each vertex once per triangle). */
  vertices: number;
  /** Triangles whose corners welded together. */
  collapsedRemoved: number;
  /** Repeated triangles, and pairs that cancel out (the same face, wound both ways). */
  duplicatesRemoved: number;
  /** Triangles turned round to agree with their neighbours or with the shell's outside. */
  flipped: number;
  /** Separate closed or open pieces. */
  shells: number;
  /** Edges with one triangle, before filling. */
  openEdges: number;
  /** Edges shared by more than two triangles. */
  nonManifoldEdges: number;
  holesFilled: number;
  /** The patches over those holes: always the mesh's last trianglesAdded triangles. */
  trianglesAdded: number;
  openEdgesAfter: number;
  /** No open and no non-manifold edges left. */
  watertight: boolean;
  /** Something had to change. */
  changed: boolean;
}

export interface RepairResult {
  mesh: Mesh;
  report: RepairReport;
}

const MAX_HOLE_EDGES = 200;

export function repairMesh(input: Mesh, options: RepairOptions = {}): RepairResult {
  const src = input.positions;
  const T = Math.floor(src.length / 9);
  const { verts, index } = weld(src, T, options.weldTolerance);

  // Collapsed and duplicate triangles.
  let tris: number[] = [];
  let collapsed = 0;
  let duplicates = 0;
  const seen = new Map<string, number>(); // sorted key -> position in tris / 3
  const dead = new Set<number>();
  for (let t = 0; t < T; t++) {
    const a = index[t * 3];
    const b = index[t * 3 + 1];
    const c = index[t * 3 + 2];
    if (a === b || b === c || a === c) {
      collapsed++;
      continue;
    }
    const key = sortedKey(a, b, c);
    const prev = seen.get(key);
    const k = tris.length / 3;
    if (prev !== undefined && !dead.has(prev)) {
      duplicates++;
      if (!sameWinding(tris, prev, a, b)) {
        // The same face both ways round: an internal wall of zero thickness. Drop both.
        dead.add(prev);
        duplicates++;
      }
      continue;
    }
    seen.set(key, k);
    tris.push(a, b, c);
  }
  if (dead.size > 0) tris = tris.filter((_, i) => !dead.has(Math.floor(i / 3)));

  // Winding: consistent across shared edges, then outward per shell.
  const { flipped, shells } = orient(tris, verts);

  // Open and non-manifold edges.
  const before = edgeStats(tris);

  // Close small holes.
  const maxHole = options.maxHoleEdges ?? MAX_HOLE_EDGES;
  const filled = fillHoles(tris, verts, before.boundary, maxHole);
  const after = filled.holes > 0 ? edgeStats(tris) : before;

  const out = new Float32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i] * 3;
    out[i * 3] = verts[v];
    out[i * 3 + 1] = verts[v + 1];
    out[i * 3 + 2] = verts[v + 2];
  }

  const report: RepairReport = {
    trianglesIn: T,
    trianglesOut: tris.length / 3,
    vertices: verts.length / 3,
    collapsedRemoved: collapsed,
    duplicatesRemoved: duplicates,
    flipped,
    shells,
    openEdges: before.open,
    nonManifoldEdges: before.nonManifold,
    holesFilled: filled.holes,
    trianglesAdded: filled.added,
    openEdgesAfter: after.open,
    watertight: after.open === 0 && after.nonManifold === 0,
    changed: collapsed > 0 || duplicates > 0 || flipped > 0 || filled.holes > 0,
  };
  return { mesh: { positions: out }, report };
}

// ---------------------------------------------------------------------------------------------

/** Merges vertex copies closer than `tolerance` (default 1e-5 of the diagonal) into one. */
export function weld(
  src: Float32Array,
  T: number,
  tolerance: number | undefined,
): { verts: number[]; index: Uint32Array } {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < T * 9; i += 3) {
    minX = Math.min(minX, src[i]);
    maxX = Math.max(maxX, src[i]);
    minY = Math.min(minY, src[i + 1]);
    maxY = Math.max(maxY, src[i + 1]);
    minZ = Math.min(minZ, src[i + 2]);
    maxZ = Math.max(maxZ, src[i + 2]);
  }
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 1;
  const tol = tolerance ?? Math.max(1e-5 * diag, 1e-9);
  const tol2 = tol * tol;
  const cell = tol * 2;

  const verts: number[] = [];
  const index = new Uint32Array(T * 3);
  const head = new Map<number, number>(); // cell hash -> first vertex
  const next: number[] = []; // vertex -> next vertex in the same cell
  const cellKey = (ix: number, iy: number, iz: number) =>
    (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) | 0;

  for (let v = 0; v < T * 3; v++) {
    const x = src[v * 3];
    const y = src[v * 3 + 1];
    const z = src[v * 3 + 2];
    const ix = Math.floor((x - minX) / cell);
    const iy = Math.floor((y - minY) / cell);
    const iz = Math.floor((z - minZ) / cell);
    const near = (key: number): number => {
      for (let u = head.get(key) ?? -1; u >= 0; u = next[u]) {
        const ex = verts[u * 3] - x;
        const ey = verts[u * 3 + 1] - y;
        const ez = verts[u * 3 + 2] - z;
        if (ex * ex + ey * ey + ez * ez <= tol2) return u;
      }
      return -1;
    };
    // Most copies are bit-exact and sit in the same cell; look around only when that fails.
    let found = near(cellKey(ix, iy, iz));
    search: for (let dx = -1; dx <= 1 && found < 0; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          found = near(cellKey(ix + dx, iy + dy, iz + dz));
          if (found >= 0) break search;
        }
    if (found < 0) {
      found = verts.length / 3;
      verts.push(x, y, z);
      const key = cellKey(ix, iy, iz);
      next.push(head.get(key) ?? -1);
      head.set(key, found);
    }
    index[v] = found;
  }
  return { verts, index };
}

function sortedKey(a: number, b: number, c: number): string {
  const lo = Math.min(a, b, c);
  const hi = Math.max(a, b, c);
  return `${lo},${a + b + c - lo - hi},${hi}`;
}

/** Is triangle k in `tris` wound the same way as (a, b, ·)? (Same vertex set assumed, so one directed edge decides.) */
function sameWinding(tris: number[], k: number, a: number, b: number): boolean {
  const p = tris[k * 3];
  const q = tris[k * 3 + 1];
  const r = tris[k * 3 + 2];
  return (p === a && q === b) || (q === a && r === b) || (r === a && p === b);
}

export const edgeKey = (a: number, b: number): number =>
  // Vertex counts stay far below 2^26, so this is exact in a double.
  a < b ? a * 67108864 + b : b * 67108864 + a;

interface EdgeStats {
  open: number;
  nonManifold: number;
  /** Directed boundary edges [a, b, a, b, …] as wound in their triangle. */
  boundary: number[];
}

function edgeStats(tris: number[]): EdgeStats {
  const count = new Map<number, number>();
  for (let t = 0; t < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const k = edgeKey(tris[t + e], tris[t + ((e + 1) % 3)]);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  let open = 0;
  let nonManifold = 0;
  const boundary: number[] = [];
  for (const n of count.values()) {
    if (n === 1) open++;
    else if (n > 2) nonManifold++;
  }
  if (open > 0) {
    for (let t = 0; t < tris.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = tris[t + e];
        const b = tris[t + ((e + 1) % 3)];
        if (count.get(edgeKey(a, b)) === 1) boundary.push(a, b);
      }
    }
  }
  return { open, nonManifold, boundary };
}

/**
 * Makes neighbouring triangles agree (a shared edge runs opposite ways in the two), then turns
 * each shell outward by the sign of its volume. Only edges with exactly two triangles link.
 */
function orient(tris: number[], verts: number[]): { flipped: number; shells: number } {
  const n = tris.length / 3;
  const byEdge = new Map<number, number[]>();
  for (let t = 0; t < n; t++) {
    for (let e = 0; e < 3; e++) {
      const k = edgeKey(tris[t * 3 + e], tris[t * 3 + ((e + 1) % 3)]);
      const list = byEdge.get(k);
      if (list) list.push(t);
      else byEdge.set(k, [t]);
    }
  }
  const has = (t: number, a: number, b: number) =>
    (tris[t * 3] === a && tris[t * 3 + 1] === b) ||
    (tris[t * 3 + 1] === a && tris[t * 3 + 2] === b) ||
    (tris[t * 3 + 2] === a && tris[t * 3] === b);
  const flip = (t: number) => {
    const tmp = tris[t * 3 + 1];
    tris[t * 3 + 1] = tris[t * 3 + 2];
    tris[t * 3 + 2] = tmp;
  };

  const shell = new Int32Array(n).fill(-1);
  let shells = 0;
  let flipped = 0;
  const stack: number[] = [];
  for (let seed = 0; seed < n; seed++) {
    if (shell[seed] >= 0) continue;
    const id = shells++;
    const members: number[] = [];
    shell[seed] = id;
    stack.push(seed);
    while (stack.length) {
      const t = stack.pop() as number;
      members.push(t);
      for (let e = 0; e < 3; e++) {
        const a = tris[t * 3 + e];
        const b = tris[t * 3 + ((e + 1) % 3)];
        const list = byEdge.get(edgeKey(a, b)) as number[];
        if (list.length !== 2) continue;
        const u = list[0] === t ? list[1] : list[0];
        if (shell[u] >= 0) continue;
        // t runs a→b, so a consistent neighbour runs b→a.
        if (has(u, a, b)) {
          flip(u);
          flipped++;
        }
        shell[u] = id;
        stack.push(u);
      }
    }
    // Outward: a closed shell wound inside-out has negative volume.
    let vol = 0;
    for (const t of members) {
      const a = tris[t * 3] * 3;
      const b = tris[t * 3 + 1] * 3;
      const c = tris[t * 3 + 2] * 3;
      vol +=
        verts[a] * (verts[b + 1] * verts[c + 2] - verts[b + 2] * verts[c + 1]) -
        verts[a + 1] * (verts[b] * verts[c + 2] - verts[b + 2] * verts[c]) +
        verts[a + 2] * (verts[b] * verts[c + 1] - verts[b + 1] * verts[c]);
    }
    if (vol < 0) {
      for (const t of members) flip(t);
      flipped += members.length;
    }
  }
  return { flipped, shells };
}

/** Fans each closed boundary loop from its centroid. Returns how many loops it closed. */
function fillHoles(
  tris: number[],
  verts: number[],
  boundary: number[],
  maxEdges: number,
): { holes: number; added: number } {
  if (boundary.length === 0) return { holes: 0, added: 0 };
  // The fill runs against each boundary edge: edge a→b in the mesh becomes b→a in the patch.
  const next = new Map<number, number>();
  for (let i = 0; i < boundary.length; i += 2) next.set(boundary[i + 1], boundary[i]);

  let holes = 0;
  let added = 0;
  const used = new Set<number>();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop: number[] = [];
    let v = start;
    let closed = false;
    while (loop.length <= maxEdges) {
      if (used.has(v)) break;
      loop.push(v);
      used.add(v);
      const w = next.get(v);
      if (w === undefined) break;
      if (w === start) {
        closed = true;
        break;
      }
      v = w;
    }
    if (!closed || loop.length < 3) continue;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const u of loop) {
      cx += verts[u * 3];
      cy += verts[u * 3 + 1];
      cz += verts[u * 3 + 2];
    }
    if (loop.length === 3) {
      tris.push(loop[0], loop[1], loop[2]);
      added += 1;
    } else {
      const c = verts.length / 3;
      verts.push(cx / loop.length, cy / loop.length, cz / loop.length);
      for (let i = 0; i < loop.length; i++) tris.push(loop[i], loop[(i + 1) % loop.length], c);
      added += loop.length;
    }
    holes++;
  }
  return { holes, added };
}
