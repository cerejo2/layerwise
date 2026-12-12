// The connector: Layerwise's MCP server for chat apps: Claude, ChatGPT, Gemini, Grok (docs/WORKFLOW.md
// §3.5).
//
// The code lives in packages/mcp. `pnpm --filter layerwise-mcp build` bundles it with Manifold
// inside, and the Pages workflow commits that bundle to the `connector` branch. This function
// imports it from there through jsDelivr (one of the hosts Supabase's deploy fetches from),
// pinned to a commit, so deploying uploads only this file and a deploy is repeatable. To ship
// a new version: wait for the Pages run, put the connector branch's commit in the two imports
// below, and deploy.
//
// Deployed with JWT checks off at the gateway: the handler answers unsigned calls with the
// 401 that tells the chat app where to sign in, and checks every token itself.
import {
  createHttpHandler,
  supabaseStore,
  supabaseVerify,
  useManifoldBinary,
} from 'https://cdn.jsdelivr.net/gh/cerejo2/layerwise@83fc646cddd83ff9f5f23084d3a183b2e4010f2d/layerwise-remote.mjs';
import wasm from 'https://cdn.jsdelivr.net/gh/cerejo2/layerwise@83fc646cddd83ff9f5f23084d3a183b2e4010f2d/manifold-wasm.mjs';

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
