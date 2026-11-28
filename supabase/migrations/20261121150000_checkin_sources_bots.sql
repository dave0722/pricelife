-- PriceLife traffic sources + bot/test filtering for the anonymous player counter (David, Nov 21 2026).
-- ADDITIVE and backward-compatible: new nullable columns, a new RPC (pl_checkin2), new views, and new
-- columns appended to analytics.v_stats. The existing pl_checkin(text,text,text) keeps working for
-- clients already in the wild, and now also flags bots/tests from request headers (never stored).
--
-- Stored per device (first touch only): a source bucket, the referrer DOMAIN (no path/query),
-- short utm_source/medium/campaign and ref tags, and bot/test reason tags. No IP, no full user agent,
-- no cookies. Devices first seen before this migration have tracked_at = null ("before tracking").

alter table analytics.devices add column if not exists tracked_at timestamptz;
alter table analytics.devices add column if not exists source text;
alter table analytics.devices add column if not exists ref_domain text;
alter table analytics.devices add column if not exists utm_source text;
alter table analytics.devices add column if not exists utm_medium text;
alter table analytics.devices add column if not exists utm_campaign text;
alter table analytics.devices add column if not exists ref text;
alter table analytics.devices add column if not exists bot_reason text;
alter table analytics.devices add column if not exists test_reason text;

-- Short lower-case tag: [a-z0-9._-], max n chars, null when empty.
create or replace function analytics.clean_tag(v text, n int default 48)
returns text language sql immutable set search_path = '' as $$
  select nullif(left(regexp_replace(lower(trim(coalesce(v, ''))), '[^a-z0-9._-]', '', 'g'), n), '');
$$;

-- Server-side signals from the HTTP request (PostgREST). Read, classified, never stored raw.
create or replace function analytics.request_flags()
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  h jsonb;
  ua text;
  origin text;
  host text;
  bot text;
  test text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    h := null;
  end;
  if h is null then
    return '{}'::jsonb;
  end if;
  ua := coalesce(h->>'user-agent', '');
  origin := coalesce(h->>'origin', '');
  bot := case
    when ua ~* 'mediapartners-google' then 'ua:adsense'
    when ua ~* 'adsbot-google' then 'ua:adsbot'
    when ua ~* 'googlebot|google-inspectiontool|googleother|storebot-google' then 'ua:googlebot'
    when ua ~* 'headlesschrome|headless' then 'ua:headless'
    when ua ~* 'playwright|puppeteer|selenium|phantomjs|cypress' then 'ua:automation'
    when ua ~* 'lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot' then 'ua:lighthouse'
    when ua ~* 'bingbot|bingpreview|yandex|baiduspider|duckduckbot|applebot|petalbot|semrush|ahrefs|bytespider|amazonbot|gptbot|claudebot|ccbot|perplexitybot' then 'ua:crawler'
    when ua ~* 'facebookexternalhit|twitterbot|slackbot|discordbot|telegrambot|linkedinbot|redditbot|pinterestbot' then 'ua:preview'
    when ua ~* '(^|[^a-z])bot([^a-z]|$)|crawler|spider|python-requests|curl/|wget/|go-http-client|node-fetch|axios' then 'ua:crawler'
    else null
  end;
  host := lower(substring(origin from '^[a-z]+://([^/:]+)'));
  test := case
    when host is null or host = '' then null
    when host in ('pricelife.app', 'www.pricelife.app', 'pricelife.netlify.app') then null
    when host in ('localhost', '0.0.0.0') or host ~ '^(127|10)\.' or host ~ '^192\.168\.' then 'localhost'
    else 'preview'
  end;
  return jsonb_strip_nulls(jsonb_build_object('bot', bot, 'test', test));
end $$;

