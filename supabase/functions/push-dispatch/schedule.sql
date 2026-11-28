-- PriceLife push: hourly cron for push-dispatch. APPLIED on live 2026-11-22 (job pricelife-push-hourly).
-- The function no-ops except at 10:00 and 20:00 America/New_York.
-- The bearer secret is read from Supabase Vault (name PUSH_CRON_SECRET) at run time, so no secret
-- is stored in this file or in cron.job. Requires migration 20261123020000_push_vault_config.sql
-- (pg_cron, pg_net, public.push_config) and the Vault secrets described in docs/PUSH.md.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('pricelife-push-hourly') where exists (
  select 1 from cron.job where jobname = 'pricelife-push-hourly'
);

select cron.schedule(
  'pricelife-push-hourly',
  '5 * * * *',  -- 5 minutes past every hour (covers 10:05 and 20:05 Eastern, including DST)
  $c$
  select net.http_post(
    url := 'https://gsbijqcjykwrrwqmeevp.supabase.co/functions/v1/push-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'PUSH_CRON_SECRET' limit 1)
    ),
    body := jsonb_build_object('kind', 'auto')
  );
  $c$
);
