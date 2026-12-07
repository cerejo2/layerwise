/**
 * One entry point for every file the app accepts: STL (binary or ASCII), OBJ and 3MF.
 * The format comes from the content first and the extension second, because files get renamed.
 */
import type { Mesh } from './mesh';
import { parseObj } from './obj';
import { parseStl } from './stl';
import { parse3mf } from './threemf';
import { isZip, type InflateRaw } from './zip';

export const MESH_FORMATS = ['stl', 'obj', '3mf'] as const;
export type MeshFormat = (typeof MESH_FORMATS)[number];

/** For `<input type="file" accept>`. */
export const MESH_FILE_ACCEPT = '.stl,.obj,.3mf,model/stl,model/obj,model/3mf';

export interface LoadedMesh {
  mesh: Mesh;
  format: MeshFormat;
  /** Separate objects in the file (3MF build items); 1 for STL and OBJ. */
  objects: number;
}

/** Does the text start like an OBJ (comments, vertices, objects, groups)? */
function looksLikeObj(bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 512)));
  if (/^\s*solid\b/i.test(head)) return false;
  return /^\s*(#|v |vn |vt |o |g |mtllib |s |usemtl )/m.test(head) && /^\s*v\s/m.test(head);
}

export async function loadMeshFile(
  name: string,
  input: ArrayBuffer | Uint8Array,
  inflateRaw: InflateRaw,
): Promise<LoadedMesh> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (isZip(bytes)) {
    if (ext !== undefined && ext !== '3mf') {
      throw new Error(`"${name}" is a ZIP archive. Only 3MF packages are read.`);
    }
    const { mesh, objects } = await parse3mf(bytes, inflateRaw);
    return { mesh, format: '3mf', objects };
  }
  if (ext === '3mf') throw new Error('Not a 3MF file (it is not a ZIP package).');
  if (ext === 'obj' || (ext !== 'stl' && looksLikeObj(bytes))) {
    return { mesh: parseObj(bytes), format: 'obj', objects: 1 };
  }
  return { mesh: parseStl(bytes), format: 'stl', objects: 1 };
}
