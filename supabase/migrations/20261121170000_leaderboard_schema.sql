-- PriceLife REAL-PLAYER LEADERBOARD (David, Nov 21 2026: "A" — real players only, no bots, free tier).
-- Additive and independent: everything lives in the private schema "leaderboard" (not exposed by the Data API).
-- Tables have RLS on with no policies and no grants, so clients can never read or write them directly. The only client
-- entry points are the public.lb_* wrappers (security invoker) that call leaderboard.* security-definer functions.
-- Identity: the same per-device random secret the 1v1 Showdown uses (>= 32 chars); only its SHA-256 is stored.
-- Boards rank Daily Run points (shown in the app as wealth, 1 point = $1,000): Today (NY date), This Week (Mon-Sun,
-- NY) and All Time (sum of every ranked Daily Run). A player appears only after picking a public nickname.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists leaderboard;
revoke all on schema leaderboard from public;

create table leaderboard.players (
  id uuid primary key default gen_random_uuid(),
  secret_hash bytea not null unique,
  nickname text check (nickname is null or char_length(nickname) between 2 and 16),
  nickname_key text,
  tag int check (tag is null or tag between 1000 and 9999),
  character_id text not null default 'char1' check (character_id ~ '^char[1-9]$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  check ((nickname is null) = (tag is null) and (nickname is null) = (nickname_key is null))
);
create unique index players_nick_tag_uidx on leaderboard.players (nickname_key, tag) where nickname is not null;

-- Server-side start time of each player's Daily Run (anti-cheat: a run can't finish faster than humanly possible).
create table leaderboard.starts (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  day date not null,
  started_at timestamptz not null default now(),
  primary key (player_id, day)
);

create table leaderboard.daily (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  day date not null,
  base_points int not null check (base_points between 0 and 1000),
  points int not null check (points between 0 and 2000),
  per_q smallint[] not null,
  doubled boolean not null default false,
  submitted_at timestamptz not null default now(),
  doubled_at timestamptz,
  primary key (player_id, day),
  check (points = base_points * (case when doubled then 2 else 1 end))
);
create index daily_board_idx on leaderboard.daily (day, points desc, submitted_at);

create table leaderboard.weekly (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  week date not null,
  points int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (player_id, week)
);
create index weekly_board_idx on leaderboard.weekly (week, points desc, updated_at);

create table leaderboard.totals (
  player_id uuid primary key references leaderboard.players(id) on delete cascade,
  points bigint not null default 0,
  days int not null default 0,
  updated_at timestamptz not null default now()
);
create index totals_board_idx on leaderboard.totals (points desc, updated_at);

-- Per-player fixed-window rate limits, and a global cap on new identities per hour (flood guard).
create table leaderboard.rate (
  player_id uuid not null references leaderboard.players(id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  n int not null default 0,
  primary key (player_id, action)
);
create table leaderboard.signups (
  hour timestamptz primary key,
  n int not null default 0
);

-- Nickname word lists (kept identical to src/leaderboard/nickname.ts by a unit test).
create table leaderboard.terms (
  term text not null,
  kind text not null check (kind in ('bad_sub', 'bad_word', 'reserved_sub', 'reserved_word')),
  primary key (kind, term)
);
insert into leaderboard.terms (kind, term) select 'bad_sub', unnest(array[
  'fuck', 'fuk', 'shit', 'cunt', 'bitch', 'nigg', 'nigr', 'faggot', 'fagot', 'slut', 'whore', 'pussy', 'asshole', 'hitler',
  'motherf', 'jizz', 'dildo', 'penis', 'vagina', 'porn', 'rapist', 'molest', 'cocksuck', 'blowjob', 'handjob', 'bastard',
  'wetback', 'tranny', 'dickhead', 'heilhitler', 'whitepower', 'siegheil', 'cumshot', 'buttplug', 'clit'
]);
insert into leaderboard.terms (kind, term) select 'bad_word', unnest(array[
  'dick', 'cock', 'sex', 'fag', 'fags', 'spic', 'twat', 'wank', 'retard', 'rape', 'chink', 'kike', 'cum', 'tit', 'tits', 'ass',
  'kkk', 'nazi', 'nazis', 'gook', 'coon', 'dyke', 'homo', 'anal', 'anus', 'piss', 'hoe', 'hoes', 'thot', 'milf', 'nude', 'nudes',
  'boob', 'boobs', 'pedo', 'kys', 'isis', 'jihad', 'negro', 'nig', 'heil', 'hentai', 'xxx', 'boner'
]);
insert into leaderboard.terms (kind, term) select 'reserved_sub', unnest(array['admin', 'pricelife', 'moderator', 'official', 'support', 'staff']);
insert into leaderboard.terms (kind, term) select 'reserved_word', unnest(array['mod', 'system', 'null', 'undefined', 'you']);

alter table leaderboard.players enable row level security;
alter table leaderboard.starts enable row level security;
alter table leaderboard.daily enable row level security;
alter table leaderboard.weekly enable row level security;
alter table leaderboard.totals enable row level security;
alter table leaderboard.rate enable row level security;
alter table leaderboard.signups enable row level security;
alter table leaderboard.terms enable row level security;
revoke all on all tables in schema leaderboard from public, anon, authenticated;

-- ---------- helpers ----------
create function leaderboard.ny_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/New_York')::date
$$;
create function leaderboard.week_of(d date) returns date language sql immutable set search_path = '' as $$
  select d - (extract(isodow from d)::int - 1)
$$;
create function leaderboard.questions_for(d date) returns int language sql immutable set search_path = '' as $$
  select case when d < date '2026-11-20' then 7 else 10 end
$$;

create function leaderboard.clean_nickname(p text) returns text language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9 _.\-]', '', 'g'), '\s+', ' ', 'g')), 16)
$$;
create function leaderboard.leet(p text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(p, '')), '013457@$89', 'oieastasbg')
$$;

