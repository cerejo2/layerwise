import { createRequire as __lwRequire } from 'node:module'; const require = (() => { try { return __lwRequire(import.meta.url); } catch { return __lwRequire('file:///layerwise-remote.mjs'); } })();

// ../ai/src/providers/ollama-url.ts
var OLLAMA_DEFAULT_URL = "http://localhost:11434";

export {
  OLLAMA_DEFAULT_URL
};
