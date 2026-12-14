// Local-only check (PGlite, in memory) of supabase/pending/20261203210000_world_vehicle_condition.sql. Never touches live Supabase.
// cd /workspace/rr-progress-sqltest && node /workspace/wt-world/qa/world/world-vehicle-condition-pglite.mjs
import { createRequire } from 'module'; import { pathToFileURL } from 'url'; import fs from 'fs'; import { execSync } from 'child_process';
const { PGlite } = await import(pathToFileURL(createRequire(process.cwd() + '/').resolve('@electric-sql/pglite')).href);
const mig = fs.readFileSync(new URL('../../supabase/pending/20261203210000_world_vehicle_condition.sql', import.meta.url), 'utf8');
const stubs = `create role anon; create role authenticated; create schema leaderboard; create schema world;
create table leaderboard.players(id uuid primary key, secret text unique); create table leaderboard.rate(p uuid, a text, at timestamptz default now());
create function leaderboard.me(p text, b boolean default false) returns uuid language sql as $$ select id from leaderboard.players where secret = p $$;
create function leaderboard.check_rate(p uuid, a text, mx int, w interval) returns void language plpgsql as $$ begin insert into leaderboard.rate values (p, a); if (select count(*) from leaderboard.rate where leaderboard.rate.p = check_rate.p and leaderboard.rate.a = check_rate.a) > mx then raise exception 'rate_limited'; end if; end $$;`;
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };
// the TS model builds a real wrecked state (same functions the game uses)
const ts = JSON.parse(execSync(`npx tsx -e "import { applyImpact, classify, fresh, conditionOf } from './src/world/damage'; let s = fresh(); const sh = { hw: 0.75, hl: 1.7, h: 1.9, wheelbase: 2.35 }; for (const [r, f, v] of [[0, 1, 16], [0.8, -0.8, 22], [1, 0, 15], [0, 1, 21]]) s = applyImpact(s, sh, { sev: classify(v), vEq: v, r, f, seed: 3 }).state; console.log(JSON.stringify({ s, c: conditionOf(s) }));"`, { cwd: new URL('../..', import.meta.url).pathname }).toString());
const db = new PGlite(); await db.exec(stubs); await db.exec(mig); await db.exec(mig); ok(true, 'migration applies twice (idempotent)');
await db.exec(`insert into leaderboard.players values ('00000000-0000-0000-0000-000000000001','s1')`);
const q = async (sql, ...a) => (await db.query(sql, a)).rows[0].j;
const forged = { ...ts.s, condition: 100 };
let r = await q(`select public.lb_world_vehicle_save('s1', 'kei-van', $1::jsonb) j`, JSON.stringify(forged));
ok(r.ok && Math.abs(Number(r.condition) - ts.c) < 0.15, `server re-derives condition ${r.condition} (client model ${ts.c}); a forged 'condition: 100' is ignored`);
r = await q(`select public.lb_world_vehicle_conditions('s1') j`); ok(r['kei-van'] && r['kei-van'].hits.length === ts.s.hits.length && Number(r['kei-van'].condition) < 100, 'state reads back (dents kept for replay)');
r = await q(`select public.lb_world_vehicle_repair('s1', 'kei-van', array['body','glass','lights','parts']) j`); const cos = Number(r.condition);
const st = (await q(`select public.lb_world_vehicle_conditions('s1') j`))['kei-van']; ok(st.hits.length === 0 && Number(st.engine) > 0 && cos < 100 && cos > ts.c, `cosmetic repair: dents gone, engine still ${Number(st.engine).toFixed(2)}, condition ${cos}`);
r = await q(`select public.lb_world_vehicle_repair('s1', 'kei-van', array['full']) j`); ok(Number(r.condition) === 100, 'full repair = 100');
for (const [bad, why] of [[`'kei-van', '{"v":1}'`, 'old state version'], [`'Kei Van!', '{"v":2}'`, 'bad vehicle id'], [`'kei-van', '[1,2]'`, 'non-object state']]) { try { await db.query(`select public.lb_world_vehicle_save('s1', ${bad}::jsonb)`); ok(false, why); } catch (e) { ok(true, `${why} rejected (${e.message})`); } }
try { await db.query(`select public.lb_world_vehicle_save('s1', 'kei-van', $1::jsonb)`, [JSON.stringify({ v: 2, hits: Array(41).fill({}) })]); ok(false, '41 hits'); } catch { ok(true, 'more than 40 dents rejected'); }
try { await db.query(`select public.lb_world_vehicle_repair('s1', 'kei-van', array['money'])`); ok(false, 'bad kind'); } catch { ok(true, 'unknown repair kind rejected'); }
try { await db.query(`select public.lb_world_vehicle_save('nobody', 'kei-van', '{"v":2}'::jsonb)`); ok(false, 'unregistered'); } catch { ok(true, 'unregistered secret rejected'); }
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