create or replace function analytics.checkin2(p_device_hash text, p_event text, p_platform text default null, p_meta jsonb default null)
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
  v_srv jsonb;
  v_m jsonb;
  v_src text;
  v_rd text;
  v_bot text;
  v_test text;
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

  v_m := case when jsonb_typeof(p_meta) = 'object' then p_meta else '{}'::jsonb end;
  v_srv := analytics.request_flags();
  v_src := analytics.clean_tag(v_m->>'src', 16);
  if v_src is null or v_src not in ('tiktok', 'reddit', 'google', 'youtube', 'facebook', 'instagram', 'x', 'discord', 'bing', 'share', 'direct', 'other') then
    v_src := case when p_meta is null then null else 'other' end;
  end if;
  v_rd := nullif(left(regexp_replace(lower(coalesce(v_m->>'rd', '')), '[^a-z0-9.-]', '', 'g'), 64), '');
  -- Client and server signals; either one flags the device.
  v_bot := case when v_m->>'bot' is not null then left(regexp_replace(lower(v_m->>'bot'), '[^a-z0-9:._-]', '', 'g'), 32) else v_srv->>'bot' end;
  v_test := case when v_m->>'test' is not null then left(regexp_replace(lower(v_m->>'test'), '[^a-z0-9:._-]', '', 'g'), 32) else v_srv->>'test' end;
  v_bot := nullif(v_bot, '');
  v_test := nullif(v_test, '');

  -- Rate limit idle "open" pings so a foreground tab does not write every focus.
  select last_seen into v_last from analytics.devices where device_hash = v_hash;
  if found and v_event = 'open' and v_last > now() - interval '15 seconds' then
    if v_bot is not null or v_test is not null then
      update analytics.devices
        set bot_reason = coalesce(bot_reason, v_bot), test_reason = coalesce(test_reason, v_test)
        where device_hash = v_hash and tracked_at is not null and (bot_reason is null or test_reason is null);
    end if;
    return jsonb_build_object('ok', true);
  end if;

  insert into analytics.devices (device_hash, platform, tracked_at, source, ref_domain, utm_source, utm_medium, utm_campaign, ref, bot_reason, test_reason)
  values (
    v_hash, v_platform, now(), v_src, v_rd,
    analytics.clean_tag(v_m->>'us'), analytics.clean_tag(v_m->>'um'), analytics.clean_tag(v_m->>'uc'),
    analytics.clean_tag(v_m->>'ref', 32), v_bot, v_test
  )
  on conflict (device_hash) do update
    set last_seen = now(),
        platform = excluded.platform,
        -- First touch: only fill a source that is still empty, and only on devices first seen with tracking.
        source = case when analytics.devices.tracked_at is not null then coalesce(analytics.devices.source, excluded.source) else analytics.devices.source end,
        ref_domain = case when analytics.devices.tracked_at is not null and analytics.devices.source is null then excluded.ref_domain else analytics.devices.ref_domain end,
        utm_source = case when analytics.devices.tracked_at is not null and analytics.devices.source is null then excluded.utm_source else analytics.devices.utm_source end,
        utm_medium = case when analytics.devices.tracked_at is not null and analytics.devices.source is null then excluded.utm_medium else analytics.devices.utm_medium end,
        utm_campaign = case when analytics.devices.tracked_at is not null and analytics.devices.source is null then excluded.utm_campaign else analytics.devices.utm_campaign end,
        ref = case when analytics.devices.tracked_at is not null and analytics.devices.source is null then excluded.ref else analytics.devices.ref end,
        -- Sticky flags: once a device shows automation or a dev host, it stays flagged.
        bot_reason = case when analytics.devices.tracked_at is not null then coalesce(analytics.devices.bot_reason, excluded.bot_reason) else analytics.devices.bot_reason end,
        test_reason = case when analytics.devices.tracked_at is not null then coalesce(analytics.devices.test_reason, excluded.test_reason) else analytics.devices.test_reason end;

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

revoke all on function analytics.checkin2(text, text, text, jsonb) from public;
grant execute on function analytics.checkin2(text, text, text, jsonb) to anon, authenticated;

