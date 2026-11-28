-- Leaderboard follow-up (David, Nov 21 2026 11:00 AM: "Have your profile and name automatically populate onto the
-- leaderboard"). The in-game profile (player name + character + earned outfit) is synced automatically; there is no
-- separate join/nickname step. Names still pass the same server-side filter; a blank or rejected name becomes
-- "Player" with the usual 4-digit #tag. Anti-cheat is unchanged. No client in production calls lb_* yet, so the old
-- nickname-only entry points (lb_set_nickname, lb_reset_nickname) are replaced, not kept.

alter table leaderboard.players add column if not exists outfit smallint not null default 0 check (outfit between 0 and 3);
alter table leaderboard.players add column if not exists use_profile boolean not null default true;
alter table leaderboard.players add column if not exists name_status text not null default 'ok';
alter table leaderboard.players add constraint players_character_allowed check (character_id in ('char1', 'char2', 'char3', 'char4', 'char5'));

create or replace function leaderboard.profile_json(p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nickname', p.nickname, 'tag', p.tag, 'character', p.character_id, 'outfit', p.outfit,
    'hidden', p.hidden, 'use_profile', p.use_profile, 'name_status', p.name_status)
  from leaderboard.players p where p.id = p_player
$$;

-- Give the player name n (case kept), keeping the #tag when only the case changes; otherwise a fresh random tag.
create function leaderboard.assign_name(p_player uuid, n text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare k text := lower(n); cur text; tg int; i int;
begin
  select nickname_key into cur from leaderboard.players where id = p_player;
  if cur = k then update leaderboard.players set nickname = n where id = p_player; return true; end if;
  for i in 1..30 loop
    tg := 1000 + floor(random() * 9000)::int;
    begin
      update leaderboard.players set nickname = n, nickname_key = k, tag = tg where id = p_player;
      return true;
    exception when unique_violation then
    end;
  end loop;
  return false;
end $$;

-- Sync the in-game profile. Registers the device on first call. Returns the board profile.
create function leaderboard.sync_profile(p_secret text, p_name text, p_character text, p_outfit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; n text := null; st text := 'ok'; cur leaderboard.players; target text;
begin
  if p_character is null or p_character not in ('char1', 'char2', 'char3', 'char4', 'char5') then p_character := 'char1'; end if;
  p_outfit := least(greatest(coalesce(p_outfit, 0), 0), 3);
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'profile_sync', 120, interval '1 hour');
  update leaderboard.players set character_id = p_character, outfit = p_outfit where id = me;
  select * into cur from leaderboard.players where id = me;
  if cur.use_profile then
    begin
      n := leaderboard.check_nickname(p_name);
    exception when others then
      n := null; st := 'fallback_' || sqlerrm;
    end;
    target := coalesce(n, 'Player');
  else
    st := 'custom';
    if cur.nickname_key = 'player' then
      update leaderboard.players set name_status = st where id = me;
      return leaderboard.profile_json(me);
    end if;
    target := 'Player';
  end if;
  if cur.nickname_key is distinct from lower(target) then
    if cur.nickname is not null then
      begin
        perform leaderboard.check_rate(me, 'nickname', 10, interval '1 day');
      exception when others then
        update leaderboard.players set name_status = 'rate_limited' where id = me;
        return leaderboard.profile_json(me);
      end;
    end if;
    if not leaderboard.assign_name(me, target) then
      if cur.nickname is null and not leaderboard.assign_name(me, 'Player') then raise exception 'name_taken'; end if;
      st := 'fallback_name_taken';
    end if;
  else
    perform leaderboard.assign_name(me, target);
  end if;
  update leaderboard.players set name_status = st where id = me;
  return leaderboard.profile_json(me);
end $$;

-- Remove my name: show "Player#tag" instead of the profile name (p_use = false), or go back to the profile name.
create function leaderboard.set_use_profile(p_secret text, p_use boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := leaderboard.me(p_secret, false);
begin
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'profile', 60, interval '1 hour');
  update leaderboard.players set use_profile = coalesce(p_use, true) where id = me;
  if not coalesce(p_use, true) then
    if not leaderboard.assign_name(me, 'Player') then raise exception 'name_taken'; end if;
    update leaderboard.players set name_status = 'custom' where id = me;
  end if;
  return leaderboard.profile_json(me);
end $$;

create or replace function leaderboard.get_board(p_secret text, p_period text, p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); wk date := leaderboard.week_of(leaderboard.ny_today());
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100); top jsonb; cnt int; mine jsonb := null; my_pts bigint; my_rank int; prof jsonb := null;
begin
  if p_period is null or p_period not in ('today', 'week', 'all') then raise exception 'bad_period'; end if;
  if p_secret is not null then me := leaderboard.me(p_secret, false); end if;
  if p_period = 'today' then
    select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'outfit', r.outfit, 'points', r.points, 'me', r.player_id = me) order by r.ord), '[]'::jsonb) into top
    from (select d.player_id, p.nickname, p.tag, p.character_id, p.outfit, d.points::bigint as points,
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
    select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'outfit', r.outfit, 'points', r.points, 'me', r.player_id = me) order by r.ord), '[]'::jsonb) into top
    from (select w.player_id, p.nickname, p.tag, p.character_id, p.outfit, w.points::bigint as points,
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
    select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.nickname, 'tag', r.tag, 'character', r.character_id, 'outfit', r.outfit, 'points', r.points, 'me', r.player_id = me) order by r.ord), '[]'::jsonb) into top
    from (select x.player_id, p.nickname, p.tag, p.character_id, p.outfit, x.points as points,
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


drop function if exists public.lb_set_nickname(text, text, text);
drop function if exists public.lb_reset_nickname(text);
drop function if exists leaderboard.set_nickname(text, text, text);
drop function if exists leaderboard.reset_nickname(text);

revoke all on function leaderboard.assign_name(uuid, text), leaderboard.sync_profile(text, text, text, int),
  leaderboard.set_use_profile(text, boolean) from public, anon, authenticated;
grant execute on function leaderboard.sync_profile(text, text, text, int), leaderboard.set_use_profile(text, boolean) to anon, authenticated;

create function public.lb_profile(p_secret text, p_name text, p_character text, p_outfit int default 0) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.sync_profile(p_secret, p_name, p_character, p_outfit) $$;
create function public.lb_use_profile(p_secret text, p_use boolean) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.set_use_profile(p_secret, p_use) $$;
revoke all on function public.lb_profile(text, text, text, int), public.lb_use_profile(text, boolean) from public;
grant execute on function public.lb_profile(text, text, text, int), public.lb_use_profile(text, boolean) to anon, authenticated;
