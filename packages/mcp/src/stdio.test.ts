import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LARGE_PARTS, writeStlBinary } from '@layerwise/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, describe, expect, it } from 'vitest';

// The server as a chat app starts it: its own process, talking over stdin and stdout.
const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'layerwise-mcp-stdio-'));
const rail = join(dir, 'rail.stl');
writeFileSync(
  rail,
  new Uint8Array(writeStlBinary(LARGE_PARTS.find((p) => p.id === 'rail')!.build(), 'rail')),
);

const client = new Client({ name: 'test', version: '0.0.0' });
afterAll(async () => {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('over stdio', () => {
  it('starts, splits a part too long for the bed and writes the pieces next to it', async () => {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['--import', 'tsx', join(pkg, 'src', 'main.ts')],
        cwd: pkg,
        stderr: 'ignore',
      }),
    );
    expect(client.getServerVersion()?.name).toBe('layerwise');

    const r = await client.callTool({
      name: 'export',
      arguments: { path: rail, goal: 'balanced', bed: { x: 220, y: 220, z: 250 } },
    });
    const text = (r as { content: { type: string; text?: string }[] }).content
      .map((c) => c.text ?? '')
      .join('\n');
    expect(text).toMatch(/piece/i);
    const written = readdirSync(dir).filter((f) => f.startsWith('rail-layerwise-piece-'));
    expect(written.length).toBeGreaterThanOrEqual(2);
    expect(existsSync(join(dir, 'rail-layerwise-piece-1.3mf'))).toBe(true);
  }, 120_000);
});
