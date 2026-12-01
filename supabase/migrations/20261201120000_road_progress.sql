-- Per-question wealth for Road to Riches (David, Dec 1 2026 11:3x AM ET, t888u: "I need any question to add points even if
-- they dont finish"). NOT APPLIED: live DB economy changes need David's approval. Client gate: src/road/gates.ts
-- ROAD_PROGRESS_READY (flip to true only after this is applied).
--
-- Before: road.submit books a Road run only when the run is finished, so an abandoned run (closed tab, never resumed)
-- credits nothing on the server. After: the client sends the answered prefix after every answer (road.progress); each
-- call pays ONLY the questions not paid yet, with the exact same per-question math as road.submit (band points with the
-- running total, combo, shared daily pot, earnings at current wealth, day ceiling via leaderboard.gain). The run's pay
-- rate (0.5 for the first 3 runs of the day, then 0.15) is fixed once, at the run's first progress call, and the
-- practice_runs counter is bumped once per run (as before). road.submit then pays only the unpaid tail plus the
-- end-of-run extras (5-right bonus on the WHOLE run's base, coins), so a finished run pays exactly what it paid before
-- and nothing is counted twice. Pace (pace60) is unchanged: same formulas, same caps, same order of gains.
-- Based on the LIVE road.submit / road.credit definitions read Dec 1 2026 (mult = 1, no turbo wealth).

create table if not exists leaderboard.run_progress (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  run_id uuid not null,
  items text[] not null default '{}',
  picks double precision[] not null default '{}',
  per_q int[] not null default '{}',
  total int not null default 0,
  pay double precision not null,
  earned bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, run_id)
);
alter table leaderboard.run_progress enable row level security;
revoke all on table leaderboard.run_progress from public, anon, authenticated;

-- Same loop as road.credit, but the combo runs over the whole array and only questions after p_from are paid.
create or replace function road.credit_from(p_player uuid, p_per_q int[], p_from int, p_pay double precision, p_mult double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v int; i int := 0; combo int := 0; paid double precision; total bigint := 0;
begin
  foreach v in array p_per_q loop
    i := i + 1;
    combo := case when v >= 60 then combo + 1 else 0 end;
    if i > p_from then
      paid := greatest(0, v)::float8 * p_pay;
      if paid > 0 then paid := leaderboard.take_pot(p_player, p_day, paid); end if;
      if paid > 0 then
        total := total + leaderboard.gain(p_player, leaderboard.earnings(paid, leaderboard.wealth_of(p_player), false, leaderboard.combo_mult(combo)) * p_mult, p_day);
      end if;
    end if;
  end loop;
  return total;
end $$;

-- Book the answered prefix of an unfinished Road run. Idempotent: a prefix already booked (or shorter) pays 0; a prefix
-- that disagrees with what was booked is refused. Same validation and timing check as road.submit.
create or replace function road.progress(p_secret text, p_run uuid, p_items text[], p_picks double precision[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; k int := 0; i int; total int := 0; pts int;
  prices double precision[]; per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; pr leaderboard.run_progress;
  mult constant double precision := 1; -- keep equal to road.submit
begin
  if p_run is null then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'run_progress', 600, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'practice' and ref = p_run::text) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select started_at into st from leaderboard.run_starts where player_id = me and run_id = p_run and mode = 'practice';
  if st is not null and st < now() - interval '36 hours' then raise exception 'stale_run'; end if;
  n := coalesce(cardinality(p_items), 0);
  if n < 1 or n > 10 or cardinality(p_picks) <> n or (select count(distinct x) from unnest(p_items) x) <> n then raise exception 'bad_run'; end if;
  select * into pr from leaderboard.run_progress where player_id = me and run_id = p_run for update;
  if found then
    if pr.created_at < now() - interval '36 hours' then raise exception 'stale_run'; end if;
    k := cardinality(pr.items);
    if n <= k then
      if p_items is distinct from pr.items[1:n] or p_picks is distinct from pr.picks[1:n] then raise exception 'bad_run'; end if;
      return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', 0, 'booked', k);
    end if;
    if p_items[1:k] is distinct from pr.items or p_picks[1:k] is distinct from pr.picks then raise exception 'bad_run'; end if;
  end if;
  select array_agg(i2.price::float8 order by u.ord) into prices
  from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'price' and i2.active;
  if coalesce(cardinality(prices), 0) <> n then raise exception 'bad_items'; end if;
  if st is not null and now() < st + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
  for i in 1..n loop
    if p_picks[i] is not null and (p_picks[i] <= 0 or p_picks[i] > 1e13) then raise exception 'bad_run'; end if;
    pts := leaderboard.band_points(p_picks[i], prices[i], total);
    total := greatest(0, total + pts); per_q := per_q || pts;
  end loop;
  if pr.player_id is null then
    insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
    update leaderboard.wealth_days set practice_runs = practice_runs + 1 where player_id = me and day = t returning practice_runs into runs;
    pay := case when runs <= 3 then 0.5::float8 else 0.15::float8 end; -- payouts.ts practiceFactor
    -- tidy this player's long-abandoned rows (past every stale window)
    delete from leaderboard.run_progress where player_id = me and updated_at < now() - interval '3 days';
  else
    pay := pr.pay;
  end if;
  e := road.credit_from(me, per_q, k, pay, mult, t);
  insert into leaderboard.run_progress as x (player_id, run_id, items, picks, per_q, total, pay, earned)
  values (me, p_run, p_items, p_picks, per_q, total, pay, e)
  on conflict (player_id, run_id) do update set items = excluded.items, picks = excluded.picks, per_q = excluded.per_q,
    total = excluded.total, earned = x.earned + excluded.earned, updated_at = now();
  perform road.note_reached(me);
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'booked', n);
end $$;

create or replace function public.lb_road_progress(p_secret text, p_run uuid, p_items text[], p_picks double precision[]) returns jsonb
language sql security invoker set search_path = '' as $$ select road.progress(p_secret, p_run, p_items, p_picks) $$;

-- road.submit: live definition, plus: a run with booked progress pays only its unpaid tail (no second practice_runs bump,
-- same pay rate); the 5-right bonus is on the whole run's base (progress + tail), exactly as before.
create or replace function road.submit(p_secret text, p_run uuid, p_items text[], p_picks double precision[], p_ride text, p_coins int default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; rights int; rb bigint := 0; bl int := 0; boost bigint := 0;
  mult constant double precision := 1; -- src/road/road.ts ROAD_PAY_MULT (was 18 to fill the old daily cap)
  coins int := 0; cv bigint := 0; coin_pay bigint := 0; pr leaderboard.run_progress; k int := 0; pre bigint := 0;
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
  select * into pr from leaderboard.run_progress where player_id = me and run_id = p_run for update;
  if found then
    k := cardinality(pr.items);
    if k > n or p_items[1:k] is distinct from pr.items or p_picks[1:k] is distinct from pr.picks then raise exception 'bad_run'; end if;
    pay := pr.pay; pre := pr.earned;
  else
    insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
    update leaderboard.wealth_days set practice_runs = practice_runs + 1 where player_id = me and day = t returning practice_runs into runs;
    pay := case when runs <= 3 then 0.5::float8 else 0.15::float8 end;
  end if;
  e := pre + road.credit_from(me, per_q, k, pay, mult, t);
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
  values (me, 'practice', p_run::text, t, total, e, jsonb_build_object('per_q', per_q, 'online', st is not null, 'right_bonus', rb, 'ride', p_ride, 'boost', boost, 'mult', mult, 'coins', coins, 'coin_pay', coin_pay, 'progress_q', k, 'progress_earned', pre));
  delete from leaderboard.run_starts where player_id = me and run_id = p_run;
  delete from leaderboard.run_progress where player_id = me and run_id = p_run;
  perform road.note_reached(me);
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'points', total, 'boost', boost, 'coins', coins, 'coin_pay', coin_pay);
end $$;

revoke all on function road.credit_from(uuid, int[], int, double precision, double precision, date) from public, anon, authenticated;
revoke all on function road.progress(text, uuid, text[], double precision[]) from public, anon, authenticated;
revoke all on function public.lb_road_progress(text, uuid, text[], double precision[]) from public;
grant execute on function road.progress(text, uuid, text[], double precision[]) to anon, authenticated;
grant execute on function public.lb_road_progress(text, uuid, text[], double precision[]) to anon, authenticated;
