-- PRICELIFE WORLD Speedway race prizes (David t1025u).
-- APPLIED to live Supabase 2026-12-05 (David approved, t1048u). src/world/raceConfig.ts WORLD_RACE_SERVER is true.
-- Order: after 20261203190000_world_economy.sql and 20261204090000_world_wealth_sync.sql.
-- (Preview builds keep paying from their local ledger either way.)
--
-- One economy: a race prize is booked in the EXISTING wealth ledger (leaderboard.wealth_events, kind 'world_race') and paid through the
-- EXISTING leaderboard.challenge_gain, so cap_gain (never skip a ride) and the per-New-York-day wealth ceiling
-- (leaderboard.day_wealth_ceil) apply exactly as for Price Hunts and Deliveries.
--
-- DAILY CAP (David t1026u): race prizes COUNT toward the 600 World-points/day cap. Dollars convert to points with the inverse of
-- world.book / payFor: points = round(prize / (1000 * leaderboard.tier_mult(wealth) * world.econ_rate())). world.day_points sums
-- world_hunt / world_collection / world_delivery / world_race. If the prize would exceed the remaining cap, pay only the dollars
-- for the points left (pts * 1000 * tier_mult * econ_rate) and return capped = true. A $0 leftover still books the race id (no
-- duplicate later). Anti-farm tiers (first 6 full, next 6 half, then a quarter) and the 40/hour rate limit stay in place.
--
-- Anti-abuse: the client never sends an amount. The server recomputes the prize from its own table (format x place) and the day's paid
-- count. Duplicate claims: wealth_events primary key (player, kind, ref) with ref = the race id (one prize per race, ever). A finish
-- faster than world.race_formats.min_seconds (an absolute floor far below any real lap) is refused. The Championship needs a
-- Circuit podium first (world.race_progress). 40 claims per player per hour. No PII. p_difficulty is accepted for older clients
-- and ignored (every race uses the same AI; prizes do not depend on it).

alter table leaderboard.wealth_events drop constraint if exists wealth_events_kind_check;
alter table leaderboard.wealth_events add constraint wealth_events_kind_check
  check (kind = any (array[
    'daily', 'daily2x', 'practice', 'archive', 'hol', 'match',
    'challenge', 'seed', 'road_buy', 'admin_restore',
    'world_hunt', 'world_collection', 'world_delivery',
    'world_spend', 'world_vehicle',
    'world_race'
  ]));

-- the prize table (mirrors src/world/raceConfig.ts RACE_PAYOUTS; the client only displays it)
create table if not exists world.race_formats (
  format text primary key check (format in ('sprint', 'circuit', 'championship')),
  laps int not null check (laps between 1 and 10),
  prize_1 bigint not null check (prize_1 >= 0), prize_2 bigint not null check (prize_2 >= 0), prize_3 bigint not null check (prize_3 >= 0), prize_other bigint not null check (prize_other >= 0),
  min_seconds numeric not null check (min_seconds > 0), -- floor for a whole race (lap 943 m / 70 m/s = 13.5 s per lap; use 12 s per lap)
  needs_unlock boolean not null default false
);
insert into world.race_formats (format, laps, prize_1, prize_2, prize_3, prize_other, min_seconds, needs_unlock) values
  ('sprint',       1,  5000,  3000,  2000,  500, 12, false),
  ('circuit',      3, 15000,  9000,  5000, 1000, 36, false),
  ('championship', 5, 35000, 20000, 12000, 2000, 60, true)
on conflict (format) do update set laps = excluded.laps, prize_1 = excluded.prize_1, prize_2 = excluded.prize_2, prize_3 = excluded.prize_3, prize_other = excluded.prize_other, min_seconds = excluded.min_seconds, needs_unlock = excluded.needs_unlock;

-- progression: the Championship opens after a Circuit podium on Normal or Hard
create table if not exists world.race_progress (player_id uuid primary key references leaderboard.players(id) on delete cascade, championship boolean not null default false, updated_at timestamptz not null default now());
alter table world.race_formats enable row level security; alter table world.race_progress enable row level security; -- no policies: functions only

create or replace function world.race_factor(p_paid_today int) returns numeric language sql immutable as $$
  select case when p_paid_today < 6 then 1.0 when p_paid_today < 12 then 0.5 else 0.25 end::numeric
$$;

-- include world_race in the 600-point daily cap (replaces world.day_points from 20261203190000_world_economy.sql)
create or replace function world.day_points(p_player uuid, p_day date) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.points), 0)::int from leaderboard.wealth_events e
  where e.player_id = p_player and e.day = p_day and e.kind in ('world_hunt', 'world_collection', 'world_delivery', 'world_race')
