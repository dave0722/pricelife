-- PriceLife: never silently assign Player###### (David, Nov 22 2026, 10:29 PM).
-- Do NOT apply until David says OK. Does not set secrets or deploy anything.
--
-- Why: lb_profile / leaderboard.sync_profile used to mint a unique Player###### and return
-- name_status = taken / fallback_* when the chosen name was taken or failed the filter.
-- The client treated that as a successful sync, so the name the player typed never appeared
-- on the board. This tightens sync_profile to raise instead (same errors as lb_claim_name).
-- Existing Player###### / fallback / taken rows are not modified.

create or replace function leaderboard.sync_profile(p_secret text, p_name text, p_character text, p_outfit int) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare me uuid; n text := null; cur leaderboard.players;
begin
  if p_character is null or p_character not in ('char1', 'char2', 'char3', 'char4', 'char5') then p_character := 'char1'; end if;
  p_outfit := least(greatest(coalesce(p_outfit, 0), 0), 3);
  me := leaderboard.me(p_secret, true);
  perform leaderboard.check_rate(me, 'profile_sync', 120, interval '1 hour');
  update leaderboard.players set character_id = p_character, outfit = p_outfit where id = me;
  select * into cur from leaderboard.players where id = me;

  -- Explicit anonymous name: keep (or mint) a Player###### label.
  if not cur.use_profile then
    if cur.nickname is null then perform leaderboard.assign_default_name(me); end if;
    update leaderboard.players set name_status = 'custom', name_suggestion = null where id = me;
    return leaderboard.profile_json(me);
  end if;

  -- Taken or invalid names raise and change no nickname (the app asks for another).
  n := leaderboard.check_nickname(p_name);
  if cur.nickname_key is not null and cur.nickname_key = leaderboard.name_key(n) then
    perform leaderboard.assign_name(me, n); -- same name, maybe new casing
  elsif leaderboard.name_taken_by_other(me, n) then
    raise exception 'name_taken';
  else
    if cur.nickname is not null then
      begin
        perform leaderboard.check_rate(me, 'nickname', 10, interval '1 day');
      exception when others then
        update leaderboard.players set name_status = 'rate_limited', name_suggestion = null where id = me;
        return leaderboard.profile_json(me);
      end;
    end if;
    if not leaderboard.assign_name(me, n) then
      raise exception 'name_taken';
    end if;
  end if;

  update leaderboard.players set name_status = 'ok', name_suggestion = null where id = me;
  return leaderboard.profile_json(me);
end $$;
