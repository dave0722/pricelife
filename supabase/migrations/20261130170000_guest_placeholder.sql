-- A guest who starts any run or round gets a unique Player###### board name immediately
-- (David, Nov 30 2026). Opening the Title screen without playing still creates no row.
-- Existing nicknames are left alone. $0 and abandoned runs stay listed (All Time includes $0).

create or replace function leaderboard.ensure_placeholder(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
  me := leaderboard.me(p_secret, true);
  if me is null then raise exception 'bad_identity'; end if;
  if (select nickname from leaderboard.players where id = me) is null then
    perform leaderboard.assign_default_name(me);
    update leaderboard.players set name_status = 'custom', name_suggestion = null where id = me;
  end if;
  return leaderboard.profile_json(me);
end $$;

revoke all on function leaderboard.ensure_placeholder(text) from public, anon, authenticated;
grant execute on function leaderboard.ensure_placeholder(text) to anon, authenticated;

create or replace function public.lb_ensure_placeholder(p_secret text) returns jsonb
language sql security invoker set search_path = '' as $$
  select leaderboard.ensure_placeholder(p_secret)
$$;
revoke all on function public.lb_ensure_placeholder(text) from public;
grant execute on function public.lb_ensure_placeholder(text) to anon, authenticated;