create function leaderboard.is_offensive(p text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare l text := leaderboard.leet(p); f text; f2 text; w text[];
begin
  f := regexp_replace(l, '[^a-z]', '', 'g');
  f2 := regexp_replace(f, '(.)\1+', '\1', 'g');
  if exists (select 1 from leaderboard.terms t where t.kind = 'bad_sub' and (strpos(f, t.term) > 0 or strpos(f2, t.term) > 0)) then return true; end if;
  select array_agg(x) into w from (
    select x from regexp_split_to_table(l, '[^a-z]+') x where x <> ''
    union all
    select regexp_replace(x, '(.)\1+', '\1', 'g') from regexp_split_to_table(l, '[^a-z]+') x where x <> '') s;
  return exists (select 1 from leaderboard.terms t where t.kind = 'bad_word' and t.term = any(coalesce(w, '{}')));
end $$;

create function leaderboard.is_reserved(p text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare l text := leaderboard.leet(p); f text := regexp_replace(leaderboard.leet(p), '[^a-z]', '', 'g');
begin
  if exists (select 1 from leaderboard.terms t where t.kind = 'reserved_sub' and strpos(f, t.term) > 0) then return true; end if;
  return exists (select 1 from leaderboard.terms t where t.kind = 'reserved_word'
    and t.term = any(coalesce((select array_agg(x) from regexp_split_to_table(l, '[^a-z]+') x where x <> ''), '{}')));
end $$;

-- Raises 'short' | 'letters' | 'offensive' | 'reserved'; returns the cleaned name.
create function leaderboard.check_nickname(p text) returns text language plpgsql stable security definer set search_path = '' as $$
declare n text := leaderboard.clean_nickname(p);
begin
  if char_length(n) < 2 then raise exception 'short'; end if;
  if n !~ '[A-Za-z]' then raise exception 'letters'; end if;
  if leaderboard.is_offensive(n) then raise exception 'offensive'; end if;
  if leaderboard.is_reserved(n) then raise exception 'reserved'; end if;
  return n;
end $$;

create function leaderboard.check_rate(p_player uuid, p_action text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = '' as $$
declare r leaderboard.rate;
begin
  insert into leaderboard.rate as x (player_id, action, window_start, n) values (p_player, p_action, now(), 1)
  on conflict (player_id, action) do update set
    n = case when x.window_start < now() - p_window then 1 else x.n + 1 end,
    window_start = case when x.window_start < now() - p_window then now() else x.window_start end
  returning * into r;
  if r.n > p_max then raise exception 'rate_limited'; end if;
end $$;

-- Find (or, with p_create, register) the player for a device secret.
create function leaderboard.me(p_secret text, p_create boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; h bytea; c int;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then raise exception 'bad_identity'; end if;
  h := extensions.digest(p_secret, 'sha256');
  select id into v from leaderboard.players where secret_hash = h;
  if v is not null then
    update leaderboard.players set last_seen_at = now() where id = v and last_seen_at < now() - interval '10 minutes';
    return v;
  end if;
  if not p_create then return null; end if;
  insert into leaderboard.signups as s (hour, n) values (date_trunc('hour', now()), 1)
  on conflict (hour) do update set n = s.n + 1 returning n into c;
  if c > 20000 then raise exception 'busy'; end if;
  insert into leaderboard.players (secret_hash) values (h)
  on conflict (secret_hash) do update set last_seen_at = now() returning id into v;
  return v;
end $$;

create function leaderboard.profile_json(p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nickname', p.nickname, 'tag', p.tag, 'character', p.character_id, 'hidden', p.hidden)
  from leaderboard.players p where p.id = p_player
$$;

-- ---------- API ----------
create function leaderboard.start_daily(p_secret text, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); s timestamptz;
begin
  if p_day is null or p_day not in (t, t - 1) then raise exception 'bad_date'; end if;
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'start', 30, interval '1 hour');
  insert into leaderboard.starts (player_id, day) values (me, p_day) on conflict do nothing;
  select started_at into s from leaderboard.starts where player_id = me and day = p_day;
  return jsonb_build_object('day', p_day, 'started_at', s, 'server_now', now());
end $$;

create function leaderboard.submit_daily(p_secret text, p_day date, p_points int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); n int; total int := 0; v int; s timestamptz; d leaderboard.daily;
begin
  if p_day is null or p_day not in (t, t - 1) then raise exception 'bad_date'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'no_start'; end if;
  perform leaderboard.check_rate(me, 'submit', 30, interval '1 hour');
  select * into d from leaderboard.daily where player_id = me and day = p_day;
  if found then
    return jsonb_build_object('status', 'already', 'day', p_day, 'points', d.points, 'doubled', d.doubled);
  end if;
  n := leaderboard.questions_for(p_day);
  if p_points is null or cardinality(p_points) <> n or array_ndims(p_points) <> 1 then raise exception 'bad_run'; end if;
  foreach v in array p_points loop
    if v is null then raise exception 'bad_run'; end if;
    if v < 0 then
      if v < -25 then raise exception 'bad_run'; end if;
      total := greatest(0, total - 25);
    elsif v in (100, 80, 60, 40, 20, 0) then
      total := total + v;
    else
      raise exception 'bad_run';
    end if;
  end loop;
  select started_at into s from leaderboard.starts where player_id = me and day = p_day;
  if s is null then raise exception 'no_start'; end if;
  if now() < s + make_interval(secs => n * 2) then raise exception 'too_fast'; end if;
  insert into leaderboard.daily (player_id, day, base_points, points, per_q)
  values (me, p_day, total, total, p_points::smallint[]) on conflict do nothing;
  if not found then
    select * into d from leaderboard.daily where player_id = me and day = p_day;
    return jsonb_build_object('status', 'already', 'day', p_day, 'points', d.points, 'doubled', d.doubled);
  end if;
  insert into leaderboard.weekly as w (player_id, week, points) values (me, leaderboard.week_of(p_day), total)
  on conflict (player_id, week) do update set points = w.points + excluded.points, updated_at = now();
  insert into leaderboard.totals as x (player_id, points, days) values (me, total, 1)
  on conflict (player_id) do update set points = x.points + excluded.points, days = x.days + 1, updated_at = now();
  return jsonb_build_object('status', 'ok', 'day', p_day, 'points', total, 'doubled', false);
end $$;

-- The optional 2x reward (after the rewarded ad): doubles that day's ranked points once.
create function leaderboard.double_daily(p_secret text, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); d leaderboard.daily;
begin
  if p_day is null or p_day not in (t, t - 1) then raise exception 'bad_date'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_submitted'; end if;
  perform leaderboard.check_rate(me, 'double', 10, interval '1 hour');
  select * into d from leaderboard.daily where player_id = me and day = p_day for update;
  if not found then raise exception 'not_submitted'; end if;
  if d.doubled then return jsonb_build_object('status', 'already', 'day', p_day, 'points', d.points, 'doubled', true); end if;
  if now() < d.submitted_at + interval '5 seconds' then raise exception 'too_fast'; end if;
  update leaderboard.daily set doubled = true, points = d.base_points * 2, doubled_at = now() where player_id = me and day = p_day;
  update leaderboard.weekly set points = points + d.base_points, updated_at = now() where player_id = me and week = leaderboard.week_of(p_day);
  update leaderboard.totals set points = points + d.base_points, updated_at = now() where player_id = me;
  return jsonb_build_object('status', 'ok', 'day', p_day, 'points', d.base_points * 2, 'doubled', true);
end $$;

create function leaderboard.set_nickname(p_secret text, p_name text, p_character text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; n text; k text; p leaderboard.players; tg int; i int;
begin
  n := leaderboard.check_nickname(p_name);
  k := lower(n);
  if p_character is null or p_character !~ '^char[1-9]$' then p_character := 'char1'; end if;
  me := leaderboard.me(p_secret, true);
  select * into p from leaderboard.players where id = me for update;
  if p.nickname_key = k then
    update leaderboard.players set nickname = n, character_id = p_character, hidden = false where id = me;
    return leaderboard.profile_json(me);
  end if;
  perform leaderboard.check_rate(me, 'nickname', 6, interval '1 day');
  for i in 1..30 loop
    tg := 1000 + floor(random() * 9000)::int;
    begin
      update leaderboard.players set nickname = n, nickname_key = k, tag = tg, character_id = p_character, hidden = false where id = me;
      return leaderboard.profile_json(me);
    exception when unique_violation then
      -- tag taken for this name: try another
    end;
  end loop;
  raise exception 'name_taken';
end $$;

create function leaderboard.set_hidden(p_secret text, p_hidden boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := leaderboard.me(p_secret, false);
begin
  if me is null then return jsonb_build_object('nickname', null, 'tag', null, 'character', null, 'hidden', coalesce(p_hidden, false)); end if;
  perform leaderboard.check_rate(me, 'profile', 60, interval '1 hour');
  update leaderboard.players set hidden = coalesce(p_hidden, false) where id = me;
  return leaderboard.profile_json(me);
end $$;

-- Removes the public name (the player drops off every board until they pick one again). Scores are kept.
create function leaderboard.reset_nickname(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := leaderboard.me(p_secret, false);
begin
  if me is null then return jsonb_build_object('nickname', null, 'tag', null, 'character', null, 'hidden', false); end if;
  perform leaderboard.check_rate(me, 'profile', 60, interval '1 hour');
  update leaderboard.players set nickname = null, nickname_key = null, tag = null where id = me;
  return leaderboard.profile_json(me);
end $$;

-- Deletes this device's leaderboard identity and every score (cascade).
create function leaderboard.delete_me(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := leaderboard.me(p_secret, false);
begin
  if me is not null then delete from leaderboard.players where id = me; end if;
  return jsonb_build_object('deleted', me is not null);
end $$;

-- Top N (max 100) for 'today' | 'week' | 'all', the visible player count, and the caller's own row / rank.
create function leaderboard.get_board(p_secret text, p_period text, p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); wk date := leaderboard.week_of(leaderboard.ny_today());
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100); top jsonb; cnt int; mine jsonb := null; my_pts bigint; my_rank int; prof jsonb := null;
begin
  if p_period is null or p_period not in ('today', 'week', 'all') then raise exception 'bad_period'; end if;
  if p_secret is not null then me := leaderboard.me(p_secret, false); end if;
  if p_period = 'today' then
    select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'points', r.points, 'me', r.player_id = me) order by r.ord), '[]'::jsonb) into top
    from (select d.player_id, p.nickname, p.tag, p.character_id, d.points::bigint as points,
            rank() over (order by d.points desc) as rk, row_number() over (order by d.points desc, d.submitted_at, p.id) as ord
          from leaderboard.daily d join leaderboard.players p on p.id = d.player_id
          where d.day = t and p.nickname is not null and not p.hidden
          order by d.points desc, d.submitted_at, p.id limit lim) r;
    select count(*) into cnt from leaderboard.daily d join leaderboard.players p on p.id = d.player_id where d.day = t and p.nickname is not null and not p.hidden;
    if me is not null then
      select d.points into my_pts from leaderboard.daily d where d.player_id = me and d.day = t;
      if my_pts is not null then
        select 1 + count(*) into my_rank from leaderboard.daily d join leaderboard.players p on p.id = d.player_id
        where d.day = t and p.nickname is not null and not p.hidden and d.points > my_pts and d.player_id <> me;
      end if;
    end if;
  elsif p_period = 'week' then
    select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'points', r.points, 'me', r.player_id = me) order by r.ord), '[]'::jsonb) into top
    from (select w.player_id, p.nickname, p.tag, p.character_id, w.points::bigint as points,
            rank() over (order by w.points desc) as rk, row_number() over (order by w.points desc, w.updated_at, p.id) as ord
          from leaderboard.weekly w join leaderboard.players p on p.id = w.player_id
          where w.week = wk and p.nickname is not null and not p.hidden
          order by w.points desc, w.updated_at, p.id limit lim) r;
    select count(*) into cnt from leaderboard.weekly w join leaderboard.players p on p.id = w.player_id where w.week = wk and p.nickname is not null and not p.hidden;
    if me is not null then
      select w.points into my_pts from leaderboard.weekly w where w.player_id = me and w.week = wk;
      if my_pts is not null then
        select 1 + count(*) into my_rank from leaderboard.weekly w join leaderboard.players p on p.id = w.player_id
        where w.week = wk and p.nickname is not null and not p.hidden and w.points > my_pts and w.player_id <> me;
      end if;
    end if;
  else
    select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'points', r.points, 'me', r.player_id = me) order by r.ord), '[]'::jsonb) into top
    from (select x.player_id, p.nickname, p.tag, p.character_id, x.points as points,
            rank() over (order by x.points desc) as rk, row_number() over (order by x.points desc, x.updated_at, p.id) as ord
          from leaderboard.totals x join leaderboard.players p on p.id = x.player_id
          where p.nickname is not null and not p.hidden
          order by x.points desc, x.updated_at, p.id limit lim) r;
    select count(*) into cnt from leaderboard.totals x join leaderboard.players p on p.id = x.player_id where p.nickname is not null and not p.hidden;
    if me is not null then
      select x.points into my_pts from leaderboard.totals x where x.player_id = me;
      if my_pts is not null then
        select 1 + count(*) into my_rank from leaderboard.totals x join leaderboard.players p on p.id = x.player_id
        where p.nickname is not null and not p.hidden and x.points > my_pts and x.player_id <> me;
      end if;
    end if;
  end if;
  if me is not null then
    prof := leaderboard.profile_json(me);
    mine := jsonb_build_object('points', my_pts, 'rank', my_rank,
      'listed', my_pts is not null and (prof->>'nickname') is not null and not (prof->>'hidden')::boolean,
      'today_submitted', exists (select 1 from leaderboard.daily d where d.player_id = me and d.day = t));
  end if;
  return jsonb_build_object('period', p_period, 'day', t, 'week', wk, 'server_now', now(), 'count', cnt, 'top', top,
    'me', mine, 'profile', prof);
