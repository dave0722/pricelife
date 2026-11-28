-- Revert wealth_percentile (David, Nov 23 2026, 1:44 AM: "Don't change the chart anymore. Nevermind").
-- Restores leaderboard.my_percentile / public.lb_percentile exactly as defined in
-- 20261121230000_leaderboard_percentile.sql: all-time Daily Run score (leaderboard.totals.points),
-- min 20 players, few_players / no_score reasons, no rank, aggregate-only and read-only.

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
