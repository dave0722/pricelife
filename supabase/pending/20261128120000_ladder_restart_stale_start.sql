-- PENDING (not applied). Daily Price Ladder: a run whose clock was paused (app closed / backgrounded) and resumed later
-- was refused with `too_late`, because the server's start stamp (first lb_start of the day, `on conflict do nothing`)
-- stayed at the original time and submit_ladder allows only 15 minutes after it (Nov 28 2026 11:34 AM ET: started
-- 10:09 AM ET, finished 11:34 AM ET). The client now re-sends lb_start once after a too_late and then resends the run.
-- This lets lb_start refresh a STALE start (older than 10 minutes) while the player has no submission for that day yet.
-- Additive: same signature and grants, no data touched. The 4 second too_fast and 15 minute too_late checks stay as they are,
-- the ladder is still replayed and scored by the server from the submitted attempts, and lb_start stays rate limited (30 / hour).
create or replace function leaderboard.start_daily(p_secret text, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); s timestamptz;
begin
  if p_day is null or p_day not in (t, t - 1) then raise exception 'bad_date'; end if;
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'start', 30, interval '1 hour');
  insert into leaderboard.starts as st (player_id, day) values (me, p_day)
  on conflict (player_id, day) do update set started_at = now()
    where st.started_at < now() - interval '10 minutes'
      and not exists (select 1 from leaderboard.daily d where d.player_id = st.player_id and d.day = st.day);
  select started_at into s from leaderboard.starts where player_id = me and day = p_day;
  return jsonb_build_object('day', p_day, 'started_at', s, 'server_now', now());
end $$;
