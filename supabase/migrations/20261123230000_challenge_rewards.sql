-- Bigger daily-challenge payouts so they keep pace with the faster wealth curve
-- (David, Nov 23 2026). FILE ONLY: not applied to live until David approves.
-- Nobody's saved wealth changes: only future challenge claims (and the day cap
-- room used by later games after a claim).
--
-- A full day's set (easy + medium + hard) pays about one typical 5-min session
-- at the player's current fortune: session pot = day_wealth_ceil(W) - W, split
-- 20% / 30% / 50%. Claims use a new challenge_gain that applies the ride cap
-- only, so a capped play session does not eat the reward. Game gain() raises
-- its ceiling by today's already-booked challenge cash, so claiming first does
-- not zero out later games, and playing first to the cap still leaves room for
-- the challenges on top. Payouts are frozen at the fortune at the start of the
-- claim so the on-screen total matches what is paid.
--
-- Option (a), this file: day_wealth_ceil stays 6x / 1.66x / $250K, so challenges
-- are a full extra session on top (the road is faster).
-- Option (b), if we later need the ~2-week #Billy / ~6-week #Trilly targets to
-- hold with challenges completed: trim day_wealth_ceil to 3.5x / 1.33x / $125K
-- (JS: setChallengeCurveTrim(true)). This migration does not change the ceil.

create or replace function leaderboard.session_wealth_pot(p_fortune bigint) returns bigint
language sql immutable set search_path = '' as $$
  select greatest(0, leaderboard.day_wealth_ceil(greatest(coalesce(p_fortune, 0), 0)) - greatest(coalesce(p_fortune, 0), 0))
$$;

create or replace function leaderboard.challenge_payout(p_tier text, p_fortune bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case
    when s.pot <= 0 then 0
    when p_tier = 'medium' then s.medium
    when p_tier = 'hard' then s.pot - s.easy - s.medium
    else s.easy
  end
  from (
    select pot,
      leaderboard.js_round(pot::float8 * 2::float8 / 10::float8) as easy,
      leaderboard.js_round(pot::float8 * 3::float8 / 10::float8) as medium
    from (select leaderboard.session_wealth_pot(p_fortune) as pot) p
  ) s
$$;

create or replace function leaderboard.day_challenge_earned(p_player uuid, p_day date) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.earned), 0)::bigint
  from leaderboard.wealth_events e
  where e.player_id = p_player and e.day = p_day and e.kind = 'challenge'
$$;

