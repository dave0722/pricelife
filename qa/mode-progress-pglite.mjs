// Local-only PGlite checks of supabase/pending/20261201140000_mode_progress.sql
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const mig = fs.readFileSync('/workspace/wt-per-question-wealth/supabase/pending/20261201140000_mode_progress.sql', 'utf8');
const helpers = `
create role anon; create role authenticated;
create schema leaderboard; create schema showdown; create schema extensions;
create table leaderboard.players(id uuid primary key, secret text unique);
create table leaderboard.wealth(player_id uuid primary key, wealth bigint default 0, earned bigint default 0, updated_at timestamptz default now());
create table leaderboard.wealth_days(player_id uuid, day date, practice_runs int default 0, earned bigint default 0, pot double precision default 0, updated_at timestamptz default now(), primary key(player_id, day));
create table leaderboard.wealth_weeks(player_id uuid, week date, earned bigint default 0, updated_at timestamptz default now(), primary key(player_id, week));
create table leaderboard.wealth_events(player_id uuid, kind text, ref text, day date, points int, earned bigint, detail jsonb, at timestamptz default now(), primary key(player_id, kind, ref));
create table leaderboard.run_starts(player_id uuid, run_id uuid, mode text, started_at timestamptz default now(), primary key(player_id, run_id));
create table leaderboard.starts(player_id uuid, day date, started_at timestamptz default now() - interval '10 seconds', primary key(player_id, day));
create table leaderboard.daily(player_id uuid, day date, base_points int, points int, per_q smallint[], game text, attempts jsonb, doubled boolean default false, primary key(player_id, day));
create table leaderboard.weekly(player_id uuid, week date, points int, updated_at timestamptz default now(), primary key(player_id, week));
create table leaderboard.totals(player_id uuid, points int, days int, updated_at timestamptz default now(), primary key(player_id));
create table leaderboard.ladder_days(day date primary key, ids text[]);
create table showdown.items(id text primary key, price numeric, pool text, active boolean, hol_weight int default 0);

create function leaderboard.ny_today() returns date language sql as $$ select date '2026-12-01' $$;
create function leaderboard.me(p text, b boolean) returns uuid language sql as $$ select id from leaderboard.players where secret = p $$;
create function leaderboard.check_rate(uuid, text, int, interval) returns void language sql as $$ select $$;
create function leaderboard.wealth_of(p uuid) returns bigint language sql as $$ select coalesce((select wealth from leaderboard.wealth where player_id = p), 0) $$;
create function leaderboard.wealth_json(p uuid) returns jsonb language sql as $$ select jsonb_build_object('wealth', leaderboard.wealth_of(p)) $$;
create function leaderboard.week_of(d date) returns date language sql immutable as $$ select d - (extract(isodow from d)::int - 1) $$;
create function leaderboard.js_round(x double precision) returns double precision language sql immutable as $$ select floor(x + 0.5::float8) $$;
create function leaderboard.combo_mult(streak int) returns double precision language sql immutable as $$
  select case when streak <= 1 then 1::float8 else least(2::float8, 1::float8 + 0.25::float8 * (streak - 1)) end $$;
create function leaderboard.eff_wealth(f bigint) returns double precision language sql immutable as $$
  select case
    when x.w <= 30000000::float8 then x.w
    when x.w <= 1000000000::float8 then 30000000::float8 * sqrt(x.w / 30000000::float8)
    else (30000000::float8 * sqrt(1000000000::float8 / 30000000::float8)) * (sqrt(x.w / 1000000000::float8) * sqrt(sqrt(x.w / 1000000000::float8)))
  end from (select least(greatest(f, 0), 1000000000000)::float8 as w) x $$;
create function leaderboard.tier_mult(f bigint) returns double precision language sql immutable as $$
  select greatest(0.021::float8 * 0.3::float8, (leaderboard.eff_wealth(f) * (0.00035::float8 * 0.3::float8)) / 1000::float8) $$;
create function leaderboard.earnings(points double precision, f bigint, daily boolean, combo double precision) returns double precision
language sql immutable as $$
  select leaderboard.js_round((((points * 1000::float8) * leaderboard.tier_mult(f)) * (case when daily then 2::float8 else 1::float8 end)) * combo) $$;
create function leaderboard.cap_gain(f bigint, earned double precision) returns bigint language plpgsql immutable as $$
declare th bigint[] := array[0, 5000, 600000, 5000000, 40000000, 300000000, 2500000000, 20000000000, 150000000000, 1000000000000]::bigint[];
  i int := 1; k int; after bigint;
begin
  for k in 1..10 loop if f >= th[k] then i := k; end if; end loop;
  after := f + greatest(0, coalesce(earned, 0))::bigint;
  if i + 2 <= 10 then return least(after, th[i + 2] - 1); end if;
  return after;
end $$;
create function leaderboard.day_wealth_ceil(p_start bigint) returns bigint language sql immutable as $$
  select case
    when coalesce(p_start, 0) >= 1000000000 then floor(coalesce(p_start, 0)::float8 * 1.66::float8)::bigint
    when coalesce(p_start, 0) <= 0 then 250000
    else greatest(coalesce(p_start, 0) + 1, floor(coalesce(p_start, 0)::float8 * 6::float8)::bigint)
  end $$;
create function leaderboard.day_challenge_earned(p_player uuid, p_day date) returns bigint language sql as $$
  select coalesce(sum(e.earned), 0)::bigint from leaderboard.wealth_events e
  where e.player_id = p_player and e.day = p_day and e.kind = 'challenge' $$;
create function leaderboard.gain(p_player uuid, p_raw double precision, p_day date) returns bigint language plpgsql as $$
declare w bigint; nw bigint; d bigint; day_earned bigint; day_start bigint; ceil bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  select x.earned into day_earned from leaderboard.wealth_days x where x.player_id = p_player and x.day = p_day;
  day_start := w - coalesce(day_earned, 0);
  if day_start < 0 then day_start := 0; end if;
  ceil := leaderboard.day_wealth_ceil(day_start) + leaderboard.day_challenge_earned(p_player, p_day);
  nw := least(leaderboard.cap_gain(w, p_raw), ceil);
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;
create function leaderboard.take_pot(p_player uuid, p_day date, p_pts double precision) returns double precision language plpgsql as $$
declare used double precision; got double precision;
begin
  if p_pts is null or p_pts <= 0 then return 0; end if;
  insert into leaderboard.wealth_days (player_id, day) values (p_player, p_day) on conflict do nothing;
  select pot into used from leaderboard.wealth_days where player_id = p_player and day = p_day for update;
  got := greatest(0::float8, least(p_pts, 1200::float8 - used));
  if got > 0 then update leaderboard.wealth_days set pot = used + got, updated_at = now() where player_id = p_player and day = p_day; end if;
  return got;
end $$;
create function leaderboard.credit_run(p_player uuid, p_per_q int[], p_daily boolean, p_pay double precision, p_day date) returns bigint language plpgsql as $$
declare v int; combo int := 0; paid double precision; total bigint := 0;
begin
  foreach v in array p_per_q loop
    combo := case when v >= 60 then combo + 1 else 0 end;
    paid := greatest(0, v)::float8 * p_pay;
    if not p_daily and paid > 0 then paid := leaderboard.take_pot(p_player, p_day, paid); end if;
    if paid > 0 then
      total := total + leaderboard.gain(p_player, leaderboard.earnings(paid, leaderboard.wealth_of(p_player), p_daily, leaderboard.combo_mult(combo)), p_day);
    end if;
  end loop;
  return total;
end $$;
create function leaderboard.right_bonus_mult(p_rights int) returns int language sql immutable as $$
  select least(3, 1 + greatest(0, coalesce(p_rights, 0)) / 5) $$;
create function leaderboard.right_bonus(p_player uuid, p_base bigint, p_rights int, p_day date) returns bigint language plpgsql as $$
declare m int := leaderboard.right_bonus_mult(p_rights);
begin
  if m <= 1 or coalesce(p_base, 0) <= 0 then return 0; end if;
  return leaderboard.gain(p_player, leaderboard.js_round(p_base::float8 * (m - 1)), p_day);
end $$;
create function leaderboard.hol_cash_scale() returns double precision language sql immutable as $$ select 400::float8 / 7::float8 $$;
create function leaderboard.hol_points(streak integer) returns integer language sql immutable as $$ select 10 + least(20, 2 * greatest(0, streak - 1)) $$;
create function leaderboard.hol_gain(p_player uuid, p_paid double precision, p_day date) returns bigint language plpgsql as $$
declare w bigint; nw bigint; d bigint; raw bigint; ride bigint;
begin
  if p_paid is null or p_paid <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  raw := leaderboard.js_round(leaderboard.earnings(p_paid * leaderboard.hol_cash_scale(), w, false, 1));
  if raw is null or raw <= 0 then return 0; end if;
  ride := leaderboard.cap_gain(w, raw);
  nw := ride;
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;
create function leaderboard.questions_for(d date) returns integer language sql immutable as $$ select case when d < date '2026-11-20' then 7 else 10 end $$;
create function leaderboard.band_points(pick double precision, price double precision, run_total int) returns int language plpgsql immutable as $$
declare pct double precision; raw int; begin
  if pick is null or not (pick > 0) then raw := -25; else pct := abs(pick - price) / price * 100::float8;
  raw := case when pct > 50 + 1e-9 then -25 when pct <= 1 + 1e-9 then 100 when pct <= 5 + 1e-9 then 80 when pct <= 10 + 1e-9 then 60 when pct <= 20 + 1e-9 then 40 when pct <= 35 + 1e-9 then 20 else 10 end; end if;
  if raw >= 0 then return raw; end if; return -least(-raw, greatest(0, run_total)); end $$;
`;
const ladderScore = fs.readFileSync('/tmp/pglite-helpers/ladder_score.sql', 'utf8');
const submitLadder = fs.readFileSync('/tmp/live-fns/submit_ladder.sql', 'utf8');

