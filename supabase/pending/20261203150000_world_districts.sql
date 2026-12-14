-- PRICELIFE WORLD (David, Dec 3 2026 t905u): wealth-gated districts with PERMANENT, SERVER-VALIDATED unlocks.
-- PENDING: not applied to live Supabase. David approves live DB changes; after applying, flip
-- src/world/server.ts WORLD_SERVER_READY = true.
--
-- Net worth (one formula, no double counting), computed here and only here:
--   spendable = leaderboard.wealth.wealth                                  (the board number)
--   assets    = sum of what was paid for Road to Riches garage upgrades     (-earned of the 'road_buy' ledger rows)
--   net_worth = spendable + assets
-- An upgrade moves wealth from spendable to assets, so buying one never lowers net worth. Lifetime earnings
-- (leaderboard.wealth.earned) are reported separately and never used for unlocks.
-- Unlocks: claimed in order (Suburban before Downtown ...), granted only when the SERVER's net worth >= the district's
-- requirement, then kept forever (no row is ever deleted by the game; spending later does not remove access).
-- Economy untouched: no wealth is added or removed; pace60 and caps are unchanged. No PII: player id + district + time.

create schema if not exists world;
revoke all on schema world from public;
grant usage on schema world to anon, authenticated;

create table if not exists world.districts (
  id text primary key check (id ~ '^[a-z]{2,20}$'),
  ord int not null unique check (ord >= 0),
  name text not null,
  required bigint not null check (required >= 0),
  active boolean not null default true
);
-- configurable thresholds (src/world/districts.ts DISTRICTS mirrors these for display only)
insert into world.districts (id, ord, name, required) values
  ('starter', 0, 'Starter Neighborhood', 0),
  ('suburban', 1, 'Suburban Heights', 100000),
  ('downtown', 2, 'Downtown City', 5000000),
  ('hills', 3, 'Luxury Hills', 300000000),
  ('island', 4, 'Billionaire Island', 20000000000),
  ('elite', 5, 'Elite International District', 1000000000000)
on conflict (id) do nothing; -- re-running never overwrites a threshold someone tuned

create table if not exists world.unlocks (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  district text not null references world.districts(id),
  net_worth_at bigint not null check (net_worth_at >= 0),
  unlocked_at timestamptz not null default now(),
  primary key (player_id, district)
);
alter table world.districts enable row level security;
alter table world.unlocks enable row level security; -- no policies: clients only reach these through the functions below

create or replace function world.net_worth(p_player uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sp bigint; lt bigint; a bigint;
begin
  select coalesce(w.wealth, 0), coalesce(w.earned, 0) into sp, lt from leaderboard.wealth w where w.player_id = p_player;
  select coalesce(sum(-e.earned), 0) into a from leaderboard.wealth_events e
   where e.player_id = p_player and e.kind = 'road_buy' and e.earned < 0;
  sp := coalesce(sp, 0); lt := coalesce(lt, 0); a := greatest(0, coalesce(a, 0));
  return jsonb_build_object('spendable', sp, 'assets', a, 'net_worth', sp + a, 'lifetime_earned', lt);
end $$;

create or replace function world.status(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; nw jsonb; ul text[]; ds jsonb;
begin
  me := leaderboard.me(p_secret, false); -- never registers a device just for looking
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'ord', d.ord, 'name', d.name, 'required', d.required) order by d.ord), '[]'::jsonb)
    into ds from world.districts d where d.active;
  if me is null then
    return jsonb_build_object('registered', false, 'spendable', 0, 'assets', 0, 'net_worth', 0, 'lifetime_earned', 0,
      'unlocked', jsonb_build_array('starter'), 'districts', ds);
  end if;
  nw := world.net_worth(me);
  select array_agg(u.district order by d.ord) into ul from world.unlocks u join world.districts d on d.id = u.district where u.player_id = me;
  return nw || jsonb_build_object('registered', true, 'unlocked', to_jsonb(array['starter'] || coalesce(ul, '{}'::text[])), 'districts', ds);
end $$;

create or replace function world.unlock(p_secret text, p_district text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; d record; prev text; nw jsonb; v bigint;
begin
  if p_district is null or char_length(p_district) > 20 then raise exception 'bad_district'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_unlock', 60, interval '1 hour');
  select * into d from world.districts where id = p_district and active;
  if d is null or d.ord = 0 then raise exception 'bad_district'; end if;
  if exists (select 1 from world.unlocks where player_id = me and district = d.id) then
    return world.status(p_secret) || jsonb_build_object('status', 'already', 'district', d.id);
  end if;
  select id into prev from world.districts where ord = d.ord - 1;
  if prev is not null and prev <> 'starter' and not exists (select 1 from world.unlocks where player_id = me and district = prev) then
    return world.status(p_secret) || jsonb_build_object('status', 'order', 'district', d.id, 'needs', prev);
  end if;
  nw := world.net_worth(me); v := (nw->>'net_worth')::bigint;
  if v < d.required then
    return world.status(p_secret) || jsonb_build_object('status', 'short', 'district', d.id, 'remaining', d.required - v);
  end if;
  insert into world.unlocks (player_id, district, net_worth_at) values (me, d.id, v) on conflict do nothing;
  return world.status(p_secret) || jsonb_build_object('status', 'ok', 'district', d.id);
end $$;

create or replace function public.lb_world_status(p_secret text) returns jsonb
language sql security invoker set search_path = '' as $$ select world.status(p_secret) $$;
create or replace function public.lb_world_unlock(p_secret text, p_district text) returns jsonb
language sql security invoker set search_path = '' as $$ select world.unlock(p_secret, p_district) $$;

revoke all on function world.net_worth(uuid) from public, anon, authenticated;
revoke all on function world.status(text), world.unlock(text, text) from public, anon, authenticated;
revoke all on function public.lb_world_status(text), public.lb_world_unlock(text, text) from public;
grant execute on function world.status(text), world.unlock(text, text) to anon, authenticated;
grant execute on function public.lb_world_status(text), public.lb_world_unlock(text, text) to anon, authenticated;
