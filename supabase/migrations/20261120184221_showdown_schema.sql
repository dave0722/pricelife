-- PriceLife SHOWDOWN: real-time 1v1, invite-only (David, Nov 20 2026 1:29-1:31 PM).
-- Everything lives in the private schema "showdown" (NOT exposed by the Data API). Tables have RLS enabled with no
-- policies and no grants, so clients can never read or write them directly. The only client entry points are the
-- public.showdown_* wrapper functions (security invoker), which call the showdown.* security-definer functions.
-- Identity: each device holds a random secret (>= 32 chars); the server stores only its SHA-256. No accounts.
-- Scoring is server-side: correct prices / indices never leave the server until that player has answered that item.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists showdown;
revoke all on schema showdown from public;

-- ---------- catalog (seeded by *_showdown_items.sql, generated from src/game) ----------
create table showdown.items (
  id text primary key,
  name text not null,
  price numeric not null check (price > 0)
);
create table showdown.item_choices (
  item_id text not null references showdown.items(id) on delete cascade,
  variant int not null,
  options numeric[] not null check (cardinality(options) = 6),
  correct_index int not null check (correct_index between 0 and 5),
  primary key (item_id, variant)
);

-- ---------- players / matches ----------
create table showdown.players (
  id uuid primary key default gen_random_uuid(),
  secret_hash bytea not null unique,
  name text not null check (char_length(name) between 1 and 16),
  character_id text not null default 'char1',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table showdown.matches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'live', 'done', 'expired', 'cancelled')),
  seed bigint not null,
  item_count int not null,
  host_id uuid not null references showdown.players(id) on delete cascade,
  guest_id uuid references showdown.players(id) on delete set null,
  duration_s int not null default 120,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  start_at timestamptz,
  ends_at timestamptz,
  result text check (result in ('host', 'guest', 'tie')),
  winner_id uuid,
  finished_at timestamptz,
  check (guest_id is null or guest_id <> host_id)
);
create index matches_host_idx on showdown.matches (host_id, created_at desc);
create index matches_guest_idx on showdown.matches (guest_id, created_at desc);
create index matches_open_idx on showdown.matches (status, expires_at) where status in ('waiting', 'ready');

create table showdown.match_rounds (
  match_id uuid not null references showdown.matches(id) on delete cascade,
  idx int not null,
  item_id text not null references showdown.items(id),
  options numeric[] not null,
  correct_index int not null,
  primary key (match_id, idx)
);

create table showdown.match_players (
  match_id uuid not null references showdown.matches(id) on delete cascade,
  player_id uuid not null references showdown.players(id) on delete cascade,
  role text not null check (role in ('host', 'guest')),
  name text not null,
  character_id text not null,
  ready boolean not null default false,
  score int not null default 0,
  answered int not null default 0,
  correct int not null default 0,
  last_answer_at timestamptz,
  next_allowed_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (match_id, player_id),
  unique (match_id, role)
);
create index match_players_player_idx on showdown.match_players (player_id);

create table showdown.match_answers (
  match_id uuid not null,
  player_id uuid not null,
  idx int not null,
  item_id text not null,
  choice int not null check (choice between 0 and 5),
  picked numeric not null,
  price numeric not null,
  pct_off numeric not null,
  points int not null,
  exact boolean not null,
  answered_at timestamptz not null default now(),
  primary key (match_id, player_id, idx),
  foreign key (match_id, player_id) references showdown.match_players (match_id, player_id) on delete cascade
);

alter table showdown.items enable row level security;
alter table showdown.item_choices enable row level security;
alter table showdown.players enable row level security;
alter table showdown.matches enable row level security;
alter table showdown.match_rounds enable row level security;
alter table showdown.match_players enable row level security;
alter table showdown.match_answers enable row level security;
revoke all on all tables in schema showdown from public, anon, authenticated;

