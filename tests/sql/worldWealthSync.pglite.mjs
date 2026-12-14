// Local (in-memory PGlite) check of the World money SQL; never touches the live DB. Run: npm i --no-save @electric-sql/pglite && node tests/sql/worldWealthSync.pglite.mjs
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const W = new URL('../../supabase/pending/', import.meta.url).pathname;
const db = new PGlite();
const ex = (s) => db.exec(s);
const q1 = async (s) => (await db.query(s)).rows[0];
await ex(`create role anon; create role authenticated; create schema leaderboard; create schema extensions;
create table leaderboard.players (id uuid primary key default gen_random_uuid(), secret text unique);
create table leaderboard.wealth (player_id uuid primary key, wealth bigint not null default 0, earned bigint not null default 0, seeded boolean not null default false, updated_at timestamptz not null default now());
create table leaderboard.wealth_events (player_id uuid not null, kind text not null, ref text not null, day date not null, points int not null default 0, earned bigint not null default 0, detail jsonb, at timestamptz not null default now(), primary key (player_id, kind, ref),
  constraint wealth_events_kind_check check (kind = any (array['daily','road_buy'])));
create table leaderboard.wealth_days (player_id uuid, day date, earned bigint default 0, pot int default 0, sd_paid bigint default 0, updated_at timestamptz, primary key (player_id, day));
create table leaderboard.wealth_weeks (player_id uuid, week date, earned bigint default 0, updated_at timestamptz, primary key (player_id, week));
create table leaderboard.rate (player_id uuid, action text, window_start timestamptz, n int, primary key (player_id, action));
create function leaderboard.me(p_secret text, p_create boolean default false) returns uuid language sql as $$ select id from leaderboard.players where secret = p_secret $$;
create function leaderboard.ny_today() returns date language sql as $$ select (now() at time zone 'America/New_York')::date $$;
create function leaderboard.week_of(d date) returns date language sql as $$ select date_trunc('week', d)::date $$;
create function leaderboard.tier_mult(w bigint) returns float8 language sql as $$ select 1::float8 $$;
create function leaderboard.wealth_of(p uuid) returns bigint language sql as $$ select coalesce((select wealth from leaderboard.wealth where player_id = p), 0) $$;
create function leaderboard.wealth_json(p uuid) returns jsonb language sql as $$ select jsonb_build_object('wealth', coalesce(w.wealth,0), 'all', coalesce(w.earned,0)) from (select 1) o left join leaderboard.wealth w on w.player_id = p $$;
`);
const live = fs.readFileSync(new URL('./leaderboard_live_fns.sql', import.meta.url), 'utf8'); await ex(live);
for (const f of ['20261203150000_world_districts.sql', '20261203190000_world_economy.sql', '20261204090000_world_wealth_sync.sql', '20261205200000_world_contracts_rebuild.sql']) { await ex(fs.readFileSync(W + f, 'utf8')); console.log('applied', f); }
await ex(`insert into leaderboard.players (secret) values ('alice'), ('bob');`);
const j = async (s) => (await q1(s)).r;
let r = await j(`select world.hunt_claim('alice', 'hunt-v3-video-game', 70) r`); console.log('hunt exact', r.status, r.points, r.earned, r.wealth);
r = await j(`select world.hunt_claim('alice', 'hunt-v3-video-game', 70) r`); console.log('hunt dup', r.status, r.wealth);
r = await j(`select world.hunt_claim('alice', 'hunt-v3-gaming-console', 550) r`); console.log('locked district', r.status);
for (const h of ['hunt-v3-pack-of-trading-cards','hunt-v3-vinyl-toy-figure','hunt-v3-turkey-16-lb','hunt-v3-streaming-stick','hunt-v3-wireless-earbuds','hunt-v3-bluetooth-speaker','hunt-v3-budget-smartphone']) { r = await j(`select world.hunt_claim('alice', '${h}', 1e9) r`); }
console.log('after all starter (bad guesses)', r.status, r.points, r.collection_earned, r.found, r.total, 'wealth', r.wealth);
r = await j(`select world.wallet('alice') r`); console.log('wallet', r.hunts.length, r.collections, r.day_points, r.day_cap);
const w0 = r.wealth;
r = await j(`select world.spend_repair('alice', 'kei-van:full:1', 50) r`); console.log('repair', r.status, r.wealth, 'all', r.all);
r = await j(`select world.spend_repair('alice', 'kei-van:full:1', 50) r`); console.log('repair dup', r.status, r.wealth);
r = await j(`select world.spend_repair('alice', 'x:1', 999999) r`); console.log('repair insufficient', r.status, r.wealth);
try { await j(`select world.spend_repair('alice', 'x:2', 3000000) r`); console.log('FAIL cap'); } catch (e) { console.log('repair over cap ->', e.message); }
try { await j(`select world.spend_repair('alice', 'x:3', -5) r`); console.log('FAIL neg'); } catch (e) { console.log('negative ->', e.message); }
r = await j(`select world.buy_vehicle('alice', 'hatchback') r`); console.log('buy level-gated', r.status, r.remaining);
await ex(`update leaderboard.wealth set wealth = wealth + 2000 where player_id = (select id from leaderboard.players where secret='alice')`);
r = await j(`select world.buy_vehicle('alice', 'kei-van') r`); console.log('buy kei-van', r.status, r.wealth, 'all', r.all);
r = await j(`select world.buy_vehicle('alice', 'kei-van') r`); console.log('buy again', r.status, r.wealth);
r = await j(`select world.wallet('alice') r`); console.log('owned', r.vehicles);
try { await j(`select world.hunt_claim('nobody', 'hunt-v3-video-game', 70) r`); } catch (e) { console.log('unregistered ->', e.message); }
// day cap: many deliveries can't exceed 600 pts/day
r = await j(`select world.wallet('alice') r`); console.log('day points', r.day_points, '/', r.day_cap);
// day cap: push alice to the cap, then a new hunt is refused but NOT consumed
await ex(`insert into leaderboard.wealth_events (player_id, kind, ref, day, points) select id, 'world_delivery', 'fake:cap', leaderboard.ny_today(), 600 from leaderboard.players where secret='bob'`);
await ex(`insert into world.unlocks (player_id, district, net_worth_at) select id, 'suburban', 0 from leaderboard.players where secret='bob'`);
r = await j(`select world.hunt_claim('bob', 'hunt-v3-sofa', 1599) r`); console.log('bob at cap', r.status);
r = await j(`select world.wallet('bob') r`); console.log('bob hunts consumed?', r.hunts);

