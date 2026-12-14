-- HIGHER OR LOWER EXTRAS from itemsRoadExtra3.ts (NOT APPLIED). t1099u, Dec 12 2026.
-- 19 postage / park-pass / copyright fee items (ROAD_EXTRA3_HOL_ITEMS). Higher or Lower scores a run only against
-- showdown.items rows with pool = 'hol' and hol_weight > 0, so these are inserted as Higher or Lower items exactly like the
-- Nov 21 item_pools.sql ones: pool = 'hol', active = false (items_pool_hol_not_active: never dealt in price 1v1),
-- hol_weight = 2 (client weight 1 x 2). They are NOT price-pool rows, so Road / Practice never deal them
-- (the client keeps the two pools disjoint, tests/unit/itemPools.test.ts). Do NOT insert showdown.item_choices and do not touch
-- leaderboard.ladder_days (the Daily Ladder keeps its frozen pool). Idempotent; never flips the pool of an existing row. Do not apply until approved.
insert into showdown.items (id, name, price, listing, checked_on, active, pool, hol_weight)
values
('v3-postcard-stamp', 'Postcard Stamp', 0.65, 'usps.com/ship/first-class-mail.htm standard postcard stamp $0.65, retrieved Dec 5 2026', DATE '2026-12-05', false, 'hol', 2),
('v3-large-envelope-stamp', 'Large Envelope Stamp', 1.69, 'usps.com/ship/first-class-mail.htm large envelope (flat) stamps start at $1.69, retrieved Dec 5 2026', DATE '2026-12-05', false, 'hol', 2),
('v3-square-envelope-stamp', 'Square Envelope Stamp', 1.31, 'usps.com/ship/first-class-mail.htm square/oversized envelope stamps start at $1.31, retrieved Dec 5 2026', DATE '2026-12-05', false, 'hol', 2),
('v3-money-order', 'Money Order Fee', 2.65, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (domestic money order fee, $0.01 to $500, $2.65)', DATE '2026-12-05', false, 'hol', 2),
('v3-certified-mail', 'Certified Mail Fee', 5.55, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Certified Mail fee, $5.55)', DATE '2026-12-05', false, 'hol', 2),
('v3-return-receipt', 'Return Receipt', 4.65, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Return Receipt hard copy PS Form 3811 at mailing, $4.65)', DATE '2026-12-05', false, 'hol', 2),
('v3-certificate-of-mailing', 'Certificate of Mailing', 2.45, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (individual article PS Form 3817, $2.45)', DATE '2026-12-05', false, 'hol', 2),
('v3-registered-mail', 'Registered Mail Fee', 20.9, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Registered Mail fee with $0 declared value, $20.90)', DATE '2026-12-05', false, 'hol', 2),
('v3-media-mail-1-lb', 'Media Mail (1 lb)', 4.39, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Media Mail retail, 1 lb, $4.39)', DATE '2026-12-05', false, 'hol', 2),
('v3-small-flat-rate-box', 'Small Flat Rate Box', 14.65, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Priority Mail Small Flat Rate Box, $14.65)', DATE '2026-12-05', false, 'hol', 2),
('v3-legal-flat-rate-envelope', 'Legal Flat Rate Env.', 14.25, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Priority Mail Legal Flat Rate Envelope, $14.25)', DATE '2026-12-05', false, 'hol', 2),
('v3-padded-flat-rate-envelope', 'Padded Flat Rate Env.', 15.0, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Priority Mail Padded Flat Rate Envelope, $15.00)', DATE '2026-12-05', false, 'hol', 2),
('v3-medium-flat-rate-box', 'Medium Flat Rate Box', 25.8, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Priority Mail Medium Flat Rate Box, $25.80)', DATE '2026-12-05', false, 'hol', 2),
('v3-large-flat-rate-box', 'Large Flat Rate Box', 36.1, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Priority Mail Large Flat Rate Box, $36.10)', DATE '2026-12-05', false, 'hol', 2),
('v3-express-flat-rate-envelope', 'Express Flat Rate Env.', 38.25, 'pe.usps.com Notice 123 retail price list effective Oct 4 2026 (Priority Mail Express Flat Rate Envelope, $38.25)', DATE '2026-12-05', false, 'hol', 2),
('v3-senior-annual-pass', 'Senior Annual Pass', 20, 'nps.gov/planyourvisit/passes.htm America the Beautiful pass price, retrieved Dec 5 2026 (Senior Annual Pass $20.00)', DATE '2026-12-05', false, 'hol', 2),
('v3-senior-lifetime-pass', 'Senior Lifetime Pass', 80, 'nps.gov/planyourvisit/passes.htm America the Beautiful pass price, retrieved Dec 5 2026 (Senior Lifetime Pass $80.00)', DATE '2026-12-05', false, 'hol', 2),
('v3-nonresident-park-pass', 'Non-Resident Park Pass', 250, 'nps.gov/planyourvisit/passes.htm America the Beautiful pass price, retrieved Dec 5 2026 (Non-Resident Annual Pass $250.00)', DATE '2026-12-05', false, 'hol', 2),
('v3-copyright-registration', 'Copyright Registration', 65, 'copyright.gov/about/fees.html Standard Application fee $65 (fees current until Jan 5 2027), retrieved Dec 5 2026', DATE '2026-12-05', false, 'hol', 2)
on conflict (id) do update
  set name = excluded.name,
      price = excluded.price,
      listing = excluded.listing,
      checked_on = excluded.checked_on;

do $$
declare n int;
begin
  select count(*) into n from showdown.items
   where pool = 'hol' and hol_weight > 0 and not active and id in ('v3-postcard-stamp', 'v3-large-envelope-stamp', 'v3-square-envelope-stamp', 'v3-money-order', 'v3-certified-mail', 'v3-return-receipt', 'v3-certificate-of-mailing', 'v3-registered-mail', 'v3-media-mail-1-lb', 'v3-small-flat-rate-box', 'v3-legal-flat-rate-envelope', 'v3-padded-flat-rate-envelope', 'v3-medium-flat-rate-box', 'v3-large-flat-rate-box', 'v3-express-flat-rate-envelope', 'v3-senior-annual-pass', 'v3-senior-lifetime-pass', 'v3-nonresident-park-pass', 'v3-copyright-registration');
  if n <> 19 then raise exception 'hol_extra3_items: expected 19 Higher or Lower rows, found %', n; end if;
end $$;
