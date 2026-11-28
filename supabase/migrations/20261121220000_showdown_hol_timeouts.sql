-- LIVE DELTA (Nov 21 2026): the 10 s Higher or Lower 1v1 timer added to 20261121210000_showdown_higher_lower.sql after that
-- migration was already applied live (5:37 PM ET). Same statements as the edited file (new timeout functions, hol_answer, tick,
-- state_json, grants, public.showdown_hol_timeout). Every statement is create-or-replace / revoke / grant: idempotent, safe to
-- run on a database that already has the edited 20261121210000.

-- 10 s per guess (David, Nov 21 2026 8:19 PM: "10 sec for 1v1 high or low challenge. On high or low you lose a life if you
-- dont answer in time"). The clock for guess k starts when guess k-1's reveal ends (answer time + 1.5 s), or at the match
-- start for guess 0. A guess not in by then + 10 s + 1.5 s network grace is a TIMEOUT: stored as a wrong answer (choice 2),
-- one life gone, and the next guess's clock starts. The server applies timeouts itself (on every answer, state poll and
-- tick), so a player who stops answering, closes the app or blocks requests still loses lives on schedule.
create or replace function showdown.hol_guess_ms() returns int language sql immutable set search_path = '' as $$ select 10000 $$;
create or replace function showdown.hol_expire(p_match uuid, p_player uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare m showdown.matches; mp showdown.match_players; v_lives int := showdown.hol_lives(); n int := 0;
  due timestamptz; pa numeric; pb numeric; ib text;
begin
  select * into m from showdown.matches where id = p_match;
  if not found or m.mode <> 'hol' or m.status <> 'live' or now() < m.start_at then return 0; end if;
  loop
    select * into mp from showdown.match_players where match_id = p_match and player_id = p_player for update;
    if not found or mp.answered - mp.correct >= v_lives or mp.answered >= m.item_count - 1 then exit; end if;
    due := showdown.hol_deadline(m, mp);
    if due is null or now() <= due + interval '1500 milliseconds' or due > m.ends_at then exit; end if;
    select it.price into pa from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = p_match and r.idx = mp.answered;
    select r.item_id, it.price into ib, pb from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = p_match and r.idx = mp.answered + 1;
    insert into showdown.match_answers (match_id, player_id, idx, item_id, choice, picked, price, pct_off, points, exact, answered_at)
    values (p_match, p_player, mp.answered, ib, 2, pa, pb, 0, 0, false, due);
    update showdown.match_players set answered = answered + 1, timeouts = coalesce(timeouts, 0) + 1, last_answer_at = due, next_allowed_at = due + interval '800 milliseconds'
    where match_id = p_match and player_id = p_player;
    n := n + 1;
    perform showdown.notify(p_match, 'progress', jsonb_build_object('role', mp.role, 'score', mp.score, 'answered', mp.answered + 1, 'correct', mp.correct));
  end loop;
  return n;
end $$;

-- When the current guess's 10 s run out (null when the player is out or the match is not live).
create or replace function showdown.hol_deadline(m showdown.matches, mp showdown.match_players)
returns timestamptz language sql stable set search_path = '' as $$
  select case when m.mode = 'hol' and m.status = 'live' and mp.answered - mp.correct < showdown.hol_lives() and mp.answered < m.item_count - 1 then
    (case when mp.answered = 0 or mp.last_answer_at is null then m.start_at else mp.last_answer_at + interval '1500 milliseconds' end)
      + make_interval(secs => showdown.hol_guess_ms() / 1000.0) end
$$;

-- One answered guess as the client sees it (also used to replay a retried request or report a timeout).
create or replace function showdown.hol_result(p_match uuid, p_player uuid, p_idx int, p_replay boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m showdown.matches; mp showdown.match_players; a showdown.match_answers; v_left int;
begin
  select * into m from showdown.matches where id = p_match;
  select * into mp from showdown.match_players where match_id = p_match and player_id = p_player;
  select * into a from showdown.match_answers where match_id = p_match and player_id = p_player and idx = p_idx;
  if not found then return null; end if;
  v_left := greatest(showdown.hol_lives() - (mp.answered - mp.correct), 0);
  return jsonb_build_object('idx', p_idx, 'dir', case a.choice when 1 then 'higher' when 0 then 'lower' else 'timeout' end, 'right', a.exact,
    'timed_out', a.choice = 2, 'price', a.price, 'prev_price', a.picked, 'item_id', a.item_id, 'score', mp.score, 'answered', mp.answered,
    'correct', mp.correct, 'lives_left', v_left, 'out', v_left = 0 or mp.answered >= m.item_count - 1, 'next_allowed_at', mp.next_allowed_at,
    'deadline', showdown.hol_deadline(m, mp),
    'server_now', now(), 'replay', p_replay);
end $$;

-- The client's clock ran out: apply any due timeouts and report the guess at p_idx (refuses if time is not up yet).
create or replace function showdown.hol_timeout(p_secret text, p_match uuid, p_idx int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); mp showdown.match_players;
begin
  perform showdown.tick(p_match);
  select * into mp from showdown.match_players where match_id = p_match and player_id = me;
  if not found then raise exception 'not_in_match'; end if;
  if p_idx >= mp.answered then raise exception 'not_yet'; end if; -- still inside the 10 s (+ grace): keep guessing
  return showdown.hol_result(p_match, me, p_idx, true);
end $$;

create or replace function showdown.hol_answer(p_secret text, p_match uuid, p_idx int, p_dir text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches; mp showdown.match_players; a showdown.match_answers;
  pa numeric; pb numeric; ib text; v_right boolean; v_lives int := showdown.hol_lives(); v_left int;
begin
  perform showdown.tick(p_match); -- also applies this player's due timeouts (10 s per guess)
  select * into mp from showdown.match_players where match_id = p_match and player_id = me for update;
  if not found then raise exception 'not_in_match'; end if;
  select * into m from showdown.matches where id = p_match;
  if m.mode <> 'hol' then raise exception 'wrong_mode'; end if;
  if p_idx < mp.answered then -- a retried request, or a guess that came in after its 10 s ran out: the stored result
    return showdown.hol_result(p_match, me, p_idx, true);
  end if;
  if m.status <> 'live' then raise exception 'not_live'; end if;
  if now() < m.start_at then raise exception 'too_early'; end if;
  if now() > m.ends_at + interval '1500 milliseconds' then raise exception 'time_up'; end if;
  if p_idx <> mp.answered then raise exception 'out_of_order'; end if;
  if mp.answered - mp.correct >= v_lives then raise exception 'out_of_lives'; end if;
  if p_idx >= m.item_count - 1 then raise exception 'no_more_items'; end if;
  if p_dir is null or p_dir not in ('higher', 'lower') then raise exception 'bad_choice'; end if;
  if mp.next_allowed_at is not null and now() < mp.next_allowed_at then raise exception 'too_fast'; end if;
  select it.price into pa from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = p_match and r.idx = p_idx;
  select r.item_id, it.price into ib, pb from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = p_match and r.idx = p_idx + 1;
  v_right := (p_dir = 'higher' and pb > pa) or (p_dir = 'lower' and pb < pa);
  insert into showdown.match_answers (match_id, player_id, idx, item_id, choice, picked, price, pct_off, points, exact)
  values (p_match, me, p_idx, ib, case when p_dir = 'higher' then 1 else 0 end, pa, pb, 0, case when v_right then 1 else 0 end, v_right);
  -- reveal pause before the next answer is accepted (the client's count-up + verdict; ~300 ms network slack)
  update showdown.match_players set score = score + (case when v_right then 1 else 0 end), answered = answered + 1,
    correct = correct + (case when v_right then 1 else 0 end), last_answer_at = now(), next_allowed_at = now() + interval '800 milliseconds'
  where match_id = p_match and player_id = me returning * into mp;
  v_left := greatest(v_lives - (mp.answered - mp.correct), 0);
  perform showdown.notify(p_match, 'progress', jsonb_build_object('role', mp.role, 'score', mp.score, 'answered', mp.answered, 'correct', mp.correct));
  perform showdown.tick(p_match); -- both players out -> the match ends now
  return showdown.hol_result(p_match, me, p_idx, false);
end $$;

-- tick: the price mode is unchanged; a 'hol' match ends when both players are out (or at the safety cap).
create or replace function showdown.tick(p_match uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m showdown.matches; h showdown.match_players; g showdown.match_players; res text; v_lives int := showdown.hol_lives();
begin
  select * into m from showdown.matches where id = p_match for update;
  if not found then return; end if;
  if m.status in ('waiting', 'ready') and m.expires_at < now() then
    update showdown.matches set status = 'expired' where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'expired'));
  elsif m.status = 'live' and m.mode = 'hol' then
    perform showdown.hol_expire(p_match, m.host_id); perform showdown.hol_expire(p_match, m.guest_id); -- 10 s per guess
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    if not (((h.answered - h.correct >= v_lives or h.answered >= m.item_count - 1) and (g.answered - g.correct >= v_lives or g.answered >= m.item_count - 1))
            or now() > m.ends_at + interval '2 seconds') then return; end if;
    res := case when h.score > g.score then 'host' when g.score > h.score then 'guest' else 'tie' end;
    update showdown.matches set status = 'done', result = res, finished_at = now(),
      winner_id = case res when 'host' then h.player_id when 'guest' then g.player_id end
    where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'done', 'result', res));
  elsif m.status = 'live' then
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    -- over when both answered every item, or 2 s after the clock ran out (answers are accepted until +1.5 s)
    if not ((h.answered >= m.item_count and g.answered >= m.item_count) or now() > m.ends_at + interval '2 seconds') then return; end if;
    -- unanswered items = timeouts: -25 each, the score never drops below 0
    update showdown.match_players set timeouts = greatest(m.item_count - answered, 0),
      score = greatest(score - 25 * greatest(m.item_count - answered, 0), 0)
    where match_id = p_match;
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    res := case
      when h.score > g.score then 'host' when g.score > h.score then 'guest'
      when h.correct > g.correct then 'host' when g.correct > h.correct then 'guest'
      else 'tie' end;
    update showdown.matches set status = 'done', result = res, finished_at = now(),
      winner_id = case res when 'host' then h.player_id when 'guest' then g.player_id end
    where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'done', 'result', res));
  end if;
