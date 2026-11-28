-- PriceLife opt-in Web Push (David, Nov 22 2026, t294u).
-- Do NOT apply until David says OK. This file only defines schema and RPCs; it does not
-- set VAPID secrets, deploy the Edge Function, or enable cron.
--
-- Private schema "push" is not exposed by the Data API. Tables have RLS enabled with no
-- policies and no grants to anon/authenticated, so clients can never read or write them
-- directly. The only client entry points are public.push_subscribe, public.push_unsubscribe
-- and public.push_played_daily (security invoker wrappers around security-definer functions).
--
-- Identity: the client sends the existing per-device Showdown secret; we store only its
-- SHA-256. The push endpoint + p256dh/auth keys are required to deliver a notification.
-- Optional IANA time zone. last_daily_day is the America/New_York date of the last finished
-- Daily Run / Daily Ladder for this device's subscriptions — used only to skip the evening
-- "still open" nudge. It is not a play counter and is not analytics.
--
-- Sending is done by supabase/functions/push-dispatch (service_role). Schedule it after
-- the function and secrets are in place: see supabase/functions/push-dispatch/schedule.sql.

create schema if not exists push;
revoke all on schema push from public, anon, authenticated;
grant usage on schema push to postgres, service_role;

create table push.subscriptions (
  endpoint text primary key
    check (char_length(endpoint) >= 20 and char_length(endpoint) <= 2048 and endpoint like 'https://%'),
  device_hash bytea not null check (octet_length(device_hash) = 32),
  p256dh text not null check (char_length(p256dh) >= 20 and char_length(p256dh) <= 256),
  auth text not null check (char_length(auth) >= 8 and char_length(auth) <= 128),
  tz text check (tz is null or (char_length(tz) between 1 and 64)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_daily_day date,
  enabled boolean not null default true
);
create index push_subs_device_idx on push.subscriptions (device_hash);
create index push_subs_due_idx on push.subscriptions (enabled, last_daily_day);

create table push.dispatches (
  day date not null,
  kind text not null check (kind in ('morning', 'evening')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  sent int not null default 0,
  gone int not null default 0,
  failed int not null default 0,
  primary key (day, kind)
);

alter table push.subscriptions enable row level security;
alter table push.dispatches enable row level security;
revoke all on all tables in schema push from public, anon, authenticated;
grant all on all tables in schema push to service_role;

create function push.ny_today() returns date
language sql stable security definer set search_path = ''
as $$ select (timezone('America/New_York', now()))::date $$;

create function push.device_hash(p_secret text) returns bytea
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'bad_identity';
  end if;
  return extensions.digest(p_secret, 'sha256');
end $$;

create function push.subscribe(p_secret text, p_endpoint text, p_p256dh text, p_auth text, p_tz text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  h bytea;
  n int;
  tz text;
begin
  h := push.device_hash(p_secret);
  if p_endpoint is null or char_length(p_endpoint) < 20 or char_length(p_endpoint) > 2048 or p_endpoint not like 'https://%' then
    raise exception 'bad_endpoint';
  end if;
  if p_p256dh is null or char_length(p_p256dh) < 20 or char_length(p_p256dh) > 256 then
    raise exception 'bad_keys';
  end if;
  if p_auth is null or char_length(p_auth) < 8 or char_length(p_auth) > 128 then
    raise exception 'bad_keys';
  end if;
  tz := nullif(btrim(coalesce(p_tz, '')), '');
  if tz is not null and char_length(tz) > 64 then tz := null; end if;

  select count(*) into n from push.subscriptions
    where device_hash = h and endpoint <> p_endpoint;
  if n >= 8 then
    raise exception 'too_many';
  end if;

  insert into push.subscriptions (endpoint, device_hash, p256dh, auth, tz, enabled)
  values (p_endpoint, h, p_p256dh, p_auth, tz, true)
  on conflict (endpoint) do update set
    device_hash = excluded.device_hash,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    tz = excluded.tz,
    enabled = true,
    updated_at = now();

  return jsonb_build_object('ok', true);
end $$;

create function push.unsubscribe(p_secret text, p_endpoint text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  h bytea;
  n int;
begin
  h := push.device_hash(p_secret);
  if p_endpoint is null or btrim(p_endpoint) = '' then
    delete from push.subscriptions where device_hash = h;
  else
    delete from push.subscriptions where device_hash = h and endpoint = p_endpoint;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n);
end $$;

-- Only for opted-in subscriptions: mark today's Daily Run / Ladder as done so the evening nudge is skipped.
create function push.played_daily(p_secret text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  h bytea;
  n int;
  d date;
begin
  h := push.device_hash(p_secret);
  d := push.ny_today();
  update push.subscriptions set last_daily_day = d, updated_at = now()
    where device_hash = h and enabled;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'updated', n, 'day', d);
end $$;

-- service_role only: page of subscriptions due for a send.
create function push.due(p_kind text, p_after text default null, p_limit int default 200)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  today date := push.ny_today();
  lim int := least(greatest(coalesce(p_limit, 200), 1), 500);
  rows jsonb;
begin
  if p_kind not in ('morning', 'evening') then
    raise exception 'bad_kind';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth
    ) order by s.endpoint), '[]'::jsonb)
    into rows
  from (
    select endpoint, p256dh, auth
    from push.subscriptions
    where enabled
      and (p_after is null or endpoint > p_after)
      and (p_kind = 'morning' or last_daily_day is null or last_daily_day < today)
    order by endpoint
    limit lim
  ) s;
  return jsonb_build_object('day', today, 'kind', p_kind, 'subscriptions', rows);
