/**
 * @layerwise/ai: the AI layer (WORKFLOW §3). The AI recognises and asks; geometry decides.
 * This entry point has no zod and no provider SDK in it, so the app can import it up front;
 * the schema and the providers load when a provider is picked.
 */
export * from './types';
export { AIError, AI_ERROR_CODES, isAIError, type AIErrorCode } from './errors';
export { summariseGeometry } from './geometry';
export {
  SYSTEM_PROMPT,
  buildPrompt,
  describeGeometry,
  describeView,
  type Prompt,
  type PromptPart,
} from './prompt';
export { createProvider, listModels, OLLAMA_DEFAULT_URL } from './load';
export { readFreeStatus, type FreeStatus } from './free/quota';
