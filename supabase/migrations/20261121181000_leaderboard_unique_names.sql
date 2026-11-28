-- Leaderboard names are UNIQUE (David, Nov 21 2026 11:03 AM). The 4-digit #tag scheme is dropped.
-- Uniqueness is on a look-alike key: lower case, leetspeak folded (0->o 1->i 3->e 4->a 5->s 7->t 8->b 9->g @->a $->s),
-- spaces and _ . - removed. So "Mike", "MIKE", "M1ke" and "mi_ke" are the same name.
-- When the profile name is taken (or fails the filter) the player keeps their current board name, or gets a unique
-- "Player123456"-style default, and the app prompts them (name_status = 'taken' plus a suggestion).
-- No client in production calls lb_* yet; all rows are test-free (0 players) when this is applied.

alter table leaderboard.players drop constraint if exists players_check;
alter table leaderboard.players drop constraint if exists players_tag_check;
drop index if exists leaderboard.players_nick_tag_uidx;
update leaderboard.players set tag = null;
alter table leaderboard.players add column if not exists name_suggestion text;
alter table leaderboard.players add constraint players_name_key_pair check ((nickname is null) = (nickname_key is null));

create or replace function leaderboard.name_key(p text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(coalesce(p, '')), '013457@$89', 'oieastasbg'), '[^a-z0-9]', '', 'g')
$$;
update leaderboard.players set nickname_key = leaderboard.name_key(nickname) where nickname is not null;
create unique index if not exists players_name_key_uidx on leaderboard.players (nickname_key) where nickname is not null;

create or replace function leaderboard.profile_json(p_player uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nickname', p.nickname, 'tag', null, 'character', p.character_id, 'outfit', p.outfit,
    'hidden', p.hidden, 'use_profile', p.use_profile, 'name_status', p.name_status, 'suggestion', p.name_suggestion)
  from leaderboard.players p where p.id = p_player
$$;

create or replace function leaderboard.name_taken_by_other(p_player uuid, n text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from leaderboard.players where nickname is not null and nickname_key = leaderboard.name_key(n) and id is distinct from p_player)
$$;

