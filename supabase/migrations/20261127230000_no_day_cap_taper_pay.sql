-- NO DAILY WEALTH CAP + TAPERED PAY CURVE (David, Nov 27 2026 10:07 PM, t674u / t676u).
-- 1. leaderboard.gain / hol_gain: the per-day ceiling (6x day-start, 1.66x from $1B) is REMOVED. Only the one-ride-per-gain cap_gain stays.
--    Spending (road_buy), admin restores and the derived "day start" no longer affect anything.
-- 2. Pace now comes from the pay curve: pay per point uses effective wealth (leaderboard.eff_wealth) =
--      wealth up to $30000000; then 30000000 x sqrt(wealth / 30000000) up to $1000000000; then x^0.75 beyond (capped at $1T like before).
--    tier_mult = max(0.021, eff_wealth x 0.0007 / 1000). Same float operations as src/game/tiers.ts (sqrt only, no pow).
-- 3. Road pay multiplier 18 -> 1 (it only existed to fill the old cap): road.submit and road.coin_value. road.submit no longer books the
--    Cash Boost as wealth (the app pays it as Road Cash), so the on-screen TOTAL EARNED matches the booked amount.
-- 4. Challenges pay from CURRENT wealth (claim_challenges no longer derives a day start); the payout size formula (session_wealth_pot) is unchanged.
-- Idempotent create-or-replace; no data is changed.

create or replace function leaderboard.eff_wealth(f bigint) returns double precision
language sql immutable set search_path = '' as $$
  select case
    when x.w <= 30000000::float8 then x.w
    when x.w <= 1000000000::float8 then 30000000::float8 * sqrt(x.w / 30000000::float8)
    else (30000000::float8 * sqrt(1000000000::float8 / 30000000::float8)) * (sqrt(x.w / 1000000000::float8) * sqrt(sqrt(x.w / 1000000000::float8)))
  end
  from (select least(greatest(f, 0), 1000000000000)::float8 as w) x
$$;

create or replace function leaderboard.tier_mult(f bigint) returns double precision
language sql immutable set search_path = '' as $$
  select greatest(0.021::float8, (leaderboard.eff_wealth(f) * 0.0007::float8) / 1000::float8)
$$;

CREATE OR REPLACE FUNCTION leaderboard.gain(p_player uuid, p_raw double precision, p_day date)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare w bigint; nw bigint; d bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  nw := leaderboard.cap_gain(w, p_raw); -- ride cap only: no daily ceiling
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $function$;

CREATE OR REPLACE FUNCTION leaderboard.hol_gain(p_player uuid, p_paid double precision, p_day date)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare w bigint; nw bigint; d bigint;
  raw bigint; ride bigint;
begin
  if p_paid is null or p_paid <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  raw := leaderboard.js_round(leaderboard.earnings(p_paid * leaderboard.hol_cash_scale(), w, false, 1));
  if raw is null or raw <= 0 then return 0; end if;
  ride := leaderboard.cap_gain(w, raw);
  nw := ride; -- ride cap only: no daily ceiling (client applyHolGuess matches)
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $function$;

CREATE OR REPLACE FUNCTION leaderboard.claim_challenges(p_secret text, p_day date, p_ids text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid; t date := leaderboard.ny_today(); todays text[]; cid text; c leaderboard.challenge_defs; val int; e bigint; total bigint := 0;
  sp uuid; claimed text[] := '{}'; rejected text[] := '{}'; nruns int; start_w bigint; raw bigint;
begin
  if p_day is null or p_day <> t then raise exception 'bad_date'; end if;
  if p_ids is null or cardinality(p_ids) > 3 then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'challenge', 30, interval '1 hour');
  select ids into todays from leaderboard.challenge_days where day = t;
  select id into sp from showdown.players where secret_hash = extensions.digest(p_secret, 'sha256');
  select count(*) into nruns from leaderboard.today_runs(me, t);
  start_w := leaderboard.wealth_of(me);
  foreach cid in array p_ids loop
    if todays is null or not (cid = any(todays)) or exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'challenge' and ref = t::text || ':' || cid) then
      rejected := rejected || cid; continue;
    end if;
    select * into c from leaderboard.challenge_defs where id = cid;
    val := case c.metric
      when 'rounds' then (select coalesce(sum(cardinality(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'right' then (select count(*) from leaderboard.today_runs(me, t) r, unnest(r.per_q) v where v >= 60)
      when 'streak' then (select coalesce(max(leaderboard.run_streak(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'bestRun' then (select coalesce(max(leaderboard.run_total(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'aces' then (select count(*) from leaderboard.today_runs(me, t) r where not exists (select 1 from unnest(r.per_q) v where v < 60))
      when 'runs' then nruns
      when 'practice' then (select count(*) from leaderboard.today_runs(me, t) r where r.kind = 'practice')
      when 'dailyDone' then (select count(*) from leaderboard.daily d where d.player_id = me and d.day = t)
      when 'sdPlayed' then (select count(*) from showdown.match_players mp join showdown.matches m on m.id = mp.match_id
        where mp.player_id = sp and m.status = 'done' and m.guest_id is not null and (m.finished_at at time zone 'America/New_York')::date = t)
      when 'sdWins' then (select count(*) from showdown.matches m where m.winner_id = sp and m.status = 'done' and (m.finished_at at time zone 'America/New_York')::date = t)
      else case when nruns > 0 then c.target else 0 end
    end;
    if coalesce(val, 0) < c.target then rejected := rejected || cid; continue; end if;
    raw := leaderboard.challenge_payout(c.tier, start_w);
    e := leaderboard.challenge_gain(me, raw::float8, t);
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail) values (me, 'challenge', t::text || ':' || cid, t, c.reward, e, jsonb_build_object('payout', raw, 'tier', c.tier));
    total := total + e; claimed := claimed || cid;
  end loop;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', total, 'claimed', to_jsonb(claimed), 'rejected', to_jsonb(rejected));
end $function$;

CREATE OR REPLACE FUNCTION road.coin_value(p_wealth bigint)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select greatest(10, road.nice_round(40 * 1000 * leaderboard.tier_mult(greatest(0, coalesce(p_wealth, 0))) * 0.5 * 1 * 0.003))
$function$;

CREATE OR REPLACE FUNCTION road.submit(p_secret text, p_run uuid, p_items text[], p_picks double precision[], p_ride text, p_coins integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; rights int; rb bigint := 0; bl int := 0; boost bigint := 0;
  mult constant double precision := 1; -- src/road/road.ts ROAD_PAY_MULT (was 18 to fill the old daily cap)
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
  -- Cash Boost is Road Cash on the client (garage money), not wealth: no wealth credit, so the on-screen TOTAL EARNED = what is booked.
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
end $function$;
