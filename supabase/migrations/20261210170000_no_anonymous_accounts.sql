-- With anonymous sign-ins on (farm mode's clients, D18), anyone can get a session without an
-- email, as many as Supabase's rate limit allows. Those sessions are for sending jobs only:
-- the free AI's daily count and the connector's parts are for accounts (D11, D17).

-- The free AI: an anonymous user gets no analyses. The count returns nothing, which the Edge
-- Function reads as "none left today". Security definer, to read auth.users; still callable
-- only by the service role (the grants below stay as they were).
create or replace function public.ai_take(p_user uuid, p_day date, p_limit integer)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.ai_usage as u (user_id, day, used)
  select p_user, p_day, 1
  where not exists (select 1 from auth.users a where a.id = p_user and a.is_anonymous)
  on conflict (user_id, day) do update set used = u.used + 1 where u.used < p_limit
  returning used;
$$;

revoke execute on function public.ai_take(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.ai_take(uuid, date, integer) to service_role;

-- The connector's parts: not for anonymous sessions.
create policy "parts: accounts only" on public.parts
  as restrictive
  for all
  to authenticated
  using (not (select public.farm_is_anonymous()))
  with check (not (select public.farm_is_anonymous()));
