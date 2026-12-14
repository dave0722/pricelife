// Local-only check (PGlite, in memory) of supabase/pending/20261203150000_world_districts.sql against stubbed helpers.
// Never touches live Supabase. Run: node qa/world/world-districts-pglite.mjs  (needs @electric-sql/pglite resolvable)
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const mig = fs.readFileSync(new URL('../../supabase/pending/20261203150000_world_districts.sql', import.meta.url), 'utf8');
const stubs = `
create role anon; create role authenticated;
create schema leaderboard;
create table leaderboard.players(id uuid primary key, secret text unique);
create table leaderboard.wealth(player_id uuid primary key, wealth bigint not null default 0, earned bigint not null default 0);
create table leaderboard.wealth_events(player_id uuid, kind text, ref text, day date default current_date, points int default 0, earned bigint, primary key(player_id, kind, ref));
create table leaderboard.rate(p uuid, a text, at timestamptz default now());
create function leaderboard.me(p text, b boolean default false) returns uuid language sql as $$ select id from leaderboard.players where secret = p $$;
create function leaderboard.check_rate(p uuid, a text, mx int, w interval) returns void language plpgsql as $$
begin insert into leaderboard.rate values (p, a); if (select count(*) from leaderboard.rate where leaderboard.rate.p = check_rate.p and leaderboard.rate.a = check_rate.a) > mx then raise exception 'rate_limited'; end if; end $$;
`;
const P = (n) => `00000000-0000-0000-0000-00000000000${n}`;
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
const db = new PGlite(); await db.exec(stubs); await db.exec(mig);
await db.exec(mig); // idempotent re-run
await db.exec(`insert into leaderboard.players values ('${P(1)}','s1'),('${P(2)}','s2'),('${P(3)}','s3');
  insert into leaderboard.wealth values ('${P(1)}', 60000, 90000), ('${P(2)}', 150000, 150000), ('${P(3)}', 99999, 5000000);
  insert into leaderboard.wealth_events(player_id, kind, ref, earned) values ('${P(1)}','road_buy','b1',-30000), ('${P(1)}','road_buy','b2',-15000), ('${P(1)}','practice','r1', 90000);`);
const q = async (sql) => (await db.query(sql)).rows[0].j;
const st = (s) => q(`select public.lb_world_status('${s}') j`);
const un = (s, d) => q(`select public.lb_world_unlock('${s}', '${d}') j`);

let s1 = await st('s1');
ok(s1.spendable === 60000 && s1.assets === 45000 && s1.net_worth === 105000, `net worth = spendable + upgrade book value (got ${s1.spendable}+${s1.assets}=${s1.net_worth})`);
ok(s1.lifetime_earned === 90000, 'lifetime earnings reported separately');
ok(JSON.stringify(s1.unlocked) === '["starter"]' && s1.districts.length === 6, 'starter only, 6 districts listed');
let r = await un('s1', 'suburban'); ok(r.status === 'ok' && r.unlocked.includes('suburban'), 'P1 unlocks Suburban Heights at $105K net worth (60K cash + 45K upgrades)');
r = await un('s1', 'suburban'); ok(r.status === 'already', 'second claim is idempotent');
await db.exec(`update leaderboard.wealth set wealth = 0 where player_id = '${P(1)}'`);
s1 = await st('s1'); ok(s1.unlocked.includes('suburban'), 'unlock is permanent after spending down to $0');
r = await un('s1', 'downtown'); ok(r.status === 'short' && r.remaining === 5000000 - 45000, `Downtown refused when short (remaining ${r.remaining})`);
r = await un('s3', 'suburban'); ok(r.status === 'short' && r.remaining === 1, 'P3 at $99,999 is $1 short (lifetime earnings of $5M do not count)');
r = await un('s2', 'downtown'); ok(r.status === 'order', 'cannot skip Suburban to claim Downtown');
r = await un('s2', 'suburban'); ok(r.status === 'ok', 'P2 unlocks Suburban at $150K');
await db.exec(`update world.districts set required = 120000 where id = 'downtown'`);
r = await un('s2', 'downtown'); ok(r.status === 'ok', 'thresholds are configurable in world.districts');
const g = await st('nobody-registered'); ok(g.registered === false && g.net_worth === 0, 'unregistered device: read-only status, nothing created');
let threw = ''; try { await un('nobody-registered', 'suburban'); } catch (e) { threw = e.message; } ok(threw.includes('not_registered'), 'unregistered unlock refused');
threw = ''; try { await un('s2', 'starter'); } catch (e) { threw = e.message; } ok(threw.includes('bad_district'), 'starter is not claimable');
threw = ''; try { await un('s2', 'atlantis'); } catch (e) { threw = e.message; } ok(threw.includes('bad_district'), 'unknown district refused');
const w = (await db.query(`select sum(wealth)::bigint s from leaderboard.wealth`)).rows[0].s;
ok(Number(w) === 0 + 150000 + 99999, 'no wealth was added or removed by any World call');
const cnt = (await db.query(`select count(*)::int n from world.unlocks`)).rows[0].n; ok(cnt === 3, `3 unlock rows (got ${cnt})`);
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
