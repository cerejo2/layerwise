-- Sending a job asked the shops' read policy whether the shop was open, and that policy asks
-- about jobs: Postgres stops at the loop (infinite recursion in the jobs policy), so no job could
-- be sent (supabase/tests/farm_policies.sql found it). Whether a shop is open is now asked
-- through a security definer function, which reads shops without their policies.

create function public.farm_shop_open(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.shops where id = p_shop and open);
$$;

revoke execute on function public.farm_shop_open(uuid) from public, anon;
grant execute on function public.farm_shop_open(uuid) to authenticated;

drop policy "jobs: send" on public.jobs;

create policy "jobs: send" on public.jobs
  for insert to authenticated
  with check (
    client = (select auth.uid())
    and status = 'new'
    and final_price is null
    and shop_note = ''
    and (select public.farm_shop_open(shop_id))
  );
