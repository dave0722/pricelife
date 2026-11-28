-- Three-month road (David, Nov 22 2026 10:18 PM: "Move the timeline to 3 months for now adjust accordingly").
-- FILE ONLY: not applied to live until David approves. Keeps the server the same as the app (src/game/tiers.ts
-- BASE_RATE, WEALTH_RATE, TRAVEL_MODES). Nobody's saved wealth changes: only future earnings and the per-gain ride cap.
--
-- Also (Nov 22 2026 10:38 PM): one ride per level, 10 levels (leaderboard.tier_index, section 3).
-- 1) Pay rate per point: max($12, min(wealth, $1T) x 0.000058 / 1000) (was max($2.70, ... x 0.000022 / 1000)), same
--    operation order as JS. Every server payout (Daily, ladder, Guess Game, archive, High/Low, 1v1, challenges, the 2x
--    reward, the 5-right bonus) and the seed clamp (plausible_wealth) go through tier_mult, so they all follow.
create or replace function leaderboard.tier_mult(f bigint) returns double precision language sql immutable set search_path = '' as $$
  select greatest(0.012::float8, (least(greatest(f, 0), 1000000000000)::float8 * 0.000058::float8) / 1000::float8)
$$;
-- 2) Rides respaced along the ~90-day road: the one-ride-per-gain cap uses the new thresholds.
create or replace function leaderboard.cap_gain(f bigint, earned double precision) returns bigint language plpgsql immutable set search_path = '' as $$
declare th bigint[] := array[0, 5000, 600000, 5000000, 40000000, 300000000, 2500000000, 20000000000, 150000000000, 1000000000000]::bigint[];
  i int := 1; k int; after bigint;
begin
  for k in 1..10 loop if f >= th[k] then i := k; end if; end loop;
  after := f + greatest(0, coalesce(earned, 0))::bigint;
  if i + 2 <= 10 then return least(after, th[i + 2] - 1); end if;
  return after;
end $$;
-- 3) One ride per level (David, Nov 22 2026 10:38 PM: "Have moped with comfortable, a suv with rich ..."): 10 levels whose
--    thresholds are the ride thresholds above (tiers.ts TIERS): Broke, Starter $5K, Getting By $600K, Comfortable $5M,
--    Rich $40M, Wealthy $300M, Elite $2.5B, Billionaire $20B, Mogul $150B, Trillionaire $1T. The leaderboard's `tier`
--    (0..9) is the app's TIERS index. tier_index is only used for display (lb_wealth_board); pay does not read it.
create or replace function leaderboard.tier_index(f bigint) returns int language sql immutable set search_path = '' as $$
  select case when f >= 1000000000000 then 9 when f >= 150000000000 then 8 when f >= 20000000000 then 7 when f >= 2500000000 then 6
    when f >= 300000000 then 5 when f >= 40000000 then 4 when f >= 5000000 then 3 when f >= 600000 then 2 when f >= 5000 then 1 else 0 end
$$;
