-- Local-only test of leaderboard.my_percentile / public.lb_percentile (throwaway Postgres with all migrations applied;
-- never against the live project). Everything runs in a transaction that is rolled back.
-- Population = every non-hidden player (same as the All Time wealth board), including $0 wealth;
-- ranked by coalesce(wealth, 0). A $0 player gets no_score but still counts in n.
begin;
do $$
declare r jsonb; i int; me text := repeat('m', 40); pid uuid;
begin
  -- unknown device: nothing to compare, nothing registered
  set local role anon;
  r := public.lb_percentile(me);
  reset role;
  assert r->>'pct' is null and r->>'reason' = 'no_score', r::text;
  assert not exists (select 1 from leaderboard.players), 'read-only: no player row created';

  -- 10 visible with wealth + me at 750: too few to compare (11 < 20)
  for i in 1..10 loop
    insert into leaderboard.players (secret_hash) values (extensions.digest(repeat('p', 32) || i, 'sha256'));
    insert into leaderboard.wealth (player_id, wealth) select id, i * 100 from leaderboard.players where secret_hash = extensions.digest(repeat('p', 32) || i, 'sha256');
  end loop;
  insert into leaderboard.players (secret_hash) values (extensions.digest(me, 'sha256'));
  insert into leaderboard.wealth (player_id, wealth) select id, 750 from leaderboard.players where secret_hash = extensions.digest(me, 'sha256');
  set local role anon; r := public.lb_percentile(me); reset role;
  assert r->>'pct' is null and r->>'reason' = 'few_players' and r->>'players' is null, r::text;

  -- 10 more with no wealth row ($0, still listed on All Time) + 20 with high wealth.
  -- Population = 10 + me + 10 zeros + 20 = 41. Strictly below 750: 100..700 (7) + 10 zeros = 17.
  -- 17 / 40 = 42%.
  for i in 11..20 loop
    insert into leaderboard.players (secret_hash) values (extensions.digest(repeat('p', 32) || i, 'sha256'));
  end loop;
  for i in 21..40 loop
    insert into leaderboard.players (secret_hash) values (extensions.digest(repeat('p', 32) || i, 'sha256'));
    insert into leaderboard.wealth (player_id, wealth) select id, 2000 + i from leaderboard.players where secret_hash = extensions.digest(repeat('p', 32) || i, 'sha256');
  end loop;
  -- A hidden high-wealth player must not change n or the percentile
  insert into leaderboard.players (secret_hash, hidden) values (extensions.digest(repeat('h', 40), 'sha256'), true);
  insert into leaderboard.wealth (player_id, wealth) select id, 999999 from leaderboard.players where secret_hash = extensions.digest(repeat('h', 40), 'sha256');

  set local role anon; r := public.lb_percentile(me); reset role;
  assert (r->>'pct')::int = 42 and (r->>'players')::int = 41, r::text;
  assert r->>'reason' is null, r::text;
  assert (select count(*) from jsonb_object_keys(r)) = 3, 'aggregate only: pct, reason, players';

  -- $0 wealth (still in the population): friendly no-score, players still reported
  update leaderboard.wealth set wealth = 0 where player_id = (select id from leaderboard.players where secret_hash = extensions.digest(me, 'sha256'));
  set local role anon; r := public.lb_percentile(me); reset role;
  assert r->>'pct' is null and r->>'reason' = 'no_score' and (r->>'players')::int = 41, r::text;

  -- top of the pile -> 100%; anon cannot read the tables directly
  update leaderboard.wealth set wealth = 99999 where player_id = (select id from leaderboard.players where secret_hash = extensions.digest(me, 'sha256'));
  set local role anon; r := public.lb_percentile(me);
  begin perform 1 from leaderboard.wealth limit 1; assert false, 'anon read wealth'; exception when insufficient_privilege then null; end;
  begin perform 1 from leaderboard.players limit 1; assert false, 'anon read players'; exception when insufficient_privilege then null; end;
  begin perform leaderboard.check_rate(null, 'x', 1, interval '1 hour'); assert false, 'anon called internals'; exception when insufficient_privilege then null; end;
  reset role;
  assert (r->>'pct')::int = 100 and (r->>'players')::int = 41, r::text;
  raise notice 'LB PERCENTILE TESTS PASSED';
end $$;
rollback;
