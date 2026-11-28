-- Nov 21 2026 (David, 9:32 PM): swap Pro Basketball Team (NBA) for Pro Hockey Team (NHL) in every pool.
-- Price: Sportico 2026 NHL team valuations (Sep 29 2026), average NHL franchise $2.43B.
-- Same 8 option variants as scripts/gen-showdown-v3.mjs (generateChoices, seed "showdown|v<k>|<id>").
-- The NBA item is deactivated and dropped from Higher or Lower, never deleted (old rounds keep it). Idempotent.
insert into showdown.items (id, name, price, listing, seller, url, checked_on, active) values
  ('v3-pro-hockey-team', 'Pro Hockey Team', 2430000000, 'Pro Hockey Team', 'sportico.com 2026 avg NHL team ($2.43B, Sep 29 2026)', null, '2026-11-21', true)
on conflict (id) do update set name = excluded.name, price = excluded.price, listing = excluded.listing, seller = excluded.seller, url = excluded.url, checked_on = excluded.checked_on, active = true;
insert into showdown.item_choices (item_id, variant, options, correct_index) values
  ('v3-pro-hockey-team', 0, '{2430000000,4740000000,2530000000,2770000000,2610000000,2980000000}', 0),
  ('v3-pro-hockey-team', 1, '{2630000000,4720000000,2800000000,2250000000,2930000000,2430000000}', 5),
  ('v3-pro-hockey-team', 2, '{2720000000,2640000000,3000000000,2430000000,2860000000,1010000000}', 3),
  ('v3-pro-hockey-team', 3, '{2430000000,2790000000,991000000,3200000000,2580000000,2970000000}', 0),
  ('v3-pro-hockey-team', 4, '{2430000000,2580000000,3170000000,1150000000,2750000000,3000000000}', 0),
  ('v3-pro-hockey-team', 5, '{4650000000,2190000000,2430000000,2340000000,2630000000,2870000000}', 2),
  ('v3-pro-hockey-team', 6, '{1860000000,2050000000,1940000000,2230000000,2430000000,808000000}', 4),
  ('v3-pro-hockey-team', 7, '{2430000000,3110000000,2990000000,2850000000,2620000000,993000000}', 0)
on conflict (item_id, variant) do update set options = excluded.options, correct_index = excluded.correct_index;
-- Higher or Lower weight: same as the item it replaces (needs 20261121210000_showdown_higher_lower.sql first).
update showdown.items set hol_weight = 3 where id = 'v3-pro-hockey-team';
update showdown.items set active = false, hol_weight = 0 where id = 'v3-pro-basketball-team';
