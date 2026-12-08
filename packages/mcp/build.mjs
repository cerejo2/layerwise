// Bundles the server into dist/layerwise-mcp.mjs (plus the chunks it loads on demand), so a chat app can start it
// with plain `node`. The engine, the locales and the SDK go in; two things stay out:
// - manifold-3d, whose WASM sits next to its own JS and is loaded only when a part is cut;
// - the AI provider SDKs, which the server never calls (it reuses only the view renderer
//   and the geometry summary from @layerwise/ai).
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/main.ts'],
  outdir: 'dist',
  entryNames: 'layerwise-mcp',
  chunkNames: 'chunks/[name]-[hash]',
  outExtension: { '.js': '.mjs' },
  splitting: true,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['manifold-3d', '@anthropic-ai/sdk', '@google/genai'],
  banner: {
    js: "import { createRequire as __lwRequire } from 'node:module'; const require = __lwRequire(import.meta.url);",
  },
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
});

const bytes = Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0);
console.log(`dist/layerwise-mcp.mjs, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