-- ---------- rules (mirrored in src/showdown/logic.ts, unit tested) ----------
-- Closeness bands (David, Nov 19 11:18-11:19 PM): 0-1% = 100, <=5% = 80, <=10% = 60, <=20% = 40, <=35% = 20, <=50% = 0, >50% = -25.
create function showdown.band_points(p_pct numeric) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_pct <= 1 then 100 when p_pct <= 5 then 80 when p_pct <= 10 then 60
    when p_pct <= 20 then 40 when p_pct <= 35 then 20 when p_pct <= 50 then 0 else -25 end
$$;

create function showdown.me(p_secret text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then raise exception 'bad_identity'; end if;
  select id into v from showdown.players where secret_hash = extensions.digest(p_secret, 'sha256');
  if v is null then raise exception 'unknown_player'; end if;
  return v;
end $$;

-- Broadcast a payload on the match's Realtime topic (public channel "showdown:<match uuid>"; ids are unguessable and
-- only given to the two players). Progress only (no answers). A broadcast failure never breaks the game.
create function showdown.notify(p_match uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(p_payload, p_event, 'showdown:' || p_match::text, false);
exception when others then null;
end $$;

-- Lazy state machine: expire stale invites, finish matches whose window has closed. Idempotent.
create function showdown.tick(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m showdown.matches; h showdown.match_players; g showdown.match_players; res text;
begin
  select * into m from showdown.matches where id = p_match for update;
  if not found then return; end if;
  if m.status in ('waiting', 'ready') and m.expires_at < now() then
    update showdown.matches set status = 'expired' where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'expired'));
  elsif m.status = 'live' and now() > m.ends_at + interval '2 seconds' then
    select * into h from showdown.match_players where match_id = p_match and role = 'host';
    select * into g from showdown.match_players where match_id = p_match and role = 'guest';
    -- winner: most exact answers; tie-break cumulative score; else a tie
    res := case
      when h.correct > g.correct then 'host' when g.correct > h.correct then 'guest'
      when h.score > g.score then 'host' when g.score > h.score then 'guest'
      else 'tie' end;
    update showdown.matches set status = 'done', result = res, finished_at = now(),
      winner_id = case res when 'host' then h.player_id when 'guest' then g.player_id end
    where id = p_match;
    perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'done', 'result', res));
  end if;
end $$;

create function showdown.player_json(p showdown.match_players) returns jsonb
language sql stable set search_path = '' as $$
  select case when p.player_id is null then null else jsonb_build_object(
    'role', p.role, 'name', p.name, 'character', p.character_id, 'ready', p.ready, 'score', p.score,
    'answered', p.answered, 'correct', p.correct, 'next_allowed_at', p.next_allowed_at) end
$$;

