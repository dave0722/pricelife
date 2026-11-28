-- APPLIED Nov 26 2026 ~3:18 AM ET with David's OK (t587u). One-off, additive data backfill.
-- New players' first game was folded into their one-time wealth seed, and a seed only adds to All Time,
-- so these players were missing from the Today / This Week wealth boards. This books each new player's
-- first-day seed (the wealth they earned on the day their row was created) to that day and that week.
-- Only this week (from leaderboard.week_of(today)); hidden players skipped; no schema or function changes.
-- DOUBLE-RUN GUARD (per row): a row is only credited while its day / week total still equals the sum of its
-- non-seed ledger events (i.e. the seed is not in it yet); after one run that no longer holds, so a rerun changes nothing.
do $$
declare nd int; nw int;
begin
  create temp table _bf on commit drop as
  select e.player_id, e.day, leaderboard.week_of(e.day) as wk, e.earned
  from leaderboard.wealth_events e join leaderboard.players p on p.id = e.player_id
  where e.kind = 'seed' and e.earned > 0 and not p.hidden
    and e.day >= leaderboard.week_of(leaderboard.ny_today())
    and (p.created_at at time zone 'America/New_York')::date = e.day;

  insert into leaderboard.wealth_days as x (player_id, day, earned)
  select b.player_id, b.day, b.earned from _bf b
  where coalesce((select d.earned from leaderboard.wealth_days d where d.player_id = b.player_id and d.day = b.day), 0)
      = (select coalesce(sum(v.earned), 0) from leaderboard.wealth_events v where v.player_id = b.player_id and v.day = b.day and v.kind <> 'seed')
  on conflict (player_id, day) do update set earned = x.earned + excluded.earned, updated_at = now();
  get diagnostics nd = row_count;

  insert into leaderboard.wealth_weeks as x (player_id, week, earned)
  select b.player_id, b.wk, b.earned from _bf b
  where coalesce((select k.earned from leaderboard.wealth_weeks k where k.player_id = b.player_id and k.week = b.wk), 0)
      = (select coalesce(sum(v.earned), 0) from leaderboard.wealth_events v where v.player_id = b.player_id and v.day >= b.wk and v.day < b.wk + 7 and v.kind <> 'seed')
  on conflict (player_id, week) do update set earned = x.earned + excluded.earned, updated_at = now();
  get diagnostics nw = row_count;
  raise notice 'backfill: % day rows, % week rows', nd, nw;
end $$;
