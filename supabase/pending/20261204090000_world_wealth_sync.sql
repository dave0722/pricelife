-- PRICELIFE WORLD money counts on the board (David t1010u, Dec 4 2026).
-- Depends on: 20261203150000_world_districts.sql (applied live) + 20261203190000_world_economy.sql (World earnings:
-- world.hunt_claim / delivery_start / delivery_finish -> leaderboard.wealth + earned via challenge_gain, deduped by the
-- wealth_events (player, kind, ref) primary key, 600 World points per NY day, 25% of the price game's $/point, rate limited).
-- This file adds World SPENDING: repairs and the 2-per-level dealership vehicles lower spendable wealth
-- (leaderboard.wealth.wealth) and NEVER lifetime earned. Supersedes 20261203233000_world_vehicle_extras.sql (which keyed
-- rows to auth.users; players here are leaderboard.players), so that file is not applied.
-- Anti-abuse: the client never sends a gain. Spends can only lower the spender's own cash, never below $0; one repair is at
-- most $2,000,000 (a fully wrecked level-10 car costs about $1.92M); vehicle prices + level gates come from this table, not
-- the client; every spend ref is booked once (wealth_events PK); 60 spends / 10 min per player. No PII.

alter table leaderboard.wealth_events drop constraint if exists wealth_events_kind_check;
alter table leaderboard.wealth_events add constraint wealth_events_kind_check
  check (kind = any (array[
    'daily', 'daily2x', 'practice', 'archive', 'hol', 'match',
    'challenge', 'seed', 'road_buy', 'admin_restore',
    'world_hunt', 'world_collection', 'world_delivery',
    'world_spend', 'world_vehicle'
  ]));

create table if not exists world.vehicle_prices (
  vehicle_id text primary key check (vehicle_id ~ '^[a-z0-9-]{2,40}$'),
  tier smallint not null check (tier between 0 and 9),
  price bigint not null check (price > 0),
  threshold bigint not null check (threshold >= 0) -- net worth needed (the level's own threshold, src/world/vehicles.ts)
);
-- generated from src/world/vehicleExtras.ts EXTRA_PRICE_BY_TIER + src/world/vehicles.ts
insert into world.vehicle_prices (vehicle_id, tier, price, threshold) values
  ('kei-van', 0, 2500, 0), ('golf-cart', 0, 2500, 0), ('hatchback', 1, 9000, 5000), ('delivery-van', 1, 9000, 5000), ('estate-car', 2, 30000, 600000), ('family-minivan', 2, 30000, 600000), ('yellow-taxi', 3, 90000, 5000000), ('city-bus', 3, 90000, 5000000), ('pickup-truck', 4, 250000, 40000000), ('dune-buggy', 4, 250000, 40000000), ('classic-coupe', 5, 750000, 300000000), ('rally-car', 5, 750000, 300000000), ('motorhome', 6, 2000000, 2500000000), ('non-step-city-bus', 6, 2000000, 2500000000), ('utility-helicopter', 7, 5000000, 20000000000), ('hover-car', 7, 5000000, 20000000000), ('vintage-prop-fighter', 8, 12000000, 150000000000), ('delta-fighter', 8, 12000000, 150000000000), ('scifi-shuttle', 9, 30000000, 1000000000000), ('scifi-dropship', 9, 30000000, 1000000000000)
on conflict (vehicle_id) do update set tier = excluded.tier, price = excluded.price, threshold = excluded.threshold;

create table if not exists world.vehicles_owned (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  vehicle_id text not null references world.vehicle_prices(vehicle_id),
  price_paid bigint not null check (price_paid >= 0),
  bought_at timestamptz not null default now(),
  primary key (player_id, vehicle_id)
);
alter table world.vehicle_prices enable row level security;
alter table world.vehicles_owned enable row level security; -- no policies: functions only

create or replace function world.repair_cap() returns bigint language sql immutable as $$ select 2000000::bigint $$;

-- debit spendable cash once per (kind, ref); never below $0; lifetime earned untouched
create or replace function world.debit(p_player uuid, p_kind text, p_ref text, p_amount bigint, p_detail jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare w bigint; n int;
begin
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  if exists (select 1 from leaderboard.wealth_events where player_id = p_player and kind = p_kind and ref = p_ref) then return 'duplicate'; end if;
  if coalesce(w, 0) < p_amount then return 'insufficient'; end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
    values (p_player, p_kind, p_ref, leaderboard.ny_today(), 0, -p_amount, p_detail) on conflict do nothing;
  get diagnostics n = row_count; if n = 0 then return 'duplicate'; end if;
  update leaderboard.wealth set wealth = wealth - p_amount, updated_at = now() where player_id = p_player;
  return 'ok';
end $$;

create or replace function world.spend_repair(p_secret text, p_ref text, p_amount bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; r text;
begin
  if p_ref is null or p_ref !~ '^[a-z0-9][a-z0-9:+._-]{0,99}$' or p_amount is null or p_amount < 1 or p_amount > world.repair_cap() then raise exception 'bad_input'; end if;
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_spend', 60, interval '10 minutes');
  r := world.debit(me, 'world_spend', 'repair:' || p_ref, p_amount, jsonb_build_object('what', 'repair'));
  return leaderboard.wealth_json(me) || jsonb_build_object('status', r, 'spent', case when r = 'ok' then p_amount else 0 end);
end $$;

create or replace function world.buy_vehicle(p_secret text, p_vehicle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; v world.vehicle_prices; nw bigint; r text;
begin
  if p_vehicle is null or char_length(p_vehicle) > 40 then raise exception 'bad_input'; end if;
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_spend', 60, interval '10 minutes');
  select * into v from world.vehicle_prices where vehicle_id = p_vehicle; if v.vehicle_id is null then raise exception 'bad_vehicle'; end if;
  if exists (select 1 from world.vehicles_owned where player_id = me and vehicle_id = v.vehicle_id) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'owned', 'vehicle', v.vehicle_id); end if;
  nw := (world.net_worth(me)->>'net_worth')::bigint;
  if nw < v.threshold then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'level', 'remaining', v.threshold - nw); end if;
  r := world.debit(me, 'world_vehicle', v.vehicle_id, v.price, jsonb_build_object('tier', v.tier));
  if r = 'ok' or r = 'duplicate' then insert into world.vehicles_owned (player_id, vehicle_id, price_paid) values (me, v.vehicle_id, case when r = 'ok' then v.price else 0 end) on conflict do nothing; end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', case when r = 'duplicate' then 'owned' else r end, 'vehicle', v.vehicle_id, 'price', v.price);
end $$;

-- what the client needs to draw the World from the server: claimed hunts / collections, today's finished contracts, owned vehicles
create or replace function world.wallet(p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today();
begin
  me := leaderboard.me(p_secret, false);
  if me is null then return jsonb_build_object('registered', false, 'hunts', '[]'::jsonb, 'collections', '[]'::jsonb, 'deliveries', '[]'::jsonb, 'vehicles', '[]'::jsonb, 'day_points', 0, 'day_cap', world.econ_day_points()); end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('registered', true,
    'hunts', coalesce((select jsonb_agg(ref) from leaderboard.wealth_events where player_id = me and kind = 'world_hunt'), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(ref) from leaderboard.wealth_events where player_id = me and kind = 'world_collection'), '[]'::jsonb),
    'deliveries', coalesce((select jsonb_agg(ref) from leaderboard.wealth_events where player_id = me and kind = 'world_delivery' and day = t), '[]'::jsonb),
    'vehicles', coalesce((select jsonb_agg(vehicle_id) from world.vehicles_owned where player_id = me), '[]'::jsonb),
    'day_points', world.day_points(me, t), 'day_cap', world.econ_day_points());
end $$;

create or replace function public.lb_world_spend_repair(p_secret text, p_ref text, p_amount bigint) returns jsonb language sql security invoker set search_path = '' as $$ select world.spend_repair(p_secret, p_ref, p_amount) $$;
create or replace function public.lb_world_buy_vehicle(p_secret text, p_vehicle text) returns jsonb language sql security invoker set search_path = '' as $$ select world.buy_vehicle(p_secret, p_vehicle) $$;
create or replace function public.lb_world_wallet(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select world.wallet(p_secret) $$;
revoke all on function world.debit(uuid, text, text, bigint, jsonb) from public, anon, authenticated;
revoke all on function world.spend_repair(text, text, bigint), world.buy_vehicle(text, text), world.wallet(text) from public;
grant execute on function world.spend_repair(text, text, bigint), world.buy_vehicle(text, text), world.wallet(text) to anon, authenticated;
revoke all on function public.lb_world_spend_repair(text, text, bigint), public.lb_world_buy_vehicle(text, text), public.lb_world_wallet(text) from public;
grant execute on function public.lb_world_spend_repair(text, text, bigint), public.lb_world_buy_vehicle(text, text), public.lb_world_wallet(text) to anon, authenticated;
