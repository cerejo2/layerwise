/**
 * The landing page's design studies, side by side on one branch (DesignPreview.tsx loads each
 * one only when it's picked: its code, its fonts, its CSS, so they never meet on one page).
 */
export interface Design {
  id: string;
  /** Its own words' namespace in the locales, for the variants' names. */
  ns: string;
  variants: readonly string[];
}

export const DESIGNS: readonly Design[] = [
  {
    id: 'snap',
    ns: 'snap',
    variants: ['studio', 'workshop', 'night'],
  },
  {
    id: 'molten',
    ns: 'molten',
    variants: ['ember', 'chrome', 'silk'],
  },
  {
    id: 'toybox',
    ns: 'toybox',
    variants: ['candy', 'pop', 'bauhaus'],
  },
  {
    id: 'gallery',
    ns: 'gallery',
    variants: ['museum', 'noir', 'riso'],
  },
  {
    id: 'blueprint',
    ns: 'blueprint',
    variants: ['cyanotype', 'drafting', 'cad'],
  },
  {
    id: 'firmware',
    ns: 'firmware',
    variants: ['phosphor', 'amber', 'lcd'],
  },
  {
    id: 'current',
    ns: '',
    variants: [],
  },
];

/** The address of a design (and one of its variants): a full page load, so nothing carries over. */
export function designHref(id: string, variant?: string): string {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  url.searchParams.set('design', id);
  if (variant) url.searchParams.set('v', variant);
  return url.pathname + url.search;
}

export function designFromAddress(): Design | null {
  const id = new URLSearchParams(window.location.search).get('design');
  return DESIGNS.find((d) => d.id === id) ?? null;
}
