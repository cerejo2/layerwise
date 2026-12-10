-- The shops' read policy asked about jobs for every caller, and a visitor without a session
-- (`anon`) may not read jobs at all, so reading even an open shop failed for them
-- (supabase/tests/farm_policies.sql found it). Two policies instead: a visitor reads open shops;
-- a signed-in caller also reads their own shop and the shops they have sent a job to.

drop policy "shops: read" on public.shops;

create policy "shops: read open" on public.shops
  for select to anon
  using (open);

create policy "shops: read" on public.shops
  for select to authenticated
  using (
    open
    or owner = (select auth.uid())
    or exists (
      select 1 from public.jobs j where j.shop_id = shops.id and j.client = (select auth.uid())
    )
  );
