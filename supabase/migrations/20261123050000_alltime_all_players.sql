-- PriceLife: All Time wealth board lists every non-hidden player, including $0 wealth
-- and players who have not picked a name yet (David, Nov 23 2026, 1:16 AM).
-- Today / This Week still only list players who earned wealth in that period, but they
-- no longer require a nickname. Hidden players stay off every board.
-- Unnamed players get a stable Player###### display name (not written to the row), so
-- the name-taken / go-back-to-picker flow is unchanged.

create or replace function leaderboard.board_name(p_nickname text, p_id uuid) returns text
language sql immutable set search_path = '' as $$
  select coalesce(
    nullif(btrim(p_nickname), ''),
    'Player' || lpad((abs(('x' || substr(md5(p_id::text), 1, 8))::bit(32)::int)::bigint % 1000000)::text, 6, '0')
  );
$$;

revoke all on function leaderboard.board_name(text, uuid) from public, anon, authenticated;

create or replace function leaderboard.get_wealth_board(p_secret text, p_period text, p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); wk date := leaderboard.week_of(leaderboard.ny_today());
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100); top jsonb; cnt int; my_val bigint; my_rank int; mine jsonb := null;
begin
  if p_period is null or p_period not in ('today', 'week', 'all') then raise exception 'bad_period'; end if;
  if p_secret is not null then me := leaderboard.me(p_secret, false); end if;
  with vis as (
    select p.id as player_id, coalesce(w.wealth, 0) as wealth,
      case p_period
        when 'all' then coalesce(w.wealth, 0)
        when 'today' then coalesce(d.earned, 0)
        else coalesce(k.earned, 0)
      end as val,
      coalesce(
        case p_period when 'all' then w.updated_at when 'today' then d.updated_at else k.updated_at end,
        p.created_at
      ) as upd,
      leaderboard.board_name(p.nickname, p.id) as display_name,
      p.character_id, p.outfit, p.tag
    from leaderboard.players p
    left join leaderboard.wealth w on w.player_id = p.id
    left join leaderboard.wealth_days d on d.player_id = p.id and d.day = t
    left join leaderboard.wealth_weeks k on k.player_id = p.id and k.week = wk
    where not p.hidden
      and (p_period = 'all' or (case p_period when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end) > 0)
  )
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rk, 'name', r.display_name, 'tag', r.tag, 'character', r.character_id, 'outfit', r.outfit,
      'value', r.val, 'wealth', r.wealth, 'tier', leaderboard.tier_index(r.wealth), 'me', r.player_id = me) order by r.ord), '[]'::jsonb),
    (select count(*) from vis)
  into top, cnt
  from (select v.*, rank() over (order by v.val desc) as rk, row_number() over (order by v.val desc, v.upd, v.player_id) as ord
        from vis v order by v.val desc, v.upd, v.player_id limit lim) r;
  if me is not null then
    select case p_period when 'all' then coalesce(w.wealth, 0) when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end into my_val
    from leaderboard.players p
      left join leaderboard.wealth w on w.player_id = p.id
      left join leaderboard.wealth_days d on d.player_id = p.id and d.day = t
      left join leaderboard.wealth_weeks k on k.player_id = p.id and k.week = wk
    where p.id = me;
    if p_period = 'all' or coalesce(my_val, 0) > 0 then
      select 1 + count(*) into my_rank
      from leaderboard.players p
        left join leaderboard.wealth w on w.player_id = p.id
        left join leaderboard.wealth_days d on d.player_id = p.id and d.day = t
        left join leaderboard.wealth_weeks k on k.player_id = p.id and k.week = wk
      where not p.hidden and p.id <> me
        and (case p_period when 'all' then coalesce(w.wealth, 0) when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end) > coalesce(my_val, 0)
        and (p_period = 'all' or (case p_period when 'today' then coalesce(d.earned, 0) else coalesce(k.earned, 0) end) > 0);
    end if;
    mine := jsonb_build_object('value', coalesce(my_val, 0), 'rank', my_rank, 'wealth', leaderboard.wealth_of(me),
      'listed', exists (select 1 from leaderboard.players p where p.id = me and not p.hidden)
        and (p_period = 'all' or coalesce(my_val, 0) > 0));
  end if;
  return jsonb_build_object('period', p_period, 'day', t, 'week', wk, 'server_now', now(), 'count', cnt, 'top', top, 'me', mine,
    'profile', case when me is not null then leaderboard.profile_json(me) end);
end $$;
