-- PRICE RIDE ROAD ECONOMY (David, Nov 25 2026 6:31 / 6:32 / 6:38 PM).  *** NOT APPLIED: David approves first. ***
-- The client switches to it with src/road/gates.ts ROAD_ECONOMY_READY = true (same pattern as ROAD_SERVER_READY).
-- Until then the server books a Price Ride run as a plain practice run and the client mirrors that exactly.
--
--  1. lb_road_submit: a Price Ride run is scored like a practice run (same items, band points, practice 0.5x / 0.15x
--     factor, the shared daily pot charged at the practice rate), then its earnings are multiplied by ROAD_PAY_MULT = 18
--     (src/road/road.ts) so a 3-run Price Ride session matches a daily player's day (scripts/road-pace.ts), and the ride's
--     Cash Boost (slot 2: +5% per level) is credited on top. Day / ride caps (leaderboard.gain) still apply.
--  2. lb_road_buy: upgrades are bought with WEALTH. The server prices the next level from road.upgrade_costs (generated
--     from src/road/road.ts upgradeCost with ROAD_PAY_MULT, 20 rides x 3 slots x 5 levels), checks the ride is unlocked
--     (wealth >= its threshold) and the player can afford it, books a negative 'road_buy' wealth event and bumps the
--     level. Levels are kept per ride, so a new ride starts every slot at 0 (David 6:31 PM: all upgrades reset).
--
-- Idempotent per ref (the client's queued event id), rate limited, security definer, search_path '' like the ledger.

create schema if not exists road;

create table if not exists road.upgrade_costs (
  ride text not null, stat text not null check (stat in ('engine', 'turbo', 'time')), level int not null check (level between 0 and 4),
  cost bigint not null check (cost > 0), threshold bigint not null, primary key (ride, stat, level)
);
insert into road.upgrade_costs (ride, stat, level, cost, threshold) values
  ('walk', 'engine', 0, 7600, 0),
  ('walk', 'engine', 1, 12000, 0),
  ('walk', 'engine', 2, 19000, 0),
  ('walk', 'engine', 3, 31000, 0),
  ('walk', 'engine', 4, 50000, 0),
  ('walk', 'turbo', 0, 11000, 0),
  ('walk', 'turbo', 1, 18000, 0),
  ('walk', 'turbo', 2, 29000, 0),
  ('walk', 'turbo', 3, 46000, 0),
  ('walk', 'turbo', 4, 74000, 0),
  ('walk', 'time', 0, 9500, 0),
  ('walk', 'time', 1, 15000, 0),
  ('walk', 'time', 2, 24000, 0),
  ('walk', 'time', 3, 39000, 0),
  ('walk', 'time', 4, 62000, 0),
  ('kick', 'engine', 0, 7600, 2000),
  ('kick', 'engine', 1, 12000, 2000),
  ('kick', 'engine', 2, 19000, 2000),
  ('kick', 'engine', 3, 31000, 2000),
  ('kick', 'engine', 4, 50000, 2000),
  ('kick', 'turbo', 0, 11000, 2000),
  ('kick', 'turbo', 1, 18000, 2000),
  ('kick', 'turbo', 2, 29000, 2000),
  ('kick', 'turbo', 3, 46000, 2000),
  ('kick', 'turbo', 4, 74000, 2000),
  ('kick', 'time', 0, 9500, 2000),
  ('kick', 'time', 1, 15000, 2000),
  ('kick', 'time', 2, 24000, 2000),
  ('kick', 'time', 3, 39000, 2000),
  ('kick', 'time', 4, 62000, 2000),
  ('skate', 'engine', 0, 7600, 5000),
  ('skate', 'engine', 1, 12000, 5000),
  ('skate', 'engine', 2, 19000, 5000),
  ('skate', 'engine', 3, 31000, 5000),
  ('skate', 'engine', 4, 50000, 5000),
  ('skate', 'turbo', 0, 11000, 5000),
  ('skate', 'turbo', 1, 18000, 5000),
  ('skate', 'turbo', 2, 29000, 5000),
  ('skate', 'turbo', 3, 46000, 5000),
  ('skate', 'turbo', 4, 74000, 5000),
  ('skate', 'time', 0, 9500, 5000),
  ('skate', 'time', 1, 15000, 5000),
  ('skate', 'time', 2, 24000, 5000),
  ('skate', 'time', 3, 39000, 5000),
  ('skate', 'time', 4, 62000, 5000),
  ('longboard', 'engine', 0, 29000, 50000),
  ('longboard', 'engine', 1, 46000, 50000),
  ('longboard', 'engine', 2, 74000, 50000),
  ('longboard', 'engine', 3, 120000, 50000),
  ('longboard', 'engine', 4, 190000, 50000),
  ('longboard', 'turbo', 0, 43000, 50000),
  ('longboard', 'turbo', 1, 69000, 50000),
  ('longboard', 'turbo', 2, 110000, 50000),
  ('longboard', 'turbo', 3, 180000, 50000),
  ('longboard', 'turbo', 4, 280000, 50000),
  ('longboard', 'time', 0, 36000, 50000),
  ('longboard', 'time', 1, 58000, 50000),
  ('longboard', 'time', 2, 92000, 50000),
  ('longboard', 'time', 3, 150000, 50000),
  ('longboard', 'time', 4, 240000, 50000),
  ('bike', 'engine', 0, 350000, 600000),
  ('bike', 'engine', 1, 550000, 600000),
  ('bike', 'engine', 2, 880000, 600000),
  ('bike', 'engine', 3, 1400000, 600000),
  ('bike', 'engine', 4, 2300000, 600000),
  ('bike', 'turbo', 0, 520000, 600000),
  ('bike', 'turbo', 1, 830000, 600000),
  ('bike', 'turbo', 2, 1300000, 600000),
  ('bike', 'turbo', 3, 2100000, 600000),
  ('bike', 'turbo', 4, 3400000, 600000),
  ('bike', 'time', 0, 430000, 600000),
  ('bike', 'time', 1, 690000, 600000),
  ('bike', 'time', 2, 1100000, 600000),
  ('bike', 'time', 3, 1800000, 600000),
  ('bike', 'time', 4, 2800000, 600000),
  ('roadbike', 'engine', 0, 1200000, 2000000),
  ('roadbike', 'engine', 1, 1800000, 2000000),
  ('roadbike', 'engine', 2, 2900000, 2000000),
  ('roadbike', 'engine', 3, 4700000, 2000000),
  ('roadbike', 'engine', 4, 7500000, 2000000),
  ('roadbike', 'turbo', 0, 1700000, 2000000),
  ('roadbike', 'turbo', 1, 2800000, 2000000),
  ('roadbike', 'turbo', 2, 4400000, 2000000),
  ('roadbike', 'turbo', 3, 7100000, 2000000),
  ('roadbike', 'turbo', 4, 11000000, 2000000),
  ('roadbike', 'time', 0, 1400000, 2000000),
  ('roadbike', 'time', 1, 2300000, 2000000),
  ('roadbike', 'time', 2, 3700000, 2000000),
  ('roadbike', 'time', 3, 5900000, 2000000),
  ('roadbike', 'time', 4, 9400000, 2000000),
  ('moped', 'engine', 0, 2900000, 5000000),
  ('moped', 'engine', 1, 4600000, 5000000),
  ('moped', 'engine', 2, 7400000, 5000000),
  ('moped', 'engine', 3, 12000000, 5000000),
  ('moped', 'engine', 4, 19000000, 5000000),
  ('moped', 'turbo', 0, 4300000, 5000000),
  ('moped', 'turbo', 1, 6900000, 5000000),
  ('moped', 'turbo', 2, 11000000, 5000000),
  ('moped', 'turbo', 3, 18000000, 5000000),
  ('moped', 'turbo', 4, 28000000, 5000000),
  ('moped', 'time', 0, 3600000, 5000000),
  ('moped', 'time', 1, 5800000, 5000000),
  ('moped', 'time', 2, 9200000, 5000000),
  ('moped', 'time', 3, 15000000, 5000000),
  ('moped', 'time', 4, 24000000, 5000000),
  ('sportbike', 'engine', 0, 8600000, 15000000),
  ('sportbike', 'engine', 1, 14000000, 15000000),
  ('sportbike', 'engine', 2, 22000000, 15000000),
  ('sportbike', 'engine', 3, 35000000, 15000000),
  ('sportbike', 'engine', 4, 57000000, 15000000),
  ('sportbike', 'turbo', 0, 13000000, 15000000),
  ('sportbike', 'turbo', 1, 21000000, 15000000),
  ('sportbike', 'turbo', 2, 33000000, 15000000),
  ('sportbike', 'turbo', 3, 53000000, 15000000),
  ('sportbike', 'turbo', 4, 85000000, 15000000),
  ('sportbike', 'time', 0, 11000000, 15000000),
  ('sportbike', 'time', 1, 17000000, 15000000),
  ('sportbike', 'time', 2, 28000000, 15000000),
  ('sportbike', 'time', 3, 44000000, 15000000),
  ('sportbike', 'time', 4, 71000000, 15000000),
  ('suv', 'engine', 0, 23000000, 40000000),
  ('suv', 'engine', 1, 37000000, 40000000),
  ('suv', 'engine', 2, 59000000, 40000000),
  ('suv', 'engine', 3, 94000000, 40000000),
  ('suv', 'engine', 4, 150000000, 40000000),
  ('suv', 'turbo', 0, 35000000, 40000000),
  ('suv', 'turbo', 1, 55000000, 40000000),
  ('suv', 'turbo', 2, 88000000, 40000000),
  ('suv', 'turbo', 3, 140000000, 40000000),
  ('suv', 'turbo', 4, 230000000, 40000000),
  ('suv', 'time', 0, 29000000, 40000000),
  ('suv', 'time', 1, 46000000, 40000000),
  ('suv', 'time', 2, 74000000, 40000000),
  ('suv', 'time', 3, 120000000, 40000000),
  ('suv', 'time', 4, 190000000, 40000000),
  ('muscle', 'engine', 0, 58000000, 100000000),
  ('muscle', 'engine', 1, 92000000, 100000000),
  ('muscle', 'engine', 2, 150000000, 100000000),
  ('muscle', 'engine', 3, 240000000, 100000000),
  ('muscle', 'engine', 4, 380000000, 100000000),
  ('muscle', 'turbo', 0, 86000000, 100000000),
  ('muscle', 'turbo', 1, 140000000, 100000000),
  ('muscle', 'turbo', 2, 220000000, 100000000),
  ('muscle', 'turbo', 3, 350000000, 100000000),
  ('muscle', 'turbo', 4, 570000000, 100000000),
  ('muscle', 'time', 0, 72000000, 100000000),
  ('muscle', 'time', 1, 120000000, 100000000),
  ('muscle', 'time', 2, 180000000, 100000000),
  ('muscle', 'time', 3, 290000000, 100000000),
  ('muscle', 'time', 4, 470000000, 100000000),
  ('egt', 'engine', 0, 170000000, 300000000),
  ('egt', 'engine', 1, 280000000, 300000000),
  ('egt', 'engine', 2, 440000000, 300000000),
  ('egt', 'engine', 3, 710000000, 300000000),
  ('egt', 'engine', 4, 1100000000, 300000000),
  ('egt', 'turbo', 0, 260000000, 300000000),
  ('egt', 'turbo', 1, 410000000, 300000000),
  ('egt', 'turbo', 2, 660000000, 300000000),
  ('egt', 'turbo', 3, 1100000000, 300000000),
  ('egt', 'turbo', 4, 1700000000, 300000000),
  ('egt', 'time', 0, 220000000, 300000000),
  ('egt', 'time', 1, 350000000, 300000000),
  ('egt', 'time', 2, 550000000, 300000000),
  ('egt', 'time', 3, 880000000, 300000000),
  ('egt', 'time', 4, 1400000000, 300000000),
  ('sports', 'engine', 0, 580000000, 1000000000),
  ('sports', 'engine', 1, 920000000, 1000000000),
  ('sports', 'engine', 2, 1500000000, 1000000000),
  ('sports', 'engine', 3, 2400000000, 1000000000),
  ('sports', 'engine', 4, 3800000000, 1000000000),
  ('sports', 'turbo', 0, 860000000, 1000000000),
  ('sports', 'turbo', 1, 1400000000, 1000000000),
  ('sports', 'turbo', 2, 2200000000, 1000000000),
  ('sports', 'turbo', 3, 3500000000, 1000000000),
  ('sports', 'turbo', 4, 5700000000, 1000000000),
  ('sports', 'time', 0, 720000000, 1000000000),
  ('sports', 'time', 1, 1200000000, 1000000000),
  ('sports', 'time', 2, 1800000000, 1000000000),
  ('sports', 'time', 3, 2900000000, 1000000000),
  ('sports', 'time', 4, 4700000000, 1000000000),
  ('limo', 'engine', 0, 1400000000, 2500000000),
  ('limo', 'engine', 1, 2300000000, 2500000000),
  ('limo', 'engine', 2, 3700000000, 2500000000),
  ('limo', 'engine', 3, 5900000000, 2500000000),
  ('limo', 'engine', 4, 9400000000, 2500000000),
  ('limo', 'turbo', 0, 2200000000, 2500000000),
  ('limo', 'turbo', 1, 3500000000, 2500000000),
  ('limo', 'turbo', 2, 5500000000, 2500000000),
  ('limo', 'turbo', 3, 8800000000, 2500000000),
  ('limo', 'turbo', 4, 14000000000, 2500000000),
  ('limo', 'time', 0, 1800000000, 2500000000),
  ('limo', 'time', 1, 2900000000, 2500000000),
  ('limo', 'time', 2, 4600000000, 2500000000),
  ('limo', 'time', 3, 7400000000, 2500000000),
  ('limo', 'time', 4, 12000000000, 2500000000),
  ('gwagon', 'engine', 0, 4300000000, 7500000000),
  ('gwagon', 'engine', 1, 6900000000, 7500000000),
  ('gwagon', 'engine', 2, 11000000000, 7500000000),
  ('gwagon', 'engine', 3, 18000000000, 7500000000),
  ('gwagon', 'engine', 4, 28000000000, 7500000000),
  ('gwagon', 'turbo', 0, 6500000000, 7500000000),
  ('gwagon', 'turbo', 1, 10000000000, 7500000000),
  ('gwagon', 'turbo', 2, 17000000000, 7500000000),
  ('gwagon', 'turbo', 3, 27000000000, 7500000000),
  ('gwagon', 'turbo', 4, 42000000000, 7500000000),
  ('gwagon', 'time', 0, 5400000000, 7500000000),
  ('gwagon', 'time', 1, 8600000000, 7500000000),
  ('gwagon', 'time', 2, 14000000000, 7500000000),
  ('gwagon', 'time', 3, 22000000000, 7500000000),
  ('gwagon', 'time', 4, 35000000000, 7500000000),
  ('heli', 'engine', 0, 12000000000, 20000000000),
  ('heli', 'engine', 1, 18000000000, 20000000000),
  ('heli', 'engine', 2, 29000000000, 20000000000),
  ('heli', 'engine', 3, 47000000000, 20000000000),
  ('heli', 'engine', 4, 75000000000, 20000000000),
  ('heli', 'turbo', 0, 17000000000, 20000000000),
  ('heli', 'turbo', 1, 28000000000, 20000000000),
  ('heli', 'turbo', 2, 44000000000, 20000000000),
  ('heli', 'turbo', 3, 71000000000, 20000000000),
  ('heli', 'turbo', 4, 110000000000, 20000000000),
  ('heli', 'time', 0, 14000000000, 20000000000),
  ('heli', 'time', 1, 23000000000, 20000000000),
  ('heli', 'time', 2, 37000000000, 20000000000),
  ('heli', 'time', 3, 59000000000, 20000000000),
  ('heli', 'time', 4, 94000000000, 20000000000),
  ('propplane', 'engine', 0, 29000000000, 50000000000),
  ('propplane', 'engine', 1, 46000000000, 50000000000),
  ('propplane', 'engine', 2, 74000000000, 50000000000),
  ('propplane', 'engine', 3, 120000000000, 50000000000),
  ('propplane', 'engine', 4, 190000000000, 50000000000),
  ('propplane', 'turbo', 0, 43000000000, 50000000000),
  ('propplane', 'turbo', 1, 69000000000, 50000000000),
  ('propplane', 'turbo', 2, 110000000000, 50000000000),
  ('propplane', 'turbo', 3, 180000000000, 50000000000),
  ('propplane', 'turbo', 4, 280000000000, 50000000000),
  ('propplane', 'time', 0, 36000000000, 50000000000),
  ('propplane', 'time', 1, 58000000000, 50000000000),
  ('propplane', 'time', 2, 92000000000, 50000000000),
  ('propplane', 'time', 3, 150000000000, 50000000000),
  ('propplane', 'time', 4, 240000000000, 50000000000),
  ('fighter', 'engine', 0, 86000000000, 150000000000),
  ('fighter', 'engine', 1, 140000000000, 150000000000),
  ('fighter', 'engine', 2, 220000000000, 150000000000),
  ('fighter', 'engine', 3, 350000000000, 150000000000),
  ('fighter', 'engine', 4, 570000000000, 150000000000),
  ('fighter', 'turbo', 0, 130000000000, 150000000000),
  ('fighter', 'turbo', 1, 210000000000, 150000000000),
  ('fighter', 'turbo', 2, 330000000000, 150000000000),
  ('fighter', 'turbo', 3, 530000000000, 150000000000),
  ('fighter', 'turbo', 4, 850000000000, 150000000000),
  ('fighter', 'time', 0, 110000000000, 150000000000),
  ('fighter', 'time', 1, 170000000000, 150000000000),
  ('fighter', 'time', 2, 280000000000, 150000000000),
  ('fighter', 'time', 3, 440000000000, 150000000000),
  ('fighter', 'time', 4, 710000000000, 150000000000),
  ('jet', 'engine', 0, 230000000000, 400000000000),
  ('jet', 'engine', 1, 370000000000, 400000000000),
  ('jet', 'engine', 2, 590000000000, 400000000000),
  ('jet', 'engine', 3, 940000000000, 400000000000),
  ('jet', 'engine', 4, 1500000000000, 400000000000),
  ('jet', 'turbo', 0, 350000000000, 400000000000),
  ('jet', 'turbo', 1, 550000000000, 400000000000),
  ('jet', 'turbo', 2, 880000000000, 400000000000),
  ('jet', 'turbo', 3, 1400000000000, 400000000000),
  ('jet', 'turbo', 4, 2300000000000, 400000000000),
  ('jet', 'time', 0, 290000000000, 400000000000),
  ('jet', 'time', 1, 460000000000, 400000000000),
  ('jet', 'time', 2, 740000000000, 400000000000),
  ('jet', 'time', 3, 1200000000000, 400000000000),
  ('jet', 'time', 4, 1900000000000, 400000000000),
  ('spaceplane', 'engine', 0, 580000000000, 1000000000000),
  ('spaceplane', 'engine', 1, 920000000000, 1000000000000),
  ('spaceplane', 'engine', 2, 1500000000000, 1000000000000),
  ('spaceplane', 'engine', 3, 2400000000000, 1000000000000),
  ('spaceplane', 'engine', 4, 3800000000000, 1000000000000),
  ('spaceplane', 'turbo', 0, 860000000000, 1000000000000),
  ('spaceplane', 'turbo', 1, 1400000000000, 1000000000000),
  ('spaceplane', 'turbo', 2, 2200000000000, 1000000000000),
  ('spaceplane', 'turbo', 3, 3500000000000, 1000000000000),
  ('spaceplane', 'turbo', 4, 5700000000000, 1000000000000),
  ('spaceplane', 'time', 0, 720000000000, 1000000000000),
  ('spaceplane', 'time', 1, 1200000000000, 1000000000000),
  ('spaceplane', 'time', 2, 1800000000000, 1000000000000),
  ('spaceplane', 'time', 3, 2900000000000, 1000000000000),
  ('spaceplane', 'time', 4, 4700000000000, 1000000000000),
  ('rocket', 'engine', 0, 580000000000, 3000000000000),
  ('rocket', 'engine', 1, 920000000000, 3000000000000),
  ('rocket', 'engine', 2, 1500000000000, 3000000000000),
  ('rocket', 'engine', 3, 2400000000000, 3000000000000),
  ('rocket', 'engine', 4, 3800000000000, 3000000000000),
  ('rocket', 'turbo', 0, 860000000000, 3000000000000),
  ('rocket', 'turbo', 1, 1400000000000, 3000000000000),
  ('rocket', 'turbo', 2, 2200000000000, 3000000000000),
  ('rocket', 'turbo', 3, 3500000000000, 3000000000000),
  ('rocket', 'turbo', 4, 5700000000000, 3000000000000),
  ('rocket', 'time', 0, 720000000000, 3000000000000),
  ('rocket', 'time', 1, 1200000000000, 3000000000000),
  ('rocket', 'time', 2, 1800000000000, 3000000000000),
  ('rocket', 'time', 3, 2900000000000, 3000000000000),
  ('rocket', 'time', 4, 4700000000000, 3000000000000)
on conflict (ride, stat, level) do update set cost = excluded.cost, threshold = excluded.threshold;

create table if not exists road.garage (
  player_id uuid not null, ride text not null, stat text not null, level int not null default 0 check (level between 0 and 5),
  primary key (player_id, ride, stat)
);
-- rides stay unlocked for good (David, Nov 25 8:58 PM): the highest wealth a player has ever held decides what is unlocked,
-- even if wealth later drops below a ride's threshold (spending on upgrades, etc.)
create table if not exists road.reached (player_id uuid primary key, best_wealth bigint not null default 0, updated_at timestamptz not null default now());
create or replace function road.note_reached(p_player uuid) returns bigint language plpgsql security definer set search_path = '' as $$
declare w bigint := leaderboard.wealth_of(p_player); b bigint;
begin
  insert into road.reached (player_id, best_wealth) values (p_player, w)
  on conflict (player_id) do update set best_wealth = greatest(road.reached.best_wealth, excluded.best_wealth), updated_at = now()
  returning best_wealth into b;
  return b;
end $$;
revoke all on function road.note_reached(uuid) from public, anon, authenticated;
alter table road.upgrade_costs enable row level security; alter table road.garage enable row level security; alter table road.reached enable row level security;

-- the wealth ledger must accept the new 'road_buy' spend kind (a Price Ride run stays kind 'practice', so challenges,
-- today_runs and the seed clamp keep counting it; its detail carries ride / mult / boost)
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'wealth_events_kind_check') then
    alter table leaderboard.wealth_events drop constraint wealth_events_kind_check;
  end if;
  alter table leaderboard.wealth_events add constraint wealth_events_kind_check
    check (kind in ('daily', 'daily2x', 'practice', 'archive', 'hol', 'match', 'challenge', 'seed', 'road_buy'));
