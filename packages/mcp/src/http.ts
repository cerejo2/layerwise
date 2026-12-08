/**
 * The connector (WORKFLOW §3.5): the same tools over HTTP, for Claude's directory. Web-standard
 * Request → Response, so it runs on Supabase Edge Functions (Deno) and in Node tests alike.
 *
 * Every call carries the user's Layerwise token (OAuth through Supabase Auth). Without one the
 * answer is a 401 that points at this server's protected-resource metadata, which names the
 * authorization server: that is how Claude knows where to send the user to sign in (RFC 9728).
 * Stateless: each request gets a fresh server, and parts live in the user's account.
 */
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createServer, type PartStore } from './server';

export interface Caller {
  userId: string;
  clientId?: string;
  scopes?: string[];
  /** Seconds since the epoch. */
  expiresAt?: number;
}

export interface HttpOptions {
  /** This endpoint as clients reach it, e.g. https://<ref>.supabase.co/functions/v1/mcp */
  resourceUrl: string;
  /** The authorization server's issuer, e.g. https://<ref>.supabase.co/auth/v1 */
  authServer: string;
  /** Where "Open in Layerwise" points. */
  appUrl: string;
  /** Who the token belongs to, or null when it isn't valid. */
  verify(token: string): Promise<Caller | null>;
  /** The caller's parts, reached with their own token (row-level security does the rest). */
  storeFor(token: string, caller: Caller): PartStore;
}

export const METADATA_PATH = '/.well-known/oauth-protected-resource';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version',
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  withCors(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...extra },
    }),
  );

export function createHttpHandler(o: HttpOptions): (request: Request) => Promise<Response> {
  const resource = o.resourceUrl.replace(/\/$/, '');
  const metadataUrl = `${resource}${METADATA_PATH}`;
  const challenge = (error?: string) =>
    `Bearer resource_metadata="${metadataUrl}"${error ? `, error="${error}"` : ''}`;

  const callers = new WeakMap<object, { token: string; caller: Caller }>();
  const mcp = createMcpHandler((ctx) => {
    const who = ctx.authInfo ? callers.get(ctx.authInfo) : undefined;
    if (!who) throw new Error('No caller for this request');
    return createServer({
      mode: 'remote',
      appUrl: o.appUrl,
      store: o.storeFor(who.token, who.caller),
    });
  });

  return async (request) => {
    const { pathname } = new URL(request.url);
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
    if (pathname.endsWith(METADATA_PATH))
      return json({
        resource,
        authorization_servers: [o.authServer],
        bearer_methods_supported: ['header'],
        resource_name: 'Layerwise',
        resource_documentation: 'https://github.com/cerejo2/layerwise',
      });

    const header = request.headers.get('Authorization') ?? '';
    const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
    if (!token)
      return json({ error: 'unauthorized', error_description: 'Sign in to Layerwise' }, 401, {
        'WWW-Authenticate': challenge(),
      });
    const caller = await o.verify(token).catch(() => null);
    if (!caller)
      return json({ error: 'invalid_token', error_description: 'The token is not valid' }, 401, {
        'WWW-Authenticate': challenge('invalid_token'),
      });

    const authInfo = {
      token,
      clientId: caller.clientId ?? 'unknown',
      scopes: caller.scopes ?? [],
      ...(caller.expiresAt ? { expiresAt: caller.expiresAt } : {}),
      resource: new URL(resource),
    };
    callers.set(authInfo, { token, caller });
    return withCors(await mcp.fetch(request, { authInfo }));
  };
}
