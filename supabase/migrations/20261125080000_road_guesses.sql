-- ROAD TO RICHES: anonymous typed-guess log + real rarity (David, Nov 25 2026 7:46 AM).
-- NOT APPLIED to the live project yet: apply only after David's OK, then flip src/road/server.ts ROAD_SERVER_READY.
--
-- Privacy: road.guesses keeps ONLY (item_id, pct_off, day). No player id, device id, run id, name, IP or time of day,
-- so a row cannot be linked back to anyone. road.logged_runs keeps the random run uuid only, to log each booked run once.
-- Integrity: a run can be logged only after lb_run_submit booked it for this device (leaderboard.wealth_events), and the
-- picks must re-score to exactly the per-question points the server booked, so the log cannot be stuffed with made-up runs.
-- Rarity is returned only once an item has >= 50 real answers (src/road/road.ts REAL_RARITY_MIN); below that the app shows
-- an accuracy tier instead. Nothing is simulated.

create schema if not exists road;
revoke all on schema road from public;

create table if not exists road.guesses (
  id bigint generated always as identity primary key,
  item_id text not null references showdown.items(id) on delete cascade,
  pct_off real not null check (pct_off >= 0),
  day date not null default leaderboard.ny_today()
);
create index if not exists guesses_item_pct on road.guesses (item_id, pct_off);

create table if not exists road.logged_runs (
  run_id uuid primary key,
  day date not null default leaderboard.ny_today()
);

alter table road.guesses enable row level security;
alter table road.logged_runs enable row level security;
revoke all on road.guesses, road.logged_runs from public, anon, authenticated;

-- Log a booked Road run's typed answers (timeouts are skipped). Idempotent per run.
create or replace function road.log_run(p_secret text, p_run uuid, p_items text[], p_picks double precision[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; ev record; n int; i int; total int := 0; pts int; prices double precision[]; logged int := 0;
begin
  if p_run is null then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'road_log', 120, interval '1 hour');
  if exists (select 1 from road.logged_runs where run_id = p_run) then return jsonb_build_object('status', 'already', 'logged', 0); end if;
  select * into ev from leaderboard.wealth_events where player_id = me and kind = 'practice' and ref = p_run::text;
  if not found then raise exception 'not_booked'; end if;
  n := coalesce(cardinality(p_items), 0);
  if n <> 10 or cardinality(p_picks) <> n then raise exception 'bad_run'; end if;
  select array_agg(i2.price::float8 order by u.ord) into prices
  from unnest(p_items) with ordinality u(id, ord) join showdown.items i2 on i2.id = u.id and i2.pool = 'price';
  if coalesce(cardinality(prices), 0) <> n then raise exception 'bad_items'; end if;
  -- the picks must re-score to the booked per-question points (same loop as leaderboard.submit_run)
  for i in 1..n loop
    pts := leaderboard.band_points(p_picks[i], prices[i], total);
    total := greatest(0, total + pts);
    if (ev.detail -> 'per_q' ->> (i - 1))::int is distinct from pts then raise exception 'mismatch'; end if;
  end loop;
  insert into road.logged_runs (run_id) values (p_run);
  for i in 1..n loop
    if p_picks[i] is not null and p_picks[i] > 0 then
      insert into road.guesses (item_id, pct_off) values (p_items[i], least(1e6, abs(p_picks[i] - prices[i]) / prices[i] * 100)::real);
      logged := logged + 1;
    end if;
  end loop;
  return jsonb_build_object('status', 'ok', 'logged', logged);
end $$;

-- Real rarity for one item: share of real answers that were further off than p_pct. null until 50 answers exist.
create or replace function road.item_rarity(p_item text, p_pct double precision)
returns jsonb language sql stable security definer set search_path = '' as $$
  with s as (select count(*)::int as n, count(*) filter (where pct_off > p_pct)::int as worse from road.guesses where item_id = p_item)
  select jsonb_build_object('n', n, 'closer_pct', case when n >= 50 then round(worse * 100.0 / n, 1) else null end) from s
$$;

-- Public wrappers (security invoker), same pattern as public.lb_*.
create or replace function public.road_log(p_secret text, p_run uuid, p_items text[], p_picks double precision[]) returns jsonb
language sql security invoker set search_path = '' as $$ select road.log_run(p_secret, p_run, p_items, p_picks) $$;
create or replace function public.road_item_rarity(p_item text, p_pct double precision) returns jsonb
language sql security invoker set search_path = '' as $$ select road.item_rarity(p_item, p_pct) $$;

revoke all on function road.log_run(text, uuid, text[], double precision[]), road.item_rarity(text, double precision) from public, anon, authenticated;
grant usage on schema road to anon, authenticated;
grant execute on function road.log_run(text, uuid, text[], double precision[]), road.item_rarity(text, double precision) to anon, authenticated;
revoke all on function public.road_log(text, uuid, text[], double precision[]), public.road_item_rarity(text, double precision) from public;
grant execute on function public.road_log(text, uuid, text[], double precision[]), public.road_item_rarity(text, double precision) to anon, authenticated;