// t1040u: delivery contracts re-derived for the rebuilt map. A run stamped under the old routes is cleared; the new floor and pay apply
await ex(`insert into leaderboard.players (secret) values ('carol')`);
r = await j(`select world.delivery_start('carol', 'job-starter-0') r`); console.log('carol start', r.status);
r = await j(`select world.delivery_finish('carol', 'job-starter-0', 100, 0) r`); console.log('carol too fast', r.status);
await ex(`insert into world.delivery_runs (player_id, contract, day, started_at) select id, 'job-starter-1', leaderboard.ny_today(), now() - interval '5 minutes' from leaderboard.players where secret='carol'`);
await ex(fs.readFileSync(W + '20261205200000_world_contracts_rebuild.sql', 'utf8')); // re-apply = idempotent, clears open runs
r = await j(`select world.delivery_finish('carol', 'job-starter-1', 100, 0) r`); console.log('carol open run after re-apply', r.status);
r = await j(`select world.delivery_start('carol', 'job-starter-0') r`); await ex(`update world.delivery_runs set started_at = now() - interval '5 minutes' where contract = 'job-starter-0'`);
r = await j(`select world.delivery_finish('carol', 'job-starter-0', 100, 0) r`); console.log('carol job-starter-0', r.status, 'points', r.points, '(contract table:', (await q1(`select points from world.contracts where id = 'job-starter-0'`)).points, ')');
