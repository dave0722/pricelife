-- PRICELIFE WORLD Speedway: race prizes scale with wealth (David t1055u: "Races need to payout accordingly to wealth too").
-- APPLIED LIVE 2026-12-05 (David approved t1063u): moved from supabase/pending. Applied as migration "world_race_points".
-- Order: after 20261205120000_world_race.sql (live). Additive + idempotent: safe to run twice; no data is deleted.
--
-- WHAT CHANGES: a race prize is no longer a fixed dollar amount. The table is in WORLD POINTS per format x place (world.race_formats.pts_*),
-- and the points are paid through the SAME fortune-based rate as Price Hunts and Deliveries (world.book): dollars = points x 1000 x
-- leaderboard.tier_mult(wealth) x world.econ_rate(), then leaderboard.challenge_gain (cap_gain "never skip a ride" + the per-day wealth
-- ceiling). The dollar prize therefore grows with the player's wealth. The points are what count against the 600/day World cap
-- (world.day_points already sums world_race), so a race can never exceed the cap and the cap itself is NOT changed (world.econ_day_points() = 600).
-- NOT changed: the 6-month pace, tier_mult, econ_rate, the anti-farm schedule (first 6 paid races a day in full, next 6 at 50%, then 25%),
-- the 40/hour rate limit, min_seconds, the Championship unlock, the duplicate guard (wealth_events primary key), world.book_fixed.
-- The old prize_* dollar columns are kept (unused) so a rollback is just re-creating the old function.
--
-- CLIENT/SERVER CHECK: the new client sends p_expect_points = the table points it displayed for this format + place (before the daily
-- anti-farm factor, which only the server knows). If it differs from the server's own table the claim is refused with status 'stale'
-- and NOTHING is booked, so a stale cached client can never be paid (or shown) a different prize than the one it advertised.
-- Older clients send no p_expect_points (null): the server pays from its table as before.
-- Points table (mirrors src/world/raceConfig.ts RACE_POINTS): sprint 60/40/25/8, circuit 160/100/60/16, championship 320/200/120/32.

alter table world.race_formats add column if not exists pts_1 int not null default 0 check (pts_1 >= 0);
alter table world.race_formats add column if not exists pts_2 int not null default 0 check (pts_2 >= 0);
alter table world.race_formats add column if not exists pts_3 int not null default 0 check (pts_3 >= 0);
alter table world.race_formats add column if not exists pts_other int not null default 0 check (pts_other >= 0);
update world.race_formats set pts_1 = 60,  pts_2 = 40,  pts_3 = 25,  pts_other = 8  where format = 'sprint';
update world.race_formats set pts_1 = 160, pts_2 = 100, pts_3 = 60,  pts_other = 16 where format = 'circuit';
update world.race_formats set pts_1 = 320, pts_2 = 200, pts_3 = 120, pts_other = 32 where format = 'championship';

-- the 7-argument versions are replaced by an 8-argument one (p_expect_points defaults to null, so 7-argument calls keep working and
-- PostgREST never sees two overloads)
drop function if exists public.lb_world_race_claim(text, text, text, text, int, numeric, numeric);
drop function if exists world.race_claim(text, text, text, text, int, numeric, numeric);

create or replace function world.race_claim(p_secret text, p_race text, p_format text, p_difficulty text, p_place int, p_seconds numeric, p_best_lap numeric, p_expect_points int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; f world.race_formats; t date := leaderboard.ny_today(); paid int; bpts int; fac numeric; needed int;
  w bigint; unit float8; room int; pts int; cap boolean; pay bigint; full_prize bigint; e bigint; champ boolean;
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
  bpts := case p_place when 1 then f.pts_1 when 2 then f.pts_2 when 3 then f.pts_3 else f.pts_other end;
  -- the client must be showing the same table as the server: otherwise refuse BEFORE booking anything
  if p_expect_points is not null and p_expect_points <> bpts then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'stale', 'base_points', bpts, 'expected', p_expect_points); end if;
  select count(*) into paid from leaderboard.wealth_events where player_id = me and kind = 'world_race' and day = t and earned > 0;
  fac := world.race_factor(paid); needed := round(bpts * fac)::int;
  w := leaderboard.wealth_of(me);
  unit := 1000::float8 * leaderboard.tier_mult(w) * world.econ_rate();   -- the same $/point as world.book (hunts, deliveries)
  room := greatest(0, world.econ_day_points() - world.day_points(me, t));
  pts := least(needed, room); cap := needed > room;
  full_prize := round(needed::float8 * unit)::bigint;                          -- the whole prize at this wealth, before the day cap
  pay := round(pts::float8 * unit)::bigint;
  e := world.book_fixed(me, 'world_race', p_race, pay, pts, jsonb_build_object('format', p_format, 'place', p_place, 'seconds', round(p_seconds, 2), 'best_lap', p_best_lap, 'factor', fac, 'base_points', bpts, 'full_points', needed, 'prize', full_prize, 'capped', cap));
  if e < 0 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'duplicate'); end if;
  if p_format = 'circuit' and p_place <= 3 then
    insert into world.race_progress (player_id, championship) values (me, true) on conflict (player_id) do update set championship = true, updated_at = now(); end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'format', p_format, 'place', p_place, 'base_points', bpts, 'full_points', needed, 'prize', full_prize, 'factor', fac, 'earned', e, 'points', pts, 'capped', cap, 'day_points', world.day_points(me, t), 'day_cap', world.econ_day_points());
end $$;

create or replace function public.lb_world_race_claim(p_secret text, p_race text, p_format text, p_difficulty text, p_place int, p_seconds numeric, p_best_lap numeric, p_expect_points int default null)
returns jsonb language sql security invoker set search_path = '' as $$ select world.race_claim(p_secret, p_race, p_format, p_difficulty, p_place, p_seconds, p_best_lap, p_expect_points) $$;

revoke all on function world.race_claim(text, text, text, text, int, numeric, numeric, int) from public;
grant execute on function world.race_claim(text, text, text, text, int, numeric, numeric, int) to anon, authenticated;
revoke all on function public.lb_world_race_claim(text, text, text, text, int, numeric, numeric, int) from public;
grant execute on function public.lb_world_race_claim(text, text, text, text, int, numeric, numeric, int) to anon, authenticated;
