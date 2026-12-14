-- SUPERSEDED by 20261204090000_world_wealth_sync.sql (world.vehicle_prices / world.vehicles_owned keyed to leaderboard.players). Do NOT apply.
-- t974u (PENDING, not applied to the live DB): the 2 World-added vehicles per wealth level are bought at dealerships.
-- Prices mirror src/world/vehicleExtras.ts EXTRA_PRICE_BY_TIER. The 20 Road to Riches rides stay free by wealth level.
-- Borrowed vehicles (police / fire / ambulance / traffic / test drives) are never rows here.
create table if not exists public.world_vehicle_prices (
  vehicle_id text primary key,
  tier smallint not null check (tier between 0 and 9),
  price bigint not null check (price > 0)
);
insert into public.world_vehicle_prices (vehicle_id, tier, price) values
  ('kei-van', 0, 2500), ('golf-cart', 0, 2500), ('hatchback', 1, 9000), ('delivery-van', 1, 9000), ('estate-car', 2, 30000), ('family-minivan', 2, 30000),
  ('yellow-taxi', 3, 90000), ('city-bus', 3, 90000), ('pickup-truck', 4, 250000), ('dune-buggy', 4, 250000), ('classic-coupe', 5, 750000), ('rally-car', 5, 750000),
  ('motorhome', 6, 2000000), ('non-step-city-bus', 6, 2000000), ('utility-helicopter', 7, 5000000), ('hover-car', 7, 5000000),
  ('vintage-prop-fighter', 8, 12000000), ('delta-fighter', 8, 12000000), ('scifi-shuttle', 9, 30000000), ('scifi-dropship', 9, 30000000)
on conflict (vehicle_id) do update set tier = excluded.tier, price = excluded.price;
create table if not exists public.world_vehicle_unlocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  vehicle_id text not null references public.world_vehicle_prices(vehicle_id),
  price_paid bigint not null,
  created_at timestamptz not null default now(),
  primary key (user_id, vehicle_id)
);
alter table public.world_vehicle_unlocks enable row level security;
create policy "own unlocks readable" on public.world_vehicle_unlocks for select using (auth.uid() = user_id);
alter table public.world_vehicle_prices enable row level security;
create policy "prices readable" on public.world_vehicle_prices for select using (true);
-- writes only through a security-definer RPC (checks tier threshold + World cash) once server sync ships; no direct inserts.
