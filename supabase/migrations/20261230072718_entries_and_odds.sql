-- What the user tapped (locks, passes, lineups seen before tip-off), one row per fact so two devices can merge.
create table public.entries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  league_id text not null,
  season text not null,
  week smallint not null,
  key text not null check (length(key) <= 80),
  value jsonb, -- null means removed
  changed_at timestamptz not null,
  primary key (user_id, league_id, season, week, key)
);

-- The app's own odds over time, to check later how good they were.
create table public.odds (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  league_id text not null,
  season text not null,
  week smallint not null,
  at timestamptz not null default now(),
  win real not null check (win between 0 and 1),
  me real not null,
  opp real not null,
  primary key (user_id, league_id, season, week, at)
);

-- A device that was offline must not overwrite something newer.
create function public.keep_newest() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.changed_at <= old.changed_at then return null; end if;
  return new;
end $$;
revoke execute on function public.keep_newest() from public, anon, authenticated;
create trigger keep_newest before update on public.entries for each row execute function public.keep_newest();

alter table public.entries enable row level security;
alter table public.odds enable row level security;
revoke all on public.entries, public.odds from anon, authenticated;
grant select, insert, update on public.entries to authenticated;
grant select, insert on public.odds to authenticated;

create policy "read own" on public.entries for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own" on public.entries for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own" on public.entries for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "read own" on public.odds for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own" on public.odds for insert to authenticated with check ((select auth.uid()) = user_id);
