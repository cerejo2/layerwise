import { useSyncExternalStore } from 'react';
import { createAuth, type Session } from './auth';

/**
 * The Supabase project behind the account. Both values are public by design: the URL names
 * the project and the publishable key only lets a browser talk to it; row-level security
 * decides what each person can read. Another project can be set with VITE_SUPABASE_URL and
 * VITE_SUPABASE_KEY, and VITE_ACCOUNTS=off opens the tool without an account (for working on
 * the app offline).
 */
const env = import.meta.env;
export const project = {
  url: (env.VITE_SUPABASE_URL as string | undefined) ?? 'https://wpxzxobwkuydvpvlfghw.supabase.co',
  key:
    (env.VITE_SUPABASE_KEY as string | undefined) ??
    'sb_publishable_nAVse34DjCMZLO78HAEBIw_UIs7X8US',
};
export const accountsOn = env.VITE_ACCOUNTS !== 'off' && env.MODE !== 'test';

/** The free AI's Edge Function (supabase/functions/ai). */
export const freeAIEndpoint = `${project.url}/functions/v1/ai`;

/** The connector's address, for "Use Layerwise in Claude". */
export const connectorUrl = `${project.url}/functions/v1/mcp`;

/** The app's own address, where a sign-in comes back: origin plus the base path. */
export const appUrl = `${window.location.origin}${env.BASE_URL}`;

export const auth = createAuth({ ...project, appUrl, storage: window.localStorage });

// A sign-in in another tab (the email link opens one) carries on in this one too.
window.addEventListener('storage', (e) => {
  if (e.storageArea === window.localStorage) auth.reload();
});

/** The signed-in person's access token, refreshed if needed; null when signed out. */
export const accessToken = async (): Promise<string | null> =>
  (await auth.session())?.accessToken ?? null;

export function useSession(): Session | null {
  return useSyncExternalStore(auth.subscribe, auth.current, () => null);
}

/**
 * A link to one of the app's screens that also works from the consent page, which lives at
 * <app>/oauth/consent: from the app's root it stays a plain hash change.
 */
export const appHref = (hash: string) => `${env.BASE_URL}${hash}`;
