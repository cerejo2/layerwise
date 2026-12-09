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

// The free AI's bundle (supabase/functions/ai): one simulated provider that runs out of quota,
// one that answers, an account in memory. No real provider is called.
const ai = await import(new URL('layerwise-ai.mjs', dir).href);
const answer = {
  object: 'wall hook (SIMULATED)',
  confidence: 0.8,
  loads: [],
  cosmetic_faces: [],
  functional_features: [],
  environment_guess: 'indoors',
  suggested_goal: 'strength',
  suggested_material: 'PETG',
  questions: [],
};
const spec = (id) => ({
  id,
  name: id,
  baseUrl: `https://${id}.example/v1`,
  model: `${id}-model`,
  key: 'k',
  images: 'views',
  json: 'schema',
});
const freeHandler = ai.createFreeHandler({
  specs: [spec('first'), spec('second')],
  verify: async (t) => (t === 'token-ana' ? 'ana' : null),
  usage: ai.memoryUsage(),
  cooldowns: ai.memoryCooldowns(),
  fetch: async (url) =>
    String(url).includes('first')
      ? new Response('{}', { status: 429 })
      : new Response(
          JSON.stringify({
            model: 'second-model',
            choices: [{ message: { content: JSON.stringify(answer) } }],
          }),
        ),
});
const views = ['top', 'bottom', 'front', 'back', 'left', 'right', 'iso'].map((name) => ({
  name,
  mediaType: 'image/png',
  base64: 'iVBORw0KGgo=',
  width: 512,
  height: 512,
}));
const freeRes = await freeHandler(
  new Request('https://abc.supabase.co/functions/v1/ai', {
    method: 'POST',
    headers: { Authorization: 'Bearer token-ana' },
    body: JSON.stringify({
      locale: 'en',
      geometry: {
        sizeMm: [40, 20, 60],
        volumeCm3: 8,
        surfaceAreaCm2: 50,
        triangles: 1200,
        shells: 1,
        closed: true,
        centerOfMass: [0.5, 0.5, 0.4],
        flatFaces: [],
      },
      views,
    }),
  }),
);
const freeBody = await freeRes.json();
if (freeRes.status !== 200 || freeBody.provider !== 'second')
  throw new Error(`free AI: ${freeRes.status} ${JSON.stringify(freeBody)}`);
console.log('---');
console.log(
  `free AI: ${freeBody.provider} answered "${freeBody.answer.object}", ${freeBody.quota.used}/${freeBody.quota.limit} today`,
);
