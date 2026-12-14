-- Local-only test of the Daily Price Ladder (supabase/migrations/20261122100000_daily_ladder.sql) on a throwaway Postgres
-- with all migrations applied; never against the live project. Runs in a transaction that is rolled back.
-- Expected wealth (3,950 for a perfect ladder from 0, 3,190 for the two-submit one; LADDER_PAY 0.45) is pinned by tests/unit/ladder.test.ts with the app's own code.
begin;
do $$
declare a text := repeat('l', 40); b text := repeat('m', 40); c text := repeat('n', 40); pa uuid; pb uuid; pc uuid; r jsonb; ok boolean; ans text[]; sc record;
  t date := leaderboard.ny_today(); w bigint;
begin
  -- the frozen schedule is there: 404 days from the first ladder day, 6 distinct ids a day, cheapest first
  assert (select count(*) from leaderboard.ladder_days) = (select max(day) - min(day) + 1 from leaderboard.ladder_days), 'one ladder every day';
  assert (select max(day) from leaderboard.ladder_days) >= date '2027-12-31', 'through 2027'; -- day 1 = LADDER_START (ladderDays.json from)
  assert not exists (select 1 from leaderboard.ladder_days l where (select count(distinct x) from unnest(l.ids) x) <> 6), 'distinct';
  assert (select count(*) from showdown.items where id like 'hol-%' and pool = 'hol' and not active and hol_weight = 8 and checked_on = '2026-11-22') = 91, 'items';
  -- every ladder id is a known item (price pool, v3 catalogue or Higher or Lower), prices going up 1.25x .. 2.2x a step
  assert not exists (select 1 from leaderboard.ladder_days l, generate_series(1, 5) k where (select price from showdown.items where id = l.ids[k + 1]) < 1.25 * (select price from showdown.items where id = l.ids[k]) * 0.999), 'steps go up';

  -- the scoring (mirrors ladderRules.ts)
  ans := array['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
  sc := leaderboard.ladder_score(ans, '[["a1","a2","a3","a4","a5","a6"]]'); assert sc.steps = '{150,150,150,150,150,150}' and sc.bonus = 100 and sc.lives = 3, 'perfect';
  sc := leaderboard.ladder_score(ans, '[["a2","a1","a3","a4","a6","a5"],["a1","a2","a3","a4","a6","a5"],["a1","a2","a3","a4","a5","a6"]]');
  assert sc.steps = '{100,100,150,150,50,50}' and sc.bonus = 0 and sc.lives = 1, 'three submits ' || sc.steps::text;
  sc := leaderboard.ladder_score(ans, '[["a2","a1","a3","a4","a6","a5"],["a2","a1","a3","a4","a6","a5"],["a2","a1","a3","a4","a6","a5"]]');
  assert sc.steps = '{0,0,150,150,0,0}' and sc.lives = 0, 'out of hearts';
  sc := leaderboard.ladder_score(ans, '[["a2","a1","a3","a4","a6","a5"]]'); assert sc.steps = '{0,0,150,150,0,0}' and sc.lives = 2 and sc.bonus = 0, 'timed out after one submit';
  sc := leaderboard.ladder_score(ans, '[["a1","a2",null,null,null,null]]'); assert sc.bonus = 0, 'no perfect bonus with steps still open (timed out)';
  foreach r in array array['[]', '[["a1","a2","a3","a4","a5"]]', '[["a1","a1","a3","a4","a5","a6"]]', '[["a1","a2","a3","a4","a5","zz"]]',
      '[["a1","a2","a3","a4","a5","a6"],["a1","a2","a3","a4","a5","a6"]]', -- nothing after a finished ladder
      '[["a1","a2","a4","a3","a5","a6"],["a2","a1","a3","a4","a5","a6"]]', -- a locked step moved
      '[["x","x","x","x","x","x"],1]', '{"a":1}', '[[1,2,3,4,5,6]]',
      '[["a2","a1","a3","a4","a5","a6"],["a2","a1","a3","a4","a5","a6"],["a2","a1","a3","a4","a5","a6"],["a2","a1","a3","a4","a5","a6"]]']::jsonb[] loop
    begin sc := leaderboard.ladder_score(ans, r); ok := false; exception when others then ok := sqlerrm = 'bad_run'; end;
    assert ok, 'rejected: ' || r::text;
  end loop;

  -- check as you go (20261122140000_ladder_partial_submit.sql, David t275u): empty steps (null) are not checked
  sc := leaderboard.ladder_score(ans, '[["a1",null,null,null,null,null]]'); assert sc.steps = '{150,0,0,0,0,0}' and sc.bonus = 0 and sc.lives = 3, 'one placed, right';
  sc := leaderboard.ladder_score(ans, '[["a1","a3",null,null,null,null],["a1","a2","a3","a4","a5","a6"]]');
  assert sc.steps = '{150,100,100,100,100,100}' and sc.bonus = 0 and sc.lives = 2, 'partial then full ' || sc.steps::text;
  sc := leaderboard.ladder_score(ans, '[["a3","a1",null,null,null,"a2"]]'); assert sc.steps = '{0,0,0,0,0,0}' and sc.lives = 2, 'three wrong = one heart';
  sc := leaderboard.ladder_score(ans, '[["a1",null,null,null,null,null],["a1","a2",null,null,null,null],["a1","a2","a3",null,null,null],["a1","a2","a3","a4",null,null],["a1","a2","a3","a4","a5",null],["a1","a2","a3","a4","a5","a6"]]');
  assert sc.steps = '{150,100,50,50,50,50}' and sc.bonus = 0 and sc.lives = 3, 'one at a time ' || sc.steps::text;
  foreach r in array array['[[null,null,null,null,null,null]]', -- nothing placed
      '[["a1",null,null,null,null,null],["a1",null,null,null,null,null]]', -- nothing new placed
      '[["a1","a1",null,null,null,null]]', '[["a1",null,null,null,null,"zz"]]', '[["a1",null,null,null,null]]',
      '[["a1",null,null,null,null,null],[null,"a2",null,null,null,null]]', -- a locked step emptied
      '[["a2",null,null,null,null,null],["a2",null,null,null,null,null],["a2",null,null,null,null,null],["a1",null,null,null,null,null]]', -- after 3 misses
      '[[null,null,null,null,null,1]]']::jsonb[] loop
    begin sc := leaderboard.ladder_score(ans, r); ok := false; exception when others then ok := sqlerrm = 'bad_run'; end;
    assert ok, 'rejected: ' || r::text;
  end loop;

  -- today as a ladder day (the rolled-back transaction only): day 1's items
  insert into leaderboard.ladder_days (day, ids) select t, ids from leaderboard.ladder_days where day = (select min(day) from leaderboard.ladder_days) on conflict (day) do nothing;
  select ids into ans from leaderboard.ladder_days where day = t;

  set local role anon;
  begin r := public.lb_ladder_submit(a, t, jsonb_build_array(to_jsonb(ans))); ok := false; exception when others then ok := sqlerrm = 'no_start'; end;
  assert ok, 'a submit never registers a device';
  r := public.lb_start(a, t);
  begin r := public.lb_ladder_submit(a, t, jsonb_build_array(to_jsonb(ans))); ok := false; exception when others then ok := sqlerrm = 'too_fast'; end;
  assert ok, 'faster than 4 s is rejected';
  reset role;
  pa := leaderboard.me(a, false);
  update leaderboard.starts set started_at = now() - interval '30 seconds' where player_id = pa and day = t;
  set local role anon;
  begin r := public.lb_ladder_submit(a, t, '[["x"]]'); ok := false; exception when others then ok := sqlerrm = 'bad_run'; end;
  assert ok, 'bad submits are rejected';
  r := public.lb_ladder_submit(a, t, jsonb_build_array(to_jsonb(ans)));
  assert r->>'status' = 'ok' and (r->>'points')::int = 1000, r::text;
  r := public.lb_ladder_submit(a, t, jsonb_build_array(to_jsonb(ans)));
  assert r->>'status' = 'already' and (r->>'points')::int = 1000, 'once a day';
  begin r := public.lb_submit(a, t, '{100,100,100,100,100,100,100,100,100,100}'); ok := true; exception when others then ok := false; end;
  assert ok and r->>'status' = 'already', 'a Daily Run for the same day is just "already"';
  reset role;
  assert (select base_points = 1000 and per_q = '{150,150,150,150,150,150}' and game = 'ladder' from leaderboard.daily where player_id = pa and day = t), 'row';
  assert (select points from leaderboard.totals where player_id = pa) = 1000, 'totals';
  assert (select points from leaderboard.weekly where player_id = pa) = 1000, 'weekly';
  -- wealth: steps then the +100 bonus at the Daily rate x LADDER_PAY 0.45 x2 for 6 steps locked (5 right = 2x cash; state.ts finishLadder: same 7900)
  w := leaderboard.wealth_of(pa);
  assert w = 35100, 'perfect ladder wealth ' || w;
  assert w < leaderboard.sim_run(0, '{150,150,150,150,150,150,100}', true), 'a ladder point pays less than a Daily Run point';
  assert leaderboard.plausible_wealth(pa) >= w, 'the seed clamp still covers a ladder day';
  update leaderboard.daily set doubled = true, points = 2000 where player_id = pa and day = t;
  assert leaderboard.wealth_of(pa) > w, '2x pays again';

  -- a two-submit ladder: 100 / 150 steps, no bonus, wealth = the steps only
  set local role anon; r := public.lb_start(b, t); reset role;
  pb := leaderboard.me(b, false);
  update leaderboard.starts set started_at = now() - interval '50 seconds' where player_id = pb and day = t;
  set local role anon;
  r := public.lb_ladder_submit(b, t, jsonb_build_array(to_jsonb(array[ans[2], ans[1]] || ans[3:6]), to_jsonb(ans)));
  reset role;
  assert (r->>'points')::int = 800, r::text;
  assert leaderboard.wealth_of(pb) = 28350, 'two submits wealth (state.ts: 28350)';
  -- the challenge metrics see the 6 steps (bestRun 800, 6 rounds, 6 right)
  assert (select count(*) from leaderboard.today_runs(pb, leaderboard.ny_today())) = 1 and (select leaderboard.run_total(per_q) from leaderboard.today_runs(pb, leaderboard.ny_today())) = 800, 'metrics';

  -- too late: more than 15 minutes after the start
  set local role anon; r := public.lb_start(c, t); reset role;
  pc := leaderboard.me(c, false);
  update leaderboard.starts set started_at = now() - interval '16 minutes' where player_id = pc and day = t;
  set local role anon;
  begin r := public.lb_ladder_submit(c, t, jsonb_build_array(to_jsonb(ans))); ok := false; exception when others then ok := sqlerrm = 'too_late'; end;
  reset role;
  assert ok, 'too late';

  -- not a ladder day: yesterday (unless it is one) / far future
  set local role anon;
  begin r := public.lb_ladder_submit(c, date '2030-01-01', jsonb_build_array(to_jsonb(ans))); ok := false; exception when others then ok := sqlerrm = 'bad_date'; end;
  reset role;
  assert ok, 'dates outside today / yesterday';
  -- launch day (t is the first ladder day here): a Daily Run started before the update still books, once
  delete from leaderboard.ladder_days where day < t;
  insert into leaderboard.daily (player_id, day, base_points, points, per_q) values (pc, t, 100, 100, '{100,0,0,0,0,0,0,0,0,0}');
  assert (select game from leaderboard.daily where player_id = pc and day = t) = 'run', 'launch-day run kept';
  set local role anon;
  r := public.lb_ladder_submit(c, t, jsonb_build_array(to_jsonb(ans)));
  reset role;
  assert r->>'status' = 'already' and (r->>'points')::int = 100, 'played the run today: the ladder is just "already" (no second Daily) ' || r::text;
  delete from leaderboard.daily where player_id = pc and day = t;
  -- after launch day an old app's Daily Run on a ladder day is refused
  insert into leaderboard.ladder_days (day, ids) select t - 1, ids from leaderboard.ladder_days where day = t on conflict (day) do nothing;
  begin insert into leaderboard.daily (player_id, day, base_points, points, per_q) values (pc, t, 100, 100, '{100,0,0,0,0,0,0,0,0,0}'); ok := false;
    exception when others then ok := sqlerrm = 'ladder_day'; end;
  assert ok, 'no Daily Run on a ladder day';
  raise notice 'daily ladder: all checks passed';
end $$;
rollback;
