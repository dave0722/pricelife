-- PriceLife anonymous player counter (David, Nov 20 2026).
-- Private schema "analytics" is NOT exposed by the Data API. Tables have RLS enabled with no policies
-- and no grants, so clients can never read or write them directly. The only client entry point is
-- public.pl_checkin (security invoker), which calls analytics.checkin (security definer).
-- Identity: the client sends SHA-256 (hex) of the existing per-device Showdown secret; we store only
-- that hash. No names, no IP addresses, no PII.
--
-- Sizing (Supabase free plan, 500 MB database): each devices row is ~80 bytes, each daily row ~50 bytes.
-- 10,000 players x 400 days of activity is on the order of tens of MB, well under 500 MB for years at
-- "thousands of users." Devices are kept (tiny). To trim activity history if it ever grows large:
--   select analytics.cleanup(400);  -- deletes daily rows older than 400 America/New_York days

create schema if not exists analytics;
revoke all on schema analytics from public;

create table analytics.devices (
  device_hash bytea primary key check (octet_length(device_hash) = 32),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  platform text not null default 'unknown' check (platform in ('pwa', 'browser', 'android', 'ios', 'unknown'))
);

-- One row per device per America/New_York calendar day they checked in.
create table analytics.daily (
  device_hash bytea not null references analytics.devices(device_hash) on delete cascade,
  day date not null,
  daily_run_done boolean not null default false,
  practice_count smallint not null default 0 check (practice_count >= 0 and practice_count <= 50),
  showdown boolean not null default false,
  primary key (device_hash, day)
);
create index daily_day_idx on analytics.daily (day);

alter table analytics.devices enable row level security;
alter table analytics.daily enable row level security;
revoke all on all tables in schema analytics from public, anon, authenticated;

-- Owner / dashboard / MCP can read stats; anon and authenticated cannot.
grant usage on schema analytics to postgres, service_role;
grant select on all tables in schema analytics to service_role;

create function analytics.checkin(p_device_hash text, p_event text, p_platform text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
  v_platform text;
  v_event text;
  v_day date;
  v_last timestamptz;
begin
  if p_device_hash is null or p_device_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'bad_identity';
  end if;
  v_hash := decode(p_device_hash, 'hex');
  v_event := lower(coalesce(p_event, ''));
  if v_event not in ('open', 'daily_run', 'practice', 'showdown') then
    raise exception 'bad_event';
  end if;
  v_platform := case lower(coalesce(p_platform, 'unknown'))
    when 'pwa' then 'pwa'
    when 'browser' then 'browser'
    when 'android' then 'android'
    when 'ios' then 'ios'
    else 'unknown'
  end;
  v_day := (timezone('America/New_York', now()))::date;

  -- Rate limit idle "open" pings so a foreground tab does not write every focus.
  select last_seen into v_last from analytics.devices where device_hash = v_hash;
  if found and v_event = 'open' and v_last > now() - interval '15 seconds' then
    return jsonb_build_object('ok', true);
  end if;

  insert into analytics.devices (device_hash, platform)
  values (v_hash, v_platform)
  on conflict (device_hash) do update
    set last_seen = now(),
        platform = excluded.platform;

  insert into analytics.daily (device_hash, day, daily_run_done, practice_count, showdown)
  values (
    v_hash,
    v_day,
    v_event = 'daily_run',
    case when v_event = 'practice' then 1 else 0 end,
    v_event = 'showdown'
  )
  on conflict (device_hash, day) do update
    set daily_run_done = analytics.daily.daily_run_done or excluded.daily_run_done,
        showdown = analytics.daily.showdown or excluded.showdown,
        practice_count = least(50, analytics.daily.practice_count + excluded.practice_count);

  return jsonb_build_object('ok', true);
end $$;

revoke all on function analytics.checkin(text, text, text) from public;
grant execute on function analytics.checkin(text, text, text) to anon, authenticated;
grant usage on schema analytics to anon, authenticated;

-- Daily stats for the operator (MCP / SQL editor / service_role). Not callable by anon.
-- Calendar days are America/New_York. "7d" includes today (today-6 .. today).
create view analytics.v_stats with (security_invoker = true) as
with d as (
  select (timezone('America/New_York', now()))::date as today
)
select
  now() as as_of,
  'America/New_York'::text as timezone,
  (select count(*) from analytics.devices) as total_players,
  (select count(*) from analytics.devices, d
    where (timezone('America/New_York', first_seen))::date = d.today) as new_today,
  (select count(*) from analytics.devices, d
    where (timezone('America/New_York', first_seen))::date > d.today - 7) as new_7d,
  (select count(*) from analytics.daily, d where day = d.today) as dau_today,
  (select count(*) from analytics.daily, d where day = d.today - 1) as dau_yesterday,
  (select round(count(*)::numeric / 7, 2) from analytics.daily, d
    where day > d.today - 7 and day <= d.today) as dau_7d_avg,
  (select count(*) from analytics.daily, d where day = d.today and daily_run_done) as daily_runs_today,
  (select count(*) from analytics.daily, d where day = d.today and showdown) as showdown_players_today,
  (select count(distinct device_hash) from analytics.daily where showdown) as showdown_players_total,
  (select count(*) from showdown.matches, d
    where status in ('live', 'done')
      and (timezone('America/New_York', coalesce(start_at, created_at)))::date = d.today) as showdown_matches_today,
  (select count(*) from showdown.matches where status in ('live', 'done')) as showdown_matches_total;

revoke all on analytics.v_stats from public, anon, authenticated;
grant select on analytics.v_stats to service_role;

create function analytics.stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(v) from analytics.v_stats v;
$$;

revoke all on function analytics.stats() from public, anon, authenticated;
grant execute on function analytics.stats() to service_role;

-- Deletes daily activity older than p_keep_days (minimum 30). Does not delete devices.
create function analytics.cleanup(p_keep_days int default 400)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  if p_keep_days is null or p_keep_days < 30 then
    p_keep_days := 30;
  end if;
  delete from analytics.daily
  where day < (timezone('America/New_York', now()))::date - p_keep_days;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function analytics.cleanup(int) from public, anon, authenticated;
grant execute on function analytics.cleanup(int) to service_role;

-- Public wrapper: the only PostgREST entry point.
create function public.pl_checkin(p_device_hash text, p_event text, p_platform text default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select analytics.checkin(p_device_hash, p_event, p_platform);
$$;

revoke all on function public.pl_checkin(text, text, text) from public;
grant execute on function public.pl_checkin(text, text, text) to anon, authenticated;
