import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthFailure, type AuthError } from './account/auth';
import { accountsOn, auth, useSession } from './account/index';
import { Backdrop } from './components/Backdrop';
import { PrintingLayers } from './components/PrintingLayers';
import { BlueprintLanding } from './blueprint/BlueprintLanding';

// three.js, the engine worker and the AI providers only load when a 3D screen is opened.
const DebugPage = lazy(() => import('./debug/DebugPage'));
const ToolPage = lazy(() => import('./tool/ToolPage'));
const SignInPage = lazy(() => import('./account/SignIn').then((m) => ({ default: m.SignInPage })));
const NotFoundPage = lazy(() => import('./NotFound').then((m) => ({ default: m.NotFoundPage })));
const ConsentPage = lazy(() =>
  import('./account/ConsentPage').then((m) => ({ default: m.ConsentPage })),
);
const PartsPage = lazy(() => import('./account/PartsPage').then((m) => ({ default: m.PartsPage })));
const ClaudePage = lazy(() =>
  import('./account/ClaudePage').then((m) => ({ default: m.ClaudePage })),
);
const ShopPage = lazy(() => import('./farm/ShopPage').then((m) => ({ default: m.ShopPage })));
const ClientPage = lazy(() => import('./farm/ClientPage').then((m) => ({ default: m.ClientPage })));
const JobPage = lazy(() => import('./farm/JobPage').then((m) => ({ default: m.JobPage })));
const PrivacyPage = lazy(() =>
  import('./account/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

/** Supabase's OAuth server sends the connector's consent step to <app>/oauth/consent. */
const onConsentPath = () => /\/oauth\/consent\/?$/.test(window.location.pathname);

/**
 * A sign-in coming back carries `?code=` (PKCE). Trade it for a session, clean the address,
 * and go where the person was heading: a hash of the app or the consent page.
 */
function useFinishSignIn(): { finishing: boolean; failure: AuthError | null } {
  const [finishing, setFinishing] = useState(() =>
    /[?&](code|error)=/.test(window.location.search),
  );
  const [failure, setFailure] = useState<AuthError | null>(null);
  useEffect(() => {
    if (!finishing) return;
    const home = import.meta.env.BASE_URL;
    auth
      .finish(window.location.search)
      .then((returnTo) => {
        if (returnTo && !returnTo.startsWith('#')) {
          window.location.replace(returnTo);
          return;
        }
        window.history.replaceState(null, '', home + (returnTo || '#ask'));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        setFinishing(false);
      })
      .catch((err: unknown) => {
        window.history.replaceState(null, '', `${home}#signin`);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        setFailure(err instanceof AuthFailure ? err.reason : 'failed');
        setFinishing(false);
      });
  }, [finishing]);
  return { finishing, failure };
}

export function App() {
  const hash = useHash();
  const session = useSession();
  const { finishing, failure } = useFinishSignIn();
  // Every page but the tool, the debug view and the pages for reading has the filament field
  // behind it (Backdrop).
  const page = (node: ReactNode, backdrop = true) => (
    <>
      {backdrop && <Backdrop />}
      <div className="relative z-[1]">
        <Suspense fallback={<PageLoading />}>{node}</Suspense>
      </div>
    </>
  );

  if (finishing) return <PageLoading />;
  if (onConsentPath()) return page(<ConsentPage />);
  // Pages for reading keep a still background: the field would move behind the words.
  if (hash === '#privacy') return page(<PrivacyPage />, false);
  if (hash === '#claude') return page(<ClaudePage />, false);
  if (hash === '#signin')
    return page(<SignInPage returnTo="#ask" failure={failure ?? undefined} />);
  if (hash === '#parts') {
    return page(accountsOn && !session ? <SignInPage returnTo="#parts" /> : <PartsPage />);
  }
  // A print shop's settings (farm mode). Its owner signs in as everyone does (D11).
  if (hash === '#shop') {
    return page(accountsOn && !session ? <SignInPage returnTo="#shop" /> : <ShopPage />);
  }
  // A shop's link: its clients never see the sign-in page (§5.4).
  if (hash.startsWith('#s=')) {
    const slug = decodeURIComponent(hash.slice('#s='.length));
    return page(<ClientPage key={slug} slug={slug} />);
  }
  // A job's status, for the client who sent it (from this browser).
  if (hash.startsWith('#job=')) {
    const id = decodeURIComponent(hash.slice('#job='.length));
    return page(<JobPage key={id} id={id} />);
  }
  // "#make=…" is a part Claude made in the chat, "#try=…" a sample from the shelf; the tool opens
  // it and moves to "#ask". The tool asks for an account (D11); the sign-in brings the person
  // back to the same part.
  if (hash === '#ask' || hash.startsWith('#make=') || hash.startsWith('#try=')) {
    return accountsOn && !session
      ? page(<SignInPage returnTo={hash} />)
      : page(<ToolPage />, false);
  }
  if (hash === '#debug') return page(<DebugPage />, false);
  // A plain word the app doesn't know: the page that came off the bed. Anything else (a sign-in's
  // tokens, a jump inside the landing) stays on the landing.
  if (/^#[a-z][a-z-]*$/i.test(hash) && hash !== '#main') return page(<NotFoundPage />);
  return <BlueprintLanding />;
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <div className="grid min-h-dvh place-items-center">
      <PrintingLayers label={t('tool.loading')} />
    </div>
  );
}
