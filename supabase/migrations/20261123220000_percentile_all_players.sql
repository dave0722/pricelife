-- Journey percentile uses every player shown on the All Time board (David, Nov 23 2026, t405u).
-- Do NOT apply until David says OK.
--
-- Live All Time board (leaderboard.get_wealth_board, period 'all') lists every non-hidden
-- player, including $0 wealth and unnamed, ranked by coalesce(wealth, 0). The Journey
-- comparison (leaderboard.my_percentile / public.lb_percentile) still counted only
-- leaderboard.totals with points > 0 (9 today) so everyone saw "Not enough players yet."
-- This restores the comparison against the same visible population the All Time board
-- uses (24 today, min_n stays 20). Rank by all-time wealth. Players with $0 wealth
-- count in the total (the bottom of the board) but still get the friendly no-score
-- message themselves. Hidden players stay off the population, same as the board.
-- Aggregate only, read-only: lookup by secret_hash, no leaderboard.me(), no writes.

create or replace function leaderboard.my_percentile(p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  h bytea;
  v uuid;
  is_hidden boolean;
  mine bigint;
  n int;
  below int;
  min_n constant int := 20;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'bad_identity';
  end if;
  h := extensions.digest(p_secret, 'sha256');
  -- lookup only (leaderboard.me would touch last_seen_at)
  select p.id, p.hidden into v, is_hidden from leaderboard.players p where p.secret_hash = h;

  select count(*) into n from leaderboard.players p where not p.hidden;

  if v is not null and not is_hidden then
    select coalesce(w.wealth, 0) into mine
      from leaderboard.players p
      left join leaderboard.wealth w on w.player_id = p.id
     where p.id = v;
  end if;
  mine := coalesce(mine, 0);

  if v is null or is_hidden is true or mine <= 0 then
    return jsonb_build_object('pct', null, 'reason', 'no_score', 'players', case when n >= min_n then n else null end);
  end if;
  if n < min_n then
    return jsonb_build_object('pct', null, 'reason', 'few_players', 'players', null);
  end if;

  -- caller is visible with wealth > 0, so they are in n; ties are not "below"
  select count(*) into below
    from leaderboard.players p
    left join leaderboard.wealth w on w.player_id = p.id
   where not p.hidden and coalesce(w.wealth, 0) < mine;
  return jsonb_build_object('pct', floor(100.0 * below / greatest(n - 1, 1))::int, 'reason', null, 'players', n);
end $$;

revoke all on function leaderboard.my_percentile(text) from public, anon, authenticated;
grant execute on function leaderboard.my_percentile(text) to anon, authenticated;

create or replace function public.lb_percentile(p_secret text) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select leaderboard.my_percentile(p_secret) $$;

revoke all on function public.lb_percentile(text) from public;
grant execute on function public.lb_percentile(text) to anon, authenticated;
