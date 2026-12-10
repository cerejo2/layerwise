/**
 * Farm mode's calls to Supabase (docs/phase7-plan.md), plain fetch as in src/account/connect.ts.
 * Row-level security decides who reads and changes what: a shop's owner their shop, anyone an
 * open shop, a client their own jobs.
 */
import {
  JOB_STATUSES,
  parseShop,
  type Currency,
  type JobStatus,
  type ShopSettings,
} from '@layerwise/farm';
import type { Auth, AuthError } from '../account/auth';

export type FarmError =
  | AuthError
  | 'slugTaken'
  /** 10 jobs a day from one client, 100 into one shop (the database's limits). */
  | 'clientLimit'
  | 'shopLimit'
  /** Over the bucket's 50 MB, even gzipped. */
  | 'tooBig';

export class FarmFailure extends Error {
  constructor(readonly reason: FarmError) {
    super(reason);
  }
}

export interface Shop extends ShopSettings {
  id: string;
}

export interface FarmConfig {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

const SHOP_COLUMNS = 'id,slug,name,note,currency,printer,prices,open';

async function rest(
  c: FarmConfig,
  auth: Auth | null,
  path: string,
  init: RequestInit & { prefer?: string; type?: string } = {},
): Promise<Response> {
  let token = c.key;
  if (auth) {
    const s = await auth.session();
    if (!s) throw new FarmFailure('failed');
    token = s.accessToken;
  }
  const { prefer, type, ...rest } = init;
  const headers: Record<string, string> = { apikey: c.key, Authorization: `Bearer ${token}` };
  if (rest.body) headers['Content-Type'] = type ?? 'application/json';
  if (prefer) headers.Prefer = prefer;
  const f = c.fetch ?? fetch.bind(globalThis);
  // Storage has its own path; everything else is PostgREST.
  const url = path.startsWith('storage/') ? `${c.url}/${path}` : `${c.url}/rest/v1/${path}`;
  try {
    return await f(url, { ...rest, headers });
  } catch {
    throw new FarmFailure('network');
  }
}

function toShop(raw: unknown): Shop | null {
  const s = parseShop(raw);
  const id = (raw as { id?: unknown } | null)?.id;
  return s && typeof id === 'string' ? { ...s, id } : null;
}

/** The signed-in person's shop, or null when they haven't opened one. */
export async function myShop(c: FarmConfig, auth: Auth): Promise<Shop | null> {
  const s = await auth.session();
  if (!s) throw new FarmFailure('failed');
  const r = await rest(
    c,
    auth,
    `shops?select=${SHOP_COLUMNS}&owner=eq.${encodeURIComponent(s.account.id)}`,
  );
  if (!r.ok) throw new FarmFailure('failed');
  const rows = (await r.json()) as unknown[];
  return rows.length ? toShop(rows[0]) : null;
}

/** Opens the shop, or saves its settings when it has an id. */
export async function saveShop(
  c: FarmConfig,
  auth: Auth,
  settings: ShopSettings,
  id?: string,
): Promise<Shop> {
  const row = {
    slug: settings.slug,
    name: settings.name.trim(),
    note: settings.note,
    currency: settings.currency,
    printer: settings.printer,
    prices: settings.prices,
    open: settings.open,
  };
  const r = await rest(
    c,
    auth,
    id
      ? `shops?id=eq.${encodeURIComponent(id)}&select=${SHOP_COLUMNS}`
      : `shops?select=${SHOP_COLUMNS}`,
    {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(row),
      prefer: 'return=representation',
    },
  );
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { code?: string; message?: string };
    // Unique: the link (shops_slug_key). One shop per account is the other unique key, and the
    // page never inserts twice.
    if (body.code === '23505' && /slug/.test(body.message ?? ''))
      throw new FarmFailure('slugTaken');
    if (r.status === 429) throw new FarmFailure('tooMany');
    throw new FarmFailure('failed');
  }
  const rows = (await r.json()) as unknown[];
  const shop = rows.length ? toShop(rows[0]) : null;
  if (!shop) throw new FarmFailure('failed');
  return shop;
}

/**
 * A shop by its link, for its clients. Without a session only an open shop reads; with one, also
 * a closed shop the person owns or has sent a job to.
 */
export async function shopBySlug(
  c: FarmConfig,
  auth: Auth | null,
  slug: string,
): Promise<Shop | null> {
  const r = await rest(c, auth, `shops?select=${SHOP_COLUMNS}&slug=eq.${encodeURIComponent(slug)}`);
  if (!r.ok) throw new FarmFailure('failed');
  const rows = (await r.json()) as unknown[];
  return rows.length ? toShop(rows[0]) : null;
}

/** The shop's link, as clients open it. */
export const shopLink = (appUrl: string, slug: string) => `${appUrl}#s=${slug}`;

// --- Jobs ----------------------------------------------------------------------------------------

