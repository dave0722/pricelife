-- Showdown 1v1 Road to Riches (mode 'ride'). David, Nov 26 2026: "Instead of price guess have price ride for showdown for 1v1".
-- Same 10 items, same order, for both players (reuses the price-mode draw). Typed dollar guesses, 15 s per question,
-- 3 lives (a miss of more than 50% or a timeout costs a life). Shared 2-minute clock is not used; a 10-minute safety
-- cap remains. Winner = highest closeness points, then more exact answers, else a draw. Road Cash / garage upgrades
-- are client-side only and must not be applied to 1v1. NOT applied to live Supabase until David approves.

alter table showdown.matches drop constraint if exists matches_mode_check;
alter table showdown.matches add constraint matches_mode_check check (mode in ('price', 'hol', 'ride'));
-- typed guesses and timeouts are not a 0–5 option index
alter table showdown.match_answers drop constraint if exists match_answers_choice_check;

create or replace function showdown.ride_lives() returns int language sql immutable set search_path = '' as $$ select 3 $$;
create or replace function showdown.ride_guess_ms() returns int language sql immutable set search_path = '' as $$ select 15000 $$;

create or replace function showdown.ride_misses(p_match uuid, p_player uuid)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from showdown.match_answers
  where match_id = p_match and player_id = p_player and (choice < 0 or pct_off > 50)
$$;

create or replace function showdown.ride_deadline(m showdown.matches, mp showdown.match_players)
returns timestamptz language sql stable set search_path = '' as $$
  select case when m.mode = 'ride' and m.status = 'live'
    and showdown.ride_misses(m.id, mp.player_id) < showdown.ride_lives()
    and mp.answered < m.item_count then
    (case when mp.answered = 0 or mp.last_answer_at is null then m.start_at
          else coalesce(mp.next_allowed_at, mp.last_answer_at + interval '1500 milliseconds') end)
      + make_interval(secs => showdown.ride_guess_ms() / 1000.0) end
$$;