const P1 = '00000000-0000-0000-0000-000000000001';
const P2 = '00000000-0000-0000-0000-000000000002';
const R = '10000000-0000-0000-0000-000000000001';
const R2 = '10000000-0000-0000-0000-000000000002';
const ANS = ['a','b','c','d','e','f'];
// non-order locks: c, then a, then f, then b, then d, then e (game completes, 6 locks, no all-on-first bonus)
function attempt(locks) {
  const row = [null,null,null,null,null,null];
  for (const id of locks) row[ANS.indexOf(id)] = id;
  return row;
}

async function fresh(startW = 50000) {
  const db = new PGlite();
  await db.exec(helpers);
  await db.exec(ladderScore);
  await db.exec(mig);
  await db.exec(submitLadder);
  await db.exec(`
    create trigger daily_wealth after insert or update of doubled on leaderboard.daily
      for each row execute function leaderboard.on_daily_wealth();
    insert into leaderboard.players values ('${P1}','s1'),('${P2}','s2');
    insert into leaderboard.wealth values ('${P1}', ${startW}, 0),('${P2}', ${startW}, 0);
    insert into leaderboard.ladder_days values (date '2026-12-01', array['a','b','c','d','e','f']);
    insert into leaderboard.starts values ('${P1}', date '2026-12-01'),('${P2}', date '2026-12-01');
    insert into showdown.items(id, price, pool, active, hol_weight)
      select 'h'||k, 100*k, 'hol', true, 1 from generate_series(1, 20) k;
    insert into showdown.items(id, price, pool, active, hol_weight)
      select 'p'||k, 100*k, 'price', true, 0 from generate_series(1, 10) k;
  `);
  return db;
}
const q = async (db, sql) => (await db.query(sql)).rows;
const W = async (db, p) => Number((await q(db, `select wealth from leaderboard.wealth where player_id='${p}'`))[0].wealth);
const ev = async (db, p, kind) => (await q(db, `select earned, points, detail from leaderboard.wealth_events where player_id='${p}' and kind='${kind}'`))[0];
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++; };

