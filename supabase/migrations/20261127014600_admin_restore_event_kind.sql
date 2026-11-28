-- Allow a one-off official wealth restore event (Dave, Nov 27 2026, approved t660u).
-- Does not change existing rows. Applied before the $15M admin_restore credit.
alter table leaderboard.wealth_events drop constraint wealth_events_kind_check;
alter table leaderboard.wealth_events add constraint wealth_events_kind_check
  check (kind = any (array[
    'daily', 'daily2x', 'practice', 'archive', 'hol', 'match',
    'challenge', 'seed', 'road_buy', 'admin_restore'
  ]));
