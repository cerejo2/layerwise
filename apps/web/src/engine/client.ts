import * as Comlink from 'comlink';
import type { EngineApi } from './engine.worker';

export type {
  EvaluationSummary,
  PartSummary,
  PoseView,
  RankSummary,
  RegionsView,
  SearchOptions,
  SearchSummary,
  SplitPiece,
  SplitRequest,
  SplitSummary,
} from './engine.worker';

let engine: Comlink.Remote<EngineApi> | null = null;

/** The engine worker, started on first use. */
export function getEngine(): Comlink.Remote<EngineApi> {
  engine ??= Comlink.wrap<EngineApi>(
    new Worker(new URL('./engine.worker.ts', import.meta.url), {
      type: 'module',
      name: 'layerwise-engine',
    }),
  );
  return engine;
}

export const progress = <T extends (...args: never[]) => unknown>(fn: T) => Comlink.proxy(fn);

/** Hands a buffer to the worker instead of copying it (big meshes). */
export const transfer = <T>(value: T, list: Transferable[]): T => Comlink.transfer(value, list);