-- Give p_player the name n (exact display casing). false when another player already has that name key.
create or replace function leaderboard.assign_name(p_player uuid, n text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if leaderboard.name_taken_by_other(p_player, n) then return false; end if;
  update leaderboard.players set nickname = n, nickname_key = leaderboard.name_key(n), tag = null where id = p_player;
  return true;
exception when unique_violation then
  return false;
end $$;

-- A free, filter-clean variant of n (n + 1-3 digits, cut to 16), or a Player###### name.
create or replace function leaderboard.suggest_name(p_player uuid, n text) returns text
language plpgsql security definer set search_path = '' as $$
declare base text := left(coalesce(leaderboard.clean_nickname(n), ''), 13); c text; i int;
begin
  if char_length(base) >= 2 and base ~ '[A-Za-z]' and not leaderboard.is_offensive(base) and not leaderboard.is_reserved(base) then
    for i in 1..25 loop
      c := base || (case when i <= 8 then (1 + floor(random() * 9))::int else (10 + floor(random() * 990))::int end)::text;
      c := left(c, 16);
      if not leaderboard.name_taken_by_other(p_player, c) then return c; end if;
    end loop;
  end if;
  for i in 1..50 loop
    c := 'Player' || (100000 + floor(random() * 900000))::int::text;
    if not leaderboard.name_taken_by_other(p_player, c) then return c; end if;
  end loop;
  return null;
end $$;

-- Unique safe default ("Player" + 6 digits).
create or replace function leaderboard.assign_default_name(p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i int;
begin
  for i in 1..50 loop
    if leaderboard.assign_name(p_player, 'Player' || (100000 + floor(random() * 900000))::int::text) then return; end if;
  end loop;
  raise exception 'busy';
end $$;

-- Sync the in-game profile (name, character, outfit). Registers the device on first call. Never takes a name that
-- belongs to someone else: on a clash the current board name stays (or a unique default is given) with
-- name_status 'taken' and a suggestion, so the app can prompt the player.
create or replace function leaderboard.sync_profile(p_secret text, p_name text, p_character text, p_outfit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; n text := null; st text := 'ok'; cur leaderboard.players; sug text := null;
begin
  if p_character is null or p_character not in ('char1', 'char2', 'char3', 'char4', 'char5') then p_character := 'char1'; end if;
  p_outfit := least(greatest(coalesce(p_outfit, 0), 0), 3);
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'profile_sync', 120, interval '1 hour');
  update leaderboard.players set character_id = p_character, outfit = p_outfit where id = me;
  select * into cur from leaderboard.players where id = me;
  if not cur.use_profile then
    if cur.nickname is null then perform leaderboard.assign_default_name(me); end if;
    update leaderboard.players set name_status = 'custom', name_suggestion = null where id = me;
    return leaderboard.profile_json(me);
  end if;
  begin
    n := leaderboard.check_nickname(p_name);
  exception when others then
    n := null; st := 'fallback_' || sqlerrm;
  end;
  if n is not null and cur.nickname_key = leaderboard.name_key(n) then
    perform leaderboard.assign_name(me, n); -- same name (maybe new casing)
  elsif n is not null and leaderboard.name_taken_by_other(me, n) then
    st := 'taken'; sug := leaderboard.suggest_name(me, n);
    if cur.nickname is null then perform leaderboard.assign_default_name(me); end if;
  elsif n is not null then
    if cur.nickname is not null then
      begin
        perform leaderboard.check_rate(me, 'nickname', 10, interval '1 day');
      exception when others then
        update leaderboard.players set name_status = 'rate_limited', name_suggestion = null where id = me;
        return leaderboard.profile_json(me);
      end;
    end if;
    if not leaderboard.assign_name(me, n) then
      st := 'taken'; sug := leaderboard.suggest_name(me, n);
      if cur.nickname is null then perform leaderboard.assign_default_name(me); end if;
    end if;
  else
    if cur.nickname is null then perform leaderboard.assign_default_name(me); end if;
    sug := leaderboard.suggest_name(me, p_name);
  end if;
  update leaderboard.players set name_status = st, name_suggestion = sug where id = me;
  return leaderboard.profile_json(me);
end $$;

-- Explicit rename from the app (Leaderboard EDIT or the profile screen). Raises short | letters | offensive |
-- reserved | name_taken | rate_limited and changes nothing on failure. On success the board shows exactly n.
create or replace function leaderboard.claim_name(p_secret text, p_name text, p_character text, p_outfit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; n text;
begin
  n := leaderboard.check_nickname(p_name);
  if p_character is null or p_character not in ('char1', 'char2', 'char3', 'char4', 'char5') then p_character := 'char1'; end if;
  me := leaderboard.me(p_secret, true);
  if leaderboard.name_taken_by_other(me, n) then raise exception 'name_taken'; end if;
  perform leaderboard.check_rate(me, 'nickname', 10, interval '1 day');
  if not leaderboard.assign_name(me, n) then raise exception 'name_taken'; end if;
  update leaderboard.players set use_profile = true, name_status = 'ok', name_suggestion = null, character_id = p_character,
    outfit = least(greatest(coalesce(p_outfit, 0), 0), 3) where id = me;
  return leaderboard.profile_json(me);
end $$;

-- Read-only availability check for a name (no row is created).
create or replace function leaderboard.check_name(p_secret text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := null; n text;
begin
  if p_secret is not null then me := leaderboard.me(p_secret, false); end if;
  begin
    n := leaderboard.check_nickname(p_name);
  exception when others then
    return jsonb_build_object('available', false, 'reason', sqlerrm, 'suggestion', null);
  end;
  if leaderboard.name_taken_by_other(me, n) then
    return jsonb_build_object('available', false, 'reason', 'name_taken', 'suggestion', leaderboard.suggest_name(me, n));
  end if;
  return jsonb_build_object('available', true, 'reason', null, 'name', n);
end $$;

-- Anonymous name: false = show a unique "Player######" instead of the profile name; true = back to the profile name.
create or replace function leaderboard.set_use_profile(p_secret text, p_use boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := leaderboard.me(p_secret, false);
begin
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'profile', 60, interval '1 hour');
  update leaderboard.players set use_profile = coalesce(p_use, true) where id = me;
  if not coalesce(p_use, true) then
    perform leaderboard.assign_default_name(me);
    update leaderboard.players set name_status = 'custom', name_suggestion = null where id = me;
  end if;
  return leaderboard.profile_json(me);
end $$;

revoke all on function leaderboard.name_key(text), leaderboard.name_taken_by_other(uuid, text), leaderboard.suggest_name(uuid, text),
  leaderboard.assign_default_name(uuid), leaderboard.claim_name(text, text, text, int), leaderboard.check_name(text, text)
  from public, anon, authenticated;
grant execute on function leaderboard.claim_name(text, text, text, int), leaderboard.check_name(text, text) to anon, authenticated;

create or replace function public.lb_claim_name(p_secret text, p_name text, p_character text default 'char1', p_outfit int default 0) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.claim_name(p_secret, p_name, p_character, p_outfit) $$;
create or replace function public.lb_check_name(p_name text, p_secret text default null) returns jsonb language sql security invoker set search_path = '' as $$ select leaderboard.check_name(p_secret, p_name) $$;
revoke all on function public.lb_claim_name(text, text, text, int), public.lb_check_name(text, text) from public;
grant execute on function public.lb_claim_name(text, text, text, int), public.lb_check_name(text, text) to anon, authenticated;
