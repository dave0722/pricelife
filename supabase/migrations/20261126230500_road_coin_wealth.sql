-- ROAD COIN WEALTH (David, Nov 26 2026 11:03 PM).  *** NOT APPLIED: apply before deploying the
-- road-coins-1126 client. ***
-- Each gold coin collected in a Road to Riches driving phase credits a small amount of real wealth
-- (0.3% of a typical Road answer at current fortune, floor $10 — src/road/coins.ts). The server
-- recomputes the dollar amount and runs it through leaderboard.gain (same day / ride caps as answers).
-- p_coins is the collected count; it is clamped to the ride's Power-5 capacity (10 questions).
-- p_coins defaults to 0 so older clients keep working after this is applied.

create or replace function road.nice_round(v double precision) returns bigint
language plpgsql immutable set search_path = '' as $$
declare p double precision;
begin
  if v is null or v <= 0 then return 0; end if;
  p := power(10, greatest(0, floor(log10(v)) - 1));
  return (round(v / p) * p)::bigint;
end $$;

-- typicalAnswerAt * 0.003, floor $10 (matches src/road/coins.ts coinValue)
create or replace function road.coin_value(p_wealth bigint) returns bigint
language sql immutable set search_path = '' as $$
  select greatest(10, road.nice_round(40 * 1000 * leaderboard.tier_mult(greatest(0, coalesce(p_wealth, 0))) * 0.5 * 18 * 0.003))
$$;

-- MPH_RANGE (src/road/road.ts): stock / fully-upgraded mph
create or replace function road.mph_at(p_ride text, p_level int) returns double precision
language plpgsql immutable set search_path = '' as $$
declare lo double precision; hi double precision; l int := least(5, greatest(0, coalesce(p_level, 0)));
begin
  case coalesce(p_ride, 'walk')
    when 'walk' then lo := 5; hi := 8;
    when 'kick' then lo := 10; hi := 14;
    when 'skate' then lo := 15; hi := 18;
    when 'longboard' then lo := 19; hi := 23;
    when 'bike' then lo := 24; hi := 28;
    when 'roadbike' then lo := 30; hi := 36;
    when 'moped' then lo := 40; hi := 55;
    when 'sportbike' then lo := 60; hi := 95;
    when 'suv' then lo := 100; hi := 125;
    when 'muscle' then lo := 130; hi := 170;
    when 'egt' then lo := 175; hi := 200;
    when 'sports' then lo := 205; hi := 230;
    when 'limo' then lo := 235; hi := 250;
    when 'gwagon' then lo := 255; hi := 280;
    when 'heli' then lo := 285; hi := 320;
    when 'propplane' then lo := 330; hi := 380;
    when 'fighter' then lo := 600; hi := 900;
    when 'jet' then lo := 950; hi := 1200;
    when 'spaceplane' then lo := 2000; hi := 3500;
    when 'rocket' then lo := 17000; hi := 17500;
    else lo := 5; hi := 8;
  end case;
  return lo + (hi - lo) * l / 5.0;
end $$;

-- coinsInPhase / maxCoinsPerRun (src/road/coins.ts): cap claimed coins at a clean Power-5 run
create or replace function road.coins_in_phase(p_ride text, p_level int) returns int
language plpgsql immutable set search_path = '' as $$
declare
  l int := least(5, greatest(0, coalesce(p_level, 0)));
  cruise0 double precision := 4.6 * power(road.mph_at(p_ride, 0) / 5.0, 0.55);
  cruise double precision := 4.6 * power(road.mph_at(p_ride, l) / 5.0, 0.55);
  drive double precision := cruise * (1 + 0.2 * l);
  spacing double precision := greatest(2.4, cruise0 * 0.5);
begin
  return greatest(1, round(drive * 5.0 / spacing)::int);
end $$;

create or replace function road.max_coins(p_ride text) returns int
language sql immutable set search_path = '' as $$
  select road.coins_in_phase(p_ride, 5) * 10
$$;

-- Replace road.submit / lb_road_submit with an added p_coins (default 0).
drop function if exists public.lb_road_submit(text, uuid, text[], double precision[], text);
drop function if exists road.submit(text, uuid, text[], double precision[], text);

