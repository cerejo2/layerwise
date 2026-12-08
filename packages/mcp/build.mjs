// Two bundles from the same code.
//
// dist/layerwise-mcp.mjs (plus the chunks it loads on demand) is the local server, so a chat
// app can start it with plain `node`. The engine, the locales and the SDK go in; two things
// stay out:
// - manifold-3d, whose WASM sits next to its own JS and is loaded only when a part is cut;
// - the AI provider SDKs, which the server never calls (it reuses only the view renderer
//   and the geometry summary from @layerwise/ai).
//
// supabase/functions/mcp/bundle/ is the connector, for the Supabase Edge Function. An Edge
// Function has no node_modules, so manifold-3d goes in and its WASM is copied beside it, to
// be read from disk and handed over (useManifoldBinary). The provider SDKs become a stub
// that throws, since nothing on the server asks an AI.
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

const shared = {
  chunkNames: 'chunks/[name]-[hash]',
  outExtension: { '.js': '.mjs' },
  splitting: true,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: "import { createRequire as __lwRequire } from 'node:module'; const require = __lwRequire(import.meta.url);",
  },
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
};

const size = (result) =>
  (Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0) / 1024 / 1024).toFixed(
    1,
  );

const local = await build({
  ...shared,
  entryPoints: ['src/main.ts'],
  outdir: 'dist',
  entryNames: 'layerwise-mcp',
  external: ['manifold-3d', '@anthropic-ai/sdk', '@google/genai'],
});
console.log(`dist/layerwise-mcp.mjs, ${size(local)} MB`);

const noProviders = {
  name: 'no-providers',
  setup(b) {
    b.onResolve({ filter: /^(@anthropic-ai\/sdk|@google\/genai)(\/.*)?$/ }, (a) => ({
      path: a.path,
      namespace: 'no-provider',
    }));
    b.onLoad({ filter: /.*/, namespace: 'no-provider' }, () => ({
      contents: [
        "const no = () => { throw new Error('The connector never calls an AI provider'); };",
        'export default class { constructor() { no(); } }',
        'export class GoogleGenAI { constructor() { no(); } }',
        'export class ApiError extends Error {}',
        'export const betaZodOutputFormat = no;',
      ].join('\n'),
      loader: 'js',
    }));
  },
};

const edgeDir = '../../supabase/functions/mcp/bundle';
await rm(edgeDir, { recursive: true, force: true });
await mkdir(edgeDir, { recursive: true });
const edge = await build({
  ...shared,
  entryPoints: ['src/remote.ts'],
  outdir: edgeDir,
  entryNames: 'layerwise-remote',
  plugins: [noProviders],
});
// manifold-3d's exports list no main, so take the WASM from the folder pnpm links for cut.
await copyFile('../cut/node_modules/manifold-3d/manifold.wasm', join(edgeDir, 'manifold.wasm'));
console.log(`supabase/functions/mcp/bundle/layerwise-remote.mjs, ${size(edge)} MB + manifold.wasm`);
