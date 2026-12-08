/**
 * The connector's entry, bundled for the Supabase Edge Function (supabase/functions/mcp): the
 * HTTP handler, the two Supabase calls, and the way to hand Manifold its WASM.
 */
export { useManifoldBinary } from '@layerwise/cut';
export { createHttpHandler, type Caller, type HttpOptions } from './http';
export { supabaseStore, supabaseVerify, type SupabaseConfig } from './supabase';
