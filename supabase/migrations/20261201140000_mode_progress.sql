-- Per-question wealth for Higher or Lower, archive, and Daily Ladder (David, Dec 1 2026).
-- NOT APPLIED until tests pass: finished-game payouts must stay identical for clients that only submit at the end.
--
-- Higher or Lower / archive: same idea as road.progress (answers are a prefix). Each progress call pays only
-- the new answers; submit_run at finish pays the unpaid tail plus the 5-right bonus on the whole run.
-- Daily Ladder: locked steps do not arrive in array order, so mid-game wealth is settled to a dry-run of
-- credit_run from a snapshot of wealth at the first progress call. A finished insert then settles to the
-- same dry-run of the final steps (plus the perfect bonus) and applies the 5-right bonus, so a finished
-- game pays the same as a finish-only submit. The Daily points board still gets a row only when the game
-- is finished. Pace, caps, and formulas are unchanged.

create table if not exists leaderboard.mode_progress (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  run_id uuid not null,
  mode text not null check (mode in ('hol', 'archive')),
  items text[] not null default '{}',
  dirs text[] not null default '{}',
  points int[] not null default '{}',
  earned bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, run_id)
);
alter table leaderboard.mode_progress enable row level security;
revoke all on table leaderboard.mode_progress from public, anon, authenticated;

create table if not exists leaderboard.daily_progress (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  day date not null,
  game text not null check (game in ('daily', 'ladder')),
  per_q int[] not null default '{}',
  points int[] not null default '{}',
  attempts jsonb,
  start_wealth bigint not null,
  start_day_earned bigint not null,
  start_chal bigint not null,
  earned bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, day)
);
alter table leaderboard.daily_progress enable row level security;
revoke all on table leaderboard.daily_progress from public, anon, authenticated;

