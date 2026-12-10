-- Farm mode (docs/phase7-plan.md, D18): a print shop's settings, the jobs its clients send
-- through its link, and the private bucket their files go to. Clients have no account: they
-- send with an anonymous Supabase session, so they are `authenticated` with `is_anonymous`.
-- Row-level security keeps every shop and every client apart; statuses change only through
-- move_job (the shop) and withdraw_job (the client), the same moves as packages/farm/status.ts.

-- --- Shops --------------------------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  -- One shop per account in v0.
  owner uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  -- The link, #s=<slug>: as SLUG in packages/farm/src/shop.ts.
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  note text not null default '' check (char_length(note) <= 500),
  currency text not null default 'EUR' check (currency in ('EUR', 'USD', 'GBP', 'BRL')),
  printer jsonb not null check (jsonb_typeof(printer) = 'object' and pg_column_size(printer) <= 4096),
  prices jsonb not null check (jsonb_typeof(prices) = 'object' and pg_column_size(prices) <= 4096),
  open boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --- Jobs ---------------------------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  client uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'new' check (
    status in ('new', 'accepted', 'printing', 'done', 'collected', 'declined', 'withdrawn')
  ),
  part_name text not null check (char_length(part_name) between 1 and 120),
  -- The client's file, gzipped, at jobs/<shop_id>/<id>/<file_name>; a picture beside it.
  file_name text not null check (file_name ~ '^part\.(stl|obj|3mf)\.gz$'),
  file_bytes integer not null check (file_bytes between 1 and 52428800),
  quantity integer not null check (quantity between 1 and 100),
  material text not null check (char_length(material) between 1 and 20),
  -- What the client answered, the pose they saw, the estimate and the quote, as the app made them.
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 16384),
  pose jsonb not null check (jsonb_typeof(pose) = 'object' and pg_column_size(pose) <= 4096),
  estimate jsonb not null check (jsonb_typeof(estimate) = 'object' and pg_column_size(estimate) <= 8192),
  quote jsonb not null check (jsonb_typeof(quote) = 'object' and pg_column_size(quote) <= 4096),
  note text not null default '' check (char_length(note) <= 1000),
  contact text check (contact is null or char_length(contact) between 3 and 254),
  -- Set by the shop when it accepts.
  final_price numeric(10, 2) check (final_price is null or final_price >= 0),
  shop_note text not null default '' check (char_length(shop_note) <= 500),
  created_at timestamptz not null default now(),
  status_at timestamptz not null default now()
);

create index jobs_shop_created on public.jobs (shop_id, created_at desc);
create index jobs_client_created on public.jobs (client, created_at desc);

-- --- Helpers ------------------------------------------------------------------------------------

-- Whether the caller owns a shop. Security definer, so the jobs' and the files' policies can ask
-- it without going through the shops' own policy (which asks about jobs: no recursion).
create function public.farm_owns_shop(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.shops where id = p_shop and owner = (select auth.uid()));
$$;

-- An anonymous session (a shop's client) can't open a shop.
create function public.farm_is_anonymous()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

create function public.farm_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger shops_touch before update on public.shops
  for each row execute function public.farm_touch();

-- At most 10 jobs a day from one client and 100 new jobs a day into one shop. Security definer,
-- to count the jobs the client can't see; one lock per shop, so two sends at once can't both
-- slip past the limit.
create function public.farm_job_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('farm:' || new.shop_id::text));
  if (select count(*) from public.jobs
      where client = new.client and created_at > now() - interval '1 day') >= 10 then
    raise exception 'farm: client limit' using errcode = 'P0001', hint = 'client_limit';
  end if;
  if (select count(*) from public.jobs
      where shop_id = new.shop_id and created_at > now() - interval '1 day') >= 100 then
    raise exception 'farm: shop limit' using errcode = 'P0001', hint = 'shop_limit';
  end if;
  return new;
end;
$$;

create trigger jobs_limits before insert on public.jobs
  for each row execute function public.farm_job_limits();

-- --- Policies -----------------------------------------------------------------------------------

alter table public.shops enable row level security;
alter table public.jobs enable row level security;

-- An open shop is public: its prices are, since the quote is worked out in the client's browser.
-- A closed one stays readable by its owner and by clients who have sent it a job.
create policy "shops: read" on public.shops
  for select to anon, authenticated
  using (
    open
    or owner = (select auth.uid())
    or exists (
      select 1 from public.jobs j where j.shop_id = shops.id and j.client = (select auth.uid())
    )
  );

create policy "shops: open one" on public.shops
  for insert to authenticated
  with check (owner = (select auth.uid()) and not (select public.farm_is_anonymous()));

create policy "shops: change own" on public.shops
  for update to authenticated
  using (owner = (select auth.uid()) and not (select public.farm_is_anonymous()))
  with check (owner = (select auth.uid()));

create policy "shops: close own" on public.shops
  for delete to authenticated using (owner = (select auth.uid()));

