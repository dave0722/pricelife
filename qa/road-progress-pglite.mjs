// Run: cd /workspace/rr-progress-sqltest && node test.mjs (needs @electric-sql/pglite). Local-only check (PGlite, in memory) of supabase/pending/20261201120000_road_progress.sql against stubbed helpers.
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const mig = fs.readFileSync('/workspace/wt-per-question-wealth/supabase/pending/20261201120000_road_progress.sql', 'utf8');
const stubs = `
create role anon; create role authenticated;
create schema leaderboard; create schema road; create schema showdown;
create table leaderboard.players(id uuid primary key, secret text unique);
create table leaderboard.wealth(player_id uuid primary key, wealth bigint default 0);
create table leaderboard.wealth_days(player_id uuid, day date, practice_runs int default 0, earned bigint default 0, pot double precision default 5000, primary key(player_id, day));
create table leaderboard.wealth_events(player_id uuid, kind text, ref text, day date, points int, earned bigint, detail jsonb, at timestamptz default now(), primary key(player_id, kind, ref));
create table leaderboard.run_starts(player_id uuid, run_id uuid, mode text, started_at timestamptz, primary key(player_id, run_id));
create table showdown.items(id text primary key, price numeric, pool text, active boolean);
create table road.garage(player_id uuid, ride text, stat text, level int);
create function leaderboard.ny_today() returns date language sql as $$ select date '2026-12-01' $$;
create function leaderboard.me(p text, b boolean) returns uuid language sql as $$ select id from leaderboard.players where secret = p $$;
create function leaderboard.check_rate(uuid, text, int, interval) returns void language sql as $$ select $$;
create function leaderboard.wealth_of(p uuid) returns bigint language sql as $$ select coalesce((select wealth from leaderboard.wealth where player_id = p), 0) $$;
create function leaderboard.wealth_json(p uuid) returns jsonb language sql as $$ select jsonb_build_object('wealth', leaderboard.wealth_of(p)) $$;
create function leaderboard.take_pot(p uuid, d date, paid double precision) returns double precision language plpgsql as $$
declare left_ double precision; begin
  insert into leaderboard.wealth_days(player_id, day) values (p, d) on conflict do nothing;
  select pot into left_ from leaderboard.wealth_days where player_id = p and day = d;
  paid := least(paid, left_); update leaderboard.wealth_days set pot = pot - paid where player_id = p and day = d; return paid; end $$;
create function leaderboard.earnings(paid double precision, w bigint, daily boolean, m double precision) returns double precision language sql as $$ select paid * 1000 * m + w * 0.01 $$;
create function leaderboard.combo_mult(c int) returns double precision language sql as $$ select 1 + least(c, 5) * 0.1 $$;
create function leaderboard.gain(p uuid, raw double precision, d date) returns bigint language plpgsql as $$
declare dd bigint := least(round(raw), 400000)::bigint; begin
  if raw is null or raw <= 0 then return 0; end if;
  insert into leaderboard.wealth(player_id) values (p) on conflict do nothing;
  update leaderboard.wealth set wealth = wealth + dd where player_id = p; return dd; end $$;
create function leaderboard.right_bonus(p uuid, base bigint, rights int, d date) returns bigint language sql as $$ select case when rights >= 5 and base > 0 then leaderboard.gain(p, base::float8, d) else 0 end $$;
create function leaderboard.band_points(pick double precision, price double precision, run_total int) returns int language plpgsql immutable as $$
declare pct double precision; raw int; begin
  if pick is null or not (pick > 0) then raw := -25; else pct := abs(pick - price) / price * 100::float8;
  raw := case when pct > 50 + 1e-9 then -25 when pct <= 1 + 1e-9 then 100 when pct <= 5 + 1e-9 then 80 when pct <= 10 + 1e-9 then 60 when pct <= 20 + 1e-9 then 40 when pct <= 35 + 1e-9 then 20 else 10 end; end if;
  if raw >= 0 then return raw; end if; return -least(-raw, greatest(0, run_total)); end $$;
create function road.max_coins(r text) returns int language sql as $$ select 30 $$;
create function road.coin_value(w bigint) returns bigint language sql as $$ select 100 + w / 1000 $$;
create function road.note_reached(p uuid) returns bigint language sql as $$ select 0::bigint $$;
`;
const P1 = '00000000-0000-0000-0000-000000000001', P2 = '00000000-0000-0000-0000-000000000002';
const R = '10000000-0000-0000-0000-000000000001';
const items = ['i1','i2','i3','i4','i5','i6','i7','i8','i9','i10'];
const picks = [100, 105, null, 300, 400, 510, 600, 50, 800, 900]; // prices 100*k
const lit = (a) => `array[${a.map((x) => x == null ? 'null' : typeof x === 'string' ? `'${x}'` : x).join(',')}]`;
async function fresh() {
  const db = new PGlite(); await db.exec(stubs); await db.exec(mig);
  await db.exec(`insert into leaderboard.players values ('${P1}','s1'),('${P2}','s2'); insert into leaderboard.wealth values ('${P1}', 5000),('${P2}', 5000);
    insert into showdown.items select 'i'||k, 100*k, 'price', true from generate_series(1,10) k;`);
  return db;
}
const q = async (db, sql) => (await db.query(sql)).rows;
const prog = (db, sec, n, ov) => q(db, `select road.progress('${sec}', '${R}', ${lit(items.slice(0, n))}::text[], ${lit((ov ?? picks).slice(0, n))}::float8[]) j`);
const sub = (db, sec, n = 10) => q(db, `select road.submit('${sec}', '${R}', ${lit(items.slice(0, n))}::text[], ${lit(picks.slice(0, n))}::float8[], 'walk', 7) j`);
const W = async (db, p) => Number((await q(db, `select wealth from leaderboard.wealth where player_id='${p}'`))[0].wealth);
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };

