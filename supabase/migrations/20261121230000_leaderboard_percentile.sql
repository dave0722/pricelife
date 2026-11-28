-- "You've earned more than X% of players" on the Journey screen (David, Nov 21 2026 8:04 PM: replace "your total wealth
-- on this scale" with "You are wealthier than X% of everyone else", from REAL player data).
--
-- What X measures: wealth (the header fortune) lives only on each device and is not server-validated, so it cannot be
-- compared honestly across players. The closest real, server-validated number is each player's all-time Daily Run total
-- (leaderboard.totals.points: every point passed the submit anti-cheat), so X = the share of OTHER players who have played
-- the Daily Run whose all-time total is strictly below the caller's.
--
-- Privacy / safety:
--   * read-only (STABLE, no inserts: it never registers a device, never writes a rate row), aggregate-only: it returns one
--     rounded-down percentage and a coarse player count, never another player's row, name, points or rank;
--   * hidden players count in the aggregate (they are only hidden from the boards; nothing about them is returned);
--   * fewer than 20 players with a score -> pct null (reason 'few_players'), so a tiny population can't be reverse-read;
--   * unknown device / no Daily Run yet -> pct null (reason 'no_score').
-- Clients reach it only through public.lb_percentile (security invoker), like every other lb_* function.

create or replace function leaderboard.my_percentile(p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h bytea; v uuid; mine bigint; n int; below int; min_n constant int := 20;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then raise exception 'bad_identity'; end if;
  h := extensions.digest(p_secret, 'sha256');
  select id into v from leaderboard.players where secret_hash = h; -- lookup only (leaderboard.me would touch last_seen_at)
  select t.points into mine from leaderboard.totals t where t.player_id = v;
  select count(*) into n from leaderboard.totals t where t.points > 0;
  if v is null or coalesce(mine, 0) <= 0 then
    return jsonb_build_object('pct', null, 'reason', 'no_score', 'players', case when n >= min_n then n else null end);
  end if;
  if n < min_n then return jsonb_build_object('pct', null, 'reason', 'few_players', 'players', null); end if;
  select count(*) into below from leaderboard.totals t where t.points > 0 and t.points < mine;
  return jsonb_build_object('pct', floor(100.0 * below / greatest(n - 1, 1))::int, 'reason', null, 'players', n);
end $$;

revoke all on function leaderboard.my_percentile(text) from public, anon, authenticated;
grant execute on function leaderboard.my_percentile(text) to anon, authenticated;

create or replace function public.lb_percentile(p_secret text) returns jsonb language sql stable security invoker set search_path = ''
as $$ select leaderboard.my_percentile(p_secret) $$;
revoke all on function public.lb_percentile(text) from public;
grant execute on function public.lb_percentile(text) to anon, authenticated;