-- Same loop as credit_run, but only questions after p_from are paid (combo still runs over the whole array).
create or replace function leaderboard.credit_run_from(p_player uuid, p_per_q int[], p_from int, p_daily boolean, p_pay double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v int; i int := 0; combo int := 0; paid double precision; total bigint := 0;
begin
  foreach v in array p_per_q loop
    i := i + 1;
    combo := case when v >= 60 then combo + 1 else 0 end;
    if i > coalesce(p_from, 0) then
      paid := greatest(0, v)::float8 * p_pay;
      if not p_daily and paid > 0 then paid := leaderboard.take_pot(p_player, p_day, paid); end if;
      if paid > 0 then
        total := total + leaderboard.gain(p_player, leaderboard.earnings(paid, leaderboard.wealth_of(p_player), p_daily, leaderboard.combo_mult(combo)), p_day);
      end if;
    end if;
  end loop;
  return total;
end $$;

-- Dry-run of credit_run+gain from a wealth snapshot (no writes). Used to settle Daily Ladder so a finished
-- game matches a finish-only credit_run from the same starting wealth.
create or replace function leaderboard.credit_run_dry(p_start_wealth bigint, p_start_day_earned bigint, p_start_chal bigint, p_per_q int[], p_daily boolean, p_pay double precision, p_pot_used double precision) returns bigint
language plpgsql immutable set search_path = '' as $$
declare v int; combo int := 0; paid double precision; total bigint := 0;
  w bigint := greatest(0, coalesce(p_start_wealth, 0));
  day_earned bigint := greatest(0, coalesce(p_start_day_earned, 0));
  day_start bigint; pot double precision := greatest(0, coalesce(p_pot_used, 0));
  raw double precision; nw bigint; d bigint; ceil bigint; chal bigint := greatest(0, coalesce(p_start_chal, 0));
begin
  day_start := w - day_earned; if day_start < 0 then day_start := 0; end if;
  foreach v in array coalesce(p_per_q, '{}') loop
    combo := case when v >= 60 then combo + 1 else 0 end;
    paid := greatest(0, v)::float8 * p_pay;
    if not p_daily and paid > 0 then
      paid := greatest(0::float8, least(paid, 1200::float8 - pot));
      pot := pot + paid;
    end if;
    if paid > 0 then
      raw := leaderboard.earnings(paid, w, p_daily, leaderboard.combo_mult(combo));
      if raw is not null and raw > 0 then
        ceil := leaderboard.day_wealth_ceil(day_start) + chal;
        nw := least(leaderboard.cap_gain(w, raw), ceil);
        d := nw - w;
        if d > 0 then w := nw; day_earned := day_earned + d; total := total + d; end if;
      end if;
    end if;
  end loop;
  return total;
end $$;

-- Add a pre-computed (already capped) amount to wealth / day / week, same row shape as gain().
create or replace function leaderboard.apply_delta(p_player uuid, p_delta bigint, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare d bigint := coalesce(p_delta, 0);
begin
  if d <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  update leaderboard.wealth set wealth = wealth + d, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;

-- ---------- Higher or Lower / archive progress ----------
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
      if v is null or v < -25 or (v >= 0 and v not in (100, 80, 60, 40, 20, 0)) then raise exception 'bad_run'; end if;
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

create or replace function public.lb_run_progress(p_secret text, p_run uuid, p_mode text, p_day date, p_items text[], p_dirs text[], p_points int[]) returns jsonb
language sql security invoker set search_path = '' as $$ select leaderboard.progress_run(p_secret, p_run, p_mode, p_day, p_items, p_dirs, p_points) $$;

-- submit_run: live definition, plus unpaid-tail payment when mode_progress exists. Practice path unchanged.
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
      if v is null or v < -25 or (v >= 0 and v not in (100, 80, 60, 40, 20, 0)) then raise exception 'bad_run'; end if;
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

-- ---------- Daily / Ladder progress ----------
create or replace function leaderboard.progress_ladder(p_secret text, p_day date, p_attempts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); s timestamptz; ans text[]; sc record; pay int[]; desired bigint; delta bigint := 0;
  pr leaderboard.daily_progress; w0 bigint; de0 bigint; ch0 bigint;
begin
  if p_day is null or p_day not in (t, t - 1) then raise exception 'bad_date'; end if;
  select ids into ans from leaderboard.ladder_days where day = p_day;
  if ans is null then raise exception 'not_ladder_day'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'no_start'; end if;
  perform leaderboard.check_rate(me, 'run_progress', 600, interval '1 hour');
  if exists (select 1 from leaderboard.daily where player_id = me and day = p_day) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select started_at into s from leaderboard.starts where player_id = me and day = p_day;
  if s is null then raise exception 'no_start'; end if;
  if now() < s + interval '4 seconds' then raise exception 'too_fast'; end if;
  if now() > s + interval '15 minutes' then raise exception 'too_late'; end if;
  sc := leaderboard.ladder_score(ans, p_attempts);
  -- mid-game: steps only, never the perfect bonus (that is settled at finish)
  pay := sc.steps;
  select * into pr from leaderboard.daily_progress where player_id = me and day = p_day for update;
  if found then
    if pr.game <> 'ladder' then raise exception 'bad_run'; end if;
    if pr.attempts is not null and p_attempts is not null
       and jsonb_array_length(p_attempts) <= jsonb_array_length(pr.attempts)
       and p_attempts is not distinct from (select jsonb_agg(v order by o) from jsonb_array_elements(pr.attempts) with ordinality u(v,o) where o <= jsonb_array_length(p_attempts)) then
      return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', 0, 'booked', jsonb_array_length(p_attempts));
    end if;
    if pr.attempts is not null and p_attempts is not null
       and (jsonb_array_length(p_attempts) < jsonb_array_length(pr.attempts)
            or (select jsonb_agg(v order by o) from jsonb_array_elements(p_attempts) with ordinality u(v,o) where o <= jsonb_array_length(pr.attempts)) is distinct from pr.attempts) then
      raise exception 'bad_run';
    end if;
    w0 := pr.start_wealth; de0 := pr.start_day_earned; ch0 := pr.start_chal;
  else
    insert into leaderboard.wealth (player_id) values (me) on conflict do nothing;
    w0 := leaderboard.wealth_of(me);
    select coalesce(earned, 0) into de0 from leaderboard.wealth_days where player_id = me and day = t;
    de0 := coalesce(de0, 0);
    ch0 := leaderboard.day_challenge_earned(me, t);
    delete from leaderboard.daily_progress where player_id = me and updated_at < now() - interval '3 days';
  end if;
  desired := leaderboard.credit_run_dry(w0, de0, ch0, pay, true, 0.45::float8, 0);
  delta := desired - coalesce(pr.earned, 0);
  if delta > 0 then perform leaderboard.apply_delta(me, delta, t); end if;
  insert into leaderboard.daily_progress as x (player_id, day, game, per_q, attempts, start_wealth, start_day_earned, start_chal, earned)
  values (me, p_day, 'ladder', pay, p_attempts, w0, de0, ch0, desired)
  on conflict (player_id, day) do update set per_q = excluded.per_q, attempts = excluded.attempts, earned = excluded.earned, updated_at = now();
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', greatest(0, delta), 'booked', jsonb_array_length(p_attempts));
end $$;

create or replace function public.lb_ladder_progress(p_secret text, p_day date, p_attempts jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select leaderboard.progress_ladder(p_secret, p_day, p_attempts) $$;

-- on_daily_wealth: live definition, plus settle-from-snapshot when daily_progress exists so a finished game
-- pays the same as a finish-only insert (credit_run from the snapshotted start wealth, then the 5-right bonus).
create or replace function leaderboard.on_daily_wealth() returns trigger language plpgsql security definer set search_path = '' as $$
declare e bigint; rb bigint := 0; rights int; d date := leaderboard.ny_today(); prev bigint; pay int[];
  pr leaderboard.daily_progress; desired bigint; delta bigint;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily' and ref = new.day::text) then return new; end if;
    pay := new.per_q::int[];
    if new.game = 'ladder' and new.base_points > (select coalesce(sum(v), 0) from unnest(new.per_q) v) then
      pay := pay || (new.base_points - (select coalesce(sum(v), 0) from unnest(new.per_q) v))::int;
    end if;
    select * into pr from leaderboard.daily_progress where player_id = new.player_id and day = new.day for update;
    if found then
      if new.game = 'ladder' then
        desired := leaderboard.credit_run_dry(pr.start_wealth, pr.start_day_earned, pr.start_chal, pay, true, 0.45::float8, 0);
      else
        desired := leaderboard.credit_run_dry(pr.start_wealth, pr.start_day_earned, pr.start_chal, pay, true, 1, 0);
      end if;
      delta := desired - coalesce(pr.earned, 0);
      if delta > 0 then perform leaderboard.apply_delta(new.player_id, delta, d); end if;
      e := desired;
      delete from leaderboard.daily_progress where player_id = new.player_id and day = new.day;
    else
      e := leaderboard.credit_run(new.player_id, pay, true, case when new.game = 'ladder' then 0.45 else 1 end, d);
    end if;
    rights := case when new.game = 'ladder' then (select count(*) from unnest(new.per_q) v where v > 0) else (select count(*) from unnest(new.per_q) v where v >= 60) end;
    rb := leaderboard.right_bonus(new.player_id, e, rights, d); e := e + rb;
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
    values (new.player_id, 'daily', new.day::text, d, new.base_points, e, jsonb_build_object('per_q', new.per_q, 'run_day', new.day, 'right_bonus', rb) || case when new.game = 'ladder' then jsonb_build_object('game', 'ladder') else '{}'::jsonb end || case when pr.player_id is not null then jsonb_build_object('progress_earned', pr.earned) else '{}'::jsonb end);
  elsif tg_op = 'UPDATE' and new.doubled and not old.doubled then
    if exists (select 1 from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily2x' and ref = new.day::text) then return new; end if;
    select earned into prev from leaderboard.wealth_events where player_id = new.player_id and kind = 'daily' and ref = new.day::text;
    e := leaderboard.gain(new.player_id, coalesce(prev, 0)::float8, d);
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned) values (new.player_id, 'daily2x', new.day::text, d, new.base_points, e);
  end if;
  return new;
end $$;

revoke all on function leaderboard.credit_run_from(uuid, int[], int, boolean, double precision, date) from public, anon, authenticated;
revoke all on function leaderboard.credit_run_dry(bigint, bigint, bigint, int[], boolean, double precision, double precision) from public, anon, authenticated;
revoke all on function leaderboard.apply_delta(uuid, bigint, date) from public, anon, authenticated;
revoke all on function leaderboard.progress_run(text, uuid, text, date, text[], text[], int[]) from public, anon, authenticated;
revoke all on function leaderboard.progress_ladder(text, date, jsonb) from public, anon, authenticated;
revoke all on function public.lb_run_progress(text, uuid, text, date, text[], text[], int[]) from public;
revoke all on function public.lb_ladder_progress(text, date, jsonb) from public;
grant execute on function leaderboard.progress_run(text, uuid, text, date, text[], text[], int[]) to anon, authenticated;
grant execute on function leaderboard.progress_ladder(text, date, jsonb) to anon, authenticated;
grant execute on function public.lb_run_progress(text, uuid, text, date, text[], text[], int[]) to anon, authenticated;
grant execute on function public.lb_ladder_progress(text, date, jsonb) to anon, authenticated;