const db = await fresh();
// P2: finish only (old path). P1: progress after every answer, a repeat, then finish.
await sub(db, 's2');
for (let n = 1; n <= 9; n++) { await prog(db, 's1', n); if (n === 4) await prog(db, 's1', 4); if (n === 6) await prog(db, 's1', 3); }
await sub(db, 's1');
ok(await W(db, P1) === await W(db, P2), `finished run pays the same either way (${await W(db, P1)} vs ${await W(db, P2)})`);
const ev = await q(db, `select player_id, earned from leaderboard.wealth_events order by player_id`);
ok(ev[0].earned === ev[1].earned, `event earned equal (${ev[0].earned})`);
const runs = await q(db, `select practice_runs from leaderboard.wealth_days order by player_id`);
ok(runs.every((r) => r.practice_runs === 1), 'practice_runs bumped once per run');
ok((await q(db, `select count(*)::int n from leaderboard.run_progress`))[0].n === 0, 'progress row removed at finish');
const again = await sub(db, 's1'); ok(again[0].j.status === 'already', 'second submit = already');
const after = await prog(db, 's1', 3); ok(after[0].j.status === 'already', 'progress after finish = already');

// abandoned run: P1 answers 4 on a new db, never finishes -> those 4 are paid; equals the first 4 of a finished run
const db2 = await fresh();
await prog(db2, 's1', 4);
const w4 = await W(db2, P1);
ok(w4 > 5000, `abandoned run after 4 answers is credited (+${w4 - 5000})`);
let bad = null; try { await prog(db2, 's1', 5, [101, ...picks.slice(1)]); } catch (e) { bad = e.message; }
ok(bad === 'bad_run', 'changed earlier answer is refused');
ok(await W(db2, P1) === w4, 'nothing paid on the refused call');
let badsub = null; try { await sub(db2, 's1', 3); } catch (e) { badsub = e.message; }
ok(badsub === 'bad_run', 'finish shorter than booked prefix is refused');
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
