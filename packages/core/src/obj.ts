/**
 * Wavefront OBJ: vertices (`v`) and faces (`f`). Faces may be polygons (fanned into triangles)
 * and may reference texture and normal indices (ignored), counted from 1 or, if negative,
 * from the end. Everything else (materials, groups, curves) is skipped. OBJ has no units:
 * numbers are taken as millimetres, like slicers do.
 */
import type { Mesh } from './mesh';
import { decodeUtf8 } from './text';

export function parseObj(input: ArrayBuffer | Uint8Array | string): Mesh {
  const text =
    typeof input === 'string'
      ? input
      : decodeUtf8(input instanceof Uint8Array ? input : new Uint8Array(input));
  const verts: number[] = [];
  const out: number[] = [];

  let start = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    let line = text.slice(start, end).trim();
    start = end + 1;
    // A trailing backslash continues the line.
    while (line.endsWith('\\') && start < text.length) {
      let e2 = text.indexOf('\n', start);
      if (e2 < 0) e2 = text.length;
      line = line.slice(0, -1) + ' ' + text.slice(start, e2).trim();
      start = e2 + 1;
    }
    if (line.length < 2) continue;
    const c0 = line.charCodeAt(0);
    const c1 = line.charCodeAt(1);
    if (c0 === 118 /* v */ && (c1 === 32 || c1 === 9)) {
      const p = line.split(/\s+/);
      const x = Number(p[1]);
      const y = Number(p[2]);
      const z = Number(p[3]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
        throw new Error(`Invalid OBJ vertex: "${line}".`);
      verts.push(x, y, z);
    } else if (c0 === 102 /* f */ && (c1 === 32 || c1 === 9)) {
      const p = line.split(/\s+/);
      const count = verts.length / 3;
      const idx: number[] = [];
      for (let k = 1; k < p.length; k++) {
        if (!p[k]) continue;
        const n = parseInt(p[k], 10); // "7/2/7" → 7
        if (!Number.isFinite(n) || n === 0) throw new Error(`Invalid OBJ face: "${line}".`);
        const i = n > 0 ? n - 1 : count + n;
        if (i < 0 || i >= count) throw new Error(`OBJ face points to a missing vertex: "${line}".`);
        idx.push(i);
      }
      for (let k = 1; k + 1 < idx.length; k++) {
        for (const i of [idx[0], idx[k], idx[k + 1]])
          out.push(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]);
      }
    }
  }
  if (out.length === 0) throw new Error('The OBJ file has no faces.');
  return { positions: Float32Array.from(out) };
}

/** Writes a mesh as OBJ text (vertices shared by exact position). For tests and export. */
export function writeObj(mesh: Mesh): string {
  const lines: string[] = ['# Layerwise'];
  const ids = new Map<string, number>();
  const faces: string[] = [];
  const p = mesh.positions;
  for (let t = 0; t < p.length; t += 9) {
    const f: number[] = [];
    for (let v = 0; v < 3; v++) {
      const x = p[t + v * 3];
      const y = p[t + v * 3 + 1];
      const z = p[t + v * 3 + 2];
      const key = `${x} ${y} ${z}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size + 1;
        ids.set(key, id);
        lines.push(`v ${key}`);
      }
      f.push(id);
    }
    faces.push(`f ${f.join(' ')}`);
  }
  return [...lines, ...faces, ''].join('\n');
}
