-- PRICELIFE WORLD economy: Price Hunts + High-Value Deliveries (David t926u).
-- PENDING: NOT applied to live Supabase. Needs David's approval; after applying, set src/world/economy.ts
-- WORLD_ECONOMY_SERVER = true (preview builds keep their local ledger either way).
--
-- One economy: rewards are booked in the EXISTING wealth ledger (leaderboard.wealth_events) and paid through the EXISTING
-- leaderboard.challenge_gain (same $/point rate leaderboard.tier_mult as the price game, capped by cap_gain so no ride is
-- skipped). Cash = leaderboard.wealth.wealth, lifetime = leaderboard.wealth.earned, net worth = world.net_worth (unchanged).
-- The client NEVER sends an amount: the server recomputes every reward from its own catalog (world.hunt_items /
-- world.contracts, generated from src/world/hunts.ts + deliveries.ts) and the guess / its own clock.
-- Duplicate claims: wealth_events primary key (player, kind, ref): a hunt once ever, a collection once ever, a contract
-- once per New York day. World activities add at most world.econ_day_points() points per NY day. Rate limited.
-- Deliveries: the server stamps the start; finishing faster than the contract's min_seconds (distance / 70 m/s) is refused.
-- Hunts in a district need that district unlocked (Starter always open).

alter table leaderboard.wealth_events drop constraint if exists wealth_events_kind_check;
alter table leaderboard.wealth_events add constraint wealth_events_kind_check
  check (kind = any (array[
    'daily', 'daily2x', 'practice', 'archive', 'hol', 'match',
    'challenge', 'seed', 'road_buy', 'admin_restore',
    'world_hunt', 'world_collection', 'world_delivery'
  ]));

create table if not exists world.hunt_items (id text primary key, district text not null references world.districts(id), price numeric not null check (price > 0), rarity_mult numeric not null check (rarity_mult between 1 and 5), active boolean not null default true);
create table if not exists world.hunt_tiers (max_pct numeric, points int not null check (points between 0 and 200));
create table if not exists world.collection_bonus (district text primary key references world.districts(id), points int not null check (points between 0 and 1000));
create table if not exists world.contracts (id text primary key, district text not null references world.districts(id), kind text not null, points int not null check (points between 0 and 400), time_limit int, min_seconds int not null check (min_seconds >= 0), active boolean not null default true);
create table if not exists world.delivery_runs (player_id uuid not null references leaderboard.players(id) on delete cascade, contract text not null references world.contracts(id), day date not null, started_at timestamptz not null default now(), primary key (player_id, contract, day));
alter table world.hunt_items enable row level security; alter table world.hunt_tiers enable row level security; alter table world.collection_bonus enable row level security;
alter table world.contracts enable row level security; alter table world.delivery_runs enable row level security; -- no policies: functions only

-- PACE TUNING (t926u, Dec 3 2026): World pays 25% of the price game's $/point, max 600 World points a NY day (client: src/world/economy.ts).
-- A strong every-other-day player who also maxes the World every play day still needs 191 days to the top (sim: tests/unit/worldPacing.report.test.ts).
create or replace function world.econ_day_points() returns int language sql immutable as $$ select 600 $$;
create or replace function world.econ_rate() returns float8 language sql immutable as $$ select 0.25::float8 $$;

create or replace function world.day_points(p_player uuid, p_day date) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.points), 0)::int from leaderboard.wealth_events e where e.player_id = p_player and e.day = p_day and e.kind in ('world_hunt', 'world_collection', 'world_delivery')
$$;

-- book + pay once. Returns -1 when the ref was already booked (duplicate), -2 when the day cap is used up (NOT booked, so the
-- hunt / contract stays available tomorrow), else the $ paid.
create or replace function world.book(p_player uuid, p_kind text, p_ref text, p_points int, p_detail jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare t date := leaderboard.ny_today(); room int; pts int; w bigint; raw float8; e bigint; n int;
begin
  if exists (select 1 from leaderboard.wealth_events where player_id = p_player and kind = p_kind and ref = p_ref) then return -1; end if;
  room := greatest(0, world.econ_day_points() - world.day_points(p_player, t));
  if coalesce(p_points, 0) > 0 and room <= 0 then return -2; end if;
  pts := least(greatest(coalesce(p_points, 0), 0), room);
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail) values (p_player, p_kind, p_ref, t, pts, 0, p_detail)
  on conflict do nothing; get diagnostics n = row_count;
  if n = 0 then return -1; end if;
  if pts <= 0 then return 0; end if;
  w := leaderboard.wealth_of(p_player);
  raw := pts::float8 * 1000::float8 * leaderboard.tier_mult(w) * world.econ_rate();
  e := leaderboard.challenge_gain(p_player, raw, t);
  update leaderboard.wealth_events set earned = e where player_id = p_player and kind = p_kind and ref = p_ref;
  return e;