create or replace function road.submit(p_secret text, p_run uuid, p_items text[], p_picks double precision[], p_ride text, p_coins int default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; rights int; rb bigint := 0; bl int := 0; boost bigint := 0;
  mult constant double precision := 18; -- src/road/road.ts ROAD_PAY_MULT
  coins int := 0; cv bigint := 0; coin_pay bigint := 0;
begin
  if p_run is null or p_ride is null then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'run_submit', 120, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'practice' and ref = p_run::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select started_at into st from leaderboard.run_starts where player_id = me and run_id = p_run and mode = 'practice';
  if st is not null and st < now() - interval '36 hours' then raise exception 'stale_run'; end if;
  n := coalesce(cardinality(p_items), 0);
  if n < 1 or n > 10 or cardinality(p_picks) <> n or (select count(distinct x) from unnest(p_items) x) <> n then raise exception 'bad_run'; end if;
  select array_agg(i2.price::float8 order by u.ord) into prices
  from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'price' and i2.active;
  if coalesce(cardinality(prices), 0) <> n then raise exception 'bad_items'; end if;
  if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
  for i in 1..n loop
    if p_picks[i] is not null and (p_picks[i] <= 0 or p_picks[i] > 1e13) then raise exception 'bad_run'; end if;
    pts := leaderboard.band_points(p_picks[i], prices[i], total);
    total := greatest(0, total + pts); per_q := per_q || pts;
  end loop;
  insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
  update leaderboard.wealth_days set practice_runs = practice_runs + 1 where player_id = me and day = t returning practice_runs into runs;
  pay := case when runs <= 3 then 0.5::float8 else 0.15::float8 end;
  e := road.credit(me, per_q, pay, mult, t);
  rights := (select count(*) from unnest(per_q) x where x >= 60);
  rb := leaderboard.right_bonus(me, e, rights, t); e := e + rb;
  select coalesce(level, 0) into bl from road.garage g where g.player_id = me and g.ride = p_ride and g.stat = 'turbo';
  if coalesce(bl, 0) > 0 and e > 0 then boost := leaderboard.gain(me, round(e * 0.05 * bl)::float8, t); e := e + boost; end if;
  -- coins: recompute value at current wealth; clamp count to a clean Power-5 run of this ride
  coins := least(greatest(0, coalesce(p_coins, 0)), road.max_coins(p_ride));
  if coins > 0 then
    cv := road.coin_value(leaderboard.wealth_of(me));
    coin_pay := leaderboard.gain(me, (coins * cv)::float8, t);
    e := e + coin_pay;
  end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, 'practice', p_run::text, t, total, e, jsonb_build_object('per_q', per_q, 'online', st is not null, 'right_bonus', rb, 'ride', p_ride, 'boost', boost, 'mult', mult, 'coins', coins, 'coin_pay', coin_pay));
  delete from leaderboard.run_starts where player_id = me and run_id = p_run;
  perform road.note_reached(me);
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'points', total, 'boost', boost, 'coins', coins, 'coin_pay', coin_pay);
end $$;

create or replace function public.lb_road_submit(p_secret text, p_run uuid, p_items text[], p_picks double precision[], p_ride text, p_coins int default 0) returns jsonb
language sql security invoker set search_path = '' as $$ select road.submit(p_secret, p_run, p_items, p_picks, p_ride, p_coins) $$;

revoke all on function road.submit(text, uuid, text[], double precision[], text, int) from public, anon, authenticated;
revoke all on function public.lb_road_submit(text, uuid, text[], double precision[], text, int) from public;
grant execute on function road.submit(text, uuid, text[], double precision[], text, int) to anon, authenticated;
grant execute on function public.lb_road_submit(text, uuid, text[], double precision[], text, int) to anon, authenticated;
revoke all on function road.nice_round(double precision), road.coin_value(bigint), road.mph_at(text, int), road.coins_in_phase(text, int), road.max_coins(text) from public, anon, authenticated;

-- REVIEW BEFORE APPLYING: deploy this SQL before the road-coins-1126 client. Older clients omit p_coins (defaults to 0).
-- The client sends p_coins only when the run collected at least one coin.
