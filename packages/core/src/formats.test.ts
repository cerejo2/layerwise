import { describe, expect, it } from 'vitest';
import { loadMeshFile } from './formats';
import { analyse } from './mesh';
import { parseObj, writeObj } from './obj';
import { box } from './samples';
import { writeStlBinary } from './stl';
import { encodeUtf8 } from './text';
import { parse3mf, write3mf } from './threemf';
import { listZip, writeZipStored } from './zip';

// Our test packages are stored, not deflated, so the inflater must never be called.
const noInflate = async (): Promise<Uint8Array> => {
  throw new Error('unexpected deflate');
};

describe('OBJ', () => {
  it('round-trips a part', () => {
    const m = parseObj(writeObj(box(10, 20, 30)));
    expect(m.positions.length / 9).toBe(12);
    expect(analyse(m).volume).toBeCloseTo(6000, 3);
  });

  it('reads quads, slashes and negative indices, and skips everything else', () => {
    const text = [
      'mtllib part.mtl',
      'o plate',
      'v 0 0 0',
      'v 10 0 0',
      'v 10 10 0',
      'v 0 10 0',
      'vn 0 0 1',
      'usemtl grey',
      'f 1/1/1 2/2/1 3/3/1 4/4/1',
      'f -4//1 -2//1 -1//1',
    ].join('\r\n');
    const m = parseObj(text);
    expect(m.positions.length / 9).toBe(3); // a quad (2) + a triangle (1)
    expect(Array.from(m.positions.subarray(18, 27))).toEqual([0, 0, 0, 10, 10, 0, 0, 10, 0]);
  });

  it('refuses a face that points to a missing vertex', () => {
    expect(() => parseObj('v 0 0 0\nv 1 0 0\nf 1 2 3\n')).toThrow(/missing vertex/);
  });
});

describe('3MF', () => {
  it('round-trips a part', async () => {
    const { mesh, objects } = await parse3mf(write3mf(box(10, 20, 30)), noInflate);
    expect(objects).toBe(1);
    expect(analyse(mesh).volume).toBeCloseTo(6000, 3);
  });

  it('applies the unit', async () => {
    const { mesh } = await parse3mf(
      write3mf({ positions: box(10, 20, 30).positions.map((v) => v / 10) }, 'centimeter'),
      noInflate,
    );
    expect(analyse(mesh).size[2]).toBeCloseTo(3, 4);
  });

  it('follows components into other model files and applies build transforms', async () => {
    const part =
      '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
      '<resources><object id="7" type="model"><mesh><vertices>' +
      '<vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><vertex x="0" y="0" z="1"/>' +
      '</vertices><triangles>' +
      '<triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/>' +
      '</triangles></mesh></object></resources><build/></model>';
    // Bambu-style: the main model only points at the mesh in another file, moved 10 mm in x,
    // and the build item lifts it 5 mm in z.
    const main =
      '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" ' +
      'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">' +
      '<resources><object id="1" type="model"><components>' +
      '<component p:path="/3D/Objects/object_1.model" objectid="7" transform="1 0 0 0 1 0 0 0 1 10 0 0"/>' +
      '</components></object></resources>' +
      '<build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 5" printable="1"/></build></model>';
    const rels =
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>' +
      '</Relationships>';
    const zip = writeZipStored([
      { name: '_rels/.rels', data: encodeUtf8(rels) },
      { name: '3D/3dmodel.model', data: encodeUtf8(main) },
      { name: '3D/Objects/object_1.model', data: encodeUtf8(part) },
    ]);
    expect(listZip(zip).map((e) => e.name)).toContain('3D/Objects/object_1.model');

    const { mesh } = await parse3mf(zip, noInflate);
    const a = analyse(mesh);
    expect(a.triangles).toBe(4);
    expect(a.bboxMin[0]).toBeCloseTo(10);
    expect(a.bboxMin[2]).toBeCloseTo(5);
    expect(a.volume).toBeCloseTo(1 / 6, 6);
  });
});

describe('loadMeshFile', () => {
  const cube = box(10, 10, 10);

  it('knows each format from its content, even when misnamed', async () => {
    expect((await loadMeshFile('part.3mf', write3mf(cube), noInflate)).format).toBe('3mf');
    expect((await loadMeshFile('part.stl', writeStlBinary(cube), noInflate)).format).toBe('stl');
    expect((await loadMeshFile('part.obj', encodeUtf8(writeObj(cube)), noInflate)).format).toBe(
      'obj',
    );
    expect((await loadMeshFile('download', encodeUtf8(writeObj(cube)), noInflate)).format).toBe(
      'obj',
    );
    expect((await loadMeshFile('download', write3mf(cube), noInflate)).format).toBe('3mf');
  });

  it('refuses a ZIP that claims to be something else', async () => {
    await expect(loadMeshFile('part.stl', write3mf(cube), noInflate)).rejects.toThrow(/ZIP/);
  });
});
