import { DEFAULT_SHOP } from '@layerwise/farm';
import { describe, expect, it } from 'vitest';
import { createAuth } from '../account/auth';
import {
  FarmFailure,
  jobFileName,
  myShop,
  readJob,
  saveShop,
  sendJob,
  shopBySlug,
  shopLink,
  withdrawJob,
  type NewJob,
} from './api';

const URL_ = 'https://abc.supabase.co';
const KEY = 'sb_publishable_test';

interface Seen {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function fake(answer: (s: Seen) => Response) {
  const seen: Seen[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const s: Seen = {
      url: String(input),
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : (init.body ?? null),
    };
    seen.push(s);
    return answer(s);
  }) as typeof fetch;
  return { f, seen };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function signedIn(f: typeof fetch) {
  const m = new Map<string, string>();
  m.set(
    'lw-session',
    JSON.stringify({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      account: { id: 'user-ana', email: null, name: 'Ana' },
    }),
  );
  return createAuth({
    url: URL_,
    key: KEY,
    appUrl: 'https://example.com/',
    fetch: f,
    storage: {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    },
  });
}

const row = { id: 'shop-1', ...DEFAULT_SHOP, slug: 'ana-prints', name: 'Ana Prints' };

describe('the shop', () => {
  it("reads the owner's shop, or none", async () => {
    const { f, seen } = fake(() => json([row]));
    const auth = signedIn(f);
    const c = { url: URL_, key: KEY, fetch: f };
    expect(await myShop(c, auth)).toEqual(row);
    expect(seen[0].url).toContain('/rest/v1/shops?select=');
    expect(seen[0].url).toContain('owner=eq.user-ana');
    expect(seen[0].headers.get('Authorization')).toBe('Bearer access-1');

    const none = fake(() => json([]));
    expect(await myShop({ ...c, fetch: none.f }, signedIn(none.f))).toBeNull();
  });

  it('opens a shop with a POST, and saves it with a PATCH on its id', async () => {
    const { f, seen } = fake(() => json([row], 201));
    const auth = signedIn(f);
    const c = { url: URL_, key: KEY, fetch: f };
    const settings = { ...DEFAULT_SHOP, slug: 'ana-prints', name: '  Ana Prints ' };
    expect(await saveShop(c, auth, settings)).toEqual(row);
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers.get('Prefer')).toBe('return=representation');
    expect(seen[0].body).toMatchObject({ slug: 'ana-prints', name: 'Ana Prints' });
    expect(seen[0].body).not.toHaveProperty('owner');

    await saveShop(c, auth, settings, 'shop-1');
    expect(seen[1].method).toBe('PATCH');
    expect(seen[1].url).toContain('shops?id=eq.shop-1');
  });

  it('says when the link is taken', async () => {
    const { f } = fake(() =>
      json(
        {
          code: '23505',
          message: 'duplicate key value violates unique constraint "shops_slug_key"',
        },
        409,
      ),
    );
    const c = { url: URL_, key: KEY, fetch: f };
    await expect(saveShop(c, signedIn(f), DEFAULT_SHOP)).rejects.toEqual(
      new FarmFailure('slugTaken'),
    );
  });

  it('finds an open shop by its link without a session', async () => {
    const { f, seen } = fake(() => json([row]));
    expect(await shopBySlug({ url: URL_, key: KEY, fetch: f }, null, 'ana-prints')).toEqual(row);
    expect(seen[0].url).toContain('slug=eq.ana-prints');
    expect(seen[0].headers.get('Authorization')).toBe(`Bearer ${KEY}`);
    expect(shopLink('https://example.com/app/', 'ana-prints')).toBe(
      'https://example.com/app/#s=ana-prints',
    );
  });
});

const newJob: NewJob = {
  shopId: 'shop-1',
  partName: 'bracket.stl',
  fileName: 'part.stl.gz',
  quantity: 2,
  material: 'PETG',
  answers: { goal: 'balanced' },
  pose: { down: [0, 0, -1] },
  estimate: { grams: [10, 12] },
  quote: { total: [5, 6], currency: 'EUR' },
  note: '',
  contact: null,
};