// dry-run equals an actual credit_run from the same start wealth
{
  const cases = [
    [5000, [150,0,100,0,0,50]],
    [50000, [150,150,150,100,100,50]],
    [0, [150,0,0,0,0,0]],
    [250000, [50,50,50,50,50,50]],
    [1_000_000_000, [150,100,50,0,0,0]],
  ];
  const db = await fresh();
  for (const [w0, arr] of cases) {
    await db.exec(`delete from leaderboard.wealth_days where player_id='${P1}'; update leaderboard.wealth set wealth=${w0}, earned=0 where player_id='${P1}'`);
    const paid = Number((await q(db, `select leaderboard.credit_run('${P1}', array[${arr.join(',')}]::int[], true, 0.45, date '2026-12-01') v`))[0].v);
    const dry = Number((await q(db, `select leaderboard.credit_run_dry(${w0}, 0, 0, array[${arr.join(',')}]::int[], true, 0.45, 0) v`))[0].v);
    ok(paid === dry, `dry==credit_run at ${w0} arr=${arr} (${paid} vs ${dry})`);
  }
}

// Ladder: finish-only vs progress-after-each-lock, same final wealth and event earned
{
  const db = await fresh(80000);
  const seq = [['c'], ['c','a'], ['c','a','f'], ['c','a','f','b'], ['c','a','f','b','d'], ['c','a','f','b','d','e']];
  const lit = (locks) => `jsonb '[${seq[seq.length-1] ? '' : ''}${JSON.stringify(attempt(locks).map(x=>x))}]'`;
  // build attempts history
  const hist = (n) => {
    const attempts = seq.slice(0, n).map(locks => attempt(locks));
    return `'${JSON.stringify(attempts)}'::jsonb`;
  };
  // P2 finish only
  await q(db, `select leaderboard.submit_ladder('s2', date '2026-12-01', ${hist(6)})`);
  // P1 progress after 1,2,3, then finish
  for (const n of [1,2,3,4,5]) await q(db, `select leaderboard.progress_ladder('s1', date '2026-12-01', ${hist(n)})`);
  const mid = await W(db, P1);
  ok(mid > 80000, `ladder mid-game credited (+${mid-80000})`);
  await q(db, `select leaderboard.submit_ladder('s1', date '2026-12-01', ${hist(6)})`);
  const w1 = await W(db, P1), w2 = await W(db, P2);
  const e1 = await ev(db, P1, 'daily'), e2 = await ev(db, P2, 'daily');
  ok(w1 === w2, `ladder finish pays the same (${w1} vs ${w2})`);
  ok(String(e1.earned) === String(e2.earned), `ladder event earned same (${e1.earned} vs ${e2.earned})`);
  ok(e1.points === e2.points, `ladder points same (${e1.points})`);
  ok((await q(db, `select count(*)::int n from leaderboard.daily_progress`))[0].n === 0, 'daily_progress cleared at finish');
  const again = (await q(db, `select leaderboard.progress_ladder('s1', date '2026-12-01', ${hist(3)}) j`))[0].j;
  ok(again.status === 'already', 'ladder progress after finish = already');
}

