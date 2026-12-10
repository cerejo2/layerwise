import type { TFunction } from 'i18next';
import type { ShelfEntry, ShelfId } from './shelf';
import saved from './shelf.json';

/** The shelf's parts and their poses, as `pnpm showroom` saved them. */
export const SHELF = saved as unknown as readonly ShelfEntry[];

export const shelfEntry = (id: ShelfId): ShelfEntry => SHELF.find((e) => e.id === id)!;

/** One line per part: the pose and what it gains, in the engine's numbers. */
export function shelfCaption(e: ShelfEntry, t: TFunction, language: string): string {
  if (e.pose === 'same') return t('showroom.alreadyRight');
  const pose = t(`pose.${e.pose}`);
  if (e.supportBefore > 0 && e.supportAfter === 0) {
    const cm3 = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(
      e.supportBefore / 1000,
    );
    return t('showroom.supportGone', { pose, cm3 });
  }
  // The strength lesson, when there is one, over the engine's first reason for the goal.
  if (e.reasons.some((r) => r.code === 'layersAlongLoad')) return t('showroom.alongLoad', { pose });
  const [first] = e.reasons;
  return t('showroom.because', { pose, reason: t(`reasons.${first.code}`, first.params ?? {}) });
}