end $$;

-- Housekeeping for the service role (e.g. weekly): old start stamps and stale rate windows.
create function leaderboard.cleanup() returns jsonb language plpgsql security definer set search_path = '' as $$
declare a int; b int; c int;
begin
  delete from leaderboard.starts where day < leaderboard.ny_today() - 7; get diagnostics a = row_count;
  delete from leaderboard.rate where window_start < now() - interval '2 days'; get diagnostics b = row_count;
  delete from leaderboard.signups where hour < now() - interval '7 days'; get diagnostics c = row_count;
  return jsonb_build_object('starts', a, 'rate', b, 'signups', c);
end $$;

revoke all on all functions in schema leaderboard from public, anon, authenticated;
grant usage on schema leaderboard to anon, authenticated;
grant execute on function
  leaderboard.start_daily(text, date), leaderboard.submit_daily(text, date, int[]), leaderboard.double_daily(text, date),
  leaderboard.set_nickname(text, text, text), leaderboard.set_hidden(text, boolean), leaderboard.reset_nickname(text),
  leaderboard.delete_me(text), leaderboard.get_board(text, text, int)
to anon, authenticated;
grant execute on function leaderboard.cleanup() to service_role;

-- ---------- public wrappers (the only PostgREST entry points) ----------
create function public.lb_start(p_secret text, p_day date) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.start_daily(p_secret, p_day) $$;
create function public.lb_submit(p_secret text, p_day date, p_points int[]) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.submit_daily(p_secret, p_day, p_points) $$;
create function public.lb_double(p_secret text, p_day date) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.double_daily(p_secret, p_day) $$;
create function public.lb_set_nickname(p_secret text, p_name text, p_character text default 'char1') returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.set_nickname(p_secret, p_name, p_character) $$;
create function public.lb_set_hidden(p_secret text, p_hidden boolean) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.set_hidden(p_secret, p_hidden) $$;
create function public.lb_reset_nickname(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.reset_nickname(p_secret) $$;
create function public.lb_delete_me(p_secret text) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.delete_me(p_secret) $$;
create function public.lb_board(p_period text, p_secret text default null, p_limit int default 50) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.get_board(p_secret, p_period, p_limit) $$;

revoke all on function public.lb_start(text, date), public.lb_submit(text, date, int[]), public.lb_double(text, date),
  public.lb_set_nickname(text, text, text), public.lb_set_hidden(text, boolean), public.lb_reset_nickname(text),
  public.lb_delete_me(text), public.lb_board(text, text, int) from public;
grant execute on function public.lb_start(text, date), public.lb_submit(text, date, int[]), public.lb_double(text, date),
  public.lb_set_nickname(text, text, text), public.lb_set_hidden(text, boolean), public.lb_reset_nickname(text),
  public.lb_delete_me(text), public.lb_board(text, text, int) to anon, authenticated;
