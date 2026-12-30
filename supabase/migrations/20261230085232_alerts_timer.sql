-- Runs the alerts job every ten minutes. The key is read when it runs, so it never appears here.
select cron.schedule('alerts', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://ccjaexuryncmbwealxug.supabase.co/functions/v1/alerts',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select value #>> '{}' from public.server_secrets where name = 'cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 90000
  )
$$);
