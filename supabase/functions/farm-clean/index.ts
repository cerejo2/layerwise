// Farm mode's daily clean-up (docs/phase7-plan.md, D18), run by pg_cron at 03:17 UTC
// (supabase/migrations/20261210160000_farm_clean.sql). The database says what is due; this
// deletes it: the files through the Storage API first, then the jobs, then the anonymous users
// with nothing left. It deletes only what is already due, so it needs no caller key (JWT checks
// off): a call from anyone else just runs it early. Supabase gives it its URL and service key.
//
// Deploy: supabase functions deploy farm-clean --no-verify-jwt

const url = Deno.env.get('SUPABASE_URL') ?? '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

async function rpc<T>(name: string): Promise<T[]> {
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: '{}' });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return (await r.json()) as T[];
}

Deno.serve(async () => {
  try {
    const files = (await rpc<{ path: string }>('farm_due_files')).map((f) => f.path);
    for (let i = 0; i < files.length; i += 100) {
      const r = await fetch(`${url}/storage/v1/object/jobs`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ prefixes: files.slice(i, i + 100) }),
      });
      if (!r.ok) throw new Error(`storage: ${r.status}`);
    }

    const jobs = (await rpc<{ id: string }>('farm_due_jobs')).map((j) => j.id);
    for (let i = 0; i < jobs.length; i += 100) {
      const ids = jobs.slice(i, i + 100).join(',');
      const r = await fetch(`${url}/rest/v1/jobs?id=in.(${ids})`, { method: 'DELETE', headers });
      if (!r.ok) throw new Error(`jobs: ${r.status}`);
    }

    let users = 0;
    for (const { id } of await rpc<{ id: string }>('farm_stale_clients')) {
      const r = await fetch(`${url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers });
      if (r.ok) users++;
    }

    return Response.json({ files: files.length, jobs: jobs.length, users });
  } catch (err) {
    console.error(err);
    return Response.json({ error: 'clean-up failed' }, { status: 500 });
  }
});
