-- PRICELIFE WORLD vehicle condition (David t947u). PENDING: NOT applied to live Supabase; needs David's approval.
-- Stores the damage state of each OWNED world vehicle per player so it follows the account across devices (the client keeps
-- a localStorage copy either way: src/world/damage.ts, key pricelife.world.damage.v2). Borrowed street cars are never sent.
-- The client sends the component state only; the server re-derives and clamps everything it trusts (condition %, levels),
-- rejects unknown vehicles / oversized payloads, and rate-limits writes. Repairs are charged through the existing wallet
-- path; world.vehicle_repair() only resets the requested components (it never grants money and never makes a car better
-- than factory).
create table if not exists world.vehicle_condition (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  vehicle text not null check (vehicle ~ '^[a-z0-9-]{2,40}$'),
  state jsonb not null check (pg_column_size(state) < 8192),
  condition numeric not null check (condition between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (player_id, vehicle));
alter table world.vehicle_condition enable row level security; -- no policies: functions only

create or replace function world.clamp01(x numeric) returns numeric language sql immutable set search_path = '' as $$ select greatest(0, least(1, coalesce(x, 0))) $$;
-- condition from components (mirrors conditionOf() in src/world/damage.ts)
create or replace function world.vehicle_condition_of(s jsonb) returns numeric language sql immutable set search_path = '' as $$
  with c as (select
    least(1, (world.clamp01((s->'body'->>'front')::numeric) + world.clamp01((s->'body'->>'rear')::numeric) + world.clamp01((s->'body'->>'left')::numeric) + world.clamp01((s->'body'->>'right')::numeric) + world.clamp01((s->'body'->>'roof')::numeric) * 0.6) / 3.2 * 1.6) as body,
    world.clamp01((s->>'engine')::numeric) as engine, world.clamp01((s->>'suspension')::numeric) as susp, least(1, abs(coalesce((s->>'alignment')::numeric, 0))) as align,
    (select coalesce(avg(world.clamp01(v::numeric)), 0) from jsonb_array_elements_text(coalesce(s->'tires', '[]')) v) as tires,
    (select coalesce(avg(world.clamp01(v::numeric)), 0) from jsonb_array_elements_text(coalesce(s->'wheels', '[]')) v) as rims,
    (select coalesce(sum(least(2, greatest(0, v::numeric))), 0) / 8 from jsonb_each_text(coalesce(s->'glass', '{}')) as g(k, v)) as glass,
    (select coalesce(sum(case when v = 'true' then 1 else 0 end), 0) / 4.0 from jsonb_each_text(coalesce(s->'lights', '{}')) as l(k, v)) as lights,
    ((case when s->'mirrors'->>'L' = 'true' then 1 else 0 end) + (case when s->'mirrors'->>'R' = 'true' then 1 else 0 end) + least(2, greatest(0, coalesce((s->'doors'->>'L')::numeric, 0))) / 2 + least(2, greatest(0, coalesce((s->'doors'->>'R')::numeric, 0))) / 2
      + least(2, greatest(0, coalesce((s->>'hood')::numeric, 0))) / 2 + least(2, greatest(0, coalesce((s->>'trunk')::numeric, 0))) / 2) / 6 as parts,
    least(1, coalesce((s->>'scratches')::numeric, 0) / 30) as scr)
  select greatest(0, round(100 - (30 * body + 25 * engine + 8 * tires + 8 * rims + 8 * susp + 4 * align + 6 * glass + 4 * lights + 5 * parts + 2 * scr), 1)) from c $$;

create or replace function world.vehicle_save(p_secret text, p_vehicle text, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; cond numeric;
begin
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_vehicle_save', 120, interval '10 minutes');
  if p_vehicle is null or p_vehicle !~ '^[a-z0-9-]{2,40}$' then raise exception 'bad_vehicle'; end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' or coalesce((p_state->>'v')::int, 0) <> 2 or pg_column_size(p_state) >= 8192 then raise exception 'bad_state'; end if;
  if jsonb_array_length(coalesce(p_state->'hits', '[]')) > 40 then raise exception 'bad_state'; end if;
  cond := world.vehicle_condition_of(p_state);
  insert into world.vehicle_condition as x (player_id, vehicle, state, condition) values (me, p_vehicle, p_state - 'condition', cond)
    on conflict (player_id, vehicle) do update set state = excluded.state, condition = excluded.condition, updated_at = now();
  return jsonb_build_object('ok', true, 'condition', cond);
end $$;

create or replace function world.vehicle_conditions(p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid;
begin
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  return coalesce((select jsonb_object_agg(vehicle, state || jsonb_build_object('condition', condition)) from world.vehicle_condition where player_id = me), '{}'::jsonb);
end $$;

-- reset components to factory (cosmetic = body/glass/lights/parts, mechanical = engine/tires/wheels/suspension, or 'full')
create or replace function world.vehicle_repair(p_secret text, p_vehicle text, p_kinds text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; s jsonb; k text; cond numeric;
begin
  me := leaderboard.me(p_secret, false); if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'world_vehicle_repair', 30, interval '10 minutes');
  select state into s from world.vehicle_condition where player_id = me and vehicle = p_vehicle for update; if s is null then return jsonb_build_object('ok', true, 'condition', 100); end if;
  foreach k in array coalesce(p_kinds, array['full']) loop
    if k not in ('body', 'glass', 'lights', 'parts', 'engine', 'tires', 'wheels', 'suspension', 'full') then raise exception 'bad_kind'; end if;
    if k in ('body', 'full') then s := s || '{"body":{"front":0,"rear":0,"left":0,"right":0,"roof":0},"hits":[],"scratches":0}'; end if;
    if k in ('glass', 'full') then s := s || '{"glass":{"F":0,"R":0,"L":0,"Rt":0}}'; end if;
    if k in ('lights', 'full') then s := s || '{"lights":{"FL":false,"FR":false,"RL":false,"RR":false},"lamp":false,"tail":false}'; end if;
    if k in ('parts', 'full') then s := s || '{"mirrors":{"L":false,"R":false},"doors":{"L":0,"R":0},"hood":0,"trunk":0}'; end if;
    if k in ('engine', 'full') then s := s || '{"engine":0}'; end if;
    if k in ('tires', 'full') then s := s || '{"tires":[0,0,0,0]}'; end if;
    if k in ('wheels', 'full') then s := s || '{"wheels":[0,0,0,0],"alignment":0}'; end if;
    if k in ('suspension', 'full') then s := s || '{"suspension":0}'; end if;
  end loop;
  cond := world.vehicle_condition_of(s);
  update world.vehicle_condition set state = s, condition = cond, updated_at = now() where player_id = me and vehicle = p_vehicle;
  return jsonb_build_object('ok', true, 'condition', cond);
end $$;

create or replace function public.lb_world_vehicle_save(p_secret text, p_vehicle text, p_state jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select world.vehicle_save(p_secret, p_vehicle, p_state) $$;
create or replace function public.lb_world_vehicle_conditions(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select world.vehicle_conditions(p_secret) $$;
create or replace function public.lb_world_vehicle_repair(p_secret text, p_vehicle text, p_kinds text[]) returns jsonb language sql security invoker set search_path = '' as $$ select world.vehicle_repair(p_secret, p_vehicle, p_kinds) $$;
revoke all on function world.vehicle_save(text, text, jsonb), world.vehicle_conditions(text), world.vehicle_repair(text, text, text[]) from public;
grant execute on function world.vehicle_save(text, text, jsonb), world.vehicle_conditions(text), world.vehicle_repair(text, text, text[]) to anon, authenticated;
grant execute on function public.lb_world_vehicle_save(text, text, jsonb), public.lb_world_vehicle_conditions(text), public.lb_world_vehicle_repair(text, text, text[]) to anon, authenticated;
grant usage on schema world to anon, authenticated;
