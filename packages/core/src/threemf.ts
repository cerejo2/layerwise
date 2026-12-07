/**
 * 3MF: a ZIP of XML. Reads the model the package points to, follows components (including the
 * production extension's `p:path` into other model files, as Bambu Studio and OrcaSlicer
 * write them), applies the build-item transforms and the file's unit, and returns one mesh.
 */
import type { Mesh } from './mesh';
import { decodeUtf8, encodeUtf8 } from './text';
import { isZip, listZip, readZipEntry, writeZipStored, type InflateRaw } from './zip';

const UNIT_MM: Record<string, number> = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};

/** 3MF's 4 × 3 matrix, row-vector convention: p' = [x y z 1] · M. */
type Matrix = readonly number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

interface Ref {
  objectId: string;
  transform: Matrix;
  path?: string;
}

interface ModelObject {
  vertices: number[];
  triangles: number[];
  components: Ref[];
}

interface ParsedModel {
  unit: number;
  objects: Map<string, ModelObject>;
  items: Ref[];
}

export interface ThreeMfResult {
  mesh: Mesh;
  /** Build items (separate objects on the plate). */
  objects: number;
}

const attrRes = new Map<string, RegExp>();
function attr(attrs: string, name: string): string | undefined {
  let re = attrRes.get(name);
  if (!re) {
    re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`);
    attrRes.set(name, re);
  }
  return re.exec(attrs)?.[1];
}

/** `p:path`, `path` or any other prefix. */
const pathAttr = (attrs: string): string | undefined =>
  /(?:^|\s)(?:\w+:)?path\s*=\s*"([^"]*)"/.exec(attrs)?.[1];

function parseMatrix(s: string | undefined): Matrix {
  if (!s) return IDENTITY;
  const m = s.trim().split(/\s+/).map(Number);
  return m.length === 12 && m.every(Number.isFinite) ? m : IDENTITY;
}

/** First a, then b. */
function compose(a: Matrix, b: Matrix): Matrix {
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      let s = i === 3 ? b[9 + j] : 0;
      for (let k = 0; k < 3; k++) s += a[i * 3 + k] * b[k * 3 + j];
      out.push(s);
    }
  }
  return out;
}

const normPath = (p: string): string => p.replace(/^\/+/, '');

function parseModel(xml: string): ParsedModel {
  const unitName = /<(?:\w+:)?model\b[^>]*?\sunit\s*=\s*"([^"]+)"/.exec(xml)?.[1] ?? 'millimeter';
  const unit = UNIT_MM[unitName] ?? 1;

  const objects = new Map<string, ModelObject>();
  const objectRe = /<(?:\w+:)?object\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?object>/g;
  for (let m = objectRe.exec(xml); m; m = objectRe.exec(xml)) {
    const id = attr(m[1], 'id');
    if (id === undefined) continue;
    const body = m[2];
    const vertices: number[] = [];
    const triangles: number[] = [];
    const components: Ref[] = [];

    const vertexRe = /<(?:\w+:)?vertex\b([^>]*?)\/?>/g;
    for (let v = vertexRe.exec(body); v; v = vertexRe.exec(body)) {
      vertices.push(Number(attr(v[1], 'x')), Number(attr(v[1], 'y')), Number(attr(v[1], 'z')));
    }
    const triangleRe = /<(?:\w+:)?triangle\b([^>]*?)\/?>/g;
    for (let t = triangleRe.exec(body); t; t = triangleRe.exec(body)) {
      triangles.push(Number(attr(t[1], 'v1')), Number(attr(t[1], 'v2')), Number(attr(t[1], 'v3')));
    }
    const componentRe = /<(?:\w+:)?component\b([^>]*?)\/?>/g;
    for (let c = componentRe.exec(body); c; c = componentRe.exec(body)) {
      const objectId = attr(c[1], 'objectid');
      if (objectId === undefined) continue;
      components.push({
        objectId,
        transform: parseMatrix(attr(c[1], 'transform')),
        path: pathAttr(c[1]),
      });
    }
    objects.set(id, { vertices, triangles, components });
  }

  const items: Ref[] = [];
  const build = /<(?:\w+:)?build\b[^>]*>([\s\S]*?)<\/(?:\w+:)?build>/.exec(xml)?.[1] ?? '';
  const itemRe = /<(?:\w+:)?item\b([^>]*?)\/?>/g;
  for (let it = itemRe.exec(build); it; it = itemRe.exec(build)) {
    const objectId = attr(it[1], 'objectid');
    if (objectId === undefined) continue;
    items.push({
      objectId,
      transform: parseMatrix(attr(it[1], 'transform')),
      path: pathAttr(it[1]),
    });
  }
  return { unit, objects, items };
}

export async function parse3mf(bytes: Uint8Array, inflateRaw: InflateRaw): Promise<ThreeMfResult> {
  if (!isZip(bytes)) throw new Error('Not a 3MF file (it is not a ZIP package).');
  const entries = listZip(bytes);
  const byName = new Map(entries.map((e) => [e.name, e]));

  // The package says which model is the main one; fall back to the usual name.
  let root = '3D/3dmodel.model';
  const relsEntry = byName.get('_rels/.rels');
  if (relsEntry) {
    const rels = decodeUtf8(await readZipEntry(bytes, relsEntry, inflateRaw));
    const relRe = /<(?:\w+:)?Relationship\b([^>]*?)\/?>/g;
    for (let r = relRe.exec(rels); r; r = relRe.exec(rels)) {
      const type = attr(r[1], 'Type') ?? '';
      const target = attr(r[1], 'Target');
      if (target && /\/3dmodel$/.test(type)) {
        root = normPath(target);
        break;
      }
    }
  }
  if (!byName.has(root)) {
    const any = entries.find((e) => /\.model$/i.test(e.name));
    if (!any) throw new Error('The 3MF package has no 3D model in it.');
    root = any.name;
  }

  const models = new Map<string, ParsedModel>();
  const load = async (path: string): Promise<ParsedModel> => {
    const cached = models.get(path);
    if (cached) return cached;
    const entry = byName.get(path);
    if (!entry) throw new Error(`The 3MF package is missing ${path}.`);
    const parsed = parseModel(decodeUtf8(await readZipEntry(bytes, entry, inflateRaw)));
    models.set(path, parsed);
    return parsed;
  };

  const rootModel = await load(root);
  const out: number[] = [];

  const collect = async (path: string, ref: Ref, parent: Matrix, depth: number): Promise<void> => {
    if (depth > 16) throw new Error('The 3MF components nest too deeply (a loop?).');
    const file = ref.path ? normPath(ref.path) : path;
    const model = await load(file);
    const obj = model.objects.get(ref.objectId);
    if (!obj) throw new Error(`The 3MF refers to object ${ref.objectId}, which isn't there.`);
    const m = compose(ref.transform, parent);
    const v = obj.vertices;
    const t = obj.triangles;
    for (let i = 0; i < t.length; i++) {
      const k = t[i] * 3;
      if (!(k >= 0 && k + 2 < v.length))
        throw new Error('A 3MF triangle points to a missing vertex.');
      const x = v[k];
      const y = v[k + 1];
      const z = v[k + 2];
      out.push(
        x * m[0] + y * m[3] + z * m[6] + m[9],
        x * m[1] + y * m[4] + z * m[7] + m[10],
        x * m[2] + y * m[5] + z * m[8] + m[11],
      );
    }
    for (const c of obj.components) await collect(file, c, m, depth + 1);
  };

  const items =
    rootModel.items.length > 0
      ? rootModel.items
      : [...rootModel.objects.keys()].map((objectId) => ({ objectId, transform: IDENTITY }));
  for (const item of items) await collect(root, item, IDENTITY, 0);
  if (out.length === 0) throw new Error('The 3MF has no triangles.');

  const positions = Float32Array.from(out);
  if (rootModel.unit !== 1)
    for (let i = 0; i < positions.length; i++) positions[i] *= rootModel.unit;
  return { mesh: { positions }, objects: items.length };
}

