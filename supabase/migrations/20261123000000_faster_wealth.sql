-- Faster wealth (David, Nov 22 2026 8:47 PM "1 trillion is a lot to earn towards") + 5 RIGHT = 2x CASH (8:54 PM).
-- Retuned 9:24 / 9:25 PM: ~8 months to Trillionaire for a strong every-other-day player; rides respaced evenly.
-- FILE ONLY: not applied to live. Keeps the server the same as the app (src/game/tiers.ts rateFor, src/game/payouts.ts
-- rightBonusMult, src/game/state.ts applyRightBonus). Nobody's saved wealth changes: only future earnings.
--
-- 1) The pay rate per point grows with wealth: max(Broke $2.70, min(wealth, $1T) x 0.000022 / 1000) (same operation order
--    as JS). Tuned (David, Nov 22 9:24 PM): a strong player playing every other day reaches Trillionaire in ~8 months.
--    Every server payout (Daily, ladder, Guess Game, archive, High/Low, 1v1, challenges, 2x) goes through tier_mult.
create or replace function leaderboard.tier_mult(f bigint) returns double precision language sql immutable set search_path = '' as $$
  select greatest(0.0027::float8, (least(greatest(f, 0), 1000000000000)::float8 * 0.000022::float8) / 1000::float8)
$$;
-- 1b) Rides respaced evenly along that road (tiers.ts TRAVEL_MODES): the one-ride-per-gain cap uses the new thresholds.
create or replace function leaderboard.cap_gain(f bigint, earned double precision) returns bigint language plpgsql immutable set search_path = '' as $$
declare th bigint[] := array[0, 3000, 400000, 3500000, 30000000, 250000000, 2000000000, 15000000000, 125000000000, 1000000000000]::bigint[];
  i int := 1; k int; after bigint;
begin
  for k in 1..10 loop if f >= th[k] then i := k; end if; end loop;
  after := f + greatest(0, coalesce(earned, 0))::bigint;
  if i + 2 <= 10 then return least(after, th[i + 2] - 1); end if;
  return after;
end $$;

-- 2) 5 right = 2x cash: every 5 right answers in one game add +1x of that game's cash, paid once at the end (additive, max 3x).
create or replace function leaderboard.right_bonus_mult(p_rights int) returns int language sql immutable set search_path = '' as $$
  select least(3, 1 + greatest(0, coalesce(p_rights, 0)) / 5)
$$;
create or replace function leaderboard.right_bonus(p_player uuid, p_base bigint, p_rights int, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare m int := leaderboard.right_bonus_mult(p_rights);
begin
  if m <= 1 or coalesce(p_base, 0) <= 0 then return 0; end if;
  return leaderboard.gain(p_player, leaderboard.js_round(p_base::float8 * (m - 1)), p_day);
end $$;

-- 3) the Daily / ladder trigger: the bonus is part of the run's 'daily' earnings, so the 2x reward doubles it too (as the app)
create or replace function leaderboard.on_daily_wealth() returns trigger language plpgsql security definer set search_path = '' as $$
declare e bigint; rb bigint := 0; rights int; d date := leaderboard.ny_today(); prev bigint; pay int[];
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily' and ref = new.day::text) then return new; end if;
    pay := new.per_q::int[];
    if new.game = 'ladder' and new.base_points > (select coalesce(sum(v), 0) from unnest(new.per_q) v) then
      pay := pay || (new.base_points - (select coalesce(sum(v), 0) from unnest(new.per_q) v))::int;
    end if;
    e := leaderboard.credit_run(new.player_id, pay, true, case when new.game = 'ladder' then 0.45 else 1 end, d);
    -- 5 right = 2x cash (payouts.ts rightBonusMult): a ladder step locked, or a Daily pick within 10% (>= 60)
    rights := case when new.game = 'ladder' then (select count(*) from unnest(new.per_q) v where v > 0) else (select count(*) from unnest(new.per_q) v where v >= 60) end;
    rb := leaderboard.right_bonus(new.player_id, e, rights, d); e := e + rb;
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
    values (new.player_id, 'daily', new.day::text, d, new.base_points, e, jsonb_build_object('per_q', new.per_q, 'run_day', new.day, 'right_bonus', rb) || case when new.game = 'ladder' then jsonb_build_object('game', 'ladder') else '{}'::jsonb end);
  elsif tg_op = 'UPDATE' and new.doubled and not old.doubled then
    if exists (select 1 from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily2x' and ref = new.day::text) then return new; end if;
    select earned into prev from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily' and ref = new.day::text;
    e := leaderboard.gain(new.player_id, coalesce(prev, 0)::float8, d); -- state.ts applyRunRewardDouble: the run's earnings again, capped
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned) values (new.player_id, 'daily2x', new.day::text, d, new.base_points, e);
  end if;
  return new;
