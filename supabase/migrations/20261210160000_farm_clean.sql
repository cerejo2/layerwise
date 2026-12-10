-- Farm mode's clean-up (docs/phase7-plan.md, D18): once a day, the farm-clean Edge Function
-- deletes the files of jobs closed more than 30 days ago (through the Storage API: Supabase
-- advises against deleting storage rows in SQL), then those jobs, files left without a job (a
-- shop deleted with its jobs), and anonymous users older than 30 days with nothing left.
-- These functions only say what is due; only the service role (the Edge Function) may ask.

-- The files to delete: those of jobs closed (collected, declined, withdrawn) over 30 days ago,
-- and those whose job is gone.
create function public.farm_due_files()
returns table (path text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  left join public.jobs j
    on j.id::text = (storage.foldername(o.name))[2]
   and j.shop_id::text = (storage.foldername(o.name))[1]
  where o.bucket_id = 'jobs'
    and (
      j.id is null
      or (j.status in ('collected', 'declined', 'withdrawn')
          and j.status_at < now() - interval '30 days')
    )
  limit 1000;
$$;

-- The jobs to delete once their files are gone.
create function public.farm_due_jobs()
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select j.id from public.jobs j
  where j.status in ('collected', 'declined', 'withdrawn')
    and j.status_at < now() - interval '30 days'
    and not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'jobs' and (storage.foldername(o.name))[2] = j.id::text
    )
  limit 1000;
$$;

-- Anonymous users (shops' clients) older than 30 days with no job and no shop left. Supabase
-- doesn't remove them by itself.
create function public.farm_stale_clients()
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users u
  where u.is_anonymous
    and u.created_at < now() - interval '30 days'
    and not exists (select 1 from public.jobs j where j.client = u.id)
    and not exists (select 1 from public.shops s where s.owner = u.id)
  limit 500;
$$;

revoke execute on function public.farm_due_files() from public, anon, authenticated;
revoke execute on function public.farm_due_jobs() from public, anon, authenticated;
revoke execute on function public.farm_stale_clients() from public, anon, authenticated;
grant execute on function public.farm_due_files() to service_role;
grant execute on function public.farm_due_jobs() to service_role;
grant execute on function public.farm_stale_clients() to service_role;

-- Once a day at 03:17 UTC. The function needs no key: it only deletes what is already due, so a
-- call from anyone else just runs the clean-up early.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'farm-clean',
  '17 3 * * *',
  $$ select net.http_post(
       url := 'https://wpxzxobwkuydvpvlfghw.supabase.co/functions/v1/farm-clean',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb
     ) $$
);
