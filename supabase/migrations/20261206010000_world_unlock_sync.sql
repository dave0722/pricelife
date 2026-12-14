-- PRICELIFE WORLD t1056u (David, Dec 5 2026): "Make sure everyone's wealth matches the open world wealth. Some players have
-- over $1mil and cant access the map accordingly."
-- APPLIED LIVE 2026-12-05 (David approved t1063u): moved from supabase/pending. Applied as migration "world_unlock_sync"; backfill unlocked 16 more profiles (25 new unlock rows).
--
-- ROOT CAUSE. World already reads the board number (world.net_worth = leaderboard.wealth.wealth + Road garage assets), but a
-- district only opened after the player drove to its gate, tapped UNLOCK, and the CLIENT agreed first. The client used the held
-- 6-month-pace thresholds (1M / 500M / 5B / 75B) while the live world.districts validates at 100K / 5M / 300M / 20B / 1T, and
-- districts must be claimed one at a time in order. So players far past a live threshold stayed locked: of 375 profiles, 6 are
-- over $5M (2 over $300M) and only ONE unlock row exists. Nobody is re-locked, nothing is lowered.
--
-- FIX. The server grants every district the player's real wealth has earned, whenever World asks for its status (and once for
-- everyone below). Same rule as world.unlock (net worth >= the district's required, all earlier districts met, kept forever);
-- the client never sends a number and cannot self-grant. NO threshold, price or economy value is changed.

create or replace function world.sync_unlocks(p_player uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v bigint; n int;
begin
  if p_player is null then return 0; end if;
  v := (world.net_worth(p_player)->>'net_worth')::bigint;
  insert into world.unlocks (player_id, district, net_worth_at)
  select p_player, d.id, v
    from (select id, ord, max(required) over (order by ord) as need from world.districts where active) d
   where d.ord > 0 and v >= d.need          -- every earlier district's requirement is met too (claim order)
  on conflict (player_id, district) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function world.sync_unlocks(uuid) from public, anon, authenticated;

-- status = what the client draws from: now grants first (registered players only; never registers a device just for looking)
create or replace function world.status(p_secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; nw jsonb; ul text[]; ds jsonb;
begin
  me := leaderboard.me(p_secret, false);
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'ord', d.ord, 'name', d.name, 'required', d.required) order by d.ord), '[]'::jsonb)
    into ds from world.districts d where d.active;
  if me is null then
    return jsonb_build_object('registered', false, 'spendable', 0, 'assets', 0, 'net_worth', 0, 'lifetime_earned', 0,
      'unlocked', jsonb_build_array('starter'), 'districts', ds);
  end if;
  perform world.sync_unlocks(me);
  nw := world.net_worth(me);
  select array_agg(u.district order by d.ord) into ul from world.unlocks u join world.districts d on d.id = u.district where u.player_id = me;
  return nw || jsonb_build_object('registered', true, 'unlocked', to_jsonb(array['starter'] || coalesce(ul, '{}'::text[])), 'districts', ds);
end $$;
revoke all on function world.status(text) from public, anon, authenticated;
grant execute on function world.status(text) to anon, authenticated;

-- one-time backfill: everyone whose board wealth (+ garage assets) already passes a district gets it now, in order
insert into world.unlocks (player_id, district, net_worth_at)
select n.player_id, d.id, n.nw
  from (select p.id as player_id,
               coalesce(w.wealth, 0) + greatest(0, coalesce((select sum(-e.earned) from leaderboard.wealth_events e
                 where e.player_id = p.id and e.kind = 'road_buy' and e.earned < 0), 0)) as nw
          from leaderboard.players p left join leaderboard.wealth w on w.player_id = p.id) n
  join (select id, ord, max(required) over (order by ord) as need from world.districts where active) d on d.ord > 0 and n.nw >= d.need
on conflict (player_id, district) do nothing;
