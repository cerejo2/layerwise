import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture, writeStlBinary } from '@layerwise/core';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { CARD_URI, decodeMesh, type CardData, type CardMesh } from './card/data';
import { createServer } from './server';

const dir = mkdtempSync(join(tmpdir(), 'layerwise-mcp-server-'));
const hook = join(dir, 'hook.stl');
writeFileSync(hook, new Uint8Array(writeStlBinary(fixture('hook').build(), 'hook')));

const client = new Client({ name: 'test', version: '0.0.0' });
beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer().connect(b);
  await client.connect(a);
});
afterAll(async () => {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
});

type Block = { type: string; text?: string; data?: string; mimeType?: string };
const blocks = (r: unknown): Block[] => (r as { content: Block[] }).content;
const textOf = (r: unknown): string =>
  blocks(r)
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');

describe('the MCP server', () => {
  it('ties make_part and orient to the card, and hides part_mesh from the model', async () => {
    const listed = (await client.listTools()).tools;
    const ui = (name: string) =>
      (listed.find((t) => t.name === name)?._meta as { ui?: Record<string, unknown> })?.ui;
    expect(ui('make_part')?.resourceUri).toBe(CARD_URI);
    expect(ui('orient')?.resourceUri).toBe(CARD_URI);
    expect(ui('part_mesh')?.visibility).toEqual(['app']);
    expect(ui('export')).toBeUndefined();
    const page = await client.readResource({ uri: CARD_URI });
    expect(page.contents[0]).toMatchObject({ uri: CARD_URI, mimeType: RESOURCE_MIME_TYPE });
  });

  it("lists the six tools, the card's own tool and the two prompts", async () => {
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual([
      'analyse_part',
      'export',
      'make_part',
      'orient',
      'part_mesh',
      'recommend_settings',
      'split',
    ]);
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
    expect(prompts.sort()).toEqual(['make_this_part', 'print_this_part']);
  });

  it('shows the part: numbers and seven views, each after its name', async () => {
    const r = await client.callTool({ name: 'analyse_part', arguments: { path: hook } });
    const images = blocks(r).filter((b) => b.type === 'image');
    expect(images).toHaveLength(7);
    expect(images.every((b) => b.mimeType === 'image/png' && (b.data?.length ?? 0) > 100)).toBe(
      true,
    );
    expect(textOf(r)).toMatch(/Size: .* mm/);
    expect(textOf(r)).toMatch(/^front: /m);
  });

  it('orients for strength with the reasons in words', async () => {
    const r = await client.callTool({
      name: 'orient',
      arguments: { path: hook, goal: 'strength', loads: [{ direction: { x: 0, y: 0, z: -1 } }] },
    });
    const t = textOf(r);
    expect(t).toMatch(/Option 1: /);
    expect(t).toMatch(/Option 3: /);
    expect(t).toMatch(/Estimate .* g, time .*, cost \d+\.\d\d(–\d+\.\d\d)? €/);
    expect(t).not.toMatch(/\{\{|reasons\./);
    const data = (r as { structuredContent: { options: unknown[] } }).structuredContent;
    expect(data.options).toHaveLength(3);
  });

  it('speaks Portuguese when asked', async () => {
    const r = await client.callTool({
      name: 'recommend_settings',
      arguments: { path: hook, goal: 'looks', lang: 'pt' },
    });
    const t = textOf(r);
    expect(t).toMatch(/Espessura das camadas|Altura da camada|Paredes/);
    expect(t).not.toMatch(/print\.|\{\{/);
  });

  it('writes the 3MF next to the part', async () => {
    const r = await client.callTool({
      name: 'export',
      arguments: { path: hook, goal: 'strength', format: '3mf' },
    });
    expect(textOf(r)).toContain(join(dir, 'hook-layerwise.3mf'));
    expect(textOf(r)).toMatch(/Nothing left the computer/);
  });

  it('writes into a folder it is given, and makes it', async () => {
    const out = join(dir, 'prints', 'hooks');
    const r = await client.callTool({
      name: 'export',
      arguments: { path: hook, format: 'stl', folder: out },
    });
    expect(textOf(r)).toContain(join(out, 'hook-layerwise.stl'));
    expect(textOf(r)).toContain(join(out, 'hook-layerwise-settings.txt'));
  });

  it('answers a wrong path as an error the chat can read', async () => {
    const r = await client.callTool({
      name: 'orient',
      arguments: { path: join(dir, 'missing.stl'), goal: 'strength' },
    });
    expect((r as { isError?: boolean }).isError).toBe(true);
    expect(textOf(r)).toMatch(/no file/);
  });

  it('makes a part from a recipe, with its views, an id and a link to the app', async () => {
    const r = await client.callTool({
      name: 'make_part',
      arguments: {
        name: 'Gancho: mochila',
        lang: 'pt',
        steps: [
          { shape: 'box', size: [30, 4, 60], round: 1.5 },
          {
            shape: 'cylinder',
            diameter: 4.5,
            height: 10,
            rotate: [90, 0, 0],
            at: [0, 0, 18],
            op: 'cut',
          },
          {
            shape: 'cylinder',
            diameter: 4.5,
            height: 10,
            rotate: [90, 0, 0],
            at: [0, 0, -18],
            op: 'cut',
          },
          { shape: 'box', size: [12, 40, 6], at: [0, 20, -27] },
          { shape: 'box', size: [12, 6, 16], at: [0, 37, -19] },
        ],
      },
    });
    expect((r as { isError?: boolean }).isError).toBeFalsy();
    expect(blocks(r).filter((b) => b.type === 'image')).toHaveLength(7);
    const data = (r as { structuredContent: { part_id: string; link: string; bodies: number } })
      .structuredContent;
    expect(data.part_id).toMatch(/^made:[0-9a-f]{8}$/);
    expect(data.bodies).toBe(1);
    expect(data.link).toMatch(/^http:\/\/localhost:5173\/#make=/);
    expect(textOf(r)).toMatch(/^Gancho: mochila: 30 × 42 × 60 mm, .* cm³, um sólido\./);

    const o = await client.callTool({
      name: 'orient',
      arguments: { path: data.part_id, goal: 'strength' },
    });
    expect(textOf(o)).toMatch(/Option 1: /);

    // The card gets the poses in words, the turn that puts each on the bed, and the link.
    const card = (
      o as {
        structuredContent: { part_id: string; link: string; card: CardData };
      }
    ).structuredContent;
    expect(card.part_id).toBe(data.part_id);
    expect(card.link).toBe(data.link);
    expect(card.card.lang).toBe('en');
    expect(card.card.options?.length).toBeGreaterThan(0);
    const best = card.card.options![0];
    expect(best.option).toBe(1);
    expect(best.reasons.length).toBeGreaterThan(0);
    expect(best.rotation).toHaveLength(9);
    expect(best.estimate).toMatch(/€/);

    const m = await client.callTool({ name: 'part_mesh', arguments: { part_id: data.part_id } });
    const mesh = (m as { structuredContent: { mesh: CardMesh } }).structuredContent.mesh;
    expect(mesh.triangles).toBeGreaterThan(10);
    expect(decodeMesh(mesh).length).toBe(mesh.triangles * 9);
    expect(mesh.max[2] - mesh.min[2]).toBeCloseTo(60, 1);

    const out = join(dir, 'made');
    const e = await client.callTool({
      name: 'export',
      arguments: { path: data.part_id, goal: 'strength', folder: out },
    });
    // The colon can't be in a file name on Windows.
    expect(textOf(e)).toContain(join(out, 'Gancho- mochila-layerwise.3mf'));
  });

  it('says which step of a recipe is wrong', async () => {
    const r = await client.callTool({
      name: 'make_part',
      arguments: {
        name: 'Plate',
        steps: [
          { shape: 'box', size: [20, 20, 4] },
          { shape: 'cylinder', height: 10, op: 'cut' },
        ],
      },
    });
    expect((r as { isError?: boolean }).isError).toBe(true);
    expect(textOf(r)).toMatch(/step 2 \(cylinder\): diameter/);
  });

  it('says when the cuts leave nothing', async () => {
    const r = await client.callTool({
      name: 'make_part',
      arguments: {
        name: 'Gone',
        steps: [
          { shape: 'box', size: [10, 10, 10] },
          { shape: 'box', size: [20, 20, 20], op: 'cut' },
        ],
      },
    });
    expect((r as { isError?: boolean }).isError).toBe(true);
    expect(textOf(r)).toMatch(/Nothing is left/);
  });

  it('forgets nothing it was not given: an unknown part_id is an error', async () => {
    const r = await client.callTool({
      name: 'orient',
      arguments: { path: 'made:00000000', goal: 'strength' },
    });
    expect((r as { isError?: boolean }).isError).toBe(true);
    expect(textOf(r)).toMatch(/call make_part again/);
  });

  it('gives the prompt that walks the chat through it', async () => {
    const p = await client.getPrompt({ name: 'print_this_part', arguments: { path: hook } });
    const msg = p.messages[0].content as { type: string; text: string };
    expect(msg.text).toContain('analyse_part');
    expect(msg.text).toContain(hook);
  });
});
