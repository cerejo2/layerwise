/**
 * A 3MF the three slicers open with the part already turned and its settings attached.
 *
 * - 3D/3dmodel.model: plain 3MF core, one object per part, the mesh already in the bed frame, so
 *   no build transform is needed and every slicer shows the pose as written.
 * - Metadata/Slic3r_PE_model.config: per-object settings in PrusaSlicer's words.
 * - Metadata/model_settings.config: the same in Bambu Studio's and OrcaSlicer's words.
 *
 * No project configuration on purpose: PrusaSlicer completes a partial one with factory values,
 * which would replace the user's printer profile (bed, start G-code). Per-object settings ride
 * on top of whatever printer and filament the user has chosen. The Application line names
 * Layerwise: posing as a slicer would unlock more, but break with their next release.
 */
import { encodeUtf8, writeZipStored, type Mesh } from '@layerwise/core';
import type { Setting } from '@layerwise/materials';
import { objectSettings } from './slicers';

export interface PrintObject {
  name: string;
  /** In the bed frame, as it will print (placeForPrint, then onBed). */
  mesh: Mesh;
  /** The recommended settings for this object. */
  settings: readonly Setting[];
}

export interface ThreeMfOptions {
  /** Written as the file's Application, e.g. "Layerwise-0.5.0". */
  application: string;
  title?: string;
  /** PNG bytes, stored as the package thumbnail. */
  thumbnail?: Uint8Array;
}

const CORE_NS = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
const MODEL_REL = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel';
const THUMBNAIL_REL =
  'http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail';

export const xmlEscape = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/** 0.01 µm is far below any printer; it keeps the file small and the numbers plain. */
const coord = (x: number): string => String(Math.round(x * 1e5) / 1e5 || 0);

function meshXml(mesh: Mesh): string {
  const ids = new Map<string, number>();
  const vertices: string[] = [];
  const triangles: string[] = [];
  const p = mesh.positions;
  for (let t = 0; t < p.length; t += 9) {
    const v: number[] = [];
    for (let k = 0; k < 3; k++) {
      const x = coord(p[t + k * 3]);
      const y = coord(p[t + k * 3 + 1]);
      const z = coord(p[t + k * 3 + 2]);
      const key = `${x} ${y} ${z}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
        vertices.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
      }
      v.push(id);
    }
    triangles.push(`<triangle v1="${v[0]}" v2="${v[1]}" v3="${v[2]}"/>`);
  }
  return (
    `<mesh>\n<vertices>\n${vertices.join('\n')}\n</vertices>\n` +
    `<triangles>\n${triangles.join('\n')}\n</triangles>\n</mesh>`
  );
}

function modelXml(objects: readonly PrintObject[], opts: ThreeMfOptions): string {
  const meta = [`<metadata name="Application">${xmlEscape(opts.application)}</metadata>`];
  if (opts.title) meta.push(`<metadata name="Title">${xmlEscape(opts.title)}</metadata>`);
  const resources = objects.map(
    (o, i) =>
      `<object id="${i + 1}" name="${xmlEscape(o.name)}" type="model">\n${meshXml(o.mesh)}\n</object>`,
  );
  const items = objects.map((_, i) => `<item objectid="${i + 1}" printable="1"/>`);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<model unit="millimeter" xml:lang="en-US" xmlns="${CORE_NS}">\n` +
    `${meta.join('\n')}\n<resources>\n${resources.join('\n')}\n</resources>\n` +
    `<build>\n${items.join('\n')}\n</build>\n</model>\n`
  );
}

/** PrusaSlicer 2.9.7, Format/3mf.cpp: <object id> with type="object" metadata, one <volume>. */
function prusaConfig(objects: readonly PrintObject[]): string {
  const blocks = objects.map((o, i) => {
    const name = xmlEscape(o.name);
    const keys = objectSettings(o.settings, 'prusa').map(
      (k) => `  <metadata type="object" key="${k.key}" value="${xmlEscape(k.value)}"/>`,
    );
    const last = o.mesh.positions.length / 9 - 1;
    return [
      ` <object id="${i + 1}" instances_count="1">`,
      `  <metadata type="object" key="name" value="${name}"/>`,
      ...keys,
      `  <volume firstid="0" lastid="${last}">`,
      `   <metadata type="volume" key="name" value="${name}"/>`,
      `   <metadata type="volume" key="volume_type" value="ModelPart"/>`,
      `  </volume>`,
      ` </object>`,
    ].join('\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${blocks.join('\n')}\n</config>\n`;
}

/**
 * Bambu Studio 2.9.2 and OrcaSlicer 2.5.3, Format/bbs_3mf.cpp: <object id> with key/value
 * metadata, and a <part> whose id is the 3MF object holding the mesh (here, the object itself).
 */
function bambuConfig(objects: readonly PrintObject[]): string {
  const blocks = objects.map((o, i) => {
    const name = xmlEscape(o.name);
    const keys = objectSettings(o.settings, 'bambu').map(
      (k) => `    <metadata key="${k.key}" value="${xmlEscape(k.value)}"/>`,
    );
    return [
      `  <object id="${i + 1}">`,
      `    <metadata key="name" value="${name}"/>`,
      ...keys,
      `    <part id="${i + 1}" subtype="normal_part">`,
      `      <metadata key="name" value="${name}"/>`,
      `    </part>`,
      `  </object>`,
    ].join('\n');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${blocks.join('\n')}\n</config>\n`;
}

/** The whole package, stored without compression. */
export function writeSlicer3mf(objects: readonly PrintObject[], opts: ThreeMfOptions): Uint8Array {
  if (objects.length === 0) throw new Error('Nothing to put in the 3MF.');
  const types =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n` +
    ` <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n` +
    ` <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n` +
    ` <Default Extension="png" ContentType="image/png"/>\n` +
    `</Types>\n`;
  const rels = [`<Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="${MODEL_REL}"/>`];
  if (opts.thumbnail)
    rels.push(
      `<Relationship Target="/Metadata/thumbnail.png" Id="rel-2" Type="${THUMBNAIL_REL}"/>`,
    );
  const relsXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n` +
    ` ${rels.join('\n ')}\n</Relationships>\n`;

  const files = [
    { name: '[Content_Types].xml', data: encodeUtf8(types) },
    { name: '_rels/.rels', data: encodeUtf8(relsXml) },
    { name: '3D/3dmodel.model', data: encodeUtf8(modelXml(objects, opts)) },
    { name: 'Metadata/Slic3r_PE_model.config', data: encodeUtf8(prusaConfig(objects)) },
    { name: 'Metadata/model_settings.config', data: encodeUtf8(bambuConfig(objects)) },
  ];
  if (opts.thumbnail) files.push({ name: 'Metadata/thumbnail.png', data: opts.thumbnail });
  return writeZipStored(files);
}
