/**
 * The collection: the engine's 20 test parts and the 8 showpieces, numbered like a catalogue,
 * laid on an endless grid with a few cards of words between them. The title sits at the origin,
 * two cells wide; everywhere else a cell shows the item its coordinates pick.
 */
import { FIXTURE_IDS, type FixtureId } from '@layerwise/core';
import { SHOWPIECE_IDS, type ShowpieceId } from '../showpieces/recipes';

export type Item =
  | { kind: 'fixture'; id: FixtureId; no: number }
  | { kind: 'showpiece'; id: ShowpieceId; no: number }
  | { kind: 'text'; id: 'output' | 'privacy' | 'ways' };

export const PARTS: Item[] = [
  ...SHOWPIECE_IDS.map((id, i) => ({ kind: 'showpiece' as const, id, no: i + 1 })),
  ...FIXTURE_IDS.map((id, i) => ({
    kind: 'fixture' as const,
    id,
    no: SHOWPIECE_IDS.length + i + 1,
  })),
];

const TEXTS: Item[] = [
  { kind: 'text', id: 'output' },
  { kind: 'text', id: 'privacy' },
  { kind: 'text', id: 'ways' },
];

export const CATALOGUE: Item[] = [...PARTS, ...TEXTS];

export const CELL_W = 340;
export const CELL_H = 430;
export const GAP = 36;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** What a cell shows: 'title' at the origin (two cells wide), 'none' for the title's second half. */
export function itemAt(col: number, row: number): Item | 'title' | 'none' {
  if (row === 0 && col === 0) return 'title';
  if (row === 0 && col === 1) return 'none';
  // Words every so often, never next to each other; parts everywhere else.
  if (mod(col * 3 + row * 5, 7) === 0) return TEXTS[mod(col + row * 2, TEXTS.length)];
  return PARTS[mod(col * 5 + row * 11 + Math.floor(col / 3), PARTS.length)];
}

export const itemKey = (item: Item) => `${item.kind}:${item.id}`;
