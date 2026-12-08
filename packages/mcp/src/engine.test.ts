import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LARGE_PARTS, fixture, listZip, writeStlBinary } from '@layerwise/core';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_ANSWERS,
  exportPieces,
  exportWhole,
  loadPart,
  orientPart,
  splitPart,
  type Answers,
} from './engine';

const dir = mkdtempSync(join(tmpdir(), 'layerwise-mcp-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function stl(name: string, positions: Float32Array): string {
  const path = join(dir, `${name}.stl`);
  writeFileSync(path, new Uint8Array(writeStlBinary({ positions }, name)));
  return path;
}

const hook = stl('hook', fixture('hook').build().positions);
const rail = stl('rail', LARGE_PARTS.find((p) => p.id === 'rail')!.build().positions);
const answers = (over: Partial<Answers> = {}): Answers => ({
  ...DEFAULT_ANSWERS,
  goal: 'strength',
  ...over,
});

describe('reading a part', () => {
  it('reads, repairs and keeps a part until the file changes', async () => {
    const a = await loadPart(hook);
    expect(a.name).toBe('hook');
    expect(a.format).toBe('stl');
    expect(a.analysis.triangles).toBeGreaterThan(0);
    expect(await loadPart(hook)).toBe(a);
  });

  it('says plainly what it cannot read', async () => {
    await expect(loadPart(join(dir, 'nothing.stl'))).rejects.toThrow(/no file/);
    await expect(loadPart(join(dir, 'notes.txt'))).rejects.toThrow(/STL, OBJ and 3MF/);
  });
});

describe('orient', () => {
  it('gives three options with reasons and an estimate, and the pose as loaded', async () => {
    const o = await orientPart(hook, answers());
    expect(o.options).toHaveLength(3);
    expect(o.fits).toBe(true);
    for (const opt of o.options) {
      expect(opt.reasons.length).toBeGreaterThan(0);
      expect(opt.plan.advice.settings.length).toBeGreaterThan(5);
      expect(opt.plan.estimate.grams[0]).toBeGreaterThan(0);
    }
    expect(o.asLoaded.metrics.buildHeight).toBeGreaterThan(0);
  });

  it('puts the forces on the part and lets them change the pick', async () => {
    const none = await orientPart(hook, answers());
    const down = await orientPart(hook, answers({ loads: [{ direction: [0, 0, -1], at: null }] }));
    expect(down.loads).toHaveLength(1);
    expect(none.loads).toHaveLength(0);
    expect(down.options[0].reasons.map((r) => r.code)).not.toContain('layersAlongLength');
  });

  it('says when nothing fits the bed', async () => {
    const o = await orientPart(rail, answers({ bed: { x: 220, y: 220, z: 250 } }));
    expect(o.fits).toBe(false);
  });
});

describe('split', () => {
  it('has nothing to cut on a small part', async () => {
    expect((await splitPart(hook, answers())).kind).toBe('notNeeded');
  });

  it('cuts a part too long for the bed into pieces that fit', async () => {
    const out = await splitPart(rail, answers({ goal: 'balanced' }));
    expect(out.kind).toBe('split');
    if (out.kind !== 'split') return;
    expect(out.split.reason).toBe('bed');
    expect(out.split.pieces.length).toBeGreaterThanOrEqual(2);
    expect(out.split.pieces.every((p) => p.fits)).toBe(true);
  });
});

describe('export', () => {
  it('writes the 3MF next to the part and never overwrites one', async () => {
    const o = await orientPart(hook, answers());
    const first = await exportWhole(o, 1, { format: '3mf' }, 'hook');
    const second = await exportWhole(o, 1, { format: '3mf' }, 'hook');
    expect(first[0].path).toBe(join(dir, 'hook-layerwise.3mf'));
    expect(second[0].path).toBe(join(dir, 'hook-layerwise-2.3mf'));
    const names = listZip(new Uint8Array(readFileSync(first[0].path))).map((e) => e.name);
    expect(names).toContain('Metadata/Slic3r_PE_model.config');
    expect(names).toContain('Metadata/model_settings.config');
  });

  it('writes an STL with its sheet', async () => {
    const o = await orientPart(hook, answers({ goal: 'looks' }));
    const files = await exportWhole(
      o,
      2,
      { format: 'stl', folder: join(dir), sheet: () => new TextEncoder().encode('sheet') },
      'hook',
    );
    expect(files.map((f) => f.path.slice(dir.length + 1))).toEqual([
      'hook-layerwise.stl',
      'hook-layerwise-settings.txt',
    ]);
  });

  it('writes each piece and the dowels of a split part', async () => {
    const a = answers({ goal: 'balanced' });
    const out = await splitPart(rail, a);
    if (out.kind !== 'split') throw new Error('expected a split');
    const files = await exportPieces(
      await loadPart(rail),
      out.split,
      a,
      { format: '3mf' },
      {
        piece: (n) => `rail piece ${n}`,
        dowel: (d) => `dowel ${d.diameter}`,
      },
    );
    expect(files).toHaveLength(out.split.pieces.length + out.split.dowels.length);
    const written = readdirSync(dir).filter((f) => f.startsWith('rail-layerwise'));
    expect(written).toContain('rail-layerwise-piece-1.3mf');
  });
});
