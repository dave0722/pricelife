-- Faster compounding for hashtag pacing (David, Nov 23 2026 2:27 PM): a 5-min every-other-day player
-- should reach #Billy ($1B) in ~7 sessions and #Trilly ($1T) in ~21. FILE ONLY: not applied to live
-- until David approves. Nobody's saved wealth changes: only future earnings.
--
-- 1) Pay rate per point: max($21, min(wealth, $1T) x 0.0016 / 1000) (was max($21, ... x 0.000058 / 1000)
--    after the 2:02 PM floor raise, and max($12, ...) on the 3-month road). Same operation order as JS.
--    Every server payout goes through tier_mult.
create or replace function leaderboard.tier_mult(f bigint) returns double precision language sql immutable set search_path = '' as $$
  select greatest(0.021::float8, (least(greatest(f, 0), 1000000000000)::float8 * 0.001600::float8) / 1000::float8)
$$;

-- 2) Per-NY-day wealth ceiling (tiers.ts dayWealthCeil): 6x the day's starting fortune below $1B
--    (or $250K from $0), then 1.66x from $1B, so $1B → $1T takes ~14 more capped sessions. Heavy daily
--    play hits the cap every calendar day (faster than every-other-day) but cannot chain many games
--    into #Trilly in a couple of days. Ride caps, the 1,200-pt bonus pot and 5 paid 1v1s/day stay.
--    day_start = current wealth minus today's already-booked earned (wealth_days.earned).
create or replace function leaderboard.day_wealth_ceil(p_start bigint) returns bigint language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_start, 0) >= 1000000000 then floor(coalesce(p_start, 0)::float8 * 1.66::float8)::bigint
    when coalesce(p_start, 0) <= 0 then 250000
    else greatest(coalesce(p_start, 0) + 1, floor(coalesce(p_start, 0)::float8 * 6::float8)::bigint)
  end
$$;

create or replace function leaderboard.gain(p_player uuid, p_raw double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare w bigint; nw bigint; d bigint; day_earned bigint; day_start bigint; ceil bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  select x.earned into day_earned from leaderboard.wealth_days x where x.player_id = p_player and x.day = p_day;
  day_start := w - coalesce(day_earned, 0);
  if day_start < 0 then day_start := 0; end if;
  ceil := leaderboard.day_wealth_ceil(day_start);
  nw := least(leaderboard.cap_gain(w, p_raw), ceil);
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;