end $$;

create or replace function world.hunt_claim(p_secret text, p_hunt text, p_guess numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; h world.hunt_items; pct numeric; tp int; pts int; e bigint; ce bigint := 0; found int; total int; cb int;
begin
  if p_hunt is null or char_length(p_hunt) > 80 or p_guess is null or p_guess < 0 or p_guess > 1e13 then raise exception 'bad_input'; end if;
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_hunt', 120, interval '1 hour');
  select * into h from world.hunt_items where id = p_hunt and active; if h.id is null then raise exception 'bad_hunt'; end if;
  if h.district <> 'starter' and not exists (select 1 from world.unlocks u where u.player_id = me and u.district = h.district) then
    return leaderboard.wealth_json(me) || jsonb_build_object('status', 'locked');
  end if;
  pct := abs(p_guess - h.price) / h.price * 100;
  select t.points into tp from world.hunt_tiers t where t.max_pct is null or pct <= t.max_pct order by t.max_pct nulls last limit 1;
  pts := round(coalesce(tp, 0) * h.rarity_mult);
  e := world.book(me, 'world_hunt', h.id, pts, jsonb_build_object('guess', p_guess, 'price', h.price, 'pct', round(pct, 3)));
  -- the district's collection bonus is (re)checked on every claim, so one deferred by the day cap is paid on a later visit
  select count(*) filter (where exists (select 1 from leaderboard.wealth_events x where x.player_id = me and x.kind = 'world_hunt' and x.ref = i.id)), count(*)
    into found, total from world.hunt_items i where i.district = h.district and i.active;
  if found = total then select points into cb from world.collection_bonus where district = h.district;
    ce := greatest(0, world.book(me, 'world_collection', h.district, coalesce(cb, 0), jsonb_build_object('items', total))); end if;
  if e = -2 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'day_cap', 'hunt', h.id, 'points', pts, 'found', found, 'total', total); end if;
  if e < 0 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'duplicate', 'hunt', h.id, 'collection_earned', ce, 'found', found, 'total', total); end if;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'hunt', h.id, 'price', h.price, 'pct', round(pct, 3), 'points', pts, 'earned', e, 'collection_earned', ce, 'found', found, 'total', total);
end $$;

create or replace function world.delivery_start(p_secret text, p_contract text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; c world.contracts; t date := leaderboard.ny_today();
begin
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_job', 60, interval '1 hour');
  select * into c from world.contracts where id = p_contract and active; if c.id is null then raise exception 'bad_contract'; end if;
  if c.district <> 'starter' and not exists (select 1 from world.unlocks u where u.player_id = me and u.district = c.district) then return jsonb_build_object('status', 'locked'); end if;
  if exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'world_delivery' and ref = c.id || ':' || t) then return jsonb_build_object('status', 'done_today'); end if;
  insert into world.delivery_runs (player_id, contract, day) values (me, c.id, t) on conflict (player_id, contract, day) do update set started_at = now();
  return jsonb_build_object('status', 'ok', 'contract', c.id, 'day', t);
end $$;

create or replace function world.delivery_finish(p_secret text, p_contract text, p_condition int, p_car_bonus numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; c world.contracts; t date := leaderboard.ny_today(); st timestamptz; secs float8; p float8; e bigint; cond int;
begin
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_job', 60, interval '1 hour');
  select * into c from world.contracts where id = p_contract and active; if c.id is null then raise exception 'bad_contract'; end if;
  select started_at into st from world.delivery_runs where player_id = me and contract = c.id and day = t;
  if st is null then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'not_started'); end if;
  secs := extract(epoch from (now() - st));
  if secs < c.min_seconds then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'too_fast', 'seconds', round(secs::numeric, 1)); end if;
  cond := least(100, greatest(0, coalesce(p_condition, 100)));
  p := c.points;
  if c.time_limit is not null then p := case when secs <= c.time_limit then p * 1.25 else p * 0.5 end; end if;
  if c.kind in ('fragile', 'valuable', 'premium') then p := p * cond / 100.0; end if;
  if c.kind = 'urgent' and coalesce(p_car_bonus, 0) > 0 then p := p * 1.2; end if; -- sports car on an urgent job (the only car bonus)
  e := world.book(me, 'world_delivery', c.id || ':' || t, round(p)::int, jsonb_build_object('seconds', round(secs::numeric, 1), 'condition', cond));
  if e = -2 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'day_cap'); end if;
  if e < 0 then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'duplicate'); end if;
  delete from world.delivery_runs where player_id = me and contract = c.id and day = t;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'contract', c.id, 'points', round(p), 'earned', e, 'seconds', round(secs::numeric, 1));