end $$;

-- 4) Guess Game / archive / High or Low runs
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
        if paid > 0 then e := e + leaderboard.gain(me, leaderboard.earnings(paid, leaderboard.wealth_of(me), false, 1), t); end if;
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

-- 5) 1v1 (the server's own count of my right answers)
create or replace function leaderboard.credit_match(p_secret text, p_match uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); sp uuid; m showdown.matches; mp showdown.match_players; pts int; e bigint := 0; paidn int; reason text; rb bigint := 0;
begin
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'match_credit', 60, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'match' and ref = p_match::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select id into sp from showdown.players where secret_hash = extensions.digest(p_secret, 'sha256');
  select * into m from showdown.matches where id = p_match;
  if sp is null or m.id is null then raise exception 'not_found'; end if;
  select * into mp from showdown.match_players where match_id = p_match and player_id = sp;
  if mp.match_id is null then raise exception 'not_found'; end if;
  if m.status <> 'done' or m.guest_id is null then raise exception 'unfinished'; end if;
  if m.finished_at < now() - interval '3 days' then raise exception 'stale_run'; end if;
  pts := case when m.mode = 'hol' then leaderboard.js_round(mp.correct * 15 * 0.5::float8)::int else greatest(0, mp.score) end;
  insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
  select sd_paid into paidn from leaderboard.wealth_days where player_id = me and day = t for update;
  if paidn >= 5 then reason := 'capped';
  elsif pts <= 0 then reason := 'zero';
  else
    e := leaderboard.gain(me, leaderboard.earnings(pts, leaderboard.wealth_of(me), false, 1), t);
    reason := case when e > 0 then 'paid' else 'zero' end;
    if reason = 'paid' then rb := leaderboard.right_bonus(me, e, mp.correct, t); e := e + rb; end if; -- 5 right = 2x cash
    if reason = 'paid' then update leaderboard.wealth_days set sd_paid = sd_paid + 1 where player_id = me and day = t; end if;
  end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, 'match', p_match::text, t, pts, e, jsonb_build_object('mode', m.mode, 'reason', reason, 'right_bonus', rb));
  return leaderboard.wealth_json(me) || jsonb_build_object('status', reason, 'earned', e, 'points', pts);
end $$;

-- 6) the one-time seed clamp allows for the bonus
create or replace function leaderboard.plausible_wealth(p_player uuid) returns bigint language plpgsql stable security definer set search_path = '' as $$
declare f bigint := 0; r record; n int; k int; j int; q int[] := array_fill(100, array[12]);
begin
  for r in select per_q, doubled, case when game = 'ladder' then (select count(*) from unnest(per_q) v where v > 0) else (select count(*) from unnest(per_q) v where v >= 60) end::int as rights from leaderboard.daily where player_id = p_player order by day loop
    declare before bigint := f; begin
      f := leaderboard.sim_run(f, r.per_q::int[], true);
      f := leaderboard.cap_gain(f, leaderboard.js_round((f - before)::float8 * (leaderboard.right_bonus_mult(r.rights) - 1)));
      if r.doubled then f := leaderboard.cap_gain(f, (f - before)::float8); end if;
    end;
  end loop;
  select greatest(count(*), 1) + 2 into n from leaderboard.daily where player_id = p_player;
  for k in 1..n loop
    declare before bigint := f; begin
      f := leaderboard.sim_run(f, q, false);
      f := leaderboard.cap_gain(f, leaderboard.js_round((f - before)::float8 * 2)); -- 10 right = 3x
    end;
    for j in 1..5 loop f := leaderboard.cap_gain(f, leaderboard.earnings(3000, f, false, 1)); end loop; -- 1v1 at 3x
    f := leaderboard.cap_gain(f, leaderboard.js_round(40000 * leaderboard.tier_mult(f)));
    f := leaderboard.cap_gain(f, leaderboard.js_round(75000 * leaderboard.tier_mult(f)));
    f := leaderboard.cap_gain(f, leaderboard.js_round(150000 * leaderboard.tier_mult(f)));
  end loop;
  return f;
end $$;

revoke all on function leaderboard.right_bonus_mult(int), leaderboard.right_bonus(uuid, bigint, int, date) from public, anon, authenticated;