-- Old 3-arg entry point (clients already deployed): same behaviour, plus server-side bot/test flags.
create or replace function analytics.checkin(p_device_hash text, p_event text, p_platform text default null)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select analytics.checkin2(p_device_hash, p_event, p_platform, null);
$$;

revoke all on function analytics.checkin(text, text, text) from public;
grant execute on function analytics.checkin(text, text, text) to anon, authenticated;

create or replace function public.pl_checkin2(p_device_hash text, p_event text, p_platform text default null, p_meta jsonb default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select analytics.checkin2(p_device_hash, p_event, p_platform, p_meta);
$$;

revoke all on function public.pl_checkin2(text, text, text, jsonb) from public;
grant execute on function public.pl_checkin2(text, text, text, jsonb) to anon, authenticated;

-- Device classification used by every view below.
--   real    tracked, no bot or test flag
--   bot     crawler / headless / automation (bot_reason)
--   test    our own dev / QA (test_reason), unless already a bot
--   legacy  first seen before tracking (no source or flags known)
create or replace view analytics.v_devices with (security_invoker = true) as
select
  d.device_hash,
  d.first_seen,
  d.last_seen,
  (timezone('America/New_York', d.first_seen))::date as first_day,
  d.platform,
  case
    when d.tracked_at is null then 'legacy'
    when d.bot_reason is not null then 'bot'
    when d.test_reason is not null then 'test'
    else 'real'
  end as kind,
  coalesce(d.source, case when d.tracked_at is null then 'before_tracking' else 'unknown' end) as source,
  d.ref_domain, d.utm_source, d.utm_medium, d.utm_campaign, d.ref, d.bot_reason, d.test_reason
from analytics.devices d;

-- New devices per America/New_York day by source and kind.
create or replace view analytics.v_sources with (security_invoker = true) as
select
  first_day as day,
  source,
  count(*) filter (where kind = 'real') as new_real,
  count(*) filter (where kind = 'bot') as new_bot,
  count(*) filter (where kind = 'test') as new_test,
  count(*) filter (where kind = 'legacy') as new_legacy,
  count(*) as new_total
from analytics.v_devices
group by first_day, source;

-- Top referrer domains / utm campaigns for real players (last 30 days).
create or replace view analytics.v_referrers with (security_invoker = true) as
select
  source,
  coalesce(ref_domain, '(none)') as ref_domain,
  coalesce(utm_source, '') as utm_source,
  coalesce(utm_campaign, '') as utm_campaign,
  count(*) as real_players,
  max(first_seen) as latest
from analytics.v_devices
where kind = 'real' and first_day > (timezone('America/New_York', now()))::date - 30
group by 1, 2, 3, 4;

-- v_stats keeps every existing column (same order); new columns are appended.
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
  (select coalesce(sum(share_count), 0) from analytics.daily, d where day = d.today) as shares_today,
  -- appended Nov 21 2026: real vs bot/test/legacy
  (select count(*) from analytics.v_devices where kind = 'real') as real_players_total,
  (select count(*) from analytics.v_devices where kind = 'bot') as bot_devices_total,
  (select count(*) from analytics.v_devices where kind = 'test') as test_devices_total,
  (select count(*) from analytics.v_devices where kind = 'legacy') as legacy_devices_total,
  (select count(*) from analytics.v_devices, d where kind = 'real' and first_day = d.today) as new_real_today,
  (select count(*) from analytics.v_devices, d where kind = 'real' and first_day = d.today - 1) as new_real_yesterday,
  (select count(*) from analytics.daily x join analytics.v_devices v using (device_hash), d
    where x.day = d.today and v.kind = 'real') as dau_real_today,
  (select count(*) from analytics.daily x join analytics.v_devices v using (device_hash), d
    where x.day = d.today - 1 and v.kind = 'real') as dau_real_yesterday,
  (select count(*) from analytics.daily x join analytics.v_devices v using (device_hash), d
    where x.day = d.today - 1 and v.kind = 'real' and x.daily_run_done) as daily_runs_real_yesterday;

revoke all on analytics.v_stats, analytics.v_devices, analytics.v_sources, analytics.v_referrers from public, anon, authenticated;
grant select on analytics.v_stats, analytics.v_devices, analytics.v_sources, analytics.v_referrers to service_role;
revoke all on function analytics.request_flags() from public, anon, authenticated;
revoke all on function analytics.clean_tag(text, int) from public, anon, authenticated;

create or replace function analytics.source_label(s text)
returns text language sql immutable set search_path = '' as $$
  select case s
    when 'tiktok' then 'TikTok' when 'reddit' then 'Reddit' when 'google' then 'Google'
    when 'youtube' then 'YouTube' when 'facebook' then 'Facebook' when 'instagram' then 'Instagram'
    when 'x' then 'X/Twitter' when 'discord' then 'Discord' when 'bing' then 'Bing/DDG/Yahoo'
    when 'share' then 'Share links' when 'direct' then 'Direct/typed' when 'other' then 'Other sites'
    when 'unknown' then 'Unknown (old app version)' else coalesce(s, 'Unknown') end;
$$;

-- "TikTok 5, Reddit 2, Direct/typed 1" for real players first seen on a day ("none yet" when empty).
create or replace function analytics.sources_line(p_day date)
returns text language sql stable set search_path = '' as $$
  select coalesce(string_agg(analytics.source_label(source) || ' ' || new_real, ', ' order by new_real desc, source), 'none yet')
  from analytics.v_sources where day = p_day and new_real > 0;
$$;

-- One-row daily report for the 9 AM routine. report_text is ready to send as-is.
create or replace view analytics.v_report with (security_invoker = true) as
with d as (select (timezone('America/New_York', now()))::date as today),
s as (select * from analytics.v_stats)
select
  s.as_of,
  d.today,
  s.total_players as all_devices_total,
  s.real_players_total, s.bot_devices_total, s.test_devices_total, s.legacy_devices_total,
  s.new_real_yesterday, s.new_real_today, s.dau_real_yesterday, s.dau_real_today, s.daily_runs_real_yesterday,
  analytics.sources_line(d.today - 1) as sources_yesterday,
  analytics.sources_line(d.today) as sources_today,
  (select coalesce(jsonb_agg(jsonb_build_object('ref_domain', ref_domain, 'utm_source', utm_source, 'utm_campaign', utm_campaign, 'players', real_players) order by real_players desc), '[]'::jsonb)
     from (select * from analytics.v_referrers order by real_players desc limit 8) r) as top_referrers_30d,
  s.showdown_players_total, s.showdown_players_today, s.showdown_matches_today, s.showdown_matches_total,
  concat_ws(E'\n',
    'Real players: ' || s.real_players_total || ' since tracking started Nov 21 (' || s.new_real_yesterday || ' new yesterday, '
      || s.new_real_today || ' new today so far; ' || s.dau_real_yesterday || ' played yesterday).',
    'Where players came from: yesterday ' || analytics.sources_line(d.today - 1) || '; today so far ' || analytics.sources_line(d.today) || '.',
    'Filtered out: ' || s.bot_devices_total || ' bots/crawlers and ' || s.test_devices_total || ' test/QA devices. '
      || s.legacy_devices_total || ' devices from before tracking (mostly our automated tests) are not counted as real.',
    'Daily Runs by real players yesterday: ' || s.daily_runs_real_yesterday || '. Showdown: '
      || s.showdown_matches_today || ' matches today, ' || s.showdown_matches_total || ' total.'
  ) as report_text
from s, d;

revoke all on analytics.v_report from public, anon, authenticated;
grant select on analytics.v_report to service_role;
revoke all on function analytics.sources_line(date) from public, anon, authenticated;
grant execute on function analytics.sources_line(date) to service_role;