end $$;

create or replace function world.history(p_secret text, p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid;
begin
  me := leaderboard.me(p_secret, false); if me is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'ref', e.ref, 'day', e.day, 'points', e.points, 'earned', e.earned, 'at', e.at) order by e.at desc)
    from (select * from leaderboard.wealth_events x where x.player_id = me order by x.at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) e), '[]'::jsonb);
end $$;

create or replace function public.lb_world_hunt_claim(p_secret text, p_hunt text, p_guess numeric) returns jsonb language sql security invoker set search_path = '' as $$ select world.hunt_claim(p_secret, p_hunt, p_guess) $$;
create or replace function public.lb_world_delivery_start(p_secret text, p_contract text) returns jsonb language sql security invoker set search_path = '' as $$ select world.delivery_start(p_secret, p_contract) $$;
create or replace function public.lb_world_delivery_finish(p_secret text, p_contract text, p_condition int, p_car_bonus numeric) returns jsonb language sql security invoker set search_path = '' as $$ select world.delivery_finish(p_secret, p_contract, p_condition, p_car_bonus) $$;
create or replace function public.lb_world_history(p_secret text, p_limit int default 50) returns jsonb language sql security invoker set search_path = '' as $$ select world.history(p_secret, p_limit) $$;
revoke all on function world.book(uuid, text, text, int, jsonb), world.day_points(uuid, date) from public, anon, authenticated;
revoke all on function world.hunt_claim(text, text, numeric), world.delivery_start(text, text), world.delivery_finish(text, text, int, numeric), world.history(text, int) from public;
grant execute on function world.hunt_claim(text, text, numeric), world.delivery_start(text, text), world.delivery_finish(text, text, int, numeric), world.history(text, int) to anon, authenticated;
revoke all on function public.lb_world_hunt_claim(text, text, numeric), public.lb_world_delivery_start(text, text), public.lb_world_delivery_finish(text, text, int, numeric), public.lb_world_history(text, int) from public;
grant execute on function public.lb_world_hunt_claim(text, text, numeric), public.lb_world_delivery_start(text, text), public.lb_world_delivery_finish(text, text, int, numeric), public.lb_world_history(text, int) to anon, authenticated;

