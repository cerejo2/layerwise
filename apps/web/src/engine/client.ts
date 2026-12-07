import * as Comlink from 'comlink';
import type { EngineApi } from './engine.worker';

export type {
  EvaluationSummary,
  PartSummary,
  PoseView,
  RankSummary,
  SearchSummary,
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
