-- The free AI (docs/WORKFLOW.md §3.2, D17): each account's analyses per day, and the providers
-- paused after a 429. The Edge Function `ai` writes both with the project's secret key; a
-- browser can only read its own day's count.

create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The day in UTC: the count starts again at midnight UTC.
  day date not null,
  used integer not null default 0 check (used >= 0),
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

create policy "own usage: read" on public.ai_usage
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

-- Nothing here is about a person: which provider is out of quota, and until when.
create table public.ai_cooldowns (
  provider text primary key check (char_length(provider) between 1 and 40),
  until timestamptz not null
);

alter table public.ai_cooldowns enable row level security;
revoke all on public.ai_cooldowns from anon, authenticated;

-- Counts one analysis if the day still has room, in one statement, so two requests at once
-- can't both slip past the limit. Returns the new count, or null when the day is used up.
create function public.ai_take(p_user uuid, p_day date, p_limit integer)
returns integer
language sql
set search_path = ''
as $$
  insert into public.ai_usage as u (user_id, day, used)
  values (p_user, p_day, 1)
  on conflict (user_id, day) do update set used = u.used + 1 where u.used < p_limit
  returning used;
$$;

-- Gives one back when every provider failed.
create function public.ai_refund(p_user uuid, p_day date)
returns void
language sql
set search_path = ''
as $$
  update public.ai_usage set used = greatest(used - 1, 0)
  where user_id = p_user and day = p_day;
$$;

-- Pauses a provider until a time; a longer pause already there wins.
create function public.ai_pause(p_provider text, p_until timestamptz)
returns void
language sql
set search_path = ''
as $$
  insert into public.ai_cooldowns as c (provider, until)
  values (p_provider, p_until)
  on conflict (provider) do update set until = greatest(c.until, excluded.until);
$$;

-- Only the Edge Function (service role) may count, give back or pause.
revoke execute on function public.ai_take(uuid, date, integer) from public, anon, authenticated;
revoke execute on function public.ai_refund(uuid, date) from public, anon, authenticated;
revoke execute on function public.ai_pause(text, timestamptz) from public, anon, authenticated;
grant execute on function public.ai_take(uuid, date, integer) to service_role;
grant execute on function public.ai_refund(uuid, date) to service_role;
grant execute on function public.ai_pause(text, timestamptz) to service_role;