create or replace function showdown.ride_result(p_match uuid, p_player uuid, p_idx int, p_replay boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m showdown.matches; mp showdown.match_players; a showdown.match_answers; v_left int;
begin
  select * into m from showdown.matches where id = p_match;
  select * into mp from showdown.match_players where match_id = p_match and player_id = p_player;
  select * into a from showdown.match_answers where match_id = p_match and player_id = p_player and idx = p_idx;
  if not found then return null; end if;
  v_left := greatest(showdown.ride_lives() - showdown.ride_misses(p_match, p_player), 0);
  return jsonb_build_object(
    'idx', p_idx, 'choice', a.choice, 'picked', a.picked, 'price', a.price, 'pct_off', a.pct_off,
    'points', a.points, 'exact', a.exact, 'timed_out', a.choice < 0, 'item_id', a.item_id,
    'score', mp.score, 'answered', mp.answered, 'correct', mp.correct,
    'lives_left', v_left, 'out', v_left = 0 or mp.answered >= m.item_count,
    'next_allowed_at', mp.next_allowed_at, 'deadline', showdown.ride_deadline(m, mp),
    'server_now', now(), 'replay', p_replay);
end $$;

-- Apply any due 15 s timeouts for this player (a timeout is -25, clipped so the score never drops below 0, and costs a life).
create or replace function showdown.ride_expire(p_match uuid, p_player uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare m showdown.matches; mp showdown.match_players; v_lives int := showdown.ride_lives(); n int := 0;
  due timestamptz; ib text; v_price numeric; v_pts int;
begin
  select * into m from showdown.matches where id = p_match;
  if not found or m.mode <> 'ride' or m.status <> 'live' or now() < m.start_at then return 0; end if;
  loop
    select * into mp from showdown.match_players where match_id = p_match and player_id = p_player for update;
    if not found or showdown.ride_misses(p_match, p_player) >= v_lives or mp.answered >= m.item_count then exit; end if;
    due := showdown.ride_deadline(m, mp);
    if due is null or now() <= due + interval '1500 milliseconds' or due > m.ends_at then exit; end if;
    select r.item_id, it.price into ib, v_price from showdown.match_rounds r
      join showdown.items it on it.id = r.item_id where r.match_id = p_match and r.idx = mp.answered;
    v_pts := greatest(showdown.band_points(100), -mp.score);
    insert into showdown.match_answers (match_id, player_id, idx, item_id, choice, picked, price, pct_off, points, exact, answered_at)
    values (p_match, p_player, mp.answered, ib, -1, 0, v_price, 100, v_pts, false, due);
    update showdown.match_players set score = score + v_pts, answered = answered + 1, timeouts = coalesce(timeouts, 0) + 1,
      last_answer_at = due, next_allowed_at = due + interval '1250 milliseconds'
    where match_id = p_match and player_id = p_player;
    n := n + 1;
    perform showdown.notify(p_match, 'progress', jsonb_build_object('role', mp.role, 'score', mp.score + v_pts, 'answered', mp.answered + 1, 'correct', mp.correct));
  end loop;
  return n;
end $$;

create or replace function showdown.ride_timeout(p_secret text, p_match uuid, p_idx int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); mp showdown.match_players;
begin
  perform showdown.tick(p_match);
  select * into mp from showdown.match_players where match_id = p_match and player_id = me;
  if not found then raise exception 'not_in_match'; end if;
  if p_idx >= mp.answered then raise exception 'not_yet'; end if;
  return showdown.ride_result(p_match, me, p_idx, true);
end $$;

create or replace function showdown.ride_answer(p_secret text, p_match uuid, p_idx int, p_pick numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches; mp showdown.match_players;
  ib text; v_price numeric; v_pick numeric; v_pct numeric; v_exact boolean; v_pts int; v_lives int := showdown.ride_lives();
begin
  perform showdown.tick(p_match);
  select * into mp from showdown.match_players where match_id = p_match and player_id = me for update;
  if not found then raise exception 'not_in_match'; end if;
  select * into m from showdown.matches where id = p_match;
  if m.mode <> 'ride' then raise exception 'wrong_mode'; end if;
  if p_idx < mp.answered then return showdown.ride_result(p_match, me, p_idx, true); end if;
  if m.status <> 'live' then raise exception 'not_live'; end if;
  if now() < m.start_at then raise exception 'too_early'; end if;
  if now() > m.ends_at + interval '1500 milliseconds' then raise exception 'time_up'; end if;
  if p_idx <> mp.answered then raise exception 'out_of_order'; end if;
  if showdown.ride_misses(p_match, me) >= v_lives then raise exception 'out_of_lives'; end if;
  if p_idx >= m.item_count then raise exception 'no_more_items'; end if;
  if p_pick is null or p_pick <= 0 or p_pick > 10000000000000 then raise exception 'bad_pick'; end if;
  if mp.next_allowed_at is not null and now() < mp.next_allowed_at then raise exception 'too_fast'; end if;
  v_pick := round(p_pick, 2);
  select r.item_id, it.price into ib, v_price from showdown.match_rounds r
    join showdown.items it on it.id = r.item_id where r.match_id = p_match and r.idx = p_idx;
  if not found then raise exception 'no_item'; end if;
  -- percentError is a percent (10 = 10%). Same rounding as the client (4 decimal places).
  v_pct := round(abs(v_pick - v_price) / nullif(v_price, 0) * 100, 4);
  v_exact := (v_pick = v_price);
  v_pts := case when v_exact then 100 else showdown.band_points(v_pct) end;
  v_pts := greatest(v_pts, -mp.score);
  insert into showdown.match_answers (match_id, player_id, idx, item_id, choice, picked, price, pct_off, points, exact)
  values (p_match, me, p_idx, ib, 0, v_pick, v_price, v_pct, v_pts, v_exact);
  update showdown.match_players set score = score + v_pts, answered = answered + 1,
    correct = correct + (case when v_exact then 1 else 0 end), last_answer_at = now(),
    next_allowed_at = now() + (case when v_exact then interval '500 milliseconds' else interval '1250 milliseconds' end)
  where match_id = p_match and player_id = me;
  perform showdown.notify(p_match, 'progress', jsonb_build_object('role', (select role from showdown.match_players where match_id = p_match and player_id = me), 'score', (select score from showdown.match_players where match_id = p_match and player_id = me), 'answered', p_idx + 1, 'correct', (select correct from showdown.match_players where match_id = p_match and player_id = me)));
  perform showdown.tick(p_match);
  return showdown.ride_result(p_match, me, p_idx, false);
end $$;

-- Ride matches reuse the 10-item price draw, then flip the mode and the 10-minute safety cap.
create or replace function showdown.create_match_mode(p_secret text, p_mode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid; pl showdown.players; v_code text; v_id uuid; v_seed bigint; i int; prev numeric; nxt record; cap numeric; tier int;
  js jsonb;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  chain_len constant int := 120;
begin
  if coalesce(p_mode, 'price') = 'price' then return showdown.create_match(p_secret); end if;
  if p_mode = 'ride' then
    js := showdown.create_match(p_secret);
    v_id := (js->>'id')::uuid;
    me := showdown.me(p_secret);
    update showdown.matches set mode = 'ride', duration_s = 600 where id = v_id;
    return showdown.state_json(v_id, me);
  end if;
  if p_mode <> 'hol' then raise exception 'bad_mode'; end if;
  me := showdown.me(p_secret);
  select * into pl from showdown.players where id = me;
  update showdown.matches set status = 'expired' where host_id = me and status in ('waiting', 'ready') and expires_at < now();
  if (select count(*) from showdown.matches where host_id = me and status in ('waiting', 'ready')) >= 5 then raise exception 'too_many_open'; end if;
  loop
    v_code := '';
    for i in 1..6 loop v_code := v_code || substr(alphabet, 1 + floor(random() * 31)::int, 1); end loop;
    exit when not exists (select 1 from showdown.matches where code = v_code);
  end loop;
  v_seed := floor(random() * 2147483647)::bigint;
  insert into showdown.matches (code, seed, item_count, host_id, mode, duration_s) values (v_code, v_seed, chain_len, me, 'hol', 600) returning id into v_id;
  -- seeded, weighted chain without repeats (Efraimidis-Spirakis keys: -ln(u) / weight, smallest first);
  -- each step takes the best-keyed unused item that is answerable against the previous one
  i := 0; prev := null;
  while i < chain_len loop
    nxt := null;
    for tier in 1..3 loop
      cap := case tier when 1 then showdown.hol_max_ratio(i - 1) when 2 then 10 else 1e30 end;
      select it.id, it.price into nxt from showdown.items it
      where it.hol_weight > 0 and (it.active or it.hol_weight > 1) and (prev is null or showdown.hol_ok(prev, it.price, cap))
        and not exists (select 1 from showdown.hol_rounds r where r.match_id = v_id and r.item_id = it.id)
      order by -ln(((('x' || substr(md5(v_seed::text || ':' || it.id), 1, 8))::bit(32)::bigint) + 1)::numeric / 4294967297) / it.hol_weight
      limit 1;
      exit when found;
    end loop;
    exit when nxt.id is null;
    insert into showdown.hol_rounds (match_id, idx, item_id) values (v_id, i, nxt.id);
    prev := nxt.price; i := i + 1;
  end loop;
  if i < 20 then raise exception 'no_items'; end if;
  update showdown.matches set item_count = i where id = v_id;
  insert into showdown.match_players (match_id, player_id, role, name, character_id) values (v_id, me, 'host', pl.name, pl.character_id);
  return showdown.state_json(v_id, me);
end $$;


-- Same range hint as solo Road to Riches (item-seeded, always contains the real price). Sent with the round so the
-- client never needs the hidden price to show it; both players get the same numbers.
create or replace function showdown.ride_nice(v numeric, p_up boolean)
returns numeric language plpgsql immutable set search_path = '' as $$
declare e numeric; m numeric; pick numeric;
begin
  if not (v > 0) then return 1; end if;
  e := power(10, floor(log(10, v)));
  m := v / e;
  if p_up then
    pick := case when m <= 1 then 1 when m <= 2 then 2 when m <= 2.5 then 2.5 when m <= 5 then 5 else 10 end;
  else
    pick := case when m >= 10 then 10 when m >= 5 then 5 when m >= 2.5 then 2.5 when m >= 2 then 2 else 1 end;
  end if;
  return greatest(1, round(pick * e));
end $$;

create or replace function showdown.ride_hint(p_price numeric, p_seed text)
returns numeric[] language plpgsql immutable set search_path = '' as $$
declare h bigint := 0; i int; a numeric; lo numeric; hi numeric;
begin
  for i in 1..char_length(coalesce(p_seed, '')) loop
    h := ((h * 31) + ascii(substr(p_seed, i, 1))) % 4294967296;
  end loop;
  a := (h % 1000) / 1000.0;
  lo := showdown.ride_nice(p_price * (0.45 + 0.25 * a), false);
  hi := showdown.ride_nice(p_price * (1.5 + 0.6 * (1 - a)), true);
  return array[least(lo, floor(p_price)), greatest(hi, ceil(p_price))];
end $$;

create or replace function showdown.get_rounds(p_secret text, p_match uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches; n int;
begin
  select * into m from showdown.matches where id = p_match;
  if not found or me not in (m.host_id, coalesce(m.guest_id, m.host_id)) then raise exception 'not_in_match'; end if;
  if m.status not in ('live', 'done') or now() < m.start_at - interval '3 seconds' then raise exception 'not_started'; end if;
  if m.mode = 'hol' then
    select answered into n from showdown.match_players where match_id = p_match and player_id = me;
    return (select jsonb_agg(jsonb_build_object('idx', r.idx, 'item_id', r.item_id,
              'price', case when r.idx <= n or m.status = 'done' then it.price end) order by r.idx)
            from showdown.hol_rounds r join showdown.items it on it.id = r.item_id where r.match_id = p_match);
  end if;
  if m.mode = 'ride' then
    select answered into n from showdown.match_players where match_id = p_match and player_id = me;
    return (select jsonb_agg(jsonb_build_object('idx', r.idx, 'item_id', r.item_id,
              'hint_lo', (showdown.ride_hint(it.price, r.item_id))[1],
              'hint_hi', (showdown.ride_hint(it.price, r.item_id))[2],
              'price', case when r.idx < n or m.status = 'done' then it.price end) order by r.idx)
            from showdown.match_rounds r join showdown.items it on it.id = r.item_id where r.match_id = p_match);
  end if;
  return (select jsonb_agg(jsonb_build_object('idx', r.idx, 'item_id', r.item_id, 'options', to_jsonb(r.options)) order by r.idx)
          from showdown.match_rounds r where r.match_id = p_match);
end $$;

create or replace function showdown.state_json(p_match uuid, p_me uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m showdown.matches; mine showdown.match_players; opp showdown.match_players;
begin
  select * into m from showdown.matches where id = p_match;
  select * into mine from showdown.match_players where match_id = p_match and player_id = p_me;
  select * into opp from showdown.match_players where match_id = p_match and player_id <> p_me;
  return jsonb_build_object(
    'id', m.id, 'code', m.code, 'status', m.status, 'server_now', now(), 'mode', m.mode,
    'lives', case when m.mode = 'ride' then showdown.ride_lives() else showdown.hol_lives() end,
    'created_at', m.created_at, 'expires_at', m.expires_at, 'start_at', m.start_at, 'ends_at', m.ends_at,
    'duration_s', m.duration_s, 'item_count', m.item_count,
    'guess_ms', case when m.mode = 'ride' then showdown.ride_guess_ms() else showdown.hol_guess_ms() end,
    'deadline', case when m.mode = 'hol' then showdown.hol_deadline(m, mine) when m.mode = 'ride' then showdown.ride_deadline(m, mine) end,
    'me', showdown.player_json(mine) || case when m.mode = 'ride' and mine.player_id is not null then jsonb_build_object('lives_left', greatest(showdown.ride_lives() - showdown.ride_misses(p_match, mine.player_id), 0)) else '{}'::jsonb end,
    'opp', showdown.player_json(opp) || case when m.mode = 'ride' and opp.player_id is not null then jsonb_build_object('lives_left', greatest(showdown.ride_lives() - showdown.ride_misses(p_match, opp.player_id), 0)) else '{}'::jsonb end,
    'result', m.result,
    'outcome', case when m.result is null then null when m.result = 'tie' then 'tie' when m.result = mine.role then 'win' else 'loss' end);
end $$;

-- tick: ride ends when both players have finished (10 items or 0 lives) or at the 10-minute safety cap.
create or replace function showdown.tick(p_match uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m showdown.matches; h showdown.match_players; g showdown.match_players; res text;
  v_hol int := showdown.hol_lives(); v_ride int := showdown.ride_lives();
  h_done boolean; g_done boolean;
begin
  select * into m from showdown.matches where id = p_match for update;
  if not found then return; end if;
  if m.status in ('waiting', 'ready') and m.expires_at < now() then
    update showdown.matches set status = 'expired' where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'expired'));
  elsif m.status = 'live' and m.mode = 'hol' then
    perform showdown.hol_expire(p_match, m.host_id); perform showdown.hol_expire(p_match, m.guest_id);
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    if not (((h.answered - h.correct >= v_hol or h.answered >= m.item_count - 1) and (g.answered - g.correct >= v_hol or g.answered >= m.item_count - 1))
            or now() > m.ends_at + interval '2 seconds') then return; end if;
    res := case when h.score > g.score then 'host' when g.score > h.score then 'guest' else 'tie' end;
    update showdown.matches set status = 'done', result = res, finished_at = now(),
      winner_id = case res when 'host' then h.player_id when 'guest' then g.player_id end
    where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'done', 'result', res));
  elsif m.status = 'live' and m.mode = 'ride' then
    perform showdown.ride_expire(p_match, m.host_id); perform showdown.ride_expire(p_match, m.guest_id);
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    h_done := h.answered >= m.item_count or showdown.ride_misses(p_match, h.player_id) >= v_ride;
    g_done := g.answered >= m.item_count or showdown.ride_misses(p_match, g.player_id) >= v_ride;
    if not (h_done and g_done) and now() <= m.ends_at + interval '2 seconds' then return; end if;
    -- safety cap only: leftover unanswered items are timeouts (-25 each, score never below 0)
    if now() > m.ends_at + interval '2 seconds' then
      update showdown.match_players set timeouts = coalesce(timeouts, 0) + greatest(m.item_count - answered, 0),
        score = greatest(score - 25 * greatest(m.item_count - answered, 0), 0)
      where match_id = p_match;
    end if;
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
  elsif m.status = 'live' then
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    if not ((h.answered >= m.item_count and g.answered >= m.item_count) or now() > m.ends_at + interval '2 seconds') then return; end if;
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

revoke all on function showdown.ride_lives(), showdown.ride_guess_ms(), showdown.ride_misses(uuid, uuid), showdown.ride_nice(numeric, boolean), showdown.ride_hint(numeric, text),
  showdown.ride_deadline(showdown.matches, showdown.match_players), showdown.ride_expire(uuid, uuid),
  showdown.ride_result(uuid, uuid, int, boolean), showdown.ride_answer(text, uuid, int, numeric),
  showdown.ride_timeout(text, uuid, int) from public, anon, authenticated;
grant execute on function showdown.ride_guess_ms(), showdown.ride_deadline(showdown.matches, showdown.match_players),
  showdown.ride_timeout(text, uuid, int), showdown.ride_answer(text, uuid, int, numeric) to anon, authenticated;

create or replace function public.showdown_ride_answer(p_secret text, p_match uuid, p_idx int, p_pick numeric)
returns jsonb language sql security invoker set search_path = '' as $$ select showdown.ride_answer(p_secret, p_match, p_idx, p_pick) $$;
create or replace function public.showdown_ride_timeout(p_secret text, p_match uuid, p_idx int)
returns jsonb language sql security invoker set search_path = '' as $$ select showdown.ride_timeout(p_secret, p_match, p_idx) $$;
revoke all on function public.showdown_ride_answer(text, uuid, int, numeric), public.showdown_ride_timeout(text, uuid, int) from public;
grant execute on function public.showdown_ride_answer(text, uuid, int, numeric), public.showdown_ride_timeout(text, uuid, int) to anon, authenticated;
