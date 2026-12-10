/**
 * The sign-in page's 3D (WORKFLOW §5.4): the Showroom's parts, one at a time, building up layer
 * by layer and turning to the engine's pose; or, with reduced motion, all three standing still
 * in their poses. Loaded on its own, after the form.
 */
import type { RefObject } from 'react';
import { durationMs, useCssVars } from '../lib/cssVars';
import { PRINT_IN_OF_HERO } from '../lib/motion';
import { PartOnBed, ShowroomCanvas } from './PartOnBed';
import type { ShelfEntry } from './shelf';
import { SCENE_TOKENS, useStagePlaces } from './stages';

/** A breath between the print-in and the turn. */
const PAUSE_MS = 400;

export interface SignInSceneProps {
  entries: readonly ShelfEntry[];
  /** Moving: the part on show, over the first stage. Still: every part over its own stage. */
  shown: number | null;
  stages: RefObject<(HTMLElement | null)[]>;
  container: RefObject<HTMLElement | null>;
  /** The part on show has turned. */
  onTurned: () => void;
  onReady: () => void;
}

export default function SignInScene({ onReady, ...props }: SignInSceneProps) {
  return (
    <ShowroomCanvas onReady={onReady}>
      <Parts {...props} />
    </ShowroomCanvas>
  );
}

function Parts({ entries, shown, stages, container, onTurned }: Omit<SignInSceneProps, 'onReady'>) {
  const tokens = useCssVars(SCENE_TOKENS);
  const places = useStagePlaces(container, stages);
  const printMs = durationMs(tokens['--lw-dur-hero']) * PRINT_IN_OF_HERO;

  if (shown === null)
    return entries.map((entry, i) =>
      places[i] ? (
        <PartOnBed key={entry.id} entry={entry} stage={places[i]} tokens={tokens} turn />
      ) : null,
    );
  const entry = entries[shown];
  return places[0] ? (
    <PartOnBed
      // A new part each time round: it prints in again.
      key={`${shown}-${entry.id}`}
      entry={entry}
      stage={places[0]}
      tokens={tokens}
      turn
      printMs={printMs}
      turnDelay={printMs + PAUSE_MS}
      onTurned={onTurned}
    />
  ) : null;
}