end $$;

create or replace function showdown.state_json(p_match uuid, p_me uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m showdown.matches; mine showdown.match_players; opp showdown.match_players;
begin
  select * into m from showdown.matches where id = p_match;
  select * into mine from showdown.match_players where match_id = p_match and player_id = p_me;
  select * into opp from showdown.match_players where match_id = p_match and player_id <> p_me;
  return jsonb_build_object(
    'id', m.id, 'code', m.code, 'status', m.status, 'server_now', now(), 'mode', m.mode, 'lives', showdown.hol_lives(),
    'created_at', m.created_at, 'expires_at', m.expires_at, 'start_at', m.start_at, 'ends_at', m.ends_at,
    'duration_s', m.duration_s, 'item_count', m.item_count, 'guess_ms', showdown.hol_guess_ms(),
    'deadline', case when m.mode = 'hol' then showdown.hol_deadline(m, mine) end,
    'me', showdown.player_json(mine), 'opp', showdown.player_json(opp),
    'result', m.result,
    'outcome', case when m.result is null then null when m.result = 'tie' then 'tie' when m.result = mine.role then 'win' else 'loss' end);
end $$;

-- privileges: new internals are reachable only through the public wrappers
revoke all on function showdown.hol_guess_ms(), showdown.hol_deadline(showdown.matches, showdown.match_players), showdown.hol_expire(uuid, uuid), showdown.hol_result(uuid, uuid, int, boolean), showdown.hol_timeout(text, uuid, int) from public, anon, authenticated;
grant execute on function showdown.hol_guess_ms(), showdown.hol_deadline(showdown.matches, showdown.match_players), showdown.hol_timeout(text, uuid, int) to anon, authenticated;
create or replace function public.showdown_hol_timeout(p_secret text, p_match uuid, p_idx int) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.hol_timeout(p_secret, p_match, p_idx) $$;
revoke all on function public.showdown_hol_timeout(text, uuid, int) from public;
grant execute on function public.showdown_hol_timeout(text, uuid, int) to anon, authenticated;
