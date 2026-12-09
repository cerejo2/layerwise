/**
 * Providers load on demand: the Anthropic and Google SDKs, and zod, only reach the browser
 * when the user picks that provider.
 */
import type { AIProvider, ProviderConfig } from './types';

export async function createProvider(cfg: ProviderConfig): Promise<AIProvider | null> {
  switch (cfg.id) {
    case 'none':
      return null;
    case 'free': {
      const { createFreeProvider } = await import('./providers/free');
      return createFreeProvider({ endpoint: cfg.endpoint, token: cfg.token, onQuota: cfg.onQuota });
    }
    case 'claude': {
      const { createClaudeProvider } = await import('./providers/claude');
      return createClaudeProvider({ apiKey: cfg.apiKey, mode: cfg.mode });
    }
    case 'gemini': {
      const { createGeminiProvider } = await import('./providers/gemini');
      return createGeminiProvider({ apiKey: cfg.apiKey, model: cfg.model });
    }
    case 'ollama': {
      const { createOllamaProvider } = await import('./providers/ollama');
      return createOllamaProvider({ baseUrl: cfg.baseUrl, model: cfg.model });
    }
  }
}

/** Models the user can pick for Gemini (from their key) or Ollama (pulled locally). */
export async function listModels(
  cfg: { id: 'gemini'; apiKey: string } | { id: 'ollama'; baseUrl: string },
): Promise<string[]> {
  if (cfg.id === 'gemini') {
    const { listGeminiModels } = await import('./providers/gemini');
    return listGeminiModels(cfg.apiKey);
  }
  const { listOllamaModels } = await import('./providers/ollama');
  return listOllamaModels(cfg.baseUrl);
}

export { OLLAMA_DEFAULT_URL } from './providers/ollama-url';
