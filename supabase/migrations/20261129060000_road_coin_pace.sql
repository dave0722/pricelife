-- ROAD COIN PACE (David, Nov 29 2026 12:46 / 12:47 AM: release "perf" + keep the wealth pace).
-- The new client drives last 10 s (was 8 s) and 4 drives in 10 carry the boost coin (20 s drive): ~1.49x the coins per run of
-- the live 8 s game (measured over every ride at Power 0 and 5). So:
-- 1. road.coin_value: 0.3% -> 0.2% of a typical answer (floor $10), src/road/coins.ts COIN_VALUE_FRAC. Expected coin wealth per run,
--    and the 30-day pace, stay where they were.
-- 2. road.max_coins: was coins_in_phase(ride, 5) * 10 (200-250, below a good boost run). Now 10 x the most coins a Power-5 boost
--    drive lays for the ride (measured) x 1.07, src/road/coins.ts MAX_COINS_PER_RUN. Only the anti-cheat clamp; pay per coin is (1).
-- Aircraft all lay the spaceship's coins (Nov 29 1:07 AM), so they share its cap.
-- Nothing else changes (road.submit already calls both functions).

create or replace function road.coin_value(p_wealth bigint) returns bigint
language sql immutable set search_path = '' as $$
  select greatest(10, road.nice_round(40 * 1000 * leaderboard.tier_mult(greatest(0, coalesce(p_wealth, 0))) * 0.5 * 1 * 0.002))
$$;

create or replace function road.max_coins(p_ride text) returns int
language sql immutable set search_path = '' as $$
  select case coalesce(p_ride, 'walk')
    when 'walk' then 470
    when 'kick' then 480
    when 'skate' then 530
    when 'longboard' then 560
    when 'bike' then 590
    when 'roadbike' then 630
    when 'moped' then 660
    when 'sportbike' then 680
    when 'suv' then 690
    when 'muscle' then 720
    when 'egt' then 780
    when 'sports' then 780
    when 'limo' then 810
    when 'gwagon' then 810
    when 'heli' then 870
    when 'propplane' then 870
    when 'fighter' then 870
    when 'jet' then 870
    when 'spaceplane' then 870
    when 'rocket' then 870
    else 470
  end
$$;

revoke all on function road.coin_value(bigint), road.max_coins(text) from public, anon, authenticated;
