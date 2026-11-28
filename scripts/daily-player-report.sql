-- PriceLife daily player report (9 AM routine). Read-only. Run with the Supabase connector's
-- execute_sql on project gsbijqcjykwrrwqmeevp. report_text is ready to send to David as-is;
-- the other columns are there if the message needs more detail.
-- "Real" = first seen after tracking started (Nov 21 2026) and not flagged as a bot/crawler/headless
-- browser or our own dev/QA. Devices from before tracking are reported separately, never as real.
select
  report_text,
  real_players_total, new_real_yesterday, new_real_today, dau_real_yesterday, dau_real_today,
  daily_runs_real_yesterday,
  sources_yesterday, sources_today, top_referrers_30d,
  bot_devices_total, test_devices_total, legacy_devices_total, all_devices_total,
  showdown_players_total, showdown_players_today, showdown_matches_today, showdown_matches_total
from analytics.v_report;

-- Per-day breakdown (optional):
--   select * from analytics.v_sources where day >= (timezone('America/New_York', now()))::date - 7 order by day desc, new_real desc;
