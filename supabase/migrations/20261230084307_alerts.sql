-- Phones and computers that asked for alerts. Only real push services are accepted as addresses.
create table public.push_devices (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  tz text not null check (length(tz) < 60),
  league_id text not null check (league_id ~ '^\d{1,30}$'),
  sleeper_user_id text not null check (sleeper_user_id ~ '^\d{1,30}$'),
  expected jsonb not null default '{}',
  seen_at timestamptz not null default now()
);
create index push_devices_user on public.push_devices (user_id);

-- What was sent, so nothing is sent twice.
create table public.sent_alerts (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}',
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- Keys only the server job may read.
create table public.server_secrets (name text primary key, value jsonb not null);
insert into public.server_secrets values ('cron_key', to_jsonb(encode(extensions.gen_random_bytes(32), 'hex')));

alter table public.push_devices enable row level security;
alter table public.sent_alerts enable row level security;
alter table public.server_secrets enable row level security;
revoke all on public.push_devices, public.sent_alerts, public.server_secrets from anon, authenticated;
grant select, insert, update, delete on public.push_devices to authenticated;
grant select on public.sent_alerts to authenticated;
grant select, insert, update, delete on public.push_devices, public.sent_alerts, public.entries to service_role;
grant select, insert on public.server_secrets to service_role;

create policy "read own" on public.push_devices for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own" on public.push_devices for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own" on public.push_devices for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "remove own" on public.push_devices for delete to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.sent_alerts for select to authenticated using ((select auth.uid()) = user_id);

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
