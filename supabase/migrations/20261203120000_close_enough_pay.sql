-- Close-enough pay (David, Dec 3 2026): any guess that is not "Way Off" (>50% off),
-- a timeout, or empty pays at least 10 points. The 35-50% band ("Too Far") was the only
-- scored guess that paid 0; it now pays 10, half of the 20-35% band, so the pace60 curve
-- and caps stay the same. Timeouts / null and guesses more than 50% off stay at -25
-- (clipped to 0 when the run total is 0).
--
-- Backward compatible with live client #55 (4e523b7): Road, Guess Game / practice, and
-- 1v1 are server-scored from the pick, so they start paying immediately. Archive and
-- Daily Run still accept the old 0 from #55 clients; the new client sends 10, which this
-- allowlist adds. Ladder and Higher or Lower are unchanged (they are not percent-off bands).

create or replace function leaderboard.band_points(pick double precision, price double precision, run_total int) returns int
language plpgsql immutable set search_path = '' as $$
declare pct double precision; raw int;
begin
  if pick is null or not (pick > 0) then raw := -25;
  else
    pct := abs(pick - price) / price * 100::float8;
    raw := case when pct > 50 + 1e-9 then -25 when pct <= 1 + 1e-9 then 100 when pct <= 5 + 1e-9 then 80 when pct <= 10 + 1e-9 then 60
      when pct <= 20 + 1e-9 then 40 when pct <= 35 + 1e-9 then 20 else 10 end;
  end if;
  if raw >= 0 then return raw; end if;
  return -least(-raw, greatest(0, run_total));
end $$;

create or replace function showdown.band_points(p_pct numeric) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_pct <= 1 then 100 when p_pct <= 5 then 80 when p_pct <= 10 then 60
    when p_pct <= 20 then 40 when p_pct <= 35 then 20 when p_pct <= 50 then 10 else -25 end
$$;