end $$;

create or replace function road.submit(p_secret text, p_run uuid, p_items text[], p_picks double precision[], p_ride text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); st timestamptz; n int; i int; total int := 0; pts int; prices double precision[];
  per_q int[] := '{}'; e bigint := 0; runs int; pay double precision; rights int; rb bigint := 0; bl int := 0; boost bigint := 0;
  mult constant double precision := 18; -- src/road/road.ts ROAD_PAY_MULT (7 -> 18, David 8:58 PM)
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
  insert into leaderboard.wealth_days (player_id, day) values (me, t) on conflict do nothing;
  update leaderboard.wealth_days set practice_runs = practice_runs + 1 where player_id = me and day = t returning practice_runs into runs;
  pay := case when runs <= 3 then 0.5::float8 else 0.15::float8 end; -- payouts.ts practiceFactor (the pot is charged at this rate)
  e := road.credit(me, per_q, pay, mult, t);
  rights := (select count(*) from unnest(per_q) x where x >= 60);
  rb := leaderboard.right_bonus(me, e, rights, t); e := e + rb;
  -- slot 2 Cash Boost: +5% of the run's earnings per level on the ride driven (the ride must be unlocked)
  select coalesce(level, 0) into bl from road.garage g where g.player_id = me and g.ride = p_ride and g.stat = 'turbo';
  if coalesce(bl, 0) > 0 and e > 0 then boost := leaderboard.gain(me, round(e * 0.05 * bl)::float8, t); e := e + boost; end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, 'practice', p_run::text, t, total, e, jsonb_build_object('per_q', per_q, 'online', st is not null, 'right_bonus', rb, 'ride', p_ride, 'boost', boost, 'mult', mult));
  delete from leaderboard.run_starts where player_id = me and run_id = p_run;
  perform road.note_reached(me); -- record the high-water wealth (rides stay unlocked)
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', e, 'points', total, 'boost', boost);
end $$;

