-- Local-only test of the server wealth ledger (supabase/migrations/20261122000000_wealth_ledger.sql) on a throwaway Postgres
-- with all migrations applied; never against the live project. Runs in a transaction that is rolled back.
-- Expected dollar values are pinned by tests/unit/wealthLedger.test.ts with the app's own code (src/leaderboard/wealthMath.ts).
begin;
do $$
declare a text := repeat('a', 40); b text := repeat('b', 40); c text := repeat('c', 40); d text := repeat('d', 40);
  pa uuid; pb uuid; pc uuid; r jsonb; items text[]; prices float8[]; hol text[]; i int; ok boolean; sa uuid; sb uuid; m uuid; hx text;
  t date := leaderboard.ny_today();
begin
  -- classic Daily Run rows below: make today a non-ladder day (20261122100000_daily_ladder.sql refuses a Run on a ladder day)
  if to_regclass('leaderboard.ladder_days') is not null then execute 'delete from leaderboard.ladder_days where day >= $1 - 1' using t; end if;
  -- the formulas
  assert leaderboard.cap_gain(0, 1e12) = 599999 and leaderboard.cap_gain(4999, 5) = 5004 and leaderboard.cap_gain(5e12::bigint, 7) = 5e12::bigint + 7, 'cap';
  assert leaderboard.earnings(100, 0, true, 1) = 2400 and leaderboard.combo_mult(3) = 1.5 and leaderboard.hol_points(1) = 10 and leaderboard.hol_points(50) = 30, 'formulas';
  assert leaderboard.band_points(100, 100, 0) = 100 and leaderboard.band_points(105, 100, 0) = 80 and leaderboard.band_points(145, 100, 0) = 10 and leaderboard.band_points(160, 100, 50) = -25
    and leaderboard.band_points(160, 100, 10) = -10 and leaderboard.band_points(null, 100, 0) = 0, 'bands';

  -- Daily (trigger on the server-checked daily row): same dollars as the app (5,211)
  insert into leaderboard.players (secret_hash) values (extensions.digest(a, 'sha256')) returning id into pa;
  insert into leaderboard.daily (player_id, day, base_points, points, per_q) values (pa, t, 555, 555, '{100,100,80,60,40,100,100,100,-25,100}');
  assert leaderboard.wealth_of(pa) = 46320, 'daily ' || leaderboard.wealth_of(pa);
  update leaderboard.daily set doubled = true, points = 1110 where player_id = pa and day = t; -- the 2x reward pays the run again
  assert leaderboard.wealth_of(pa) = 92640, 'daily2x ' || leaderboard.wealth_of(pa);
  update leaderboard.daily set doubled = true where player_id = pa and day = t;
  assert leaderboard.wealth_of(pa) = 92640, 'daily2x once';

  -- Practice: server-scored from item ids + picks; x0.5 for 3 runs, the 1,200-pt pot (2,363 / 4,726 / 5,469 / 5,469)
  select array_agg(id order by id), array_agg(price::float8 order by id) into items, prices from (select id, price from showdown.items where pool = 'price' and active order by id limit 10) s;
  select id into hx from showdown.items where pool = 'hol' limit 1;
  set local role anon;
  r := public.lb_run_start(b, '00000000-0000-0000-0000-00000000000b', 'practice');
  begin r := public.lb_run_submit(b, '00000000-0000-0000-0000-00000000000b', 'practice', null, items, prices); ok := false; exception when others then ok := sqlerrm = 'too_fast'; end;
  reset role;
  assert ok, 'practice faster than 2 s a question is rejected';
  pb := leaderboard.me(b, false);
  update leaderboard.run_starts set started_at = now() - interval '2 minutes' where player_id = pb;
  set local role anon;
  r := public.lb_run_submit(b, '00000000-0000-0000-0000-00000000000b', 'practice', null, items, prices);
  assert (r->>'wealth')::bigint = 31500 and (r->>'points')::int = 1000, r::text;
  r := public.lb_run_submit(b, '00000000-0000-0000-0000-00000000000b', 'practice', null, items, prices);
  assert r->>'status' = 'already' and (r->>'wealth')::bigint = 31500, 'idempotent';
  r := public.lb_run_submit(b, gen_random_uuid(), 'practice', null, items, prices); assert (r->>'wealth')::bigint = 63000, r::text; -- offline run (no start)
  r := public.lb_run_submit(b, gen_random_uuid(), 'practice', null, items, prices); assert (r->>'wealth')::bigint = 72900, r::text;
  r := public.lb_run_submit(b, gen_random_uuid(), 'practice', null, items, prices); assert (r->>'wealth')::bigint = 72900 and (r->>'pot_left')::float8 = 0, r::text;
  begin r := public.lb_run_submit(b, gen_random_uuid(), 'practice', null, items[1:9] || hx, prices); ok := false;
    exception when others then ok := sqlerrm = 'bad_items'; end;
  assert ok, 'practice items must come from the price pool';
  begin r := public.lb_run_submit(b, gen_random_uuid(), 'practice', null, items[1:9] || items[1], prices); ok := false; exception when others then ok := sqlerrm = 'bad_run'; end;
  assert ok, 'no repeated items';
  reset role;

  -- High/Low: server-scored chain (312 for 4 right; 192 for R W R R W W), hol pool only, nothing after the third miss
  select array_agg(id order by price) into hol from (select distinct on (price) id, price from showdown.items where pool = 'hol' and hol_weight > 0 order by price, id limit 8) s;
  set local role anon;
  begin r := public.lb_run_submit(c, gen_random_uuid(), 'hol', null, hol[1:5], null, '{higher,higher,higher,higher}'); ok := false; exception when others then ok := sqlerrm = 'not_registered'; end;
  assert ok, 'submit never registers a device';
  r := public.lb_run_start(c, '00000000-0000-0000-0000-00000000000c', 'hol');
  reset role;
  pc := leaderboard.me(c, false);
  update leaderboard.run_starts set started_at = now() - interval '1 minute' where player_id = pc;
  set local role anon;
  r := public.lb_run_submit(c, '00000000-0000-0000-0000-00000000000c', 'hol', null, hol[1:5], null, '{higher,higher,higher,higher}');
  assert (r->>'wealth')::bigint = 312 and (r->>'points')::int = 4, r::text;
  r := public.lb_wealth_seed(d, 0); -- a fresh device: wealth 0
  r := public.lb_run_submit(d, gen_random_uuid(), 'hol', null, hol[1:7], null, '{higher,lower,higher,higher,lower,lower}');
  assert (r->>'wealth')::bigint = 192 and (r->>'points')::int = 3, r::text;
  begin r := public.lb_run_submit(d, gen_random_uuid(), 'hol', null, hol[1:8], null, '{lower,lower,lower,higher,higher,higher,higher}'); ok := false; exception when others then ok := sqlerrm = 'bad_run'; end;
  assert ok, 'no answers after the third miss';
  begin r := public.lb_run_submit(d, gen_random_uuid(), 'hol', null, items[1:3], null, '{higher,higher}'); ok := false; exception when others then ok := sqlerrm = 'bad_items'; end;
  assert ok, 'High/Low items must come from the hol pool';
  reset role;

  -- 1v1: paid from the finished match itself (price score 700, 7 right = 2x -> 16,800 ... 84,000; 20261123040000_three_month_wealth.sql), 5 paid per day, never twice
  insert into showdown.players (secret_hash, name, character_id) values (extensions.digest(a, 'sha256'), 'A', 'char1') returning id into sa;
  insert into showdown.players (secret_hash, name, character_id) values (extensions.digest(repeat('z', 40), 'sha256'), 'Z', 'char2') returning id into sb;
  for i in 1..7 loop
    insert into showdown.matches (code, status, seed, item_count, host_id, guest_id, mode, finished_at, result)
    values (substr('ABCDEFGHJK', i, 1) || 'QQQQQ', 'done', i, 10, sa, sb, case when i = 7 then 'hol' else 'price' end, now(), 'host') returning id into m;
    insert into showdown.match_players (match_id, player_id, role, name, character_id, score, correct) values (m, sa, 'host', 'A', 'char1', 700, 7), (m, sb, 'guest', 'Z', 'char2', 300, 3);
    -- a fresh ledger for player a's 1v1s: compare with the app on a clean wealth
    if i = 1 then update leaderboard.wealth set wealth = 0 where player_id = pa; end if;
    set local role anon; r := public.lb_match_credit(a, m); reset role;
    if i <= 5 then assert (r->>'wealth')::bigint = (array[16800, 33600, 50400, 67200, 84000])[i], i || ' ' || r::text;
    else assert r->>'status' = 'capped' and (r->>'wealth')::bigint = 84000, r::text; end if;
    set local role anon; r := public.lb_match_credit(a, m); reset role;
    assert r->>'status' = 'already', 'once per match';
  end loop;
  insert into showdown.matches (code, status, seed, item_count, host_id, guest_id, mode) values ('ZZZZZZ', 'live', 9, 10, sa, sb, 'price') returning id into m;
  insert into showdown.match_players (match_id, player_id, role, name, character_id, score) values (m, sa, 'host', 'A', 'char1', 900);
  set local role anon; begin r := public.lb_match_credit(a, m); ok := false; exception when others then ok := sqlerrm = 'unfinished'; end; reset role;
  assert ok, 'unfinished matches pay nothing';

  -- challenges: only today's set, only once, server-checked metrics (b has 4 perfect practice runs today, no daily)
  update leaderboard.challenge_days set ids = '{practice1,score400,daily1}' where day = t;
  set local role anon;
  r := public.lb_challenge_claim(b, t, '{practice1,score400,daily1}');
  assert r->'claimed' = '["practice1", "score400"]'::jsonb and r->'rejected' = '["daily1"]'::jsonb, r::text;
  r := public.lb_challenge_claim(b, t, '{ace}');
  assert r->'rejected' = '["ace"]'::jsonb, 'not in today''s set';
  r := public.lb_challenge_claim(b, t, '{practice1}');
  assert r->'claimed' = '[]'::jsonb, 'once per day';
  begin r := public.lb_challenge_claim(b, t - 1, '{practice1}'); ok := false; exception when others then ok := sqlerrm = 'bad_date'; end;
  assert ok, 'today only';
  reset role;

  -- seed: once, clamped to what the server-recorded Daily history could produce; never lowers server wealth
  set local role anon;
  r := public.lb_wealth_seed(a, 1000000000000000);
  assert r->>'status' = 'clamped' and (r->>'wealth')::bigint < 10000000, r::text;
  hx := r->>'wealth';
  r := public.lb_wealth_seed(a, 5);
  assert r->>'status' = 'already', r::text;
  r := public.lb_wealth_seed(c, 50);
  assert (r->>'wealth')::bigint = 312, 'seed never lowers ' || r::text;
  reset role;
  assert hx::bigint = leaderboard.plausible_wealth(pa), 'clamp = plausible_wealth ' || hx;

  -- board: All Time lists every non-hidden player (including $0 and unnamed); hidden stays off
  update leaderboard.players set nickname = 'Alpha', nickname_key = 'alpha', tag = 1111 where id = pa;
  update leaderboard.players set nickname = 'Bravo', nickname_key = 'bravo', tag = 2222 where id = pb;
  update leaderboard.players set nickname = 'Charlie', nickname_key = 'charlie', tag = 3333, hidden = true where id = pc;
  insert into leaderboard.players (secret_hash, nickname, nickname_key) values (extensions.digest(repeat('e', 40), 'sha256'), 'Zero', 'zero'); -- $0, no wealth row
  set local role anon;
  r := public.lb_wealth_board('all', b, 10);
  -- Alpha, Bravo, unnamed d (wealth 192, Player######), Zero ($0). Charlie is hidden.
  assert jsonb_array_length(r->'top') = 4, r::text;
  assert r->'top'->0->>'name' = 'Alpha' and r->'top'->1->>'name' = 'Bravo', r::text;
  assert r->'top'->2->>'name' like 'Player______' and (r->'top'->2->>'wealth')::bigint = 192, r::text;
  assert r->'top'->3->>'name' = 'Zero' and (r->'top'->3->>'wealth')::bigint = 0 and (r->'top'->3->>'value')::bigint = 0, r::text;
  assert (r->'top'->1->>'wealth')::bigint = (r->'top'->1->>'value')::bigint and (r->'top'->0->>'tier')::int = 2 and (r->'top'->1->>'tier')::int = 1, r::text; -- Getting By (seeded, $3.98M) / Starter (10 levels)
  assert (r->'me'->>'rank')::int = 2 and (r->'me'->>'listed')::boolean and (r->>'count')::int = 4, r::text;
  assert not exists (select 1 from jsonb_array_elements(r->'top') x where x->>'name' = 'Charlie'), 'hidden stays off';
  r := public.lb_wealth_board('today', null, 10);
  assert (r->'top'->1->>'value')::bigint < (r->'top'->1->>'wealth')::bigint or (r->'top'->1->>'value')::bigint > 0, r::text;
  r := public.lb_wealth(b);
  assert (r->>'today')::bigint > 0 and (r->>'week')::bigint >= (r->>'today')::bigint and (r->>'wealth')::bigint > 0, r::text;
  r := public.lb_wealth(repeat('n', 40));
  assert r->>'registered' = 'false', 'read never registers';
  -- the tables and internals stay private
  begin perform 1 from leaderboard.wealth; ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon cannot read the ledger';
  begin perform leaderboard.gain(pb, 1e9, t); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon cannot call the internals';
  r := public.lb_delete_me(b);
  reset role;
  assert not exists (select 1 from leaderboard.wealth where player_id = pb) and not exists (select 1 from leaderboard.wealth_events where player_id = pb), 'delete_me removes the ledger';
end $$;
rollback;
