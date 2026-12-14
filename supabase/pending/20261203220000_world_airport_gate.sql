-- PRICELIFE WORLD private airport security gate (David t946u). PENDING: NOT applied to live Supabase; needs David's approval.
-- After applying, set AIRPORT_SERVER_READY = true in src/world/server.ts (and wire lbApi.worldUnlockPlace).
-- The gate opens for good once the server-computed net worth (world.net_worth, the same formula as the district gates)
-- reaches $20B (the Billionaire wealth tier). The client never sends an amount; unlocks are permanent and idempotent.
create table if not exists world.places (
  id text primary key check (id ~ '^[a-z]{2,20}$'),
  name text not null,
  required bigint not null check (required >= 0),
  active boolean not null default true);
insert into world.places (id, name, required) values ('airport', 'Private Airport', 20000000000)
  on conflict (id) do update set name = excluded.name, required = excluded.required;
create table if not exists world.place_unlocks (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  place text not null references world.places(id),
  net_worth_at bigint not null check (net_worth_at >= 0),
  unlocked_at timestamptz not null default now(),
  primary key (player_id, place));
alter table world.places enable row level security; alter table world.place_unlocks enable row level security; -- functions only

create or replace function world.unlock_place(p_secret text, p_place text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; pl record; v bigint;
begin
  if p_place is null or char_length(p_place) > 20 then raise exception 'bad_place'; end if;
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_unlock_place', 60, interval '1 hour');
  select * into pl from world.places where id = p_place and active; if pl is null then raise exception 'bad_place'; end if;
  if exists (select 1 from world.place_unlocks where player_id = me and place = pl.id) then return jsonb_build_object('status', 'already', 'place', pl.id); end if;
  v := (world.net_worth(me)->>'net_worth')::bigint;
  if v < pl.required then return jsonb_build_object('status', 'short', 'place', pl.id, 'remaining', pl.required - v); end if;
  insert into world.place_unlocks (player_id, place, net_worth_at) values (me, pl.id, v) on conflict do nothing;
  return jsonb_build_object('status', 'ok', 'place', pl.id);
end $$;

create or replace function world.places_status(p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid;
begin
  me := leaderboard.me(p_secret, false);
  return jsonb_build_object('places', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'required', required)) from world.places where active), '[]'::jsonb),
    'unlocked', coalesce((select jsonb_agg(place) from world.place_unlocks where player_id = me), '[]'::jsonb));
end $$;

create or replace function public.lb_world_unlock_place(p_secret text, p_place text) returns jsonb language sql security invoker set search_path = '' as $$ select world.unlock_place(p_secret, p_place) $$;
create or replace function public.lb_world_places_status(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select world.places_status(p_secret) $$;
revoke all on function world.unlock_place(text, text), world.places_status(text) from public;
grant execute on function world.unlock_place(text, text), world.places_status(text) to anon, authenticated;
grant execute on function public.lb_world_unlock_place(text, text), public.lb_world_places_status(text) to anon, authenticated;