-- leaderboard.credit_run with the road multiplier on what each answer earns (the pot is charged before the multiplier)
create or replace function road.credit(p_player uuid, p_per_q int[], p_pay double precision, p_mult double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v int; combo int := 0; paid double precision; total bigint := 0;
begin
  foreach v in array p_per_q loop
    combo := case when v >= 60 then combo + 1 else 0 end;
    paid := greatest(0, v)::float8 * p_pay;
    if paid > 0 then paid := leaderboard.take_pot(p_player, p_day, paid); end if;
    if paid > 0 then
      total := total + leaderboard.gain(p_player, leaderboard.earnings(paid, leaderboard.wealth_of(p_player), false, leaderboard.combo_mult(combo)) * p_mult, p_day);
    end if;
  end loop;
  return total;
end $$;

create or replace function road.buy(p_secret text, p_ref text, p_ride text, p_stat text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); lvl int; c record; w bigint;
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
  select * into c from road.upgrade_costs where ride = p_ride and stat = p_stat and level = lvl;
  if c is null then raise exception 'bad_ride'; end if;
  w := leaderboard.wealth_of(me);
  if greatest(w, road.note_reached(me)) < c.threshold then raise exception 'ride_locked'; end if; -- unlocked once reached, for good
  if w < c.cost then return leaderboard.wealth_json(me) || jsonb_build_object('status', 'poor', 'cost', c.cost); end if;
  insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail)
  values (me, 'road_buy', p_ref, t, 0, -c.cost, jsonb_build_object('ride', p_ride, 'stat', p_stat, 'level', lvl + 1));
  update leaderboard.wealth set wealth = greatest(0, wealth - c.cost) where player_id = me; -- spend (earned totals untouched)
  insert into road.garage (player_id, ride, stat, level) values (me, p_ride, p_stat, lvl + 1)
  on conflict (player_id, ride, stat) do update set level = excluded.level;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'level', lvl + 1, 'cost', c.cost);
