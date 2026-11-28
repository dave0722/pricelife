-- PriceLife push: read the push-dispatch secrets from Supabase Vault.
-- Used because Edge Function secrets could not be set from the build box (no CLI/token).
-- The Edge Function prefers Deno.env secrets if they are ever set; otherwise it calls this RPC
-- with the auto-provided service role key. Values live only in vault.secrets (encrypted at rest);
-- nothing secret is in this file.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.push_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name in ('VAPID_PRIVATE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_SUBJECT', 'PUSH_CRON_SECRET');
$$;

revoke all on function public.push_config() from public, anon, authenticated;
grant execute on function public.push_config() to service_role;
