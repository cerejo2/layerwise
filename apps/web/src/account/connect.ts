/**
 * The connector's consent step and the parts it keeps, as plain calls to Supabase.
 *
 * When Claude links a Layerwise account, Supabase's OAuth server sends the person to
 * <app>/oauth/consent?authorization_id=…; the app shows who is asking and sends back the
 * person's answer. The parts Claude makes are rows of `parts` (a name and a recipe), which
 * row-level security keeps to their owner.
 */
import type { Recipe } from '@layerwise/cut/recipe';
import { AuthFailure, type Auth } from './auth';

export type Authorization =
  | {
      kind: 'ask';
      client: string;
      site: string | null;
      /** The host the answer goes back to: a name can lie, this can't. */
      returnsTo: string | null;
      scopes: string[];
    }
  /** Already approved before: Supabase answers with where to go. */
  | { kind: 'done'; redirect: string };

interface AuthorizationBody {
  redirect_url?: string;
  redirect_uri?: string;
  client?: { client_name?: string; name?: string; client_uri?: string; uri?: string };
  scope?: string;
}

function hostOf(address: string | undefined): string | null {
  try {
    return address ? new URL(address).host : null;
  } catch {
    return null;
  }
}

export async function readAuthorization(auth: Auth, id: string): Promise<Authorization> {
  const r = await auth.asUser(`/oauth/authorizations/${encodeURIComponent(id)}`);
  if (!r.ok) throw new AuthFailure(r.status === 404 || r.status === 410 ? 'linkOld' : 'failed');
  const b = (await r.json()) as AuthorizationBody;
  if (b.redirect_url && !b.client) return { kind: 'done', redirect: b.redirect_url };
  return {
    kind: 'ask',
    client: b.client?.client_name ?? b.client?.name ?? 'Claude',
    site: b.client?.client_uri ?? b.client?.uri ?? null,
    returnsTo: hostOf(b.redirect_uri),
    scopes: (b.scope ?? '').split(' ').filter(Boolean),
  };
}

/** Approves or declines; returns the address that takes the person back to the chat. */
export async function answerAuthorization(
  auth: Auth,
  id: string,
  action: 'approve' | 'deny',
): Promise<string> {
  const r = await auth.asUser(`/oauth/authorizations/${encodeURIComponent(id)}/consent`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
  if (!r.ok) throw new AuthFailure(r.status === 404 || r.status === 410 ? 'linkOld' : 'failed');
  const b = (await r.json()) as { redirect_url?: string };
  if (!b.redirect_url) throw new AuthFailure('failed');
  return b.redirect_url;
}

export interface SavedPart {
  id: string;
  name: string;
  recipe: Recipe;
  createdAt: string;
}

export interface DataConfig {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

async function rest(c: DataConfig, auth: Auth, path: string, init: RequestInit = {}) {
  const s = await auth.session();
  if (!s) throw new AuthFailure('failed');
  const f = c.fetch ?? fetch.bind(globalThis);
  try {
    return await f(`${c.url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: c.key, Authorization: `Bearer ${s.accessToken}` },
    });
  } catch {
    throw new AuthFailure('network');
  }
}

/** The account's parts, newest first. */
export async function listParts(c: DataConfig, auth: Auth): Promise<SavedPart[]> {
  const r = await rest(
    c,
    auth,
    'parts?select=id,name,recipe,created_at&order=created_at.desc&limit=100',
  );
  if (!r.ok) throw new AuthFailure('failed');
  const rows = (await r.json()) as {
    id: string;
    name: string;
    recipe: Recipe;
    created_at: string;
  }[];
  return rows.map((p) => ({ id: p.id, name: p.name, recipe: p.recipe, createdAt: p.created_at }));
}

export async function deletePart(c: DataConfig, auth: Auth, id: string): Promise<void> {
  const r = await rest(c, auth, `parts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!r.ok) throw new AuthFailure('failed');
}
