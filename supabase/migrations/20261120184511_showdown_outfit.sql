-- Character may carry the outfit level ("char3:2") so the opponent sees your current look.
create or replace function showdown.register_player(p_secret text, p_name text, p_character text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid; n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then raise exception 'bad_identity'; end if;
  if char_length(n) < 1 or char_length(n) > 16 or n !~ '^[A-Za-z0-9 _.\-]+$' then raise exception 'bad_name'; end if;
  if p_character is null or p_character !~ '^char[1-9](:[0-3])?$' then p_character := 'char1'; end if;
  insert into showdown.players (secret_hash, name, character_id)
  values (extensions.digest(p_secret, 'sha256'), n, p_character)
  on conflict (secret_hash) do update set name = excluded.name, character_id = excluded.character_id, last_seen_at = now()
  returning id into v;
  -- keep the display name fresh in matches that have not started yet
  update showdown.match_players mp set name = n, character_id = p_character
  from showdown.matches m where mp.match_id = m.id and mp.player_id = v and m.status in ('waiting', 'ready');
  return jsonb_build_object('player_id', v, 'name', n);
end $$;