create function showdown.state_json(p_match uuid, p_me uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m showdown.matches; mine showdown.match_players; opp showdown.match_players;
begin
  select * into m from showdown.matches where id = p_match;
  select * into mine from showdown.match_players where match_id = p_match and player_id = p_me;
  select * into opp from showdown.match_players where match_id = p_match and player_id <> p_me;
  return jsonb_build_object(
    'id', m.id, 'code', m.code, 'status', m.status, 'server_now', now(),
    'created_at', m.created_at, 'expires_at', m.expires_at, 'start_at', m.start_at, 'ends_at', m.ends_at,
    'duration_s', m.duration_s, 'item_count', m.item_count,
    'me', showdown.player_json(mine), 'opp', showdown.player_json(opp),
    'result', m.result,
    'outcome', case when m.result is null then null when m.result = 'tie' then 'tie' when m.result = mine.role then 'win' else 'loss' end);
end $$;

-- ---------- API (called through the public.showdown_* wrappers) ----------
create function showdown.register_player(p_secret text, p_name text, p_character text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid; n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then raise exception 'bad_identity'; end if;
  if char_length(n) < 1 or char_length(n) > 16 or n !~ '^[A-Za-z0-9 _.\-]+$' then raise exception 'bad_name'; end if;
  if p_character is null or p_character !~ '^char[1-9]$' then p_character := 'char1'; end if;
  insert into showdown.players (secret_hash, name, character_id)
  values (extensions.digest(p_secret, 'sha256'), n, p_character)
  on conflict (secret_hash) do update set name = excluded.name, character_id = excluded.character_id, last_seen_at = now()
  returning id into v;
  -- keep the display name fresh in matches that have not started yet
  update showdown.match_players mp set name = n, character_id = p_character
  from showdown.matches m where mp.match_id = m.id and mp.player_id = v and m.status in ('waiting', 'ready');
  return jsonb_build_object('player_id', v, 'name', n);
end $$;

create function showdown.create_match(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); pl showdown.players; v_code text; v_id uuid; v_seed bigint; nvar int; i int;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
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
  select count(*) into nvar from showdown.item_choices where item_id = (select min(id) from showdown.items);
  insert into showdown.matches (code, seed, item_count, host_id)
  values (v_code, v_seed, (select count(*) from showdown.items), me) returning id into v_id;
  -- identical questions for both players: the item order and each item's option variant come from the match seed
  insert into showdown.match_rounds (match_id, idx, item_id, options, correct_index)
  select v_id, (row_number() over (order by md5(v_seed::text || ':' || it.id)) - 1)::int, it.id, c.options, c.correct_index
  from showdown.items it
  join showdown.item_choices c on c.item_id = it.id
    and c.variant = (('x' || substr(md5(v_seed::text || '/' || it.id), 1, 7))::bit(28)::int % nvar);
  insert into showdown.match_players (match_id, player_id, role, name, character_id)
  values (v_id, me, 'host', pl.name, pl.character_id);
  return showdown.state_json(v_id, me);
end $$;

create function showdown.peek_match(p_secret text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches; h showdown.match_players; c text := upper(btrim(coalesce(p_code, '')));
begin
  select * into m from showdown.matches where code = c;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  perform showdown.tick(m.id);
  select * into m from showdown.matches where id = m.id;
  select * into h from showdown.match_players where match_id = m.id and role = 'host';
  return jsonb_build_object('status', m.status, 'host_name', h.name, 'host_character', h.character_id,
    'role', case when me = m.host_id then 'host' when me = m.guest_id then 'guest' end,
    'joinable', m.status = 'waiting' and m.guest_id is null and me <> m.host_id,
    'match_id', case when me in (m.host_id, m.guest_id) then m.id end,
    'expires_at', m.expires_at);
end $$;

create function showdown.join_match(p_secret text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches; pl showdown.players; c text := upper(btrim(coalesce(p_code, '')));
begin
  select * into m from showdown.matches where code = c;
  if not found then raise exception 'not_found'; end if;
  perform showdown.tick(m.id);
  select * into m from showdown.matches where id = m.id for update; -- serialises racing joins
  if me = m.host_id or me = m.guest_id then return showdown.state_json(m.id, me); end if; -- rejoin / double-join
  if m.status = 'expired' then raise exception 'expired'; end if;
  if m.status = 'cancelled' then raise exception 'cancelled'; end if;
  if m.guest_id is not null or m.status <> 'waiting' then raise exception 'full'; end if;
  select * into pl from showdown.players where id = me;
  update showdown.matches set guest_id = me, status = 'ready' where id = m.id;
  insert into showdown.match_players (match_id, player_id, role, name, character_id) values (m.id, me, 'guest', pl.name, pl.character_id);
  perform showdown.notify(m.id, 'match', jsonb_build_object('status', 'ready', 'guest', pl.name));
  return showdown.state_json(m.id, me);
end $$;

create function showdown.set_ready(p_secret text, p_match uuid, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches;
begin
  perform showdown.tick(p_match);
  select * into m from showdown.matches where id = p_match for update;
  if not found or me not in (m.host_id, coalesce(m.guest_id, m.host_id)) then raise exception 'not_in_match'; end if;
  if m.status in ('waiting', 'ready') then
    update showdown.match_players set ready = coalesce(p_ready, true) where match_id = p_match and player_id = me;
    if m.status = 'ready' and (select count(*) from showdown.match_players where match_id = p_match and ready) = 2 then
      -- shared, server-anchored start: 5 s countdown, then exactly duration_s for both players
      update showdown.matches set status = 'live', start_at = now() + interval '5 seconds',
        ends_at = now() + interval '5 seconds' + make_interval(secs => duration_s)
      where id = p_match returning * into m;
      perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'live', 'start_at', m.start_at, 'ends_at', m.ends_at));
    end if;
  end if;
  return showdown.state_json(p_match, me);
end $$;

create function showdown.leave_match(p_secret text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches;
begin
  select * into m from showdown.matches where id = p_match for update;
  if not found or me not in (m.host_id, coalesce(m.guest_id, m.host_id)) then raise exception 'not_in_match'; end if;
  if m.status in ('waiting', 'ready') then
    if me = m.host_id then
      update showdown.matches set status = 'cancelled' where id = p_match;
      perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'cancelled'));
    else
      delete from showdown.match_players where match_id = p_match and player_id = me;
      update showdown.match_players set ready = false where match_id = p_match;
      update showdown.matches set guest_id = null, status = 'waiting' where id = p_match;
      perform showdown.notify(p_match, 'match', jsonb_build_object('status', 'waiting'));
    end if;
  end if; -- a live match can't be left: the clock keeps running (rejoin any time before it ends)
  return showdown.state_json(p_match, me);
end $$;

create function showdown.get_state(p_secret text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret);
begin
  if not exists (select 1 from showdown.match_players where match_id = p_match and player_id = me) then raise exception 'not_in_match'; end if;
  perform showdown.tick(p_match);
  update showdown.players set last_seen_at = now() where id = me;
  return showdown.state_json(p_match, me);
end $$;

-- Items + the 6 options (no correct index, no price), only once the match is live and within 3 s of the start.
create function showdown.get_rounds(p_secret text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); m showdown.matches;
begin
  select * into m from showdown.matches where id = p_match;
  if not found or me not in (m.host_id, coalesce(m.guest_id, m.host_id)) then raise exception 'not_in_match'; end if;
  if m.status not in ('live', 'done') or now() < m.start_at - interval '3 seconds' then raise exception 'not_started'; end if;
  return (select jsonb_agg(jsonb_build_object('idx', r.idx, 'item_id', r.item_id, 'options', to_jsonb(r.options)) order by r.idx)
          from showdown.match_rounds r where r.match_id = p_match);
end $$;

create function showdown.submit_answer(p_secret text, p_match uuid, p_idx int, p_choice int) returns jsonb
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
  return jsonb_build_object('idx', p_idx, 'choice', p_choice, 'correct_index', r.correct_index, 'price', v_price, 'pct_off', v_pct,
    'points', v_pts, 'exact', v_exact, 'score', mp.score, 'answered', mp.answered, 'correct', mp.correct,
    'next_allowed_at', mp.next_allowed_at, 'server_now', now(), 'replay', false);
end $$;

create function showdown.my_history(p_secret text, p_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret); x record;
begin
  for x in select m.id from showdown.matches m join showdown.match_players mp on mp.match_id = m.id and mp.player_id = me
           where (m.status in ('waiting', 'ready') and m.expires_at < now()) or (m.status = 'live' and now() > m.ends_at + interval '2 seconds')
  loop perform showdown.tick(x.id); end loop;
  return coalesce((select jsonb_agg(row_to_json(h)::jsonb order by h.created_at desc) from (
    select m.id, m.code, m.status, m.created_at, m.start_at, m.finished_at, m.expires_at,
      mine.role, mine.score, mine.answered, mine.correct,
      opp.name as opp_name, opp.character_id as opp_character, opp.score as opp_score, opp.answered as opp_answered, opp.correct as opp_correct,
      case when m.result is null then null when m.result = 'tie' then 'tie' when m.result = mine.role then 'win' else 'loss' end as outcome
    from showdown.match_players mine
    join showdown.matches m on m.id = mine.match_id
    left join showdown.match_players opp on opp.match_id = m.id and opp.player_id <> me
    where mine.player_id = me and m.status <> 'cancelled'
    order by m.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100)) h), '[]'::jsonb);
end $$;

-- My own answers for a finished match (review list). Never available while the match is live.
create function showdown.my_answers(p_secret text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := showdown.me(p_secret);
begin
  perform showdown.tick(p_match);
  if not exists (select 1 from showdown.matches where id = p_match and status = 'done' and me in (host_id, guest_id)) then raise exception 'not_finished'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('idx', a.idx, 'item_id', a.item_id, 'picked', a.picked, 'price', a.price, 'points', a.points, 'exact', a.exact) order by a.idx)
    from showdown.match_answers a where a.match_id = p_match and a.player_id = me), '[]'::jsonb);
