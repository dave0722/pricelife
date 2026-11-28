-- Allow an anonymous "share" check-in event (no score text, no PII). Counts how often a device
-- shared a result. Recreates analytics.checkin and analytics.v_stats to accept and report it.

alter table analytics.daily
  add column if not exists share_count smallint not null default 0;

alter table analytics.daily
  drop constraint if exists daily_share_count_check;

alter table analytics.daily
  add constraint daily_share_count_check check (share_count >= 0 and share_count <= 100);

create or replace function analytics.checkin(p_device_hash text, p_event text, p_platform text default null)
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
  if v_event not in ('open', 'daily_run', 'practice', 'showdown', 'share') then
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

  insert into analytics.daily (device_hash, day, daily_run_done, practice_count, showdown, share_count)
  values (
    v_hash,
    v_day,
    v_event = 'daily_run',
    case when v_event = 'practice' then 1 else 0 end,
    v_event = 'showdown',
    case when v_event = 'share' then 1 else 0 end
  )
  on conflict (device_hash, day) do update
    set daily_run_done = analytics.daily.daily_run_done or excluded.daily_run_done,
        showdown = analytics.daily.showdown or excluded.showdown,
        practice_count = least(50, analytics.daily.practice_count + excluded.practice_count),
        share_count = least(100, analytics.daily.share_count + excluded.share_count);

  return jsonb_build_object('ok', true);
end $$;

revoke all on function analytics.checkin(text, text, text) from public;
grant execute on function analytics.checkin(text, text, text) to anon, authenticated;

create or replace view analytics.v_stats with (security_invoker = true) as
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
  (select count(*) from showdown.matches where status in ('live', 'done')) as showdown_matches_total,
  (select coalesce(sum(share_count), 0) from analytics.daily, d where day = d.today) as shares_today;

revoke all on analytics.v_stats from public, anon, authenticated;
grant select on analytics.v_stats to service_role;
