-- Rule change (David, Nov 20 2026, 4:52 PM): every 1v1 is exactly 10 items, identical for both players, never repeated,
-- inside the 2-minute limit. A player is finished after all 10 or when time runs out; every unanswered item scores as a
-- timeout (-25, the Daily Run timeout rule; the score never drops below 0). The match ends as soon as BOTH players have
-- answered all 10 (or at the 2-minute mark). Winner = highest total points; tie-break = more right answers; else a draw.
-- The large real-price pool stays so matches vary. Replaces the 300-item draw of 20261120212032_showdown_unique_pool.
alter table showdown.match_players add column if not exists timeouts int not null default 0;

create or replace function showdown.create_match(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); pl showdown.players; v_code text; v_id uuid; v_seed bigint; n int; i int;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  per_match constant int := 10;
begin
  select * into pl from showdown.players where id = me;
  update showdown.matches set status = 'expired' where host_id = me and status in ('waiting', 'ready') and expires_at < now();
  if (select count(*) from showdown.matches where host_id = me and status in ('waiting', 'ready')) >= 5 then raise exception 'too_many_open'; end if;
  loop
    v_code := '';
    for i in 1..6 loop v_code := v_code || substr(alphabet, 1 + floor(random() * 31)::int, 1); end loop;
    exit when not exists (select 1 from showdown.matches where code = v_code);
  end loop;
  v_seed := floor(random() * 2147483647)::bigint;
  select least(per_match, count(*))::int into n from showdown.items where active;
  if n < 1 then raise exception 'no_items'; end if;
  insert into showdown.matches (code, seed, item_count, host_id) values (v_code, v_seed, n, me) returning id into v_id;
  -- the same 10 different items for both players: seeded shuffle of the active pool (first n), seeded option variant
  insert into showdown.match_rounds (match_id, idx, item_id, options, correct_index)
  select v_id, s.idx, s.id, c.options, c.correct_index
  from (
    select it.id, (row_number() over (order by md5(v_seed::text || ':' || it.id)) - 1)::int as idx,
      (select count(*) from showdown.item_choices x where x.item_id = it.id)::int as nv
    from showdown.items it where it.active
  ) s
  join showdown.item_choices c on c.item_id = s.id
    and c.variant = (('x' || substr(md5(v_seed::text || '/' || s.id), 1, 7))::bit(28)::int % s.nv)
  where s.idx < n;
  insert into showdown.match_players (match_id, player_id, role, name, character_id)
  values (v_id, me, 'host', pl.name, pl.character_id);
  return showdown.state_json(v_id, me);
end $$;

create or replace function showdown.tick(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m showdown.matches; h showdown.match_players; g showdown.match_players; res text;
begin
  select * into m from showdown.matches where id = p_match for update;
  if not found then return; end if;
  if m.status in ('waiting', 'ready') and m.expires_at < now() then
    update showdown.matches set status = 'expired' where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'expired'));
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
    -- winner: highest total points; tie-break more right answers; else a draw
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

create or replace function showdown.player_json(p showdown.match_players) returns jsonb
language sql stable set search_path = '' as $$
  select case when p.player_id is null then null else jsonb_build_object(
    'role', p.role, 'name', p.name, 'character', p.character_id, 'ready', p.ready, 'score', p.score,
    'answered', p.answered, 'correct', p.correct, 'timeouts', p.timeouts, 'next_allowed_at', p.next_allowed_at) end
$$;

create or replace function showdown.submit_answer(p_secret text, p_match uuid, p_idx int, p_choice int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches; mp showdown.match_players; r showdown.match_rounds;
  a showdown.match_answers; v_pick numeric; v_price numeric; v_pct numeric; v_raw int; v_pts int; v_exact boolean;
begin
  perform showdown.tick(p_match);
  select * into mp from showdown.match_players where match_id = p_match and player_id = me for update;
  if not found then raise exception 'not_in_match'; end if;
  select * into m from showdown.matches where id = p_match;
  -- a retried request for an item already answered returns the stored result (network blips, double taps)
  if p_idx < mp.answered then
    select * into a from showdown.match_answers where match_id = p_match and player_id = me and idx = p_idx;
    select * into r from showdown.match_rounds where match_id = p_match and idx = p_idx;
    return jsonb_build_object('idx', p_idx, 'choice', a.choice, 'correct_index', r.correct_index, 'price', a.price, 'pct_off', a.pct_off,
      'points', a.points, 'exact', a.exact, 'score', mp.score, 'answered', mp.answered, 'correct', mp.correct,
      'next_allowed_at', mp.next_allowed_at, 'server_now', now(), 'replay', true);
  end if;
  if m.status <> 'live' then raise exception 'not_live'; end if;
  if now() < m.start_at then raise exception 'too_early'; end if;
  if now() > m.ends_at + interval '1500 milliseconds' then raise exception 'time_up'; end if;
  if p_idx <> mp.answered then raise exception 'out_of_order'; end if;
  if p_idx >= m.item_count then raise exception 'no_more_items'; end if;
  if p_choice is null or p_choice < 0 or p_choice > 5 then raise exception 'bad_choice'; end if;
  if mp.next_allowed_at is not null and now() < mp.next_allowed_at then raise exception 'too_fast'; end if;
  select * into r from showdown.match_rounds where match_id = p_match and idx = p_idx;
  select price into v_price from showdown.items where id = r.item_id;
  v_pick := r.options[p_choice + 1];
  v_exact := p_choice = r.correct_index;
  v_pct := round(abs(v_pick - v_price) / v_price * 100, 4);
  v_raw := case when v_exact then 100 else showdown.band_points(v_pct) end;
  v_pts := greatest(v_raw, -mp.score); -- the running score never drops below 0 (same as the Daily Run)
  insert into showdown.match_answers (match_id, player_id, idx, item_id, choice, picked, price, pct_off, points, exact)
  values (p_match, me, p_idx, r.item_id, p_choice, v_pick, v_price, v_pct, v_pts, v_exact);
  -- reveal pause before the next item is accepted (client shows the answer for 0.75 s / 1.5 s; 250 ms network slack)
  update showdown.match_players set score = score + v_pts, answered = answered + 1, correct = correct + (case when v_exact then 1 else 0 end),
    last_answer_at = now(), next_allowed_at = now() + (case when v_exact then interval '500 milliseconds' else interval '1250 milliseconds' end)
  where match_id = p_match and player_id = me returning * into mp;
  perform showdown.notify(p_match, 'progress', jsonb_build_object('role', mp.role, 'score', mp.score, 'answered', mp.answered, 'correct', mp.correct));
  perform showdown.tick(p_match); -- both finished all items -> the match ends now, not at the 2-minute mark
  return jsonb_build_object('idx', p_idx, 'choice', p_choice, 'correct_index', r.correct_index, 'price', v_price, 'pct_off', v_pct,
    'points', v_pts, 'exact', v_exact, 'score', mp.score, 'answered', mp.answered, 'correct', mp.correct,
    'next_allowed_at', mp.next_allowed_at, 'server_now', now(), 'replay', false);
end $$;