-- BEGIN GENERATED (scripts/gen-world-econ-sql.ts)
insert into world.hunt_items (id, district, price, rarity_mult) values
  ('hunt-v3-pack-of-trading-cards', 'starter', 5, 1),
  ('hunt-v3-vinyl-toy-figure', 'starter', 15, 1),
  ('hunt-v3-turkey-16-lb', 'starter', 23.68, 1),
  ('hunt-v3-streaming-stick', 'starter', 30, 1.25),
  ('hunt-v3-video-game', 'starter', 70, 1.25),
  ('hunt-v3-wireless-earbuds', 'starter', 100, 1.6),
  ('hunt-v3-bluetooth-speaker', 'starter', 130, 2.1),
  ('hunt-v3-budget-smartphone', 'starter', 200, 3),
  ('hunt-v3-running-shoes', 'suburban', 150, 1),
  ('hunt-v3-basketball-shoes', 'suburban', 160, 1),
  ('hunt-v3-gaming-console', 'suburban', 550, 1),
  ('hunt-v3-65-inch-tv', 'suburban', 800, 1.25),
  ('hunt-v3-dishwasher', 'suburban', 850, 1.25),
  ('hunt-v3-refrigerator', 'suburban', 1299, 1.6),
  ('hunt-v3-sofa', 'suburban', 1599, 2.1),
  ('hunt-hol-dior-jordans', 'suburban', 2200, 3),
  ('hunt-hol-pro-stand', 'downtown', 999, 1),
  ('hunt-v3-flagship-smartphone', 'downtown', 1000, 1),
  ('hunt-v3-gaming-pc', 'downtown', 1800, 1),
  ('hunt-hol-ikea-tote', 'downtown', 2145, 1.25),
  ('hunt-v3-designer-handbag', 'downtown', 3000, 1.25),
  ('hunt-v3-cartier-love-bracelet', 'downtown', 7950, 1.6),
  ('hunt-v3-luxury-watch', 'downtown', 10050, 2.1),
  ('hunt-hol-microled-tv', 'downtown', 149999, 3),
  ('hunt-v3-pearl-necklace', 'hills', 1250, 1),
  ('hunt-hol-lv-skateboard', 'hills', 2660, 1),
  ('hunt-v3-diamond-ring-1-ct', 'hills', 6000, 1),
  ('hunt-hol-hermes-basketball', 'hills', 12900, 1.25),
  ('hunt-v3-rare-trading-card', 'hills', 32940, 1.25),
  ('hunt-hol-lv-teddy', 'hills', 182550, 1.6),
  ('hunt-hol-jobs-sandals', 'hills', 218750, 2.1),
  ('hunt-v3-10-carat-diamond', 'hills', 408110, 3),
  ('hunt-hol-lv-airplane', 'island', 39000, 1),
  ('hunt-hol-platinum-daytona', 'island', 84600, 1),
  ('hunt-v3-gold-bar-1-kg', 'island', 113800, 1),
  ('hunt-hol-sealed-iphone', 'island', 190373, 1.25),
  ('hunt-hol-gold-cartridge', 'island', 207400, 1.25),
  ('hunt-hol-lucid-sapphire', 'island', 249000, 1.6),
  ('hunt-v3-hypercar', 'island', 4100000, 2.1),
  ('hunt-v3-record-watch', 'island', 31000000, 3),
  ('hunt-hol-moon-dust-bag', 'elite', 1812500, 1),
  ('hunt-hol-veneno-roadster', 'elite', 8300000, 1),
  ('hunt-hol-first-folio', 'elite', 9978000, 1),
  ('hunt-v3-record-handbag', 'elite', 10100000, 1.25),
  ('hunt-v3-record-coin', 'elite', 18900000, 1.25),
  ('hunt-v3-t-rex-skeleton', 'elite', 50100000, 1.6),
  ('hunt-v3-record-picasso', 'elite', 179365000, 2.1),
  ('hunt-hol-warhol-marilyn', 'elite', 195000000, 3)
on conflict (id) do update set district = excluded.district, price = excluded.price, rarity_mult = excluded.rarity_mult, active = true;
insert into world.contracts (id, district, kind, points, time_limit, min_seconds) values
  ('job-starter-0', 'starter', 'standard', 66, null, 14),
  ('job-starter-1', 'starter', 'fragile', 72, null, 10),
  ('job-starter-2', 'starter', 'urgent', 55, 58, 8),
  ('job-suburban-0', 'suburban', 'standard', 53, null, 8),
  ('job-suburban-1', 'suburban', 'multi', 150, null, 16),
  ('job-suburban-2', 'suburban', 'fragile', 67, null, 8),
  ('job-downtown-0', 'downtown', 'valuable', 131, null, 13),
  ('job-downtown-1', 'downtown', 'urgent', 111, 96, 11),
  ('job-downtown-2', 'downtown', 'multi', 169, null, 14),
  ('job-hills-0', 'hills', 'premium', 153, null, 10),
  ('job-hills-1', 'hills', 'fragile', 101, null, 8),
  ('job-hills-2', 'hills', 'valuable', 113, null, 8),
  ('job-island-0', 'island', 'premium', 102, null, 8),
  ('job-island-1', 'island', 'valuable', 85, null, 8),
  ('job-island-2', 'island', 'urgent', 80, 40, 8),
  ('job-elite-0', 'elite', 'premium', 137, null, 8),
  ('job-elite-1', 'elite', 'multi', 240, null, 14),
  ('job-elite-2', 'elite', 'valuable', 133, null, 8)
on conflict (id) do update set district = excluded.district, kind = excluded.kind, points = excluded.points, time_limit = excluded.time_limit, min_seconds = excluded.min_seconds, active = true;
delete from world.hunt_tiers; insert into world.hunt_tiers (max_pct, points) values (1, 100), (5, 70), (10, 45), (20, 20), (null, 3);
insert into world.collection_bonus (district, points) values ('starter', 200), ('suburban', 250), ('downtown', 300), ('hills', 350), ('island', 400), ('elite', 450) on conflict (district) do update set points = excluded.points;
-- END GENERATED
