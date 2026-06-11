create table if not exists public.mystery_games (
  code text primary key,
  state jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.mystery_games enable row level security;

drop policy if exists "Anyone can read mystery games" on public.mystery_games;
drop policy if exists "Anyone can insert mystery games" on public.mystery_games;
drop policy if exists "Anyone can update mystery games" on public.mystery_games;

create policy "Anyone can read mystery games"
on public.mystery_games for select using (true);

create policy "Anyone can insert mystery games"
on public.mystery_games for insert with check (true);

create policy "Anyone can update mystery games"
on public.mystery_games for update using (true) with check (true);

do $$
begin
  begin
    alter publication supabase_realtime add table public.mystery_games;
  exception
    when duplicate_object then null;
  end;
end $$;
