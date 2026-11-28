-- Pace retune (David, Nov 27 2026 11:16 PM): $1T in about 30 days at his actual pace
-- (Daily + ~3 Road + 1 Higher or Lower, most days without claiming the challenge set).
-- 1. leaderboard.tier_mult: WEALTH_RATE 0.0007 → 0.00035. Same eff_wealth taper as 20261127230000 (linear to $30M, sqrt to $1B, x^0.75 beyond).
-- 2. leaderboard.session_wealth_pot: no longer the old 5x / 0.66x day-cap residue (a claimed set could jump several rides in a day).
--    A day's set now pays 20% of effective wealth (same taper as run pay), with the $250k floor at $0.
-- Idempotent create-or-replace; no data is changed. NOT applied live until approved.

create or replace function leaderboard.tier_mult(f bigint) returns double precision
language sql immutable set search_path = '' as $$
  select greatest(0.021::float8, (leaderboard.eff_wealth(f) * 0.00035::float8) / 1000::float8)
$$;

create or replace function leaderboard.session_wealth_pot(p_fortune bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case
    when x.s <= 0 then greatest(250000, leaderboard.js_round(leaderboard.eff_wealth(x.s) * 0.20)::bigint)
    else greatest(0, leaderboard.js_round(leaderboard.eff_wealth(x.s) * 0.20)::bigint)
  end
  from (select greatest(coalesce(p_fortune, 0), 0) as s) x
$$;
