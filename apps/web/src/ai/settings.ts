/**
 * Which AI the user picked, and their keys. Keys stay in this browser: in sessionStorage (gone
 * when the tab closes) unless the user asks to be remembered on this device (localStorage).
 * They are only ever sent to the provider they belong to.
 */
import {
  CLAUDE_MODES,
  OLLAMA_DEFAULT_URL,
  PROVIDER_IDS,
  type ClaudeMode,
  type ProviderConfig,
  type ProviderId,
} from '@layerwise/ai';
import { accessToken, accountsOn, freeAIEndpoint } from '../account/index';

export interface AISettings {
  provider: ProviderId;
  claude: { apiKey: string; mode: ClaudeMode };
  gemini: { apiKey: string; model: string };
  ollama: { baseUrl: string; model: string };
  /** Keep keys on this device. Off: only for this tab. */
  remember: boolean;
  /** Providers the user agreed to send the views to (asked once each). */
  consented: ProviderId[];
}

/** The free AI comes picked (D17); it still asks before the first request. */
export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'free',
  claude: { apiKey: '', mode: 'auto' },
  gemini: { apiKey: '', model: '' },
  ollama: { baseUrl: OLLAMA_DEFAULT_URL, model: '' },
  remember: false,
  consented: [],
};

const PREFS = 'layerwise.ai';
const KEYS = 'layerwise.ai.keys';

type Keys = { claude: string; gemini: string };

const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

function readJson(storage: Storage, key: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(storage.getItem(key) ?? '{}');
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function loadAISettings(): AISettings {
  try {
    const p = readJson(localStorage, PREFS);
    const remember = p.remember === true;
    const k = readJson(remember ? localStorage : sessionStorage, KEYS);
    const claude = (p.claude ?? {}) as Record<string, unknown>;
    const gemini = (p.gemini ?? {}) as Record<string, unknown>;
    const ollama = (p.ollama ?? {}) as Record<string, unknown>;
    const provider = PROVIDER_IDS.find((id) => id === p.provider) ?? DEFAULT_AI_SETTINGS.provider;
    const mode = CLAUDE_MODES.find((m) => m === claude.mode) ?? 'auto';
    const loaded: AISettings = {
      provider,
      claude: { apiKey: str(k.claude, ''), mode },
      gemini: { apiKey: str(k.gemini, ''), model: str(gemini.model, '') },
      ollama: {
        baseUrl: str(ollama.baseUrl, OLLAMA_DEFAULT_URL) || OLLAMA_DEFAULT_URL,
        model: str(ollama.model, ''),
      },
      remember,
      consented: Array.isArray(p.consented)
        ? PROVIDER_IDS.filter((id) => (p.consented as unknown[]).includes(id))
        : [],
    };
    // A provider left without its key (it was only kept for that tab) can't answer: the free
    // AI is picked again, ready to ask. Choosing no AI stays chosen.
    return loaded.provider !== 'none' && providerConfig(loaded) === null && accountsOn
      ? { ...loaded, provider: 'free' }
      : loaded;
  } catch {
    // Storage blocked (private mode, policy): start clean, keep it in memory.
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAISettings(s: AISettings): void {
  try {
    localStorage.setItem(
      PREFS,
      JSON.stringify({
        provider: s.provider,
        claude: { mode: s.claude.mode },
        gemini: { model: s.gemini.model },
        ollama: s.ollama,
        remember: s.remember,
        consented: s.consented,
      }),
    );
    const keys: Keys = { claude: s.claude.apiKey, gemini: s.gemini.apiKey };
    const keep = s.remember ? localStorage : sessionStorage;
    const drop = s.remember ? sessionStorage : localStorage;
    keep.setItem(KEYS, JSON.stringify(keys));
    drop.removeItem(KEYS);
  } catch {
    // Nothing to do: the settings still work for this visit.
  }
}

/** Forgets every key, everywhere. */
export function forgetAIKeys(): void {
  try {
    localStorage.removeItem(KEYS);
    sessionStorage.removeItem(KEYS);
  } catch {
    // Storage blocked: nothing was stored.
  }
}

/** The provider to call, or null when none is picked or it is not set up yet. */
export function providerConfig(s: AISettings): ProviderConfig | null {
  switch (s.provider) {
    case 'none':
      return null;
    case 'free':
      // It needs the account: without one there is no one to count the day's analyses for.
      return accountsOn ? { id: 'free', endpoint: freeAIEndpoint, token: accessToken } : null;
    case 'claude':
      return s.claude.apiKey.trim()
        ? { id: 'claude', apiKey: s.claude.apiKey.trim(), mode: s.claude.mode }
        : null;
    case 'gemini':
      return s.gemini.apiKey.trim() && s.gemini.model
        ? { id: 'gemini', apiKey: s.gemini.apiKey.trim(), model: s.gemini.model }
        : null;
    case 'ollama':
      return s.ollama.model
        ? {
            id: 'ollama',
            baseUrl: s.ollama.baseUrl.trim() || OLLAMA_DEFAULT_URL,
            model: s.ollama.model,
          }
        : null;
  }
}

/** Cloud providers see the views; Ollama runs on this computer. */
export const sendsOutside = (id: ProviderId): boolean =>
  id === 'free' || id === 'claude' || id === 'gemini';