/** What a client sends with the file; the database fills in the rest. */
export interface NewJob {
  shopId: string;
  partName: string;
  /** part.<stl|obj|3mf>.gz */
  fileName: string;
  quantity: number;
  material: string;
  answers: Record<string, unknown>;
  pose: Record<string, unknown>;
  estimate: Record<string, unknown>;
  quote: Record<string, unknown>;
  note: string;
  contact: string | null;
}

/** The bucket's ceiling (supabase/migrations/20261210120000_farm.sql). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** The original file's extension, as the job's file name: part.stl.gz and so on. */
export function jobFileName(name: string): string | null {
  const ext = /\.(stl|obj|3mf)$/i.exec(name)?.[1]?.toLowerCase();
  return ext ? `part.${ext}.gz` : null;
}

const jobPath = (shopId: string, jobId: string, file: string) => `jobs/${shopId}/${jobId}/${file}`;

async function upload(c: FarmConfig, auth: Auth, path: string, body: Blob, type: string) {
  const r = await rest(c, auth, `storage/v1/object/${path}`, { method: 'POST', body, type });
  if (r.status === 413) throw new FarmFailure('tooBig');
  if (!r.ok) throw new FarmFailure('failed');
}

/**
 * Sends a job: the row first (the files' policies ask about it), then the gzipped file and the
 * picture. When a file doesn't arrive, the job is withdrawn and what did arrive deleted.
 */
export async function sendJob(
  c: FarmConfig,
  auth: Auth,
  job: NewJob,
  file: Blob,
  picture: Blob | null,
): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new FarmFailure('tooBig');
  const r = await rest(c, auth, 'jobs?select=id', {
    method: 'POST',
    prefer: 'return=representation',
    body: JSON.stringify({
      shop_id: job.shopId,
      part_name: job.partName,
      file_name: job.fileName,
      file_bytes: file.size,
      quantity: job.quantity,
      material: job.material,
      answers: job.answers,
      pose: job.pose,
      estimate: job.estimate,
      quote: job.quote,
      note: job.note,
      contact: job.contact,
    }),
  });
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { hint?: string };
    if (body.hint === 'client_limit') throw new FarmFailure('clientLimit');
    if (body.hint === 'shop_limit') throw new FarmFailure('shopLimit');
    if (r.status === 429) throw new FarmFailure('tooMany');
    throw new FarmFailure('failed');
  }
  const [{ id }] = (await r.json()) as { id: string }[];
  try {
    await upload(c, auth, jobPath(job.shopId, id, job.fileName), file, 'application/gzip');
    if (picture)
      await upload(c, auth, jobPath(job.shopId, id, 'picture.jpg'), picture, 'image/jpeg');
  } catch (err) {
    await withdrawJob(c, auth, { id, shopId: job.shopId, fileName: job.fileName }).catch(() => {});
    throw err;
  }
  return id;
}

/** A job as its client and its shop read it. */
export interface Job {
  id: string;
  shopId: string;
  status: JobStatus;
  partName: string;
  fileName: string;
  fileBytes: number;
  quantity: number;
  material: string;
  answers: Record<string, unknown>;
  pose: Record<string, unknown>;
  estimate: Record<string, unknown>;
  quote: { total?: [number, number]; currency?: Currency } & Record<string, unknown>;
  note: string;
  contact: string | null;
  finalPrice: number | null;
  shopNote: string;
  createdAt: string;
  statusAt: string;
  shop: { name: string; slug: string; currency: Currency; note: string } | null;
}

const JOB_COLUMNS =
  'id,shop_id,status,part_name,file_name,file_bytes,quantity,material,answers,pose,estimate,quote,' +
  'note,contact,final_price,shop_note,created_at,status_at,shops(name,slug,currency,note)';

function toJob(o: Record<string, unknown>): Job | null {
  const status = JOB_STATUSES.find((st) => st === o.status);
  if (typeof o.id !== 'string' || !status) return null;
  const obj = (v: unknown) =>
    typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const shop = obj(o.shops);
  return {
    id: o.id,
    shopId: String(o.shop_id),
    status,
    partName: String(o.part_name ?? ''),
    fileName: String(o.file_name ?? ''),
    fileBytes: Number(o.file_bytes ?? 0),
    quantity: Number(o.quantity ?? 1),
    material: String(o.material ?? ''),
    answers: obj(o.answers),
    pose: obj(o.pose),
    estimate: obj(o.estimate),
    quote: obj(o.quote),
    note: String(o.note ?? ''),
    contact: typeof o.contact === 'string' ? o.contact : null,
    // numeric comes back as a number or, past double precision, a string.
    finalPrice:
      o.final_price === null || o.final_price === undefined ? null : Number(o.final_price),
    shopNote: String(o.shop_note ?? ''),
    createdAt: String(o.created_at),
    statusAt: String(o.status_at),
    shop:
      typeof shop.name === 'string'
        ? {
            name: shop.name,
            slug: String(shop.slug),
            currency: (shop.currency as Currency) ?? 'EUR',
            note: String(shop.note ?? ''),
          }
        : null,
  };
}

