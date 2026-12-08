// The connector: Layerwise's MCP server for Claude's directory (docs/WORKFLOW.md §3.5).
// The code lives in packages/mcp; `pnpm --filter layerwise-mcp build` writes ./bundle.
// Deployed with JWT checks off at the gateway: the handler answers unsigned calls with the
// 401 that tells Claude where to sign in, and checks every token itself.
import {
  createHttpHandler,
  supabaseStore,
  supabaseVerify,
  useManifoldBinary,
} from './bundle/layerwise-remote.mjs';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const key = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const appUrl = Deno.env.get('LAYERWISE_APP_URL') ?? 'https://cerejo2.github.io/layerwise/';
const config = { url, key };

useManifoldBinary(await Deno.readFile(new URL('./bundle/manifold.wasm', import.meta.url)));

const handler = createHttpHandler({
  resourceUrl: `${url}/functions/v1/mcp`,
  authServer: `${url}/auth/v1`,
  appUrl,
  verify: supabaseVerify(config),
  storeFor: (token, caller) => supabaseStore(config, token, caller),
});

Deno.serve(handler);
