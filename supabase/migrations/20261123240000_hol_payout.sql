-- Solo Higher or Lower cash (David, Nov 23 2026 8:37 PM): 2 right answers must
-- pay at least $12K at any fortune, including $0, and grow with the streak and
-- the wealth curve. FILE ONLY: not applied until David approves. Nobody's saved
-- wealth changes: only future High/Low claims.
--
-- Cause: 2 rights were 11 paid points (10+12 pts x 0.5) x $21/pt at $0 = $231,
-- or about $1,760 at $100K (the ~$2K David saw). The day cap was not the issue
-- on a fresh game; the base rate was just low.
--
-- Fix: keep the 1,200-point bonus pot in the old paid-point units so it lasts
-- as long, then scale dollars by HOL_CASH_SCALE = 400/7 (so streak-1 at $0 is
-- $6,000 and 2 rights are $13,200). The day ceiling cannot push a fresh guess
-- below that absolute ~$6K/right floor (ride cap still applies; a post-cap
-- farm only gets this unscaled floor, not a wealth-scaled extra session).
--
-- Stacks after 20261123230000_challenge_rewards.sql (uses day_challenge_earned
-- inside hol_gain). 20261123200000_faster_hashtag_wealth.sql is already live
-- as schema_migrations version 20261123195307 — do not double-apply it.

create or replace function leaderboard.hol_cash_scale() returns double precision
language sql immutable set search_path = '' as $$
  select 400::float8 / 7::float8
$$;

create or replace function leaderboard.hol_cash_floor(p_paid double precision) returns bigint
language sql immutable set search_path = '' as $$
  -- 6,000 x paid / (10 pts x 0.5)
  select case when coalesce(p_paid, 0) <= 0 then 0
    else leaderboard.js_round(6000::float8 * p_paid / 5::float8) end
$$;

-- Like gain(), but the raw is already dollars, and a fresh guess cannot fall
-- below hol_cash_floor if the ride cap allows it.
create or replace function leaderboard.hol_gain(p_player uuid, p_paid double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare w bigint; nw bigint; d bigint; day_earned bigint; day_start bigint; ceil bigint;
  raw bigint; floor_d bigint; ride bigint;
begin
  if p_paid is null or p_paid <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  raw := leaderboard.js_round(leaderboard.earnings(p_paid * leaderboard.hol_cash_scale(), w, false, 1));
  if raw is null or raw <= 0 then return 0; end if;
  floor_d := leaderboard.hol_cash_floor(p_paid);
  select x.earned into day_earned from leaderboard.wealth_days x where x.player_id = p_player and x.day = p_day;
  day_start := w - coalesce(day_earned, 0);
  if day_start < 0 then day_start := 0; end if;
  ceil := leaderboard.day_wealth_ceil(day_start) + leaderboard.day_challenge_earned(p_player, p_day);
  ride := leaderboard.cap_gain(w, raw);
  -- Already at the cap: not a fresh payout (anti-farm). A fresh guess clipped below the floor still gets the floor.
  if w >= ceil then return 0; end if;
  nw := greatest(least(ride, ceil), least(ride, w + floor_d));
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;

-- Same submit_run as 20261123000000_faster_wealth.sql, but High/Low uses hol_gain.
create or replace function leaderboard.submit_run(p_secret text, p_run uuid, p_mode text, p_day date, p_items text[], p_picks double precision[], p_dirs text[], p_points int[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; streak int := 0; rights int := 0; wrongs int := 0;
  paid double precision; v int; ok boolean; rb bigint := 0;
begin
  if p_run is null or p_mode is null or p_mode not in ('practice', 'archive', 'hol') then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'run_submit', 120, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = p_mode and ref = p_run::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already', 'earned', (select earned from leaderboard.wealth_events where player_id = me and kind = p_mode and ref = p_run::text));
  end if;
  select started_at into st from leaderboard.run_starts where player_id = me and run_id = p_run and mode = p_mode;
  if st is not null and st < now() - interval '36 hours' then raise exception 'stale_run'; end if;

  if p_mode = 'practice' then
    n := coalesce(cardinality(p_items), 0);
    if n <> 10 or cardinality(p_picks) <> n or (select count(distinct x) from unnest(p_items) x) <> n then raise exception 'bad_run'; end if;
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
    pay := case when runs <= 3 then 0.5::float8 else 0.15::float8 end; -- payouts.ts practiceFactor
    e := leaderboard.credit_run(me, per_q, false, pay, t);
  elsif p_mode = 'archive' then
    if p_day is null or p_day < date '2026-11-19' or p_day > t then raise exception 'bad_date'; end if;
    n := leaderboard.questions_for(p_day);
    if p_points is null or cardinality(p_points) <> n or array_ndims(p_points) <> 1 then raise exception 'bad_run'; end if;
    foreach v in array p_points loop
      if v is null or v < -25 or (v >= 0 and v not in (100, 80, 60, 40, 20, 0)) then raise exception 'bad_run'; end if;
      total := greatest(0, total + v);
    end loop;
    if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
    per_q := p_points;
    e := leaderboard.credit_run(me, per_q, false, 1, t);
  else
    n := coalesce(cardinality(p_dirs), 0);
    if n < 1 or n > 300 or cardinality(p_items) not in (n, n + 1) or (select count(distinct x) from unnest(p_items) x) <> cardinality(p_items) then raise exception 'bad_run'; end if;
    select array_agg(i2.price::float8 order by u.ord) into prices
    from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'hol' and i2.hol_weight > 0;
    if coalesce(cardinality(prices), 0) <> cardinality(p_items) then raise exception 'bad_items'; end if;
    if st is not null and now() < st + make_interval(secs => n * 1.2) then raise exception 'too_fast'; end if;
    for i in 1..n loop
      if wrongs >= 3 then raise exception 'bad_run'; end if; -- no answers after the third miss
      if p_dirs[i] is not null and p_dirs[i] not in ('higher', 'lower') then raise exception 'bad_run'; end if;
      if i + 1 > cardinality(prices) then raise exception 'bad_run'; end if;
      ok := p_dirs[i] is not null and ((p_dirs[i] = 'higher' and prices[i + 1] > prices[i]) or (p_dirs[i] = 'lower' and prices[i + 1] < prices[i]));
      if ok then
        streak := streak + 1; rights := rights + 1;
        paid := leaderboard.take_pot(me, t, leaderboard.hol_points(streak)::float8 * 0.5::float8);
        if paid > 0 then e := e + leaderboard.hol_gain(me, paid, t); end if;
      else streak := 0; wrongs := wrongs + 1; end if;
    end loop;
    total := rights;
  end if;
  -- 5 right = 2x cash (payouts.ts rightBonusMult): price runs count picks within 10% (>= 60), High/Low its right calls
  if p_mode <> 'hol' then rights := (select count(*) from unnest(per_q) x where x >= 60); end if;
  rb := leaderboard.right_bonus(me, e, rights, t); e := e + rb;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, p_mode, p_run::text, t, total, e, case when p_mode = 'hol' then jsonb_build_object('right', rights, 'answered', n, 'online', st is not null, 'right_bonus', rb)
    else jsonb_build_object('per_q', per_q, 'online', st is not null, 'run_day', p_day, 'right_bonus', rb) end);
  delete from leaderboard.run_starts where player_id = me and run_id = p_run;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'points', total);
end $$;

revoke all on function leaderboard.hol_cash_scale(), leaderboard.hol_cash_floor(double precision), leaderboard.hol_gain(uuid, double precision, date) from public, anon, authenticated;
