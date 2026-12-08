// The connector: Layerwise's MCP server for Claude's directory (docs/WORKFLOW.md §3.5).
//
// The code lives in packages/mcp. `pnpm --filter layerwise-mcp build` bundles it with Manifold
// inside, and the Pages workflow publishes that bundle at <app>/connector/. This function
// imports it from there, so deploying it uploads only this file; Supabase bundles the imports
// at deploy time. Deploy after the site has the version you want.
//
// Deployed with JWT checks off at the gateway: the handler answers unsigned calls with the
// 401 that tells Claude where to sign in, and checks every token itself.
import {
  createHttpHandler,
  supabaseStore,
  supabaseVerify,
  useManifoldBinary,
} from 'https://cerejo2.github.io/layerwise/connector/layerwise-remote.mjs';
import wasm from 'https://cerejo2.github.io/layerwise/connector/manifold-wasm.mjs';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const key = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const appUrl = Deno.env.get('LAYERWISE_APP_URL') ?? 'https://cerejo2.github.io/layerwise/';
const config = { url, key };

useManifoldBinary(Uint8Array.from(atob(wasm), (c) => c.charCodeAt(0)));

const handler = createHttpHandler({
  resourceUrl: `${url}/functions/v1/mcp`,
  authServer: `${url}/auth/v1`,
  appUrl,
  verify: supabaseVerify(config),
  storeFor: (token, caller) => supabaseStore(config, token, caller),
});

Deno.serve(handler);
