import {
  analyse,
  decodeUtf8,
  fixture,
  listZip,
  parse3mf,
  readZipEntry,
  type Mesh,
} from '@layerwise/core';
import { DEFAULT_PRINTER, recommendSettings, type Setting } from '@layerwise/materials';
import { describe, expect, it } from 'vitest';
import { onBed, placeForPrint } from './place';
import { objectSettings } from './slicers';
import { writeSlicer3mf, type PrintObject } from './threemf';

const noInflate = async (): Promise<Uint8Array> => {
  throw new Error('everything is stored');
};

async function files(bytes: Uint8Array): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const e of listZip(bytes))
    out.set(e.name, decodeUtf8(await readZipEntry(bytes, e, noInflate)));
  return out;
}

const attrs = (tag: string) =>
  Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

/** Each <object …>…</object> block of a config file, by its id. */
function objectsIn(xml: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of xml.matchAll(/<object ([^>]*)>([\s\S]*?)<\/object>/g))
    out.set(attrs(m[1]).id, m[2]);
  return out;
}

const metadata = (block: string, type?: string) =>
  [...block.matchAll(/<metadata ([^>]*)\/>/g)]
    .map((m) => attrs(m[1]))
    .filter((a) => type === undefined || a.type === type)
    .map((a) => [a.key, a.value]);

const BED = { x: 220, y: 220, z: 250 };

function advice(goal: 'strength' | 'looks'): Setting[] {
  return recommendSettings({
    goal,
    material: 'PETG',
    printer: DEFAULT_PRINTER,
    environment: null,
    metrics: {
      supportVolume: 3000,
      overhangArea: 200,
      buildHeight: 40,
      contactArea: 300,
      stairStep: 0,
      tippingRisk: 2,
      loadAcrossLayers: 0.5,
      cosmeticExposure: 0,
      footprintSpan: 60,
      flatTopArea: 400,
      skinArea: 400,
      bedLong: 50,
      bedShort: 30,
    },
    partVolume: 20000,
  }).settings;
}

function onTheBed(id: 'hook' | 'rod', down: [number, number, number]): Mesh {
  return onBed(placeForPrint(fixture(id).build(), down, BED).mesh, BED);
}

describe('writeSlicer3mf', () => {
  const hook: PrintObject = {
    name: 'hook',
    mesh: onTheBed('hook', [0, 0, -1]),
    settings: advice('strength'),
  };
  const rod: PrintObject = {
    name: 'rod & <pin>',
    mesh: onTheBed('rod', [1, 0, 0]),
    settings: advice('looks'),
  };

  it('holds the parts as they will print, one object each', async () => {
    const bytes = writeSlicer3mf([hook, rod], { application: 'Layerwise-0.5.0' });
    const back = await parse3mf(bytes, noInflate);
    expect(back.objects).toBe(2);
    const before = analyse({
      positions: Float32Array.from([...hook.mesh.positions, ...rod.mesh.positions]),
    });
    const after = analyse(back.mesh);
    expect(after.triangles).toBe(before.triangles);
    expect(Math.abs(after.volume / before.volume - 1)).toBeLessThan(1e-4);
    expect(after.bboxMin[2]).toBeCloseTo(0, 3);
    expect(after.invertedWinding).toBe(false);
  });

  it('says honestly who wrote it, and carries no project settings', async () => {
    const f = await files(
      writeSlicer3mf([hook], { application: 'Layerwise-0.5.0', title: 'hook' }),
    );
    const model = f.get('3D/3dmodel.model') ?? '';
    expect(model).toContain('<metadata name="Application">Layerwise-0.5.0</metadata>');
    expect(model).toContain('<metadata name="Title">hook</metadata>');
    expect(model).not.toContain('slic3rpe:Version3mf');
    expect(model).not.toMatch(/PrusaSlicer|BambuStudio|OrcaSlicer/);
    // A partial project config would replace the user's printer profile in PrusaSlicer.
    expect(f.has('Metadata/Slic3r_PE.config')).toBe(false);
    expect(f.has('Metadata/project_settings.config')).toBe(false);
    expect([...f.keys()].sort()).toEqual([
      '3D/3dmodel.model',
      'Metadata/Slic3r_PE_model.config',
      'Metadata/model_settings.config',
      '[Content_Types].xml',
      '_rels/.rels',
    ]);
  });

  it("writes PrusaSlicer's per-object settings, with the volume over all the triangles", async () => {
    const f = await files(writeSlicer3mf([hook, rod], { application: 'Layerwise-0.5.0' }));
    const objects = objectsIn(f.get('Metadata/Slic3r_PE_model.config') ?? '');
    expect([...objects.keys()]).toEqual(['1', '2']);
    for (const [id, part] of [
      ['1', hook],
      ['2', rod],
    ] as const) {
      const block = objects.get(id) ?? '';
      expect(metadata(block, 'object')).toEqual([
        ['name', part.name.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')],
        ...objectSettings(part.settings, 'prusa').map((k) => [k.key, k.value]),
      ]);
      const volume = /<volume ([^>]*)>/.exec(block);
      const triangles = part.mesh.positions.length / 9;
      expect(attrs(volume?.[1] ?? '')).toEqual({ firstid: '0', lastid: String(triangles - 1) });
      expect(metadata(block, 'volume')).toContainEqual(['volume_type', 'ModelPart']);
    }
  });

  it("writes Bambu Studio's and OrcaSlicer's per-object settings, one part per object", async () => {
    const f = await files(writeSlicer3mf([hook, rod], { application: 'Layerwise-0.5.0' }));
    const objects = objectsIn(f.get('Metadata/model_settings.config') ?? '');
    expect([...objects.keys()]).toEqual(['1', '2']);
    for (const [id, part] of [
      ['1', hook],
      ['2', rod],
    ] as const) {
      const block = objects.get(id) ?? '';
      const own = block.replace(/<part[\s\S]*<\/part>/, '');
      expect(metadata(own)).toEqual([
        ['name', part.name.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')],
        ...objectSettings(part.settings, 'bambu').map((k) => [k.key, k.value]),
      ]);
      const partTag = /<part ([^>]*)>/.exec(block);
      expect(attrs(partTag?.[1] ?? '')).toEqual({ id, subtype: 'normal_part' });
    }
  });

  it('escapes names in every file', async () => {
    const f = await files(writeSlicer3mf([rod], { application: 'Layerwise-0.5.0' }));
    for (const text of f.values()) expect(text).not.toContain('rod & <pin>');
    expect(f.get('3D/3dmodel.model')).toContain('name="rod &amp; &lt;pin&gt;"');
  });

  it('adds the picture when there is one, as the package thumbnail', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const bytes = writeSlicer3mf([hook], { application: 'Layerwise-0.5.0', thumbnail: png });
    const entry = listZip(bytes).find((e) => e.name === 'Metadata/thumbnail.png');
    expect(entry).toBeDefined();
    if (entry) expect([...(await readZipEntry(bytes, entry, noInflate))]).toEqual([...png]);
    const f = await files(bytes);
    expect(f.get('_rels/.rels')).toContain('Target="/Metadata/thumbnail.png"');
    expect(f.get('[Content_Types].xml')).toContain('Extension="png"');
  });

  it('refuses an empty plate', () => {
    expect(() => writeSlicer3mf([], { application: 'Layerwise-0.5.0' })).toThrow();
  });
});