end $$;

create function push.gone(p_endpoint text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if p_endpoint is null then return jsonb_build_object('ok', false); end if;
  delete from push.subscriptions where endpoint = p_endpoint;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n);
end $$;

-- Claim today's send (idempotent). status: 'ok' to proceed, 'done' if already finished, 'busy' if started recently.
create function push.dispatch_begin(p_kind text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  today date := push.ny_today();
  r push.dispatches;
begin
  if p_kind not in ('morning', 'evening') then
    raise exception 'bad_kind';
  end if;
  insert into push.dispatches (day, kind) values (today, p_kind)
  on conflict (day, kind) do nothing;
  select * into r from push.dispatches where day = today and kind = p_kind;
  if r.finished_at is not null then
    return jsonb_build_object('status', 'done', 'day', today, 'kind', p_kind, 'sent', r.sent);
  end if;
  if r.started_at < now() - interval '10 minutes' then
    -- a previous attempt looks stuck: let this one retry
    update push.dispatches set started_at = now() where day = today and kind = p_kind;
    return jsonb_build_object('status', 'ok', 'day', today, 'kind', p_kind, 'retry', true);
  end if;
  if r.started_at < now() - interval '2 seconds' and r.sent = 0 and r.failed = 0 and r.gone = 0 then
    -- first claim won the insert; anyone else arriving a moment later is a duplicate
    return jsonb_build_object('status', 'ok', 'day', today, 'kind', p_kind);
  end if;
  -- just inserted (this call) or a concurrent run
  if r.started_at >= now() - interval '2 seconds' and r.sent = 0 then
    return jsonb_build_object('status', 'ok', 'day', today, 'kind', p_kind);
  end if;
  return jsonb_build_object('status', 'busy', 'day', today, 'kind', p_kind);
end $$;

create function push.dispatch_finish(p_kind text, p_sent int default 0, p_gone int default 0, p_failed int default 0)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare today date := push.ny_today();
begin
  if p_kind not in ('morning', 'evening') then
    raise exception 'bad_kind';
  end if;
  update push.dispatches
     set finished_at = now(),
         sent = greatest(coalesce(p_sent, 0), 0),
         gone = greatest(coalesce(p_gone, 0), 0),
         failed = greatest(coalesce(p_failed, 0), 0)
   where day = today and kind = p_kind;
  return jsonb_build_object('ok', true, 'day', today, 'kind', p_kind);
end $$;

revoke all on all functions in schema push from public, anon, authenticated;
grant execute on function
  push.subscribe(text, text, text, text, text),
  push.unsubscribe(text, text),
  push.played_daily(text)
to anon, authenticated;
grant execute on function
  push.due(text, text, int),
  push.gone(text),
  push.dispatch_begin(text),
  push.dispatch_finish(text, int, int, int),
  push.ny_today()
to service_role;

-- ---------- public wrappers (the only PostgREST entry points) ----------
create function public.push_subscribe(p_secret text, p_endpoint text, p_p256dh text, p_auth text, p_tz text default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.subscribe(p_secret, p_endpoint, p_p256dh, p_auth, p_tz) $$;

create function public.push_unsubscribe(p_secret text, p_endpoint text default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.unsubscribe(p_secret, p_endpoint) $$;

create function public.push_played_daily(p_secret text)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.played_daily(p_secret) $$;

create function public.push_due(p_kind text, p_after text default null, p_limit int default 200)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.due(p_kind, p_after, p_limit) $$;

create function public.push_gone(p_endpoint text)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.gone(p_endpoint) $$;

create function public.push_dispatch_begin(p_kind text)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.dispatch_begin(p_kind) $$;

create function public.push_dispatch_finish(p_kind text, p_sent int default 0, p_gone int default 0, p_failed int default 0)
returns jsonb language sql security invoker set search_path = ''
as $$ select push.dispatch_finish(p_kind, p_sent, p_gone, p_failed) $$;

revoke all on function
  public.push_subscribe(text, text, text, text, text),
  public.push_unsubscribe(text, text),
  public.push_played_daily(text),
  public.push_due(text, text, int),
  public.push_gone(text),
  public.push_dispatch_begin(text),
  public.push_dispatch_finish(text, int, int, int)
from public;

grant execute on function
  public.push_subscribe(text, text, text, text, text),
  public.push_unsubscribe(text, text),
  public.push_played_daily(text)
to anon, authenticated;

grant execute on function
  public.push_due(text, text, int),
  public.push_gone(text),
  public.push_dispatch_begin(text),
  public.push_dispatch_finish(text, int, int, int)
to service_role;