-- Same booking as gain(), but the ride cap only: challenge cash sits on top of the day ceiling.
create or replace function leaderboard.challenge_gain(p_player uuid, p_raw double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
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
end $$;

-- Game earnings can still fill day_wealth_ceil(W0) after a claim, because the
-- ceiling is raised by today's challenge event sums. day_start stays W0
-- (current wealth minus all of today's booked earned, including challenges).
create or replace function leaderboard.gain(p_player uuid, p_raw double precision, p_day date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare w bigint; nw bigint; d bigint; day_earned bigint; day_start bigint; ceil bigint;
begin
  if p_raw is null or p_raw <= 0 then return 0; end if;
  insert into leaderboard.wealth (player_id) values (p_player) on conflict do nothing;
  select wealth into w from leaderboard.wealth where player_id = p_player for update;
  select x.earned into day_earned from leaderboard.wealth_days x where x.player_id = p_player and x.day = p_day;
  day_start := w - coalesce(day_earned, 0);
  if day_start < 0 then day_start := 0; end if;
  ceil := leaderboard.day_wealth_ceil(day_start) + leaderboard.day_challenge_earned(p_player, p_day);
  nw := least(leaderboard.cap_gain(w, p_raw), ceil);
  d := nw - w;
  if d <= 0 then return 0; end if;
  update leaderboard.wealth set wealth = nw, earned = earned + d, updated_at = now() where player_id = p_player;
  insert into leaderboard.wealth_days as x (player_id, day, earned) values (p_player, p_day, d)
  on conflict (player_id, day) do update set earned = x.earned + d, updated_at = now();
  insert into leaderboard.wealth_weeks as x (player_id, week, earned) values (p_player, leaderboard.week_of(p_day), d)
  on conflict (player_id, week) do update set earned = x.earned + d, updated_at = now();
  return d;
end $$;

-- Claim today's completed challenges. Same metric checks as before; payout is
-- challenge_payout(tier, fortune at the start of this call), via challenge_gain.
create or replace function leaderboard.claim_challenges(p_secret text, p_day date, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; t date := leaderboard.ny_today(); todays text[]; cid text; c leaderboard.challenge_defs; val int; e bigint; total bigint := 0;
  sp uuid; claimed text[] := '{}'; rejected text[] := '{}'; nruns int; start_w bigint; raw bigint; day_earned bigint;
begin
  if p_day is null or p_day <> t then raise exception 'bad_date'; end if;
  if p_ids is null or cardinality(p_ids) > 3 then raise exception 'bad_run'; end if;
  me := leaderboard.me(p_secret, false);
  if me is null then raise exception 'not_registered'; end if;
  perform leaderboard.check_rate(me, 'challenge', 30, interval '1 hour');
  select ids into todays from leaderboard.challenge_days where day = t;
  select id into sp from showdown.players where secret_hash = extensions.digest(p_secret, 'sha256');
  select count(*) into nruns from leaderboard.today_runs(me, t);
  start_w := leaderboard.wealth_of(me);
  select x.earned into day_earned from leaderboard.wealth_days x where x.player_id = me and x.day = t;
  start_w := start_w - coalesce(day_earned, 0);
  if start_w < 0 then start_w := 0; end if;
  foreach cid in array p_ids loop
    if todays is null or not (cid = any(todays)) or exists (select 1 from leaderboard.wealth_events where player_id = me and kind = 'challenge' and ref = t::text || ':' || cid) then
      rejected := rejected || cid; continue;
    end if;
    select * into c from leaderboard.challenge_defs where id = cid;
    val := case c.metric
      when 'rounds' then (select coalesce(sum(cardinality(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'right' then (select count(*) from leaderboard.today_runs(me, t) r, unnest(r.per_q) v where v >= 60)
      when 'streak' then (select coalesce(max(leaderboard.run_streak(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'bestRun' then (select coalesce(max(leaderboard.run_total(per_q)), 0) from leaderboard.today_runs(me, t))
      when 'aces' then (select count(*) from leaderboard.today_runs(me, t) r where not exists (select 1 from unnest(r.per_q) v where v < 60))
      when 'runs' then nruns
      when 'practice' then (select count(*) from leaderboard.today_runs(me, t) r where r.kind = 'practice')
      when 'dailyDone' then (select count(*) from leaderboard.daily d where d.player_id = me and d.day = t)
      when 'sdPlayed' then (select count(*) from showdown.match_players mp join showdown.matches m on m.id = mp.match_id
        where mp.player_id = sp and m.status = 'done' and m.guest_id is not null and (m.finished_at at time zone 'America/New_York')::date = t)
      when 'sdWins' then (select count(*) from showdown.matches m where m.winner_id = sp and m.status = 'done' and (m.finished_at at time zone 'America/New_York')::date = t)
      else case when nruns > 0 then c.target else 0 end
    end;
    if coalesce(val, 0) < c.target then rejected := rejected || cid; continue; end if;
    raw := leaderboard.challenge_payout(c.tier, start_w);
    e := leaderboard.challenge_gain(me, raw::float8, t);
    insert into leaderboard.wealth_events (player_id, kind, ref, day, points, earned, detail) values (me, 'challenge', t::text || ':' || cid, t, c.reward, e, jsonb_build_object('payout', raw, 'tier', c.tier));
    total := total + e; claimed := claimed || cid;
  end loop;
  return leaderboard.wealth_json(me) || jsonb_build_object('status', 'ok', 'earned', total, 'claimed', to_jsonb(claimed), 'rejected', to_jsonb(rejected));
end $$;
