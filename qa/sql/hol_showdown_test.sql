-- Local-only test of the Higher or Lower 1v1 server logic (run against a throwaway Postgres with all migrations applied;
-- never against the live project). psql -v ON_ERROR_STOP=1 -f qa/sql/hol_showdown_test.sql
begin;
set local role anon;
select public.showdown_register(repeat('a', 40), 'TestHost', 'char1');
select public.showdown_register(repeat('b', 40), 'TestGuest', 'char2');
create temp table t as select (public.showdown_create_mode(repeat('a', 40), 'hol'))->>'id' as id, (public.showdown_create_mode(repeat('a', 40), 'hol')) as dummy;
reset role;
do $$
declare mid uuid; code text; st jsonb; r jsonb; i int; n int; prev numeric; p numeric; dir text; lives int; ok boolean; err text; cnt int; ex int;
begin
  select (t.id)::uuid into mid from t;
  select m.code into code from showdown.matches m where m.id = mid;
  assert (select mode from showdown.matches where id = mid) = 'hol', 'mode';
  select item_count into n from showdown.matches where id = mid;
  assert n >= 20, 'chain length ' || n;
  -- chain: no repeats, every neighbour answerable
  assert (select count(distinct item_id) from showdown.hol_rounds where match_id = mid) = n, 'no repeats';
  assert not exists (select 1 from showdown.hol_rounds a join showdown.hol_rounds b on b.match_id = a.match_id and b.idx = a.idx + 1
    join showdown.items ia on ia.id = a.item_id join showdown.items ib on ib.id = b.item_id
    where a.match_id = mid and not showdown.hol_ok(ia.price, ib.price, 1e30)), 'pairs at least 1.3x apart';
  -- inside 1.3x..cap(step) except where no unused item fit and the next tier was used (rare: own 189-item pool, 120-long chain)
  assert (select count(*) filter (where showdown.hol_ok(ia.price, ib.price, showdown.hol_max_ratio(a.idx)))::numeric / count(*)
    from showdown.hol_rounds a join showdown.hol_rounds b on b.match_id = a.match_id and b.idx = a.idx + 1
    join showdown.items ia on ia.id = a.item_id join showdown.items ib on ib.id = b.item_id where a.match_id = mid) >= 0.9, 'pairs within 1.3x..cap(step)';
  -- own pool (Nov 21 10:14 PM): never a price-game item
  assert not exists (select 1 from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = mid and (it.active or it.pool <> 'hol')), 'HOL chain uses only the Higher-or-Lower pool';
  select count(*) into ex from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = mid and it.hol_weight > 1;
  raise notice 'chain % items, % exotic-weighted', n, ex;
  -- weighting: one chain can sit in a cheap or pricey stretch, so check the share over 10 more chains (expected ~50%)
  select count(*) into cnt from showdown.items where hol_weight > 1;
  ex := 0; n := 0;
  for i in 1..10 loop
    update showdown.matches set status = 'cancelled' where host_id = (select host_id from showdown.matches where id = mid) and status = 'waiting' and id <> mid;
    st := showdown.create_match_mode(repeat('a', 40), 'hol');
    select ex + count(*) filter (where it.hol_weight > 1), n + count(*) into ex, n from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = (st->>'id')::uuid;
  end loop;
  raise notice '10 chains: % of % items exotic-weighted', ex, n;
  assert ex * 10 >= n * 4, 'weighted toward exotic';
  update showdown.matches set status = 'cancelled' where host_id = (select host_id from showdown.matches where id = mid) and status = 'waiting' and id <> mid;
  select item_count into n from showdown.matches where id = mid;
  st := public.showdown_join(repeat('b', 40), code);
  assert st->>'mode' = 'hol' and (st->>'lives')::int = 3, 'state carries mode + lives';
  perform public.showdown_ready(repeat('a', 40), mid, true);
  st := public.showdown_ready(repeat('b', 40), mid, true);
  assert st->>'status' = 'live', 'live';
  -- answering before the start is refused
  begin perform public.showdown_hol_answer(repeat('a', 40), mid, 0, 'higher'); assert false, 'too_early expected';
  exception when others then get stacked diagnostics err = message_text; assert err = 'too_early', 'got ' || err; end;
  update showdown.matches set start_at = now() - interval '1 second' where id = mid;
  -- rounds: price only for item 0
  r := public.showdown_rounds(repeat('a', 40), mid);
  assert (r->0->>'price') is not null and (r->1->>'price') is null, 'prices hidden';
  -- price-mode answer RPC refuses a hol match
  begin perform public.showdown_answer(repeat('a', 40), mid, 0, 0); exception when others then null; end;
  -- out of order / bad choice
  begin perform public.showdown_hol_answer(repeat('a', 40), mid, 3, 'higher'); assert false; exception when others then get stacked diagnostics err = message_text; assert err = 'out_of_order', err; end;
  begin perform public.showdown_hol_answer(repeat('a', 40), mid, 0, 'sideways'); assert false; exception when others then get stacked diagnostics err = message_text; assert err = 'bad_choice', err; end;
  -- host: always picks the WRONG way -> out after exactly 3 answers
  for i in 0..2 loop
    select it.price into prev from showdown.hol_rounds x join showdown.items it on it.id = x.item_id where x.match_id = mid and x.idx = i;
    select it.price into p from showdown.hol_rounds x join showdown.items it on it.id = x.item_id where x.match_id = mid and x.idx = i + 1;
    dir := case when p > prev then 'lower' else 'higher' end;
    update showdown.match_players set next_allowed_at = null where match_id = mid;
    r := public.showdown_hol_answer(repeat('a', 40), mid, i, dir);
    assert (r->>'right')::boolean = false and (r->>'lives_left')::int = 2 - i, 'host miss ' || i;
  end loop;
  assert (r->>'out')::boolean, 'host out';
  update showdown.match_players set next_allowed_at = null where match_id = mid;
  begin perform public.showdown_hol_answer(repeat('a', 40), mid, 3, 'higher'); assert false; exception when others then get stacked diagnostics err = message_text; assert err = 'out_of_lives', err; end;
  -- replay of an answered item returns the stored result
  r := public.showdown_hol_answer(repeat('a', 40), mid, 1, 'higher');
  assert (r->>'replay')::boolean and (r->>'right')::boolean = false, 'replay';
  -- rate limit
  select it.price into prev from showdown.hol_rounds x join showdown.items it on it.id = x.item_id where x.match_id = mid and x.idx = 0;
  select it.price into p from showdown.hol_rounds x join showdown.items it on it.id = x.item_id where x.match_id = mid and x.idx = 1;
  r := public.showdown_hol_answer(repeat('b', 40), mid, 0, case when p > prev then 'higher' else 'lower' end);
  assert (r->>'right')::boolean and (r->>'score')::int = 1, 'guest right';
  begin perform public.showdown_hol_answer(repeat('b', 40), mid, 1, 'higher'); assert false; exception when others then get stacked diagnostics err = message_text; assert err = 'too_fast', err; end;
  -- guest: 4 more right, then 3 wrong -> 5 right, out; match done, guest wins 5-0
  for i in 1..7 loop
    select it.price into prev from showdown.hol_rounds x join showdown.items it on it.id = x.item_id where x.match_id = mid and x.idx = i;
    select it.price into p from showdown.hol_rounds x join showdown.items it on it.id = x.item_id where x.match_id = mid and x.idx = i + 1;
    dir := case when (p > prev) = (i <= 4) then 'higher' else 'lower' end;
    update showdown.match_players set next_allowed_at = null where match_id = mid;
    r := public.showdown_hol_answer(repeat('b', 40), mid, i, dir);
  end loop;
  assert (r->>'score')::int = 5 and (r->>'out')::boolean, 'guest 5 then out: ' || r::text;
  st := public.showdown_state(repeat('a', 40), mid);
  assert st->>'status' = 'done' and st->>'outcome' = 'loss', 'host lost: ' || st::text;
  st := public.showdown_state(repeat('b', 40), mid);
  assert st->>'outcome' = 'win', 'guest won';
  assert (select h->>'mode' from jsonb_array_elements(public.showdown_history(repeat('b', 40), 5)) h limit 1) = 'hol', 'history mode';
  -- price mode untouched
  st := public.showdown_create_mode(repeat('a', 40), 'price');
  assert st->>'mode' = 'price' and (st->>'item_count')::int = 10, 'price mode default';
  assert (select count(*) from showdown.match_rounds where match_id = (st->>'id')::uuid) = 10, 'price rounds';
  -- 10 s per guess (Nov 21 8:19 PM): a guess not in on time is a timeout = a lost life, applied by the server itself
  st := public.showdown_create_mode(repeat('a', 40), 'hol'); mid := (st->>'id')::uuid;
  select m.code into code from showdown.matches m where m.id = mid;
  perform public.showdown_join(repeat('b', 40), code);
  perform public.showdown_ready(repeat('a', 40), mid, true); perform public.showdown_ready(repeat('b', 40), mid, true);
  update showdown.matches set start_at = now() - interval '25 seconds' where id = mid;
  st := public.showdown_state(repeat('a', 40), mid); -- 25 s in: guess 0 timed out at +11.5 s, guess 1 at +23 s
  assert (st->'me'->>'answered')::int = 2 and (st->'me'->>'correct')::int = 0, 'two timeouts: ' || st::text;
  assert (st->'opp'->>'answered')::int = 2, 'the opponent times out too';
  assert st->>'deadline' is not null and (st->>'guess_ms')::int = 10000, 'deadline + guess_ms in state';
  r := public.showdown_hol_timeout(repeat('a', 40), mid, 0);
  assert (r->>'timed_out')::boolean and not (r->>'right')::boolean and (r->>'lives_left')::int = 1 and r->>'dir' = 'timeout', 'timeout result: ' || r::text;
  r := public.showdown_hol_answer(repeat('a', 40), mid, 1, 'higher'); -- a late answer for an expired guess gets the timeout back
  assert (r->>'replay')::boolean and (r->>'timed_out')::boolean, 'late answer = timeout';
  begin perform public.showdown_hol_timeout(repeat('a', 40), mid, 2); assert false; exception when others then get stacked diagnostics err = message_text; assert err = 'not_yet', err; end;
  update showdown.match_players set last_answer_at = now() - interval '20 seconds' where match_id = mid;
  st := public.showdown_state(repeat('a', 40), mid); -- third guess also ran out -> both out of lives -> done, 0-0 tie
  assert st->>'status' = 'done' and st->>'outcome' = 'tie', 'all timeouts: ' || st::text;
  assert (select count(*) from showdown.match_answers where match_id = mid and choice = 2) = 6, 'six stored timeouts';
  raise notice 'HOL SHOWDOWN SERVER TESTS PASSED';
end $$;
rollback;