/** A minimal 3MF (one object, millimetres), stored without compression. */
export function write3mf(mesh: Mesh, unit: keyof typeof UNIT_MM = 'millimeter'): Uint8Array {
  const ids = new Map<string, number>();
  const verts: string[] = [];
  const tris: string[] = [];
  const p = mesh.positions;
  const s = 1 / UNIT_MM[unit];
  for (let t = 0; t < p.length; t += 9) {
    const f: number[] = [];
    for (let v = 0; v < 3; v++) {
      const key = `${p[t + v * 3] * s} ${p[t + v * 3 + 1] * s} ${p[t + v * 3 + 2] * s}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
        const [x, y, z] = key.split(' ');
        verts.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
      }
      f.push(id);
    }
    tris.push(`<triangle v1="${f[0]}" v2="${f[1]}" v3="${f[2]}"/>`);
  }
  const model =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<model unit="${unit}" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">` +
    `<resources><object id="1" type="model"><mesh><vertices>${verts.join('')}</vertices>` +
    `<triangles>${tris.join('')}</triangles></mesh></object></resources>` +
    `<build><item objectid="1"/></build></model>`;
  const types =
    `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels =
    `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return writeZipStored([
    { name: '[Content_Types].xml', data: encodeUtf8(types) },
    { name: '_rels/.rels', data: encodeUtf8(rels) },
    { name: '3D/3dmodel.model', data: encodeUtf8(model) },
  ]);
}