// HOL: prefix progress then finish equals finish-only
{
  const db = await fresh(20000);
  const items = Array.from({length: 8}, (_,i)=>`h${i+1}`); // prices 100,200,... rising, so 'higher' is always right
  const dirs = Array(7).fill('higher'); // 7 rights, then we'd need a miss to end; finish at 7
  const litA = (n) => `array[${items.slice(0, n+1).map(x=>`'${x}'`).join(',')}]`; // n dirs need n+1 items
  const litD = (n) => `array[${dirs.slice(0,n).map(x=>`'${x}'`).join(',')}]`;
  await db.exec(`insert into leaderboard.run_starts values ('${P1}','${R}','hol', now()-interval '1 minute'),('${P2}','${R2}','hol', now()-interval '1 minute')`);
  await q(db, `select leaderboard.submit_run('s2', '${R2}', 'hol', null, ${litA(7)}, null, ${litD(7)}, null)`);
  for (const n of [1,2,3,4,5,6]) await q(db, `select leaderboard.progress_run('s1', '${R}', 'hol', null, ${litA(n)}, ${litD(n)}, null)`);
  ok(await W(db, P1) > 20000, `HOL mid-game credited (+${(await W(db,P1))-20000})`);
  await q(db, `select leaderboard.submit_run('s1', '${R}', 'hol', null, ${litA(7)}, null, ${litD(7)}, null)`);
  const w1 = await W(db, P1), w2 = await W(db, P2);
  const e1 = await ev(db, P1, 'hol'), e2 = await ev(db, P2, 'hol');
  ok(w1 === w2, `HOL finish pays the same (${w1} vs ${w2})`);
  ok(String(e1.earned) === String(e2.earned) && e1.points === e2.points, `HOL event same earned=${e1.earned} points=${e1.points}`);
}