end $$;

create or replace function public.lb_road_submit(p_secret text, p_run uuid, p_items text[], p_picks double precision[], p_ride text) returns jsonb
language sql security invoker set search_path = '' as $$ select road.submit(p_secret, p_run, p_items, p_picks, p_ride) $$;
create or replace function public.lb_road_buy(p_secret text, p_ref text, p_ride text, p_stat text) returns jsonb
language sql security invoker set search_path = '' as $$ select road.buy(p_secret, p_ref, p_ride, p_stat) $$;

revoke all on function road.submit(text, uuid, text[], double precision[], text), road.credit(uuid, int[], double precision, double precision, date),
  road.buy(text, text, text, text) from public, anon, authenticated;
revoke all on function public.lb_road_submit(text, uuid, text[], double precision[], text), public.lb_road_buy(text, text, text, text) from public;
grant execute on function road.submit(text, uuid, text[], double precision[], text), road.buy(text, text, text, text) to anon, authenticated;
grant execute on function public.lb_road_submit(text, uuid, text[], double precision[], text), public.lb_road_buy(text, text, text, text) to anon, authenticated;

-- REVIEW BEFORE APPLYING: (a) the seed clamp / plausibility replay must allow for 'road_buy' spends (the negative
-- ledger rows record them; leaderboard.wealth is debited directly); (b) then flip the client gate src/road/gates.ts ROAD_ECONOMY_READY.
