CREATE OR REPLACE FUNCTION leaderboard.cap_gain(f bigint, earned double precision) RETURNS bigint LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
declare th bigint[] := array[0, 5000, 600000, 5000000, 40000000, 300000000, 2500000000, 20000000000, 150000000000, 1000000000000]::bigint[];
  i int := 1; k int; after bigint;
begin
  for k in 1..10 loop if f >= th[k] then i := k; end if; end loop;
  after := f + greatest(0, coalesce(earned, 0))::bigint;
  if i + 2 <= 10 then return least(after, th[i + 2] - 1); end if;
  return after;
end $function$;
CREATE OR REPLACE FUNCTION leaderboard.challenge_gain(p_player uuid, p_raw double precision, p_day date) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare w bigint; nw bigint; d bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  nw := leaderboard.cap_gain(w, p_raw);
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $function$;
CREATE OR REPLACE FUNCTION leaderboard.check_rate(p_player uuid, p_action text, p_max integer, p_window interval) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare r leaderboard.rate;
begin
  insert into leaderboard.rate as x (player_id, action, window_start, n) values (p_player, p_action, now(), 1)
  on conflict (player_id, action) do update set
    n = case when x.window_start < now() - p_window then 1 else x.n + 1 end,
    window_start = case when x.window_start < now() - p_window then now() else x.window_start end
  returning * into r;
  if r.n > p_max then raise exception 'rate_limited'; end if;
end $function$;
