/**
 * A shop's client in this browser: their anonymous session, kept apart from the account's so
 * it never reads as signed in, and the jobs they sent from here (the status page works only in
 * this browser, docs/phase7-plan.md).
 */
import { AuthFailure, createAuth } from '../account/auth';
import { appUrl, project } from '../account/index';

const PREFIX = 'layerwise.client.';

export const clientAuth = createAuth({
  ...project,
  appUrl,
  storage: {
    getItem: (k) => window.localStorage.getItem(PREFIX + k),
    setItem: (k, v) => window.localStorage.setItem(PREFIX + k, v),
    removeItem: (k) => window.localStorage.removeItem(PREFIX + k),
  },
});

/**
 * The client's session, started the first time they send. `captcha` gives Turnstile's token
 * when the project asks for one (account/captcha.ts); a session already here needs none.
 */
export async function clientSession(captcha?: () => Promise<string>) {
  const current = await clientAuth.session();
  if (current) return current;
  let token: string | undefined;
  if (captcha) {
    try {
      token = await captcha();
    } catch {
      throw new AuthFailure('captcha');
    }
  }
  return clientAuth.anonymous(token);
}

export interface SentJob {
  id: string;
  /** The shop's link. */
  shop: string;
  part: string;
  at: string;
}

const JOBS = 'layerwise.jobs';

export function sentJobs(): SentJob[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(JOBS) ?? '[]') as SentJob[];
    return Array.isArray(list) ? list.filter((j) => typeof j?.id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberJob(job: SentJob): void {
  try {
    const list = [job, ...sentJobs().filter((j) => j.id !== job.id)].slice(0, 50);
    window.localStorage.setItem(JOBS, JSON.stringify(list));
  } catch {
    // Private mode: the status page's address still works while this tab is open.
  }
}

/** The file as it goes to the shop: gzipped by the browser itself. */
export const gzip = (file: Blob): Promise<Blob> =>
  new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();

/** A JPEG made smaller, at most `width` pixels across. */
export async function shrinkJpeg(bytes: Uint8Array, width = 512): Promise<Blob> {
  const bitmap = await createImageBitmap(new Blob([bytes.slice()], { type: 'image/jpeg' }));
  const scale = Math.min(1, width / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/jpeg', 0.85),
  );
}