create or replace function leaderboard.progress_run(p_secret text, p_run uuid, p_mode text, p_day date, p_items text[], p_dirs text[], p_points int[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; k int := 0; i int; total int := 0; pts int;
  prices double precision[]; e bigint := 0; pr leaderboard.mode_progress;
  streak int := 0; rights int := 0; wrongs int := 0; paid double precision; ok boolean; v int;
begin
  if p_run is null or p_mode is null or p_mode not in ('hol', 'archive') then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'run_progress', 600, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = p_mode and ref = p_run::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select started_at into st from leaderboard.run_starts where player_id = me and run_id = p_run and mode = p_mode;
  if st is not null and st < now() - interval '36 hours' then raise exception 'stale_run'; end if;
  select * into pr from leaderboard.mode_progress where player_id = me and run_id = p_run for update;
  if found then
    if pr.mode <> p_mode then raise exception 'bad_run'; end if;
    if pr.created_at < now() - interval '36 hours' then raise exception 'stale_run'; end if;
  end if;

  if p_mode = 'archive' then
    if p_day is null or p_day < date '2026-11-19' or p_day > t then raise exception 'bad_date'; end if;
    n := coalesce(cardinality(p_points), 0);
    if n < 1 or n > leaderboard.questions_for(p_day) or array_ndims(p_points) <> 1 then raise exception 'bad_run'; end if;
    foreach v in array p_points loop
      if v is null or v < -25 or (v >= 0 and v not in (100, 80, 60, 40, 20, 10, 0)) then raise exception 'bad_run'; end if;
      total := greatest(0, total + v);
    end loop;
    if pr.player_id is not null then
      k := coalesce(cardinality(pr.points), 0);
      if n <= k then
        if p_points is distinct from pr.points[1:n] then raise exception 'bad_run'; end if;
        return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', 0, 'booked', k);
      end if;
      if p_points[1:k] is distinct from pr.points then raise exception 'bad_run'; end if;
    end if;
    if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
    e := leaderboard.credit_run_from(me, p_points, k, false, 1, t);
    insert into leaderboard.mode_progress as x (player_id, run_id, mode, points, earned)
    values (me, p_run, 'archive', p_points, e)
    on conflict (player_id, run_id) do update set points = excluded.points, earned = x.earned + excluded.earned, updated_at = now();
  else
    n := coalesce(cardinality(p_dirs), 0);
    if n < 1 or n > 300 or cardinality(p_items) not in (n, n + 1) or (select count(distinct x) from unnest(p_items) x) <> cardinality(p_items) then raise exception 'bad_run'; end if;
    if pr.player_id is not null then
      k := coalesce(cardinality(pr.dirs), 0);
      if n <= k then
        if p_items[1:cardinality(pr.items)] is distinct from pr.items or p_dirs is distinct from pr.dirs[1:n] then raise exception 'bad_run'; end if;
        return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', 0, 'booked', k);
      end if;
      if p_items[1:cardinality(pr.items)] is distinct from pr.items or p_dirs[1:k] is distinct from pr.dirs then raise exception 'bad_run'; end if;
    end if;
    select array_agg(i2.price::float8 order by u.ord) into prices
    from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'hol' and i2.hol_weight > 0;
    if coalesce(cardinality(prices), 0) <> cardinality(p_items) then raise exception 'bad_items'; end if;
    if st is not null and now() < st + make_interval(secs => n * 1.2) then raise exception 'too_fast'; end if;
    for i in 1..n loop
      if wrongs >= 3 then raise exception 'bad_run'; end if;
      if p_dirs[i] is not null and p_dirs[i] not in ('higher', 'lower') then raise exception 'bad_run'; end if;
      if i + 1 > cardinality(prices) then raise exception 'bad_run'; end if;
      ok := p_dirs[i] is not null and ((p_dirs[i] = 'higher' and prices[i + 1] > prices[i]) or (p_dirs[i] = 'lower' and prices[i + 1] < prices[i]));
      if ok then
        streak := streak + 1; rights := rights + 1;
        if i > k then
          paid := leaderboard.take_pot(me, t, leaderboard.hol_points(streak)::float8 * 0.5::float8);
          if paid > 0 then e := e + leaderboard.hol_gain(me, paid, t); end if;
        end if;
      else streak := 0; wrongs := wrongs + 1; end if;
    end loop;
    insert into leaderboard.mode_progress as x (player_id, run_id, mode, items, dirs, earned)
    values (me, p_run, 'hol', p_items, p_dirs, e)
    on conflict (player_id, run_id) do update set items = excluded.items, dirs = excluded.dirs, earned = x.earned + excluded.earned, updated_at = now();
  end if;
  if pr.player_id is null then
    delete from leaderboard.mode_progress where player_id = me and updated_at < now() - interval '3 days';
  end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'booked', n);
end $$;

create or replace function leaderboard.submit_run(p_secret text, p_run uuid, p_mode text, p_day date, p_items text[], p_picks double precision[], p_dirs text[], p_points int[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; streak int := 0; rights int := 0; wrongs int := 0;
  paid double precision; v int; ok boolean; rb bigint := 0; pr leaderboard.mode_progress; k int := 0; pre bigint := 0;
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
      if v is null or v < -25 or (v >= 0 and v not in (100, 80, 60, 40, 20, 10, 0)) then raise exception 'bad_run'; end if;
      total := greatest(0, total + v);
    end loop;
    if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
    per_q := p_points;
    select * into pr from leaderboard.mode_progress where player_id = me and run_id = p_run and mode = 'archive' for update;
    if found then
      k := coalesce(cardinality(pr.points), 0);
      if k > n or p_points[1:k] is distinct from pr.points then raise exception 'bad_run'; end if;
      pre := pr.earned;
      e := pre + leaderboard.credit_run_from(me, per_q, k, false, 1, t);
    else
      e := leaderboard.credit_run(me, per_q, false, 1, t);
    end if;
  else
    n := coalesce(cardinality(p_dirs), 0);
    if n < 1 or n > 300 or cardinality(p_items) not in (n, n + 1) or (select count(distinct x) from unnest(p_items) x) <> cardinality(p_items) then raise exception 'bad_run'; end if;
    select array_agg(i2.price::float8 order by u.ord) into prices
    from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'hol' and i2.hol_weight > 0;
    if coalesce(cardinality(prices), 0) <> cardinality(p_items) then raise exception 'bad_items'; end if;
    if st is not null and now() < st + make_interval(secs => n * 1.2) then raise exception 'too_fast'; end if;
    select * into pr from leaderboard.mode_progress where player_id = me and run_id = p_run and mode = 'hol' for update;
    if found then
      k := coalesce(cardinality(pr.dirs), 0);
      if k > n or p_dirs[1:k] is distinct from pr.dirs or p_items[1:cardinality(pr.items)] is distinct from pr.items then raise exception 'bad_run'; end if;
      pre := pr.earned;
    end if;
    for i in 1..n loop
      if wrongs >= 3 then raise exception 'bad_run'; end if;
      if p_dirs[i] is not null and p_dirs[i] not in ('higher', 'lower') then raise exception 'bad_run'; end if;
      if i + 1 > cardinality(prices) then raise exception 'bad_run'; end if;
      ok := p_dirs[i] is not null and ((p_dirs[i] = 'higher' and prices[i + 1] > prices[i]) or (p_dirs[i] = 'lower' and prices[i + 1] < prices[i]));
      if ok then
        streak := streak + 1; rights := rights + 1;
        if i > k then
          paid := leaderboard.take_pot(me, t, leaderboard.hol_points(streak)::float8 * 0.5::float8);
          if paid > 0 then e := e + leaderboard.hol_gain(me, paid, t); end if;
        end if;
      else streak := 0; wrongs := wrongs + 1; end if;
    end loop;
    e := e + pre;
    total := rights;
  end if;
  if p_mode <> 'hol' then rights := (select count(*) from unnest(per_q) x where x >= 60); end if;
  rb := leaderboard.right_bonus(me, e, rights, t); e := e + rb;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, p_mode, p_run::text, t, total, e, case when p_mode = 'hol' then jsonb_build_object('right', rights, 'answered', n, 'online', st is not null, 'right_bonus', rb, 'progress_n', k, 'progress_earned', pre)
    else jsonb_build_object('per_q', per_q, 'online', st is not null, 'run_day', p_day, 'right_bonus', rb, 'progress_q', k, 'progress_earned', pre) end);
  delete from leaderboard.run_starts where player_id = me and run_id = p_run;
  delete from leaderboard.mode_progress where player_id = me and run_id = p_run;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'points', total);
end $$;

create or replace function leaderboard.submit_daily(p_secret text, p_day date, p_points int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); n int; total int := 0; v int; s timestamptz; d leaderboard.daily;
begin
  if p_day is null or p_day not in (t, t - 1) then raise exception 'bad_date'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'no_start'; end if;
  perform leaderboard.check_rate(me, 'submit', 30, interval '1 hour');
  select * into d from leaderboard.daily where player_id = me and day = p_day;
  if found then
    return jsonb_build_object('status', 'already', 'day', p_day, 'points', d.points, 'doubled', d.doubled);
  end if;
  n := leaderboard.questions_for(p_day);
  if p_points is null or cardinality(p_points) <> n or array_ndims(p_points) <> 1 then raise exception 'bad_run'; end if;
  foreach v in array p_points loop
    if v is null then raise exception 'bad_run'; end if;
    if v < 0 then
      if v < -25 then raise exception 'bad_run'; end if;
      total := greatest(0, total - 25);
    elsif v in (100, 80, 60, 40, 20, 10, 0) then
      total := total + v;
    else
      raise exception 'bad_run';
    end if;
  end loop;
  select started_at into s from leaderboard.starts where player_id = me and day = p_day;
  if s is null then raise exception 'no_start'; end if;
  if now() < s + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
  insert into leaderboard.daily (player_id, day, base_points, points, per_q)
  values (me, p_day, total, total, p_points::smallint[]) on conflict do nothing;
  if not found then
    select * into d from leaderboard.daily where player_id = me and day = p_day;
    return jsonb_build_object('status', 'already', 'day', p_day, 'points', d.points, 'doubled', d.doubled);
  end if;
  insert into leaderboard.weekly as w (player_id, week, points) values (me, leaderboard.week_of(p_day), total)
  on conflict (player_id, week) do update set points = w.points + excluded.points, updated_at = now();
  insert into leaderboard.totals as x (player_id, points, days) values (me, total, 1)
  on conflict (player_id) do update set points = x.points + excluded.points, days = x.days + 1, updated_at = now();
  return jsonb_build_object('status', 'ok', 'day', p_day, 'points', total, 'doubled', false);
end $$;
