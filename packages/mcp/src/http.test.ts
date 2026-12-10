import type { Recipe } from '@layerwise/cut';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { METADATA_PATH, createHttpHandler, type Caller } from './http';
import type { PartStore } from './server';
import { supabaseStore, supabaseVerify } from './supabase';

const RESOURCE = 'https://abc.supabase.co/functions/v1/mcp';
const AUTH = 'https://abc.supabase.co/auth/v1';

/** Two accounts, each with its own parts, as row-level security would keep them. */
const rows = new Map<string, { owner: string; recipe: Recipe }>();
const tokens: Record<string, Caller> = {
  'token-ana': { userId: 'ana' },
  'token-rui': { userId: 'rui' },
};
const store = (caller: Caller): PartStore => ({
  async save(recipe) {
    const id = `00000000-0000-4000-8000-${String(rows.size).padStart(12, '0')}`;
    rows.set(id, { owner: caller.userId, recipe });
    return id;
  },
  async get(id) {
    const r = rows.get(id);
    return r && r.owner === caller.userId ? r.recipe : null;
  },
});

const handler = createHttpHandler({
  resourceUrl: RESOURCE,
  authServer: AUTH,
  appUrl: 'https://cerejo2.github.io/layerwise/',
  verify: async (t) => tokens[t] ?? null,
  storeFor: (_t, caller) => store(caller),
});

async function clientFor(token: string): Promise<Client> {
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(RESOURCE), {
      fetch: (url, init) => handler(new Request(url, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const spacer = {
  name: 'Spacer',
  steps: [
    { shape: 'cylinder', diameter: 12, height: 8 },
    { shape: 'cylinder', diameter: 5.3, height: 10, op: 'cut' },
  ],
};
const textOf = (r: unknown) =>
  (r as { content: { type: string; text?: string }[] }).content.map((c) => c.text ?? '').join('\n');

describe('the connector over HTTP', () => {
  it('says where to sign in', async () => {
    const meta = await handler(new Request(`${RESOURCE}${METADATA_PATH}`));
    expect(meta.status).toBe(200);
    expect(await meta.json()).toMatchObject({ resource: RESOURCE, authorization_servers: [AUTH] });

    const anon = await handler(new Request(RESOURCE, { method: 'POST', body: '{}' }));
    expect(anon.status).toBe(401);
    expect(anon.headers.get('WWW-Authenticate')).toBe(
      `Bearer resource_metadata="${RESOURCE}${METADATA_PATH}"`,
    );

    const bad = await handler(
      new Request(RESOURCE, {
        method: 'POST',
        body: '{}',
        headers: { Authorization: 'Bearer nope' },
      }),
    );
    expect(bad.status).toBe(401);
    expect(bad.headers.get('WWW-Authenticate')).toContain('error="invalid_token"');
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('offers no file tools: there is no disk behind it', async () => {
    const c = await clientFor('token-ana');
    const info = c.getServerVersion();
    expect(info?.title).toBe('Layerwise');
    expect(info?.icons?.[0]).toMatchObject({ mimeType: 'image/png', sizes: ['512x512'] });
    const listed = (await c.listTools()).tools;
    const tools = listed.map((t) => t.name).sort();
    expect(tools).toEqual(['make_part', 'orient', 'part_mesh', 'recommend_settings', 'split']);
    // make_part saves to the account; the others only read it.
    const readOnly = Object.fromEntries(listed.map((t) => [t.name, t.annotations?.readOnlyHint]));
    expect(readOnly).toEqual({
      make_part: false,
      orient: true,
      part_mesh: true,
      recommend_settings: true,
      split: true,
    });
    expect((await c.listPrompts()).prompts.map((p) => p.name)).toEqual(['make_this_part']);
    await c.close();
  });

  it('keeps a made part in the account and finds it again in a later call', async () => {
    const c = await clientFor('token-ana');
    const made = await c.callTool({ name: 'make_part', arguments: spacer });
    const data = (made as { structuredContent: { part_id: string; link: string } })
      .structuredContent;
    expect(data.part_id).toMatch(/^00000000-/);
    expect(data.link).toMatch(/^https:\/\/cerejo2\.github\.io\/layerwise\/#make=/);
    expect(rows.get(data.part_id)?.owner).toBe('ana');

    const o = await c.callTool({
      name: 'orient',
      arguments: { path: data.part_id, goal: 'strength' },
    });
    expect(textOf(o)).toMatch(/Option 1: /);
    await c.close();

    // Another account can't reach it.
    const other = await clientFor('token-rui');
    const r = await other.callTool({
      name: 'orient',
      arguments: { path: data.part_id, goal: 'strength' },
    });
    expect((r as { isError?: boolean }).isError).toBe(true);
    expect(textOf(r)).toMatch(/no part .* in this account/);
    await other.close();
  });
});

describe('the Supabase calls', () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fake = (respond: (url: string, init?: RequestInit) => Response) =>
    (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return respond(String(url), init);
    }) as typeof fetch;
  const cfg = (f: typeof fetch) => ({ url: 'https://abc.supabase.co', key: 'pk', fetch: f });
  const jwt = (claims: object) =>
    `x.${btoa(JSON.stringify(claims)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.y`;

  it('asks Auth who the token is', async () => {
    const verify = supabaseVerify(
      cfg(
        fake((url) =>
          url.endsWith('/auth/v1/user')
            ? Response.json({ id: 'u1' })
            : new Response(null, { status: 404 }),
        ),
      ),
    );
    expect(await verify(jwt({ client_id: 'claude', scope: 'openid email', exp: 99 }))).toEqual({
      userId: 'u1',
      clientId: 'claude',
      scopes: ['openid', 'email'],
      expiresAt: 99,
    });
    const refused = supabaseVerify(cfg(fake(() => new Response(null, { status: 401 }))));
    expect(await refused('t')).toBeNull();
    const anonymous = supabaseVerify(
      cfg(fake(() => Response.json({ id: 'client', is_anonymous: true }))),
    );
    expect(await anonymous('t')).toBeNull();
  });

  it('keeps and reads parts through the caller’s own token', async () => {
    calls.length = 0;
    const recipe = { v: 1, ...spacer } as Recipe;
    const s = supabaseStore(
      cfg(
        fake((url, init) =>
          init?.method === 'POST'
            ? Response.json([{ id: '11111111-1111-4111-8111-111111111111' }], { status: 201 })
            : Response.json(url.includes('id=eq.11111111') ? [{ recipe }] : []),
        ),
      ),
      'user-token',
      { userId: 'u1' },
    );
    expect(await s.save(recipe)).toBe('11111111-1111-4111-8111-111111111111');
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({
      user_id: 'u1',
      name: 'Spacer',
    });
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer user-token',
    );
    expect(await s.get('11111111-1111-4111-8111-111111111111')).toEqual(recipe);
    expect(await s.get('22222222-2222-4222-8222-222222222222')).toBeNull();
    expect(await s.get('not-a-uuid')).toBeNull();
  });
});
