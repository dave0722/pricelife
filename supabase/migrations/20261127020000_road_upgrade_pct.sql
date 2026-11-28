-- ROAD TO RICHES: garage upgrades cost 1–5% of current wealth (David, Nov 27 2026 t661u).
-- Buying level 1 (from 0) is 1%; level 5 is 5%. The server computes the price from
-- leaderboard.wealth_of (never a client-supplied amount). Same integer formula as
-- src/road/road.ts upgradeCost: round-half-up of wealth * (level+1) / 100, with a $1
-- floor except level 1 at $0 wealth which is free so a new player can still buy it.
-- Ride unlock thresholds stay on road.upgrade_costs; that table's cost column is no longer used.

create or replace function road.upgrade_cost(p_wealth bigint, p_level int)
returns bigint
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when greatest(coalesce(p_wealth, 0), 0) = 0 and least(greatest(coalesce(p_level, 0), 0), 4) = 0 then 0
    else greatest(
      1,
      (greatest(coalesce(p_wealth, 0), 0) * (least(greatest(coalesce(p_level, 0), 0), 4) + 1) + 50) / 100
    )
  end
$$;

revoke all on function road.upgrade_cost(bigint, int) from public, anon, authenticated;

create or replace function road.buy(p_secret text, p_ref text, p_ride text, p_stat text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); lvl int; thresh bigint; w bigint; cost bigint;
begin
  if p_ref is null or length(p_ref) > 80 or p_stat not in ('engine', 'turbo', 'time') then raise exception 'bad_buy'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'road_buy', 200, interval '1 hour');
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'road_buy' and ref = p_ref) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'already');
  end if;
  select coalesce((select level from road.garage where player_id = me and ride = p_ride and stat = p_stat), 0) into lvl;
  if lvl >= 5 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'max', 'level', lvl); end if;
  select threshold into thresh from road.upgrade_costs where ride = p_ride and stat = p_stat and level = least(lvl, 4) limit 1;
  if thresh is null then raise exception 'bad_ride'; end if;
  w := leaderboard.wealth_of(me);
  if greatest(w, road.note_reached(me)) < thresh then raise exception 'ride_locked'; end if; -- unlocked once reached, for good
  cost := road.upgrade_cost(w, lvl);
  if w < cost then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'poor', 'cost', cost); end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, 'road_buy', p_ref, t, 0, -cost, jsonb_build_object('ride', p_ride, 'stat', p_stat, 'level', lvl + 1));
  update leaderboard.wealth set wealth = greatest(0, wealth - cost) where player_id = me; -- spend (earned totals untouched)
  insert into road.garage (player_id, ride, stat, level) values (me, p_ride, p_stat, lvl + 1)
  on conflict (player_id, ride, stat) do update set level = excluded.level;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'level', lvl + 1, 'cost', cost);
end $$;