$$;

-- book a dollar prize once, recording World points (clamped to the remaining day cap). -1 duplicate, else the $ paid
-- (challenge_gain applies cap_gain + the day wealth ceiling).
drop function if exists world.book_fixed(uuid, text, text, bigint, jsonb);
create or replace function world.book_fixed(p_player uuid, p_kind text, p_ref text, p_amount bigint, p_points int, p_detail jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare t date := leaderboard.ny_today(); e bigint; n int;
begin
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
    values (p_player, p_kind, p_ref, t, greatest(coalesce(p_points, 0), 0), 0, p_detail) on conflict do nothing;
  get diagnostics n = row_count; if n = 0 then return -1; end if;
  if coalesce(p_amount, 0) <= 0 then return 0; end if;
  e := leaderboard.challenge_gain(p_player, p_amount::float8, t);
  update leaderboard.wealth_events set earned = e where player_id = p_player and kind = p_kind and ref = p_ref;
  return e;
end $$;

create or replace function world.race_claim(p_secret text, p_race text, p_format text, p_difficulty text, p_place int, p_seconds numeric, p_best_lap numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; f world.race_formats; t date := leaderboard.ny_today(); paid int; base bigint; fac numeric; amt bigint;
  w bigint; unit float8; needed int; room int; pts int; cap boolean; pay bigint; e bigint; champ boolean;
begin
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_race', 40, interval '1 hour');
  -- p_difficulty is accepted (older clients) and ignored
  if p_race is null or p_race !~ '^speedway:[a-z0-9-]{6,48}$' or coalesce(p_difficulty, 'easy') not in ('easy', 'normal', 'hard') or p_place not between 1 and 6 or p_seconds is null or p_seconds <= 0 then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'bad'); end if;
  select * into f from world.race_formats where format = p_format; if f.format is null then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'bad'); end if;
  if f.needs_unlock then select coalesce(championship, false) into champ from world.race_progress where player_id = me;
    if not coalesce(champ, false) then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'locked'); end if; end if;
  if p_seconds < f.min_seconds then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'too_fast', 'seconds', p_seconds); end if;
  select count(*) into paid from leaderboard.wealth_events where player_id = me and kind = 'world_race' and day = t and earned > 0;
  base := case p_place when 1 then f.prize_1 when 2 then f.prize_2 when 3 then f.prize_3 else f.prize_other end;
  fac := world.race_factor(paid); amt := (round(base * fac / 10) * 10)::bigint;
  w := leaderboard.wealth_of(me);
  unit := 1000::float8 * leaderboard.tier_mult(w) * world.econ_rate();
  needed := case when unit > 0 then greatest(0, round(amt::float8 / unit))::int else 0 end;
  room := greatest(0, world.econ_day_points() - world.day_points(me, t));
  pts := least(needed, room); cap := needed > room;
  pay := case when cap then round(pts::float8 * unit)::bigint else amt end;
  e := world.book_fixed(me, 'world_race', p_race, pay, pts, jsonb_build_object('format', p_format, 'place', p_place, 'seconds', round(p_seconds, 2), 'best_lap', p_best_lap, 'factor', fac, 'prize', amt, 'capped', cap));
  if e < 0 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'duplicate'); end if;
  if p_format = 'circuit' and p_place <= 3 then
    insert into world.race_progress (player_id, championship) values (me, true) on conflict (player_id) do update set championship = true, updated_at = now(); end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'format', p_format, 'place', p_place, 'prize', amt, 'factor', fac, 'earned', e, 'points', pts, 'capped', cap, 'day_points', world.day_points(me, t), 'day_cap', world.econ_day_points());
end $$;

create or replace function public.lb_world_race_claim(p_secret text, p_race text, p_format text, p_difficulty text, p_place int, p_seconds numeric, p_best_lap numeric)
returns jsonb language sql security invoker set search_path = '' as $$ select world.race_claim(p_secret, p_race, p_format, p_difficulty, p_place, p_seconds, p_best_lap) $$;

drop function if exists world.book_fixed(uuid, text, text, bigint, jsonb);
revoke all on function world.book_fixed(uuid, text, text, bigint, int, jsonb), world.race_factor(int) from public, anon, authenticated;
revoke all on function world.race_claim(text, text, text, text, int, numeric, numeric) from public;
grant execute on function world.race_claim(text, text, text, text, int, numeric, numeric) to anon, authenticated;
revoke all on function public.lb_world_race_claim(text, text, text, text, int, numeric, numeric) from public;
grant execute on function public.lb_world_race_claim(text, text, text, text, int, numeric, numeric) to anon, authenticated;
