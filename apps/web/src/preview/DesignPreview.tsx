/**
 * The design studies on one page: without ?design= a list of them, with it that design as the
 * site's first page and a small bar at the bottom to step to the next one or another variant.
 */
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PrintingLayers } from '../components/PrintingLayers';
import { DESIGNS, designFromAddress, designHref, type Design } from './designs';

// One lazy page per design: picking a design loads only its code.
const Snap = lazy(() => import('../snap/SnapLanding').then((m) => ({ default: m.SnapLanding })));
const Molten = lazy(() =>
  import('../molten/MoltenLanding').then((m) => ({ default: m.MoltenLanding })),
);
const Toybox = lazy(() => import('../toybox/ToyLanding').then((m) => ({ default: m.ToyLanding })));
const Gallery = lazy(() =>
  import('../gallery/GalleryLanding').then((m) => ({ default: m.GalleryLanding })),
);
const Blueprint = lazy(() =>
  import('../blueprint/BlueprintLanding').then((m) => ({ default: m.BlueprintLanding })),
);
const Firmware = lazy(() =>
  import('../firmware/FirmwareLanding').then((m) => ({ default: m.FirmwareLanding })),
);
const Current = lazy(() => import('../landing/Landing').then((m) => ({ default: m.Landing })));

function Page({ id }: { id: string }) {
  switch (id) {
    case 'snap':
      return <Snap />;
    case 'molten':
      return <Molten />;
    case 'toybox':
      return <Toybox />;
    case 'gallery':
      return <Gallery />;
    case 'blueprint':
      return <Blueprint />;
    case 'firmware':
      return <Firmware />;
    default:
      return <Current />;
  }
}

function variantName(t: (k: string) => string, d: Design, v: string) {
  return t(`${d.ns}.variant.${v}`);
}

export function DesignPreview() {
  const [design] = useState(designFromAddress);
  return design ? <WithBar design={design} /> : <Picker />;
}

function WithBar({ design }: { design: Design }) {
  const { t } = useTranslation();
  const i = DESIGNS.indexOf(design);
  const prev = DESIGNS[(i + DESIGNS.length - 1) % DESIGNS.length];
  const next = DESIGNS[(i + 1) % DESIGNS.length];
  const current = new URLSearchParams(window.location.search).get('v');
  return (
    <>
      <Suspense
        fallback={
          <div className="grid min-h-dvh place-items-center">
            <PrintingLayers label={t('tool.loading')} />
          </div>
        }
      >
        <Page id={design.id} />
      </Suspense>
      <nav
        aria-label={t('preview.bar')}
        className="fixed bottom-3 left-1/2 z-[200] flex -translate-x-1/2 items-center gap-1 rounded-full border border-border-strong bg-surface/90 p-1 font-mono text-xs text-fg shadow-panel backdrop-blur"
      >
        <a
          href={designHref(prev.id)}
          className="rounded-full px-2.5 py-1.5 hover:bg-surface-2"
          aria-label={t('preview.previous')}
        >
          ←
        </a>
        <a href={designHref('')} className="rounded-full px-2.5 py-1.5 hover:bg-surface-2">
          {t(`preview.names.${design.id}`)} · {i + 1}/{DESIGNS.length}
        </a>
        {design.variants.map((v) => (
          <a
            key={v}
            href={designHref(design.id, v)}
            aria-current={current === v ? 'page' : undefined}
            className="hidden rounded-full px-2.5 py-1.5 hover:bg-surface-2 aria-[current=page]:bg-surface-2 aria-[current=page]:text-accent sm:inline"
          >
            {variantName(t, design, v)}
          </a>
        ))}
        <a
          href={designHref(next.id)}
          className="rounded-full px-2.5 py-1.5 hover:bg-surface-2"
          aria-label={t('preview.next')}
        >
          →
        </a>
      </nav>
    </>
  );
}

function Picker() {
  const { t } = useTranslation();
  return (
    <main id="main" className="mx-auto min-h-dvh max-w-5xl px-5 py-16">
      <h1 className="text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.05] font-medium tracking-[-0.03em]">
        {t('preview.title')}
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-fg-muted">{t('preview.intro')}</p>
      <ol className="mt-10 grid gap-4 md:grid-cols-2">
        {DESIGNS.map((d, i) => (
          <li key={d.id} className="flex flex-col rounded-xl border border-border bg-surface p-5">
            <a href={designHref(d.id)} className="group">
              <p className="font-mono text-xs text-fg-subtle">
                {i + 1} / {DESIGNS.length}
              </p>
              <h2 className="mt-1 text-2xl font-medium group-hover:text-accent">
                {t(`preview.names.${d.id}`)}
              </h2>
              <p className="mt-2 text-fg-muted">{t(`preview.about.${d.id}`)}</p>
            </a>
            {d.variants.length > 0 && (
              <p className="mt-auto flex flex-wrap gap-2 pt-4">
                {d.variants.map((v) => (
                  <a
                    key={v}
                    href={designHref(d.id, v)}
                    className="rounded-md border border-border-strong px-2.5 py-1 text-sm hover:bg-surface-2"
                  >
                    {variantName(t, d, v)}
                  </a>
                ))}
              </p>
            )}
          </li>
        ))}
      </ol>
    </main>
  );
}
