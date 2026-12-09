/** Why a recognition failed, in terms the app can turn into one sentence for the user. */
export const AI_ERROR_CODES = [
  /** The key was refused (401/403). */
  'auth',
  /** Too many requests or out of credit (429). */
  'rate_limit',
  /** No connection, or the browser blocked the call. */
  'network',
  /** Ollama is not running, or OLLAMA_ORIGINS does not allow this site. */
  'unreachable',
  /** The model does not exist or this key cannot use it. */
  'model',
  /** The model declined to answer. */
  'refused',
  /** The answer did not match the contract at all. */
  'invalid',
  /** The user cancelled. */
  'aborted',
  /** The provider had a problem on its side (5xx, overloaded). */
  'server',
  /** The free AI: this account used today's analyses. */
  'quota',
] as const;
export type AIErrorCode = (typeof AI_ERROR_CODES)[number];

export class AIError extends Error {
  readonly code: AIErrorCode;

  constructor(code: AIErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AIError';
    this.code = code;
  }
}

export const isAIError = (e: unknown): e is AIError => e instanceof AIError;
