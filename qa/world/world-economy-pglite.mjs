// Local-only check (PGlite, in memory) of supabase/pending/20261203190000_world_economy.sql. Never touches live Supabase.
// Run from a dir where @electric-sql/pglite resolves: cd /workspace/rr-progress-sqltest && node /workspace/wt-world/qa/world/world-economy-pglite.mjs
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
const { PGlite } = await import(pathToFileURL(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite')).href);
import fs from 'fs';
const R = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const base = R('supabase/pending/20261203150000_world_districts.sql'), prices = R('supabase/pending/20261203170000_world_district_prices_pace6mo.sql'), mig = R('supabase/pending/20261203190000_world_economy.sql');
const stubs = `
create role anon; create role authenticated;
create schema leaderboard;
create table leaderboard.players(id uuid primary key, secret text unique);
create table leaderboard.wealth(player_id uuid primary key, wealth bigint not null default 0, earned bigint not null default 0, updated_at timestamptz);
create table leaderboard.wealth_events(player_id uuid, kind text not null, ref text not null, day date not null, points int not null default 0, earned bigint not null default 0, detail jsonb, at timestamptz not null default now(), primary key(player_id, kind, ref));
alter table leaderboard.wealth_events add constraint wealth_events_kind_check check (kind = any (array['daily','practice','road_buy']));
create table leaderboard.wealth_days(player_id uuid, day date, earned bigint, updated_at timestamptz, primary key(player_id, day));
create table leaderboard.wealth_weeks(player_id uuid, week date, earned bigint, updated_at timestamptz, primary key(player_id, week));
create table leaderboard.rate(p uuid, a text, at timestamptz default now());
create function leaderboard.me(p text, b boolean default false) returns uuid language sql as $$ select id from leaderboard.players where secret = p $$;
create function leaderboard.check_rate(p uuid, a text, mx int, w interval) returns void language plpgsql as $$
begin insert into leaderboard.rate values (p, a); if (select count(*) from leaderboard.rate where leaderboard.rate.p = check_rate.p and leaderboard.rate.a = check_rate.a) > mx then raise exception 'rate_limited'; end if; end $$;
create function leaderboard.ny_today() returns date language sql as $$ select (now() at time zone 'America/New_York')::date $$;
create function leaderboard.week_of(d date) returns date language sql as $$ select date_trunc('week', d)::date $$;
create function leaderboard.wealth_of(p uuid) returns bigint language sql as $$ select coalesce((select wealth from leaderboard.wealth where player_id = p), 0) $$;
create function leaderboard.eff_wealth(f bigint) returns float8 language sql as $$ select least(f, 1000000000000)::float8 $$;
create function leaderboard.tier_mult(f bigint) returns double precision language sql immutable set search_path = '' as $$
  select greatest(0.021::float8 * 0.3::float8, (leaderboard.eff_wealth(f) * (0.00035::float8 * 0.3::float8)) / 1000::float8) $$;
create function leaderboard.cap_gain(f bigint, earned double precision) returns bigint language sql as $$ select f + greatest(0, round(earned))::bigint $$;
create function leaderboard.challenge_gain(p_player uuid, p_raw double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $f$
declare w bigint; nw bigint; d bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  nw := leaderboard.cap_gain(w, p_raw); d := nw - w; if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d) on conflict (player_id, day) do update set earned = x.earned + d;
  return d;
end $f$;
create function leaderboard.wealth_json(p uuid) returns jsonb language sql as $$ select jsonb_build_object('wealth', w.wealth, 'earned', w.earned) from leaderboard.wealth w where w.player_id = p $$;
`;
const P = (n) => `00000000-0000-0000-0000-00000000000${n}`;
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
const db = new PGlite(); await db.exec(stubs); await db.exec(base); await db.exec(prices); await db.exec(mig); await db.exec(mig); // idempotent
await db.exec(`insert into leaderboard.players values ('${P(1)}','s1'),('${P(2)}','s2'); insert into leaderboard.wealth values ('${P(1)}', 50000, 80000), ('${P(2)}', 0, 0);`);
const q = async (sql) => (await db.query(sql)).rows[0].j;
const hunt = (s, h, g) => q(`select public.lb_world_hunt_claim('${s}', '${h}', ${g}) j`);
const hunts = (await db.query(`select id, price, rarity_mult from world.hunt_items where district = 'starter' order by price`)).rows;
ok(hunts.length === 8, '8 Starter hunts seeded from src/world/hunts.ts');
const h0 = hunts[0]; // common
let r = await hunt('s1', h0.id, Number(h0.price) * 1.04);
ok(r.status === 'ok' && r.points === 70 && Number(r.pct) === 4, `guess 4% off = EXCELLENT, 70 pts (got ${r.status} ${r.points} ${r.pct}%)`);
const rate = Math.max(0.021 * 0.3, (50000 * 0.00035 * 0.3) / 1000) * 0.25; // price-game rate x World share
ok(r.earned === Math.round(70 * 1000 * rate) && r.wealth === 50000 + r.earned && r.earned_lifetime === undefined, `paid at the price-game rate: $${r.earned} (70 pts x $${(1000 * rate).toFixed(2)}/pt); cash ${r.wealth}`);
const w1 = r.wealth, e1 = r.earned;
r = await hunt('s1', h0.id, Number(h0.price)); ok(r.status === 'duplicate' && r.wealth === w1, 'second claim of the same hunt is refused, balance unchanged');
r = await hunt('s1', hunts[1].id, 0); ok(r.status === 'ok' && r.points === 3, 'a wild miss still gets the small participation reward (3 pts)');
r = await hunt('s1', (await db.query(`select id from world.hunt_items where district = 'downtown' limit 1`)).rows[0].id, 1000);
ok(r.status === 'locked', 'Downtown hunt refused while Downtown is locked');
try { await hunt('s1', h0.id, -5); ok(false, 'negative guess'); } catch { ok(true, 'negative guess rejected'); }
try { await hunt('s1', 'nope', 5); ok(false, 'unknown hunt'); } catch { ok(true, 'unknown hunt id rejected (client cannot invent items)'); }
// the 600-pt day cap would trim these: age P1's earlier World events by a day so this checks the collection logic alone
const newDay = () => db.exec(`update leaderboard.wealth_events set day = day - 1 where player_id = '${P(1)}' and kind like 'world_%'`);
for (const h of hunts.slice(2)) { await newDay(); r = await hunt('s1', h.id, Number(h.price)); }
ok(r.found === 8 && r.total === 8 && r.collection_earned > 0, `completing all 8 pays the Starter collection bonus once ($${r.collection_earned})`);
const ev = (await db.query(`select count(*)::int n from leaderboard.wealth_events where player_id = '${P(1)}' and kind = 'world_collection'`)).rows[0].n; ok(ev === 1, 'collection booked once');
const led = (await db.query(`select coalesce(sum(earned),0)::bigint s from leaderboard.wealth_events where player_id = '${P(1)}' and kind like 'world_%'`)).rows[0].s;
const wl = (await db.query(`select wealth, earned from leaderboard.wealth where player_id = '${P(1)}'`)).rows[0];
ok(Number(wl.wealth) === 50000 + Number(led) && Number(wl.earned) === 80000 + Number(led), `ledger sum $${led} = cash growth = lifetime growth (no double counting)`);
// deliveries
const job = (await db.query(`select * from world.contracts where district = 'starter' and kind = 'fragile'`)).rows[0];
r = await q(`select public.lb_world_delivery_finish('s1', '${job.id}', 100, 0) j`); ok(r.status === 'not_started', 'cannot finish a job that was never started');
r = await q(`select public.lb_world_delivery_start('s1', '${job.id}') j`); ok(r.status === 'ok', 'job started (server stamps the time)');
r = await q(`select public.lb_world_delivery_finish('s1', '${job.id}', 100, 0) j`); ok(r.status === 'too_fast', `finishing instantly refused (min ${job.min_seconds}s)`);
await db.exec(`update world.delivery_runs set started_at = now() - interval '5 minutes'`);
await newDay();
const before = (await db.query(`select wealth from leaderboard.wealth where player_id = '${P(1)}'`)).rows[0].wealth;
r = await q(`select public.lb_world_delivery_finish('s1', '${job.id}', 75, 0) j`);
ok(r.status === 'ok' && r.earned > 0 && r.points === Math.round(job.points * 0.75) && r.wealth === Number(before) + r.earned, `fragile delivered at 75% condition pays 75% (${r.points} of ${job.points} pts, $${r.earned})`);
r = await q(`select public.lb_world_delivery_start('s1', '${job.id}') j`); ok(r.status === 'done_today', 'same contract cannot be restarted the same day');
await db.exec(`insert into world.delivery_runs (player_id, contract, day, started_at) values ('${P(1)}', '${job.id}', leaderboard.ny_today(), now() - interval '5 minutes')`);
r = await q(`select public.lb_world_delivery_finish('s1', '${job.id}', 100, 0) j`); ok(r.status === 'duplicate', 'a forged second finish is refused (duplicate-claim guard)');
const urg = (await db.query(`select * from world.contracts where district = 'starter' and kind = 'urgent'`)).rows[0];
await q(`select public.lb_world_delivery_start('s1', '${urg.id}') j`); await db.exec(`update world.delivery_runs set started_at = now() - interval '${urg.time_limit + 30} seconds' where contract = '${urg.id}'`);
r = await q(`select public.lb_world_delivery_finish('s1', '${urg.id}', 100, 1) j`); ok(r.status === 'ok' && r.points === Math.round(urg.points * 0.5 * 1.2), `urgent delivered late pays half (x1.2 sports car): ${r.points} pts`);
// day cap
await db.exec(`update leaderboard.wealth_events set points = 590, day = leaderboard.ny_today() where player_id = '${P(1)}' and kind = 'world_collection'`);
const nh = (await db.query(`select id, price from world.hunt_items where district = 'starter' order by price limit 1`)).rows[0];
r = await q(`select public.lb_world_hunt_claim('s2', '${nh.id}', ${nh.price}) j`); ok(r.status === 'ok' && r.earned > 0, "another player is unaffected by P1's day cap");
await db.exec(`delete from leaderboard.wealth_events where player_id = '${P(1)}' and kind = 'world_hunt' and ref = '${nh.id}'`);
r = await hunt('s1', nh.id, Number(nh.price)); ok(r.status === 'ok' && r.points === 100 && r.earned < 100 * 1000 * rate * 0.2, `World day cap (600 pts) trims P1's extra reward (paid $${r.earned})`);
const neg = (await db.query(`select count(*)::int n from leaderboard.wealth where wealth < 0`)).rows[0].n; ok(neg === 0, 'no negative balances');
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