describe('a job', () => {
  it('names the file after its kind', () => {
    expect(jobFileName('Bracket v2.STL')).toBe('part.stl.gz');
    expect(jobFileName('box.3mf')).toBe('part.3mf.gz');
    expect(jobFileName('notes.txt')).toBeNull();
  });

  it('is sent as a row, then the file and the picture', async () => {
    const { f, seen } = fake((s) =>
      s.url.includes('/rest/v1/jobs') ? json([{ id: 'job-1' }], 201) : json({ Key: 'x' }),
    );
    const c = { url: URL_, key: KEY, fetch: f };
    const id = await sendJob(c, signedIn(f), newJob, new Blob(['gz']), new Blob(['jpg']));
    expect(id).toBe('job-1');
    expect(seen.map((x) => `${x.method} ${x.url.slice(URL_.length)}`)).toEqual([
      'POST /rest/v1/jobs?select=id',
      'POST /storage/v1/object/jobs/shop-1/job-1/part.stl.gz',
      'POST /storage/v1/object/jobs/shop-1/job-1/picture.jpg',
    ]);
    expect(seen[0].body).toMatchObject({ shop_id: 'shop-1', file_bytes: 2, quantity: 2 });
    expect(seen[1].headers.get('Content-Type')).toBe('application/gzip');
    expect(seen[2].headers.get('Content-Type')).toBe('image/jpeg');
  });

  it("says when the day's limit is reached", async () => {
    const { f } = fake(() => json({ code: 'P0001', hint: 'client_limit' }, 400));
    const c = { url: URL_, key: KEY, fetch: f };
    await expect(sendJob(c, signedIn(f), newJob, new Blob(['gz']), null)).rejects.toEqual(
      new FarmFailure('clientLimit'),
    );
  });

  it("withdraws the job when its file doesn't arrive", async () => {
    const { f, seen } = fake((s) =>
      s.url.includes('/rest/v1/jobs')
        ? json([{ id: 'job-1' }], 201)
        : s.url.includes('/storage/v1/object/jobs/')
          ? json({}, 500)
          : json(null),
    );
    const c = { url: URL_, key: KEY, fetch: f };
    await expect(sendJob(c, signedIn(f), newJob, new Blob(['gz']), null)).rejects.toEqual(
      new FarmFailure('failed'),
    );
    expect(seen.map((x) => `${x.method} ${x.url.slice(URL_.length)}`)).toEqual([
      'POST /rest/v1/jobs?select=id',
      'POST /storage/v1/object/jobs/shop-1/job-1/part.stl.gz',
      'POST /rest/v1/rpc/withdraw_job',
      'DELETE /storage/v1/object/jobs',
    ]);
    expect(seen[3].body).toEqual({
      prefixes: ['shop-1/job-1/part.stl.gz', 'shop-1/job-1/picture.jpg'],
    });
  });

  it('reads a job with its shop', async () => {
    const { f } = fake(() =>
      json([
        {
          id: 'job-1',
          shop_id: 'shop-1',
          status: 'accepted',
          part_name: 'bracket.stl',
          file_name: 'part.stl.gz',
          file_bytes: 2,
          quantity: 2,
          material: 'PETG',
          answers: {},
          pose: {},
          estimate: {},
          quote: { total: [5, 6] },
          note: '',
          contact: null,
          final_price: 7.5,
          shop_note: '',
          created_at: '2026-12-10T10:00:00Z',
          status_at: '2026-12-10T11:00:00Z',
          shops: { name: 'Ana Prints', slug: 'ana-prints', currency: 'EUR', note: '' },
        },
      ]),
    );
    const job = await readJob({ url: URL_, key: KEY, fetch: f }, signedIn(f), 'job-1');
    expect(job?.status).toBe('accepted');
    expect(job?.finalPrice).toBe(7.5);
    expect(job?.shop?.name).toBe('Ana Prints');
  });

  it('withdraws through the database, then deletes the files', async () => {
    const { f, seen } = fake(() => json(null));
    const c = { url: URL_, key: KEY, fetch: f };
    await withdrawJob(c, signedIn(f), { id: 'job-1', shopId: 'shop-1', fileName: 'part.stl.gz' });
    expect(seen[0].body).toEqual({ p_job: 'job-1' });
    expect(seen[1].method).toBe('DELETE');
  });
});
