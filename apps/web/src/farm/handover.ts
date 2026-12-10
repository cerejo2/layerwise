/**
 * A job the shop opens in the tool: the queue hands it over and the tool opens it on arrival,
 * as the home page does with a dropped file (lib/fileDrop.ts). Kept small, so the queue doesn't
 * pull in the tool.
 */
import type { Printer } from '@layerwise/materials';

export interface HandedJob {
  file: File;
  answers: Record<string, unknown>;
  pose: Record<string, unknown>;
  material: string;
  printer: Printer;
}

let handed: HandedJob | null = null;

export function handOverJob(job: HandedJob): void {
  handed = job;
  window.location.hash = '#ask';
}

export function takeHandedJob(): HandedJob | null {
  const job = handed;
  handed = null;
  return job;
}
