import { MESH_FILE_ACCEPT } from '@layerwise/core';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthFailure, type AuthError } from './account/auth';
import { accountsOn, auth, useSession } from './account/index';
import { AppHeader, SkipLink } from './components/AppHeader';
import { handOver, useFileDrop } from './lib/fileDrop';
import { PrintingLayers } from './components/PrintingLayers';
import { Shelf } from './showroom/Shelf';

// three.js, the engine worker and the AI providers only load when a 3D screen is opened.
const DebugPage = lazy(() => import('./debug/DebugPage'));
const ToolPage = lazy(() => import('./tool/ToolPage'));
const SignInPage = lazy(() => import('./account/SignIn').then((m) => ({ default: m.SignInPage })));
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
  const page = (node: ReactNode) => <Suspense fallback={<PageLoading />}>{node}</Suspense>;

  if (finishing) return <PageLoading />;
  if (onConsentPath()) return page(<ConsentPage />);
  if (hash === '#privacy') return page(<PrivacyPage />);
  if (hash === '#claude') return page(<ClaudePage />);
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
    return page(accountsOn && !session ? <SignInPage returnTo={hash} /> : <ToolPage />);
  }
  if (hash === '#debug') return page(<DebugPage />);
  return <Home />;
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <div className="grid min-h-dvh place-items-center">
      <PrintingLayers label={t('tool.loading')} />
    </div>
  );
}

/**
 * The first screen: where to drop a part, and the Showroom's shelf of sample parts (§5.3).
 * The designed landing page comes after the 1b prints.
 */
function Home() {
  const { t } = useTranslation();
  // A file dropped anywhere here opens on the questions screen.
  const dragging = useFileDrop(handOver);

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <AppHeader />

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 sm:px-6 lg:py-16"
      >
        <p className="text-sm text-fg-subtle">{t('home.eyebrow')}</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-medium tracking-[-0.02em] text-balance sm:text-5xl lg:text-6xl">
          {t('home.title')}
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-fg-muted text-pretty">{t('home.subtitle')}</p>

        {/* A dashed edge only here: it's where a file will be dropped. */}
        <section
          aria-labelledby="drop-title"
          className={`mt-12 grid place-items-center rounded-lg border border-dashed px-6 py-16 text-center transition-colors duration-150 ${
            dragging ? 'border-accent bg-accent/10' : 'border-border-strong bg-surface'
          }`}
        >
          <LayersGlyph />
          <h2 id="drop-title" className="mt-5 text-xl font-medium text-balance">
            {dragging ? t('home.dropNow') : t('home.dropTitle')}
          </h2>
          <p className="mt-2 max-w-md text-sm text-fg-muted text-pretty">{t('home.dropHint')}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <a
              href="#ask"
              className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-medium text-on-accent transition-colors duration-150 ease-out hover:bg-accent/90"
            >
              {t('home.start')}
            </a>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-border-strong px-4 text-sm font-medium transition-colors duration-150 ease-out focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring hover:bg-surface-2">
              <input
                type="file"
                accept={MESH_FILE_ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handOver(file);
                }}
              />
              {t('home.openFile')}
            </label>
            <a
              href="#debug"
              className="inline-flex min-h-11 items-center rounded-md px-4 text-sm text-fg-muted transition-colors duration-150 ease-out hover:text-fg"
            >
              {t('home.tryEngine')}
            </a>
          </div>
        </section>

        <Shelf />
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-5 text-xs text-fg-muted sm:px-6">
        <p>
          {t('footer.privacy')} ·{' '}
          <a href="#privacy" className="underline-offset-4 hover:text-fg hover:underline">
            {t('account.privacyLink')}
          </a>{' '}
          ·{' '}
          <a href="#claude" className="underline-offset-4 hover:text-fg hover:underline">
            {t('claude.title')}
          </a>
        </p>
        <p className="font-mono">{t('footer.license')}</p>
      </footer>
    </div>
  );
}

function LayersGlyph() {
  return (
    <svg
      viewBox="0 0 48 48"
      className="size-12 text-fg-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M24 6 42 15 24 24 6 15z" />
      <path d="m6 24 18 9 18-9" opacity=".7" />
      <path d="m6 33 18 9 18-9" opacity=".45" />
    </svg>
  );
}