end $$;

-- ---------- privileges ----------
revoke all on all functions in schema showdown from public, anon, authenticated;
grant usage on schema showdown to anon, authenticated;
grant execute on function
  showdown.register_player(text, text, text), showdown.create_match(text), showdown.peek_match(text, text),
  showdown.join_match(text, text), showdown.set_ready(text, uuid, boolean), showdown.leave_match(text, uuid),
  showdown.get_state(text, uuid), showdown.get_rounds(text, uuid), showdown.submit_answer(text, uuid, int, int),
  showdown.my_history(text, int), showdown.my_answers(text, uuid)
to anon, authenticated;

-- ---------- public wrappers (the only things PostgREST exposes) ----------
create function public.showdown_register(p_secret text, p_name text, p_character text) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.register_player(p_secret, p_name, p_character) $$;
create function public.showdown_create(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.create_match(p_secret) $$;
create function public.showdown_peek(p_secret text, p_code text) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.peek_match(p_secret, p_code) $$;
create function public.showdown_join(p_secret text, p_code text) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.join_match(p_secret, p_code) $$;
create function public.showdown_ready(p_secret text, p_match uuid, p_ready boolean default true) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.set_ready(p_secret, p_match, p_ready) $$;
create function public.showdown_leave(p_secret text, p_match uuid) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.leave_match(p_secret, p_match) $$;
create function public.showdown_state(p_secret text, p_match uuid) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.get_state(p_secret, p_match) $$;
create function public.showdown_rounds(p_secret text, p_match uuid) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.get_rounds(p_secret, p_match) $$;
create function public.showdown_answer(p_secret text, p_match uuid, p_idx int, p_choice int) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.submit_answer(p_secret, p_match, p_idx, p_choice) $$;
create function public.showdown_history(p_secret text, p_limit int default 30) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.my_history(p_secret, p_limit) $$;
create function public.showdown_my_answers(p_secret text, p_match uuid) returns jsonb language sql security invoker set search_path = '' as $$ select showdown.my_answers(p_secret, p_match) $$;
create function public.showdown_server_now() returns timestamptz language sql stable security invoker set search_path = '' as $$ select now() $$;
revoke all on function public.showdown_register(text, text, text), public.showdown_create(text), public.showdown_peek(text, text),
  public.showdown_join(text, text), public.showdown_ready(text, uuid, boolean), public.showdown_leave(text, uuid),
  public.showdown_state(text, uuid), public.showdown_rounds(text, uuid), public.showdown_answer(text, uuid, int, int),
  public.showdown_history(text, int), public.showdown_my_answers(text, uuid), public.showdown_server_now() from public;
grant execute on function public.showdown_register(text, text, text), public.showdown_create(text), public.showdown_peek(text, text),
  public.showdown_join(text, text), public.showdown_ready(text, uuid, boolean), public.showdown_leave(text, uuid),
  public.showdown_state(text, uuid), public.showdown_rounds(text, uuid), public.showdown_answer(text, uuid, int, int),
  public.showdown_history(text, int), public.showdown_my_answers(text, uuid), public.showdown_server_now() to anon, authenticated;
