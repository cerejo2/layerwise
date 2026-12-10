// The free AI (docs/WORKFLOW.md §3.2, D17): the app sends the seven views and a few numbers,
// with the person's sign-in, and this asks the free providers in turn (Gemini, Groq,
// OpenRouter) with the owner's keys. 20 analyses a day per account.
//
// The code lives in packages/ai/src/free. `pnpm --filter layerwise-mcp build` bundles it next
// to the connector, and the Pages workflow commits both to the `connector` branch. To ship a
// new version: wait for the Pages run, put the connector branch's commit in the import below,
// and deploy (JWT checks off: the handler checks the token itself).
//
// Secrets (Edge Functions → Secrets): GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY; a
// provider without its key is left out. Optional: GEMINI_MODEL, GROQ_MODEL, OPENROUTER_MODEL,
// AI_ORDER. Supabase gives the function its own URL and keys.
import { freeHandlerFromEnv } from 'https://cdn.jsdelivr.net/gh/cerejo2/layerwise@24495fc320bb4ba43bbc39e0312a4a82d6a4ce8e/layerwise-ai.mjs';

Deno.serve(freeHandlerFromEnv((name) => Deno.env.get(name)));
