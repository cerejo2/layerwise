// Runs the built connector bundle (supabase/functions/mcp/bundle) the way the Edge Function
// does: Manifold gets its WASM as bytes from the base64 module, the provider SDKs are stubs. One account in memory
// stands in for Supabase. A real SDK client makes a part, then orients it by its id.
// Run after `node build.mjs`: node edge-check.mjs
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const dir = new URL('../../supabase/functions/mcp/bundle/', import.meta.url);
const { createHttpHandler, useManifoldBinary } = await import(
  new URL('layerwise-remote.mjs', dir).href
);
const { default: wasm } = await import(new URL('manifold-wasm.mjs', dir).href);
useManifoldBinary(Uint8Array.from(atob(wasm), (c) => c.charCodeAt(0)));

const rows = new Map();
const RESOURCE = 'https://abc.supabase.co/functions/v1/mcp';
const handler = createHttpHandler({
  resourceUrl: RESOURCE,
  authServer: 'https://abc.supabase.co/auth/v1',
  appUrl: 'https://cerejo2.github.io/layerwise/',
  verify: async (t) => (t === 'token-ana' ? { userId: 'ana' } : null),
  storeFor: () => ({
    async save(recipe) {
      const id = `00000000-0000-4000-8000-${String(rows.size).padStart(12, '0')}`;
      rows.set(id, recipe);
      return id;
    },
    async get(id) {
      return rows.get(id) ?? null;
    },
  }),
});

const client = new Client({ name: 'edge-check', version: '0.0.0' });
await client.connect(
  new StreamableHTTPClientTransport(new URL(RESOURCE), {
    fetch: (url, init) => handler(new Request(url, init)),
    requestInit: { headers: { Authorization: 'Bearer token-ana' } },
  }),
);
const text = (r) => r.content.map((c) => c.text ?? '').join('\n');
const made = await client.callTool({
  name: 'make_part',
  arguments: {
    name: 'Spacer',
    steps: [
      { shape: 'cylinder', diameter: 12, height: 8 },
      { shape: 'cylinder', diameter: 5.3, height: 10, op: 'cut' },
    ],
  },
});
if (made.isError) throw new Error(text(made));
const id = [...rows.keys()][0];
const oriented = await client.callTool({
  name: 'orient',
  arguments: { path: id, goal: 'strength' },
});
if (oriented.isError) throw new Error(text(oriented));
console.log(text(made).split('\n').slice(0, 3).join('\n'));
console.log('---');
console.log(text(oriented).split('\n').slice(0, 3).join('\n'));
await client.close();
