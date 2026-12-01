-- Pace 60 days (David, Nov 29 2026 1:33 AM: "Need to make strong player 60 days").
-- One pace knob, PACE_SCALE = 0.3 (client: src/game/tiers.ts PACE_SCALE), scales every wealth payout alike:
--   Daily, Road answers, Road coins (road.coin_value follows tier_mult), Higher or Lower (earnings x the fixed 400/7 scale),
--   1v1, Ladder (earnings) and the challenge set (session_wealth_pot). Relative mode rewards, combos, the 5-right bonus and the
--   boost coin are untouched; only the $/pt behind them moves. Literals are written as 0.021 x 0.3 etc. so Postgres float8 does
--   the same IEEE multiply as the client (identical doubles, identical rounding).
-- Existing balances are not touched (no data change). Restore / seed ceilings (plausible_wealth) keep the PRE-pace rate
-- (tier_mult_unpaced), so wealth players already earned at the old pace still passes the plausibility check.
-- Idempotent create-or-replace. NOT applied live until David approves.

-- 1. $/pt: floor 0.021 -> 0.0063, wealth rate 0.00035 -> 0.000105 (x0.3). Used by earnings (credit_run, credit_match, hol_gain,
--    road.credit) and road.coin_value.
create or replace function leaderboard.tier_mult(f bigint) returns double precision
language sql immutable set search_path = '' as $$
  select greatest(0.021::float8 * 0.3::float8, (leaderboard.eff_wealth(f) * (0.00035::float8 * 0.3::float8)) / 1000::float8)
$$;

-- 2. Challenge set pot: 20% -> 6% of effective wealth, $250,000 -> $75,000 at $0.
create or replace function leaderboard.session_wealth_pot(p_fortune bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case
    when x.s <= 0 then greatest(75000, leaderboard.js_round(leaderboard.eff_wealth(x.s) * (0.20::float8 * 0.3::float8))::bigint)
    else greatest(0, leaderboard.js_round(leaderboard.eff_wealth(x.s) * (0.20::float8 * 0.3::float8))::bigint)
  end
  from (select greatest(coalesce(p_fortune, 0), 0) as s) x
$$;

-- 3. Higher or Lower absolute floor (client payouts.ts holCashFloor): $6,000 -> $1,800 per streak-1 right.
create or replace function leaderboard.hol_cash_floor(p_paid double precision) returns bigint
language sql immutable set search_path = '' as $$
  -- 1,800 x paid / (10 pts x 0.5)
  select case when coalesce(p_paid, 0) <= 0 then 0
    else leaderboard.js_round(1800::float8 * p_paid / 5::float8) end
$$;

-- 4. Plausibility ceiling stays on the pre-pace rate (never lowers what an existing player can restore or seed).
create or replace function leaderboard.tier_mult_unpaced(f bigint) returns double precision
language sql immutable set search_path = '' as $$
  select greatest(0.021::float8, (leaderboard.eff_wealth(f) * 0.00035::float8) / 1000::float8)
$$;

create or replace function leaderboard.earnings_unpaced(points double precision, f bigint, daily boolean, combo double precision)
returns double precision
language sql immutable set search_path = '' as $$
  select leaderboard.js_round((((points * 1000::float8) * leaderboard.tier_mult_unpaced(f)) * (case when daily then 2::float8 else 1::float8 end)) * combo)
$$;

create or replace function leaderboard.sim_run_unpaced(f bigint, p_per_q integer[], p_daily boolean) returns bigint
language plpgsql immutable set search_path = '' as $$
declare v int; combo int := 0;
begin
  foreach v in array p_per_q loop
    combo := case when v >= 60 then combo + 1 else 0 end;
    if v > 0 then f := leaderboard.cap_gain(f, leaderboard.earnings_unpaced(v::float8, f, p_daily, leaderboard.combo_mult(combo))); end if;
  end loop;
  return f;
end $$;

create or replace function leaderboard.plausible_wealth(p_player uuid) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare f bigint := 0; r record; n int; k int; j int; q int[] := array_fill(100, array[12]);
begin
  for r in select per_q, doubled, case when game = 'ladder' then (select count(*) from unnest(per_q) v where v > 0) else (select count(*) from unnest(per_q) v where v >= 60) end::int as rights from leaderboard.daily where player_id = p_player order by day loop
    declare before bigint := f; begin
      f := leaderboard.sim_run_unpaced(f, r.per_q::int[], true);
      f := leaderboard.cap_gain(f, leaderboard.js_round((f - before)::float8 * (leaderboard.right_bonus_mult(r.rights) - 1)));
      if r.doubled then f := leaderboard.cap_gain(f, (f - before)::float8); end if;
    end;
  end loop;
  select greatest(count(*), 1) + 2 into n from leaderboard.daily where player_id = p_player;
  for k in 1..n loop
    declare before bigint := f; begin
      f := leaderboard.sim_run_unpaced(f, q, false);
      f := leaderboard.cap_gain(f, leaderboard.js_round((f - before)::float8 * 2)); -- 10 right = 3x
    end;
    for j in 1..5 loop f := leaderboard.cap_gain(f, leaderboard.earnings_unpaced(3000, f, false, 1)); end loop; -- 1v1 at 3x
    f := leaderboard.cap_gain(f, leaderboard.js_round(40000 * leaderboard.tier_mult_unpaced(f)));
    f := leaderboard.cap_gain(f, leaderboard.js_round(75000 * leaderboard.tier_mult_unpaced(f)));
    f := leaderboard.cap_gain(f, leaderboard.js_round(150000 * leaderboard.tier_mult_unpaced(f)));
  end loop;
  return f;
end $$;

revoke all on function leaderboard.tier_mult_unpaced(bigint) from public, anon, authenticated;
revoke all on function leaderboard.earnings_unpaced(double precision, bigint, boolean, double precision) from public, anon, authenticated;
revoke all on function leaderboard.sim_run_unpaced(bigint, integer[], boolean) from public, anon, authenticated;
revoke all on function leaderboard.plausible_wealth(uuid) from public, anon, authenticated;
