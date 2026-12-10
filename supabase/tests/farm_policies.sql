-- The farm's row-level security, checked as each kind of caller (docs/phase7-plan.md, issue 2).
-- Runs against the real project inside one transaction that is always rolled back: the last
-- statement raises an error carrying the results, so nothing it adds survives. Every line of
-- the error should read "ok"; "FAIL" names what let someone through or kept someone out.
-- Run it with the Supabase MCP's execute_sql, or `psql -v ON_ERROR_STOP=1 -f`.

begin;

create temp table farm_check (n serial, what text, ok boolean);
create function pg_temp.as_user(uid uuid, anonymous boolean) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', anonymous)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_stranger() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;
create function pg_temp.check(what text, ok boolean) returns void language plpgsql as $$
begin
  execute 'reset role';
  insert into farm_check (what, ok) values (what, ok);
end $$;

-- An owner, a second owner, two anonymous clients.
insert into auth.users (id, aud, role, email, is_anonymous) values
  ('00000000-0000-4000-a000-000000000001', 'authenticated', 'authenticated', 'owner@farm.test', false),
  ('00000000-0000-4000-a000-000000000002', 'authenticated', 'authenticated', 'other@farm.test', false),
  ('00000000-0000-4000-a000-00000000000a', 'authenticated', 'authenticated', null, true),
  ('00000000-0000-4000-a000-00000000000b', 'authenticated', 'authenticated', null, true);

create function pg_temp.open_shop(slug text, open boolean) returns void language sql as $$
  insert into public.shops (slug, name, printer, prices, open)
  values (slug, 'Test shop', '{"nozzleMm":0.4}', '{"perKg":{"PLA":20}}', open);
$$;
create function pg_temp.send(shop uuid) returns uuid language sql as $$
  insert into public.jobs (shop_id, part_name, file_name, file_bytes, quantity, material,
    answers, pose, estimate, quote)
  values (shop, 'Hook', 'part.stl.gz', 1000, 1, 'PLA', '{}', '{}', '{}', '{}')
  returning id;
$$;

do $$
declare
  owner uuid := '00000000-0000-4000-a000-000000000001';
  other uuid := '00000000-0000-4000-a000-000000000002';
  a uuid := '00000000-0000-4000-a000-00000000000a';
  b uuid := '00000000-0000-4000-a000-00000000000b';
  shop uuid;
  closed uuid;
  job uuid;
  job2 uuid;
  job3 uuid;
  n integer;
  ok boolean;
  st text;