create policy "jobs: read own or the shop's" on public.jobs
  for select to authenticated
  using (client = (select auth.uid()) or (select public.farm_owns_shop(shop_id)));

-- A client sends a new job to an open shop; nothing the shop sets can come with it.
create policy "jobs: send" on public.jobs
  for insert to authenticated
  with check (
    client = (select auth.uid())
    and status = 'new'
    and final_price is null
    and shop_note = ''
    and exists (select 1 from public.shops s where s.id = shop_id and s.open)
  );

create policy "jobs: the shop deletes" on public.jobs
  for delete to authenticated using ((select public.farm_owns_shop(shop_id)));

revoke all on public.shops from anon, authenticated;
grant select on public.shops to anon, authenticated;
grant insert (slug, name, note, currency, printer, prices, open) on public.shops to authenticated;
grant update (slug, name, note, currency, printer, prices, open) on public.shops to authenticated;
grant delete on public.shops to authenticated;

revoke all on public.jobs from anon, authenticated;
grant select, delete on public.jobs to authenticated;
grant insert (
  shop_id, part_name, file_name, file_bytes, quantity, material, answers, pose, estimate, quote,
  note, contact
) on public.jobs to authenticated;

-- --- Moving a job -------------------------------------------------------------------------------

-- The shop moves a job (packages/farm/src/status.ts, SHOP_MOVES). Accepting a new job needs
-- its price; a note, when given, replaces the last one.
create function public.move_job(
  p_job uuid,
  p_status text,
  p_price numeric default null,
  p_note text default null
)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_job for update;
  if not found or not public.farm_owns_shop(j.shop_id) then
    raise exception 'farm: no such job' using errcode = 'P0002';
  end if;
  if (j.status, p_status) not in (
    ('new', 'accepted'), ('new', 'declined'),
    ('accepted', 'printing'), ('accepted', 'declined'),
    ('printing', 'done'), ('printing', 'accepted'),
    ('done', 'collected'), ('done', 'printing')
  ) then
    raise exception 'farm: cannot move a job from % to %', j.status, p_status
      using errcode = '22023', hint = 'bad_move';
  end if;
  if j.status = 'new' and p_status = 'accepted' and (p_price is null or p_price < 0) then
    raise exception 'farm: accepting a job needs its price' using errcode = '22023', hint = 'price';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'farm: note too long' using errcode = '22023', hint = 'note';
  end if;
  update public.jobs set
    status = p_status,
    status_at = now(),
    final_price = coalesce(p_price, final_price),
    shop_note = coalesce(p_note, shop_note)
  where id = p_job
  returning * into j;
  return j;
end;
$$;

-- The client withdraws a job the shop hasn't taken yet.
create function public.withdraw_job(p_job uuid)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs;
begin
  update public.jobs set status = 'withdrawn', status_at = now()
  where id = p_job and client = (select auth.uid()) and status = 'new'
  returning * into j;
  if not found then
    raise exception 'farm: cannot withdraw this job' using errcode = '22023', hint = 'bad_move';
  end if;
  return j;
end;
$$;

revoke execute on function public.move_job(uuid, text, numeric, text) from public, anon;
revoke execute on function public.withdraw_job(uuid) from public, anon;
revoke execute on function public.farm_owns_shop(uuid) from public, anon;
grant execute on function public.move_job(uuid, text, numeric, text) to authenticated;
grant execute on function public.withdraw_job(uuid) to authenticated;
grant execute on function public.farm_owns_shop(uuid) to authenticated;

-- --- Files --------------------------------------------------------------------------------------

-- Private, 50 MB a file (the free plan's ceiling), gzipped parts and JPEG pictures only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jobs', 'jobs', false, 52428800, array['application/gzip', 'image/jpeg'])
on conflict (id) do nothing;

-- jobs/<shop_id>/<job_id>/<file>: the job's client uploads its part and picture while the job
-- is new; the client and the shop read them; the shop deletes them, and the client too until
-- the shop has taken the job.
create policy "job files: upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'jobs'
    and exists (
      select 1 from public.jobs j
      where j.id::text = (storage.foldername(name))[2]
        and j.shop_id::text = (storage.foldername(name))[1]
        and j.client = (select auth.uid())
        and j.status = 'new'
        and storage.filename(name) in (j.file_name, 'picture.jpg')
    )
  );

create policy "job files: read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'jobs'
    and exists (
      select 1 from public.jobs j
      where j.id::text = (storage.foldername(name))[2]
        and j.shop_id::text = (storage.foldername(name))[1]
    )
  );

create policy "job files: delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'jobs'
    and exists (
      select 1 from public.jobs j
      where j.id::text = (storage.foldername(name))[2]
        and j.shop_id::text = (storage.foldername(name))[1]
        and (
          public.farm_owns_shop(j.shop_id)
          or (j.client = (select auth.uid()) and j.status in ('new', 'withdrawn'))
        )
    )
  );
