/**
 * The shelf's 3D (WORKFLOW §5.3): one canvas laid over the cards, each part over its card's
 * stage. Loaded on its own, after the page. Once the shelf is in view each part turns from the
 * pose it came in to the engine's, one after another; pointing at a card, or focusing it, spins
 * that part. Reduced motion: every part already in its pose, nothing turning.
 */
import type { RefObject } from 'react';
import { useCssVars } from '../lib/cssVars';
import { PartOnBed, ShowroomCanvas } from './PartOnBed';
import type { ShelfEntry, ShelfId } from './shelf';
import { SCENE_TOKENS, useStagePlaces } from './stages';

/** The turns start one after another. */
const FIRST_MS = 300;
const STAGGER_MS = 220;

export interface ShelfSceneProps {
  entries: readonly ShelfEntry[];
  /** The stage inside each card, in the order of `entries`. */
  stages: RefObject<(HTMLElement | null)[]>;
  /** What the canvas covers. */
  container: RefObject<HTMLElement | null>;
  active: ShelfId | null;
  /** True once the shelf is in view: the parts turn then. */
  play: boolean;
  onReady: () => void;
}

export default function ShelfScene({ onReady, ...props }: ShelfSceneProps) {
  return (
    <ShowroomCanvas onReady={onReady}>
      <Shelf {...props} />
    </ShowroomCanvas>
  );
}

function Shelf({ entries, stages, container, active, play }: Omit<ShelfSceneProps, 'onReady'>) {
  const tokens = useCssVars(SCENE_TOKENS);
  const places = useStagePlaces(container, stages);
  return entries.map((entry, i) =>
    places[i] ? (
      <PartOnBed
        key={entry.id}
        entry={entry}
        stage={places[i]}
        tokens={tokens}
        turn={play}
        turnDelay={FIRST_MS + i * STAGGER_MS}
        spinning={active === entry.id}
      />
    ) : null,
  );
}
