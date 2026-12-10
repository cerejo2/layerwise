/**
 * A job's life in the shop's queue (WORKFLOW §1.2). The shop moves it forward, declines it, or
 * takes it back a step when a print fails; the client can only withdraw it before the shop has
 * looked at it. The database checks the same moves (`move_job`, `withdraw_job`).
 */
export const JOB_STATUSES = [
  'new',
  'accepted',
  'printing',
  'done',
  'collected',
  'declined',
  'withdrawn',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export type Who = 'shop' | 'client';

/** Forward first, so the first move is the one the queue offers as the main button. */
const SHOP_MOVES: Record<JobStatus, readonly JobStatus[]> = {
  new: ['accepted', 'declined'],
  accepted: ['printing', 'declined'],
  printing: ['done', 'accepted'],
  done: ['collected', 'printing'],
  collected: [],
  declined: [],
  withdrawn: [],
};

const CLIENT_MOVES: Record<JobStatus, readonly JobStatus[]> = {
  new: ['withdrawn'],
  accepted: [],
  printing: [],
  done: [],
  collected: [],
  declined: [],
  withdrawn: [],
};

export function nextMoves(from: JobStatus, who: Who): readonly JobStatus[] {
  return (who === 'shop' ? SHOP_MOVES : CLIENT_MOVES)[from];
}

export function canMove(from: JobStatus, to: JobStatus, who: Who): boolean {
  return nextMoves(from, who).includes(to);
}

/** Nothing more happens to it; its file is deleted 30 days later. */
export const isClosed = (s: JobStatus): boolean =>
  s === 'collected' || s === 'declined' || s === 'withdrawn';

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === 'string' && (JOB_STATUSES as readonly string[]).includes(value);
}