/** One job, or null when it isn't there or isn't the caller's to read. */
export async function readJob(c: FarmConfig, auth: Auth, id: string): Promise<Job | null> {
  const r = await rest(c, auth, `jobs?select=${JOB_COLUMNS}&id=eq.${encodeURIComponent(id)}`);
  if (!r.ok) throw new FarmFailure('failed');
  const rows = (await r.json()) as Record<string, unknown>[];
  return rows.length ? toJob(rows[0]) : null;
}

/** Withdraws a job that is still new, and deletes its files. */
export async function withdrawJob(
  c: FarmConfig,
  auth: Auth,
  job: Pick<Job, 'id' | 'shopId' | 'fileName'>,
): Promise<void> {
  const r = await rest(c, auth, 'rpc/withdraw_job', {
    method: 'POST',
    body: JSON.stringify({ p_job: job.id }),
  });
  if (!r.ok) throw new FarmFailure('failed');
  await deleteFiles(c, auth, job);
}

/** The job's file and picture; a file already gone is no error. */
export async function deleteFiles(
  c: FarmConfig,
  auth: Auth,
  job: Pick<Job, 'id' | 'shopId' | 'fileName'>,
): Promise<void> {
  const prefixes = [job.fileName, 'picture.jpg'].map((f) =>
    jobPath(job.shopId, job.id, f).slice('jobs/'.length),
  );
  const r = await rest(c, auth, 'storage/v1/object/jobs', {
    method: 'DELETE',
    body: JSON.stringify({ prefixes }),
  });
  if (!r.ok) throw new FarmFailure('failed');
}

// --- The shop's queue ----------------------------------------------------------------------------

/** The shop's jobs, newest first: the last 200 are plenty for one printer. */
export async function listJobs(c: FarmConfig, auth: Auth, shopId: string): Promise<Job[]> {
  const r = await rest(
    c,
    auth,
    `jobs?select=${JOB_COLUMNS}&shop_id=eq.${encodeURIComponent(shopId)}&order=created_at.desc&limit=200`,
  );
  if (!r.ok) throw new FarmFailure('failed');
  const rows = (await r.json()) as Record<string, unknown>[];
  return rows.flatMap((o) => toJob(o) ?? []);
}

/** The shop moves a job on (move_job checks the move); accepting sets the final price. */
export async function moveJob(
  c: FarmConfig,
  auth: Auth,
  id: string,
  status: JobStatus,
  price: number | null = null,
  note: string | null = null,
): Promise<void> {
  const r = await rest(c, auth, 'rpc/move_job', {
    method: 'POST',
    body: JSON.stringify({ p_job: id, p_status: status, p_price: price, p_note: note }),
  });
  if (!r.ok) throw new FarmFailure('failed');
}

/** Pictures for the queue: links that work for an hour, by job id. */
export async function pictureLinks(
  c: FarmConfig,
  auth: Auth,
  jobs: Pick<Job, 'id' | 'shopId'>[],
): Promise<Record<string, string>> {
  if (!jobs.length) return {};
  const paths = jobs.map((j) => `${j.shopId}/${j.id}/picture.jpg`);
  const r = await rest(c, auth, 'storage/v1/object/sign/jobs', {
    method: 'POST',
    body: JSON.stringify({ expiresIn: 3600, paths }),
  });
  if (!r.ok) return {};
  const signed = (await r.json()) as { path?: string; signedURL?: string | null }[];
  const out: Record<string, string> = {};
  signed.forEach((s, i) => {
    if (s.signedURL) out[jobs[i].id] = `${c.url}/storage/v1${s.signedURL}`;
  });
  return out;
}

/** The client's file as they opened it: downloaded and un-gzipped in the browser. */
export async function downloadJobFile(c: FarmConfig, auth: Auth, job: Job): Promise<File> {
  const r = await rest(
    c,
    auth,
    `storage/v1/object/authenticated/${jobPath(job.shopId, job.id, job.fileName)}`,
  );
  if (!r.ok || !r.body) throw new FarmFailure('failed');
  const plain = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).blob();
  // part.stl.gz → the client's own name when it has the same kind, else part.stl.
  const ext = job.fileName.replace(/^part\.|\.gz$/g, '');
  const name = job.partName.toLowerCase().endsWith(`.${ext}`) ? job.partName : `part.${ext}`;
  return new File([plain], name);
}

/** Deletes a job for good: its files first, so none is left without its row. */
export async function deleteJob(c: FarmConfig, auth: Auth, job: Job): Promise<void> {
  await deleteFiles(c, auth, job);
  const r = await rest(c, auth, `jobs?id=eq.${encodeURIComponent(job.id)}`, { method: 'DELETE' });
  if (!r.ok) throw new FarmFailure('failed');
}
