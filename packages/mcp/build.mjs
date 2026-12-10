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
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

// The card in the chat (src/card): one HTML file with its script and the app's design tokens
// inside, so it loads nothing from outside. Both servers carry it as __LW_CARD_HTML__.
const cardJs = await build({
  entryPoints: ['src/card/main.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  write: false,
  legalComments: 'none',
  logLevel: 'warning',
});
const tokens = await readFile('../../apps/web/src/styles/tokens.css', 'utf8');
const cardHtml = (await readFile('src/card/card.html', 'utf8'))
  .replace('/*TOKENS*/', () => tokens)
  .replace('/*CARD*/', () => cardJs.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
await mkdir('dist', { recursive: true });
await writeFile('dist/card.html', cardHtml);
console.log(`dist/card.html, ${(cardHtml.length / 1024).toFixed(0)} KB`);

const shared = {
  define: { __LW_CARD_HTML__: JSON.stringify(cardHtml) },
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

// Imported from an https: address, import.meta.url is not a file, and createRequire may refuse
// it. Nothing in this bundle requires a file (Manifold gets its WASM as bytes), so fall back to
// a placeholder file address that still resolves Node's built-in modules.
const safeRequire = (name) =>
  `(() => { try { return ${name}(import.meta.url); } catch { return ${name}('file:///layerwise-remote.mjs'); } })()`;
const safeManifold = {
  name: 'safe-manifold-require',
  setup(b) {
    b.onLoad({ filter: /manifold-3d[\\/]manifold\.js$/ }, async (a) => {
      const code = await readFile(a.path, 'utf8');
      const from = 'var require=createRequire(import.meta.url)';
      if (!code.includes(from)) throw new Error(`manifold-3d changed: no "${from}"`);
      return {
        contents: code.replace(from, `var require=${safeRequire('createRequire')}`),
        loader: 'js',
      };
    });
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
  banner: {
    js: `import { createRequire as __lwRequire } from 'node:module'; const require = ${safeRequire('__lwRequire')};`,
  },
  plugins: [noProviders, safeManifold],
});
// manifold-3d's exports list no main, so take the WASM from the folder pnpm links for cut. It
// also goes in as a module of base64 text, so the function can import it like the code (from
// the app's site, see supabase/functions/mcp/index.ts) and needs no file next to it.
const wasm = await readFile('../cut/node_modules/manifold-3d/manifold.wasm');
await writeFile(join(edgeDir, 'manifold.wasm'), wasm);
await writeFile(
  join(edgeDir, 'manifold-wasm.mjs'),
  `export default ${JSON.stringify(wasm.toString('base64'))};\n`,
);
console.log(
  `supabase/functions/mcp/bundle/layerwise-remote.mjs, ${size(edge)} MB + Manifold's WASM`,
);

// The free AI's Edge Function (supabase/functions/ai) goes in the same folder, so the Pages
// workflow publishes it to the `connector` branch with the connector. One file: the router,
// the schema and zod; no provider SDK (it speaks the OpenAI format over fetch) and no Manifold.
const ai = await build({
  ...shared,
  splitting: false,
  banner: {},
  entryPoints: ['../ai/src/free/edge.ts'],
  outdir: edgeDir,
  entryNames: 'layerwise-ai',
});
console.log(`supabase/functions/mcp/bundle/layerwise-ai.mjs, ${size(ai)} MB`);