// Archive: prefix then finish equals finish-only (10 questions)
{
  const db = await fresh(15000);
  const pts = [100,80,60,40,0,-25,100,80,60,40];
  const lit = (n) => `array[${pts.slice(0,n).join(',')}]`;
  await db.exec(`insert into leaderboard.run_starts values ('${P1}','${R}','archive', now()-interval '1 minute'),('${P2}','${R2}','archive', now()-interval '1 minute')`);
  await q(db, `select leaderboard.submit_run('s2', '${R2}', 'archive', date '2026-11-30', null, null, null, ${lit(10)})`);
  for (const n of [1,3,6,9]) {
    const r = await q(db, `select leaderboard.progress_run('s1', '${R}', 'archive', date '2026-11-30', null, null, ${lit(n)}) j`);
    const pr = await q(db, `select earned, points from leaderboard.mode_progress where player_id='${P1}'`);
    const dy = await q(db, `select earned, pot from leaderboard.wealth_days where player_id='${P1}'`);
    console.log('progress n='+n, r[0].j, 'row', pr, 'day', dy, 'W', await W(db,P1));
  }
  ok(await W(db, P1) > 15000, `archive mid-game credited (+${(await W(db,P1))-15000})`);
  const midRows = await q(db, `select earned, points from leaderboard.mode_progress`);
  console.log('progress before finish', midRows, 'w1', await W(db,P1), 'w2', await W(db,P2));
  const r1 = await q(db, `select leaderboard.submit_run('s1', '${R}', 'archive', date '2026-11-30', null, null, null, ${lit(10)}) j`);
  console.log('submit p1', r1);
  const evs = await q(db, `select player_id, kind, earned, points, detail from leaderboard.wealth_events order by player_id, kind`);
  console.log('events', evs);
  const days = await q(db, `select player_id, earned, pot from leaderboard.wealth_days`);
  console.log('days', days);
  const w1 = await W(db, P1), w2 = await W(db, P2);
  const e1 = await ev(db, P1, 'archive'), e2 = await ev(db, P2, 'archive');
  console.log('ev', e1, e2);
  ok(w1 === w2, `archive finish pays the same (${w1} vs ${w2})`);
  ok(e1 && e2 && String(e1.earned) === String(e2.earned), `archive event earned same (${e1 && e1.earned} vs ${e2 && e2.earned})`);
}

console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