begin
  -- Shops ------------------------------------------------------------------------------------
  perform pg_temp.as_user(a, true);
  begin perform pg_temp.open_shop('anon-shop', true); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('an anonymous client cannot open a shop', ok);

  perform pg_temp.as_user(owner, false);
  begin perform pg_temp.open_shop('farm-test-shop', true); ok := true; exception when others then ok := false; end;
  perform pg_temp.check('an owner opens a shop', ok);
  select id into shop from public.shops where slug = 'farm-test-shop';

  perform pg_temp.as_user(owner, false);
  begin perform pg_temp.open_shop('farm-second', true); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('one shop per account', ok);

  perform pg_temp.as_user(other, false);
  begin perform pg_temp.open_shop('farm-test-shop', true); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a link name is taken once', ok);
  perform pg_temp.as_user(other, false);
  perform pg_temp.open_shop('farm-closed', false);
  execute 'reset role';
  select id into closed from public.shops where slug = 'farm-closed';

  perform pg_temp.as_user(other, false);
  update public.shops set name = 'Taken over' where id = shop;
  get diagnostics n = row_count;
  perform pg_temp.check('another owner cannot change a shop', n = 0);

  perform pg_temp.as_user(owner, false);
  begin update public.shops set owner = other where id = shop; ok := false; exception when others then ok := true; end;
  perform pg_temp.check('an owner cannot hand the shop to someone else', ok);

  perform pg_temp.as_stranger();
  select count(*) into n from public.shops where id in (shop, closed);
  perform pg_temp.check('a stranger reads an open shop, not a closed one', n = 1);

  -- Jobs -------------------------------------------------------------------------------------
  perform pg_temp.as_stranger();
  begin perform pg_temp.send(shop); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a stranger without a session cannot send', ok);

  perform pg_temp.as_user(a, true);
  begin job := pg_temp.send(shop); ok := job is not null; exception when others then ok := false; end;
  perform pg_temp.check('a client sends a job to an open shop', ok);

  perform pg_temp.as_user(a, true);
  begin perform pg_temp.send(closed); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('no job into a closed shop', ok);

  perform pg_temp.as_user(a, true);
  begin
    insert into public.jobs (shop_id, part_name, file_name, file_bytes, quantity, material,
      answers, pose, estimate, quote, status)
    values (shop, 'Hook', 'part.stl.gz', 1000, 1, 'PLA', '{}', '{}', '{}', '{}', 'accepted');
    ok := false;
  exception when others then ok := true; end;
  perform pg_temp.check('a client cannot send a job already accepted', ok);

  perform pg_temp.as_user(a, true);
  begin
    insert into public.jobs (shop_id, part_name, file_name, file_bytes, quantity, material,
      answers, pose, estimate, quote, final_price)
    values (shop, 'Hook', 'part.stl.gz', 1000, 1, 'PLA', '{}', '{}', '{}', '{}', 0.01);
    ok := false;
  exception when others then ok := true; end;
  perform pg_temp.check('a client cannot set the price', ok);

  perform pg_temp.as_user(b, true);
  select count(*) into n from public.jobs where id = job;
  perform pg_temp.check('another client cannot see the job', n = 0);

  perform pg_temp.as_user(owner, false);
  select count(*) into n from public.jobs where id = job;
  perform pg_temp.check('the shop sees the job', n = 1);

  perform pg_temp.as_user(other, false);
  select count(*) into n from public.jobs where id = job;
  perform pg_temp.check('another shop cannot see the job', n = 0);

  perform pg_temp.as_user(a, true);
  begin update public.jobs set status = 'done' where id = job; ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a client cannot change a job directly', ok);

  -- Moves ------------------------------------------------------------------------------------
  perform pg_temp.as_user(a, true);
  begin perform public.move_job(job, 'accepted', 1); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a client cannot accept its own job', ok);

  perform pg_temp.as_user(other, false);
  begin perform public.move_job(job, 'declined'); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('another shop cannot move the job', ok);

  perform pg_temp.as_user(owner, false);
  begin perform public.move_job(job, 'done'); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('the shop cannot skip from new to done', ok);

  perform pg_temp.as_user(owner, false);
  begin perform public.move_job(job, 'accepted'); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('accepting needs a price', ok);

  perform pg_temp.as_user(owner, false);
  begin
    perform public.move_job(job, 'accepted', 7.5, 'Ready on Friday');
    perform public.move_job(job, 'printing');
    perform public.move_job(job, 'done');
    ok := true;
  exception when others then ok := false; end;
  perform pg_temp.check('the shop takes the job from new to done', ok);

  perform pg_temp.as_user(a, true);
  select status into st from public.jobs where id = job;
  perform pg_temp.check('the client sees it done', st = 'done');

  perform pg_temp.as_user(a, true);
  begin perform public.withdraw_job(job); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a client cannot withdraw a job the shop has taken', ok);

  perform pg_temp.as_user(b, true);
  job2 := pg_temp.send(shop);
  perform pg_temp.as_user(a, true);
  begin perform public.withdraw_job(job2); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a client cannot withdraw another client''s job', ok);
  perform pg_temp.as_user(b, true);
  begin perform public.withdraw_job(job2); ok := true; exception when others then ok := false; end;
  perform pg_temp.check('a client withdraws its new job', ok);

  perform pg_temp.as_user(a, true);
  begin delete from public.jobs where id = job; get diagnostics n = row_count; ok := n = 0;
  exception when others then ok := true; end;
  perform pg_temp.check('a client cannot delete the job row', ok);

  perform pg_temp.as_stranger();
  begin perform public.move_job(job, 'collected'); ok := false; exception when others then ok := true; end;
  perform pg_temp.check('a stranger cannot call move_job', ok);

  -- Files ------------------------------------------------------------------------------------
  perform pg_temp.as_user(b, true);
  job2 := pg_temp.send(shop);
  begin
    insert into storage.objects (bucket_id, name) values ('jobs', shop || '/' || job2 || '/part.stl.gz');
    insert into storage.objects (bucket_id, name) values ('jobs', shop || '/' || job2 || '/picture.jpg');
    ok := true;
  exception when others then ok := false; end;
  perform pg_temp.check('a client uploads its part and picture', ok);

  perform pg_temp.as_user(b, true);
  begin
    insert into storage.objects (bucket_id, name) values ('jobs', shop || '/' || job2 || '/other.exe');
    ok := false;
  exception when others then ok := true; end;
  perform pg_temp.check('no other file name', ok);

  perform pg_temp.as_user(b, true);
  job3 := pg_temp.send(shop);
  perform pg_temp.as_user(a, true);
  begin
    insert into storage.objects (bucket_id, name) values ('jobs', shop || '/' || job3 || '/picture.jpg');
    ok := false;
  exception when others then ok := true; end;
  perform pg_temp.check('no upload into another client''s job', ok);

  perform pg_temp.as_user(b, true);
  begin
    insert into storage.objects (bucket_id, name) values ('jobs', shop || '/' || job || '/picture.jpg');
    ok := false;
  exception when others then ok := true; end;
  perform pg_temp.check('no upload into a job that is not new', ok);

  perform pg_temp.as_user(owner, false);
  select count(*) into n from storage.objects where bucket_id = 'jobs' and name like shop || '/' || job2 || '/%';
  perform pg_temp.check('the shop reads the job''s files', n = 2);

  perform pg_temp.as_user(a, true);
  select count(*) into n from storage.objects where bucket_id = 'jobs' and name like shop || '/' || job2 || '/%';
  perform pg_temp.check('another client cannot read them', n = 0);

  perform pg_temp.as_user(other, false);
  select count(*) into n from storage.objects where bucket_id = 'jobs' and name like shop || '/' || job2 || '/%';
  perform pg_temp.check('another shop cannot read them', n = 0);

  -- Limits -----------------------------------------------------------------------------------
  perform pg_temp.as_user(a, true);
  begin
    -- The client has sent one job; nine more are allowed today, the eleventh is not.
    for i in 1..9 loop perform pg_temp.send(shop); end loop;
    ok := true;
  exception when others then ok := false; end;
  perform pg_temp.check('ten jobs a day from one client', ok);
  perform pg_temp.as_user(a, true);
  begin perform pg_temp.send(shop); ok := false;
  exception when others then ok := sqlerrm = 'farm: client limit'; end;
  perform pg_temp.check('not eleven', ok);
end $$;

-- Always rolled back: the results travel in the error.
do $$
begin
  raise exception E'farm policy check\n%', (
    select string_agg(case when ok then 'ok   ' else 'FAIL ' end || what, E'\n' order by n)
    from farm_check
  );
end $$;
