create table if not exists public.mystery_games (
  code text primary key,
  state jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.mystery_games enable row level security;

drop policy if exists "read games" on public.mystery_games;
drop policy if exists "insert games" on public.mystery_games;
drop policy if exists "update games" on public.mystery_games;

create policy "read games" on public.mystery_games for select using (true);
create policy "insert games" on public.mystery_games for insert with check (true);
create policy "update games" on public.mystery_games for update using (true) with check (true);

alter publication supabase_realtime add table public.mystery_games;
