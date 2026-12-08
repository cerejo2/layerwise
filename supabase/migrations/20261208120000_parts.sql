-- The parts Claude makes through the connector (docs/WORKFLOW.md §3.5). A row is a recipe,
-- never a mesh: the part is rebuilt from it in the app or in the connector.
create table public.parts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  recipe jsonb not null check (pg_column_size(recipe) <= 65536),
  created_at timestamptz not null default now()
);

create index parts_user_created on public.parts (user_id, created_at desc);

-- Each account sees, adds and deletes only its own parts. The connector calls PostgREST with
-- the user's own token, so these policies are what keeps accounts apart.
alter table public.parts enable row level security;

create policy "own parts: read" on public.parts
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "own parts: add" on public.parts
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "own parts: delete" on public.parts
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.parts from anon;
grant select, insert, delete on public.parts to authenticated;
