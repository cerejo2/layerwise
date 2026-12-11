/**
 * #s=<link> (docs/phase7-plan.md, issue 4): a shop's link. The tool as everyone has it, on the
 * shop's printer and with its filaments, and the shop's quote under the result. No sign-in page:
 * a client sends with an anonymous session, started only when they press "Send".
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { auth, project, useSession } from '../account/index';
import { AccountShell } from '../account/SignIn';
import { button } from '../components/button';
import { PrintingLayers } from '../components/PrintingLayers';
import { panel } from '../components/ui';
import ToolPage from '../tool/ToolPage';
import { enterShop, leaveShop, useTool } from '../tool/store';
import { FarmFailure, shopBySlug, type FarmError, type Shop } from './api';

type Found =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; reason: FarmError }
  | { kind: 'shop'; shop: Shop };

export function ClientPage({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const session = useSession();
  const signedIn = session !== null;
  const [found, setFound] = useState<Found>({ kind: 'loading' });
  const inShop = useTool((s) => s.shop?.slug === slug);

  useEffect(() => {
    let live = true;
    // Signed in, the owner also sees their own shop while it is closed.
    shopBySlug(project, signedIn ? auth : null, slug)
      .then((shop) => {
        if (!live) return;
        if (shop) enterShop(shop);
        setFound(shop ? { kind: 'shop', shop } : { kind: 'missing' });
      })
      .catch((err: unknown) => {
        if (live)
          setFound({ kind: 'error', reason: err instanceof FarmFailure ? err.reason : 'failed' });
      });
    return () => {
      live = false;
    };
  }, [slug, signedIn]);

  // Leaving the link gives the visitor their own printer back.
  useEffect(() => () => leaveShop(), []);

  if (found.kind === 'loading' || (found.kind === 'shop' && found.shop.open && !inShop)) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <PrintingLayers label={t('client.loading')} />
      </div>
    );
  }
  if (found.kind === 'shop' && found.shop.open) return <ToolPage />;

  return (
    <AccountShell>
      <div className={`${panel} max-w-xl p-6`}>
        {found.kind === 'shop' ? (
          <>
            <h1 className="text-2xl font-medium text-balance">{found.shop.name}</h1>
            <p className="mt-3 text-fg-muted text-pretty">{t('client.closed')}</p>
            {found.shop.note && (
              <p className="mt-3 text-sm whitespace-pre-line text-fg-muted text-pretty">
                {found.shop.note}
              </p>
            )}
          </>
        ) : (
          <>
            <h1 className="text-2xl font-medium text-balance">{t('client.missingTitle')}</h1>
            <p
              role={found.kind === 'error' ? 'alert' : undefined}
              className="mt-3 text-fg-muted text-pretty"
            >
              {found.kind === 'error' ? t(`account.error.${found.reason}`) : t('client.missing')}
            </p>
          </>
        )}
        <a href="#" className={`${button.secondary} mt-6`}>
          {t('client.home')}
        </a>
      </div>
    </AccountShell>
  );
}
