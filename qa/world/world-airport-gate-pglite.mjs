// Local-only check (PGlite, in memory) of supabase/pending/20261203220000_world_airport_gate.sql (on top of the district gates). Never touches live Supabase.
// cd /workspace/rr-progress-sqltest && node /workspace/wt-world/qa/world/world-airport-gate-pglite.mjs
import { createRequire } from 'module'; import { pathToFileURL } from 'url'; import fs from 'fs';
const { PGlite } = await import(pathToFileURL(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite')).href);
const R = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const stubs = `create role anon; create role authenticated; create schema leaderboard;
create table leaderboard.players(id uuid primary key, secret text unique);
create table leaderboard.wealth(player_id uuid primary key, wealth bigint not null default 0, earned bigint not null default 0, updated_at timestamptz);
create table leaderboard.wealth_events(player_id uuid, kind text not null, ref text not null, day date, points int default 0, earned bigint not null default 0, detail jsonb, at timestamptz default now(), primary key(player_id, kind, ref));
create table leaderboard.rate(p uuid, a text, at timestamptz default now());
create function leaderboard.me(p text, b boolean default false) returns uuid language sql as $$ select id from leaderboard.players where secret = p $$;
create function leaderboard.check_rate(p uuid, a text, mx int, w interval) returns void language plpgsql as $$ begin insert into leaderboard.rate values (p, a); if (select count(*) from leaderboard.rate where leaderboard.rate.p = check_rate.p and leaderboard.rate.a = check_rate.a) > mx then raise exception 'rate_limited'; end if; end $$;`;
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
const db = new PGlite(); await db.exec(stubs); await db.exec(R('supabase/pending/20261203150000_world_districts.sql'));
const mig = R('supabase/pending/20261203220000_world_airport_gate.sql'); await db.exec(mig); await db.exec(mig); ok(true, 'migration applies twice (idempotent)');
await db.exec(`insert into leaderboard.players values ('00000000-0000-0000-0000-000000000001','rich'),('00000000-0000-0000-0000-000000000002','almost');
  insert into leaderboard.wealth values ('00000000-0000-0000-0000-000000000001', 20000000000, 0), ('00000000-0000-0000-0000-000000000002', 19999999999, 0);`);
const q = async (s, p) => (await db.query(`select public.lb_world_unlock_place('${s}', '${p}') j`)).rows[0].j;
let r = await q('almost', 'airport'); ok(r.status === 'short' && Number(r.remaining) === 1, `$19,999,999,999 is refused ($${r.remaining} short)`);
r = await q('rich', 'airport'); ok(r.status === 'ok', 'exactly $20B net worth opens the airport gate');
r = await q('rich', 'airport'); ok(r.status === 'already', 'second claim = already (permanent, idempotent)');
await db.exec(`update leaderboard.wealth set wealth = 0 where player_id = '00000000-0000-0000-0000-000000000001'`);
const st = (await db.query(`select public.lb_world_places_status('rich') j`)).rows[0].j; ok(st.unlocked.includes('airport'), 'stays open after net worth drops (permanent)');
try { await q('rich', 'moon'); ok(false, 'unknown place'); } catch { ok(true, 'unknown place rejected'); }
try { await q('nobody', 'airport'); ok(false, 'unregistered'); } catch { ok(true, 'unregistered secret rejected'); }
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
