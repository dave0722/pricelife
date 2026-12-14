-- ROAD EXTRA2 ITEMS for server scoring (NOT APPLIED).
-- 30 Practice extras from itemsRoadExtra2.ts. Insert as pool=price, active=true, hol_weight=0
-- so road.submit can resolve prices and HOL will not pick them. Do NOT insert showdown.item_choices,
-- and do not change daily-ladder slots. Do not apply until approved. Idempotent.
insert into showdown.items (id, name, price, listing, checked_on, active, pool, hol_weight)
values
('v3-honeycrisp-apples-lb', 'Honeycrisp Apples (lb)', 1.86, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Honeycrisp, per lb, 2,558 ads, $1.86)', DATE '2026-12-05', true, 'price', 0),
('v3-fuji-apples-lb', 'Fuji Apples (lb)', 1.72, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Fuji, per lb, 2,574 ads, $1.72)', DATE '2026-12-05', true, 'price', 0),
('v3-gala-apples-lb', 'Gala Apples (lb)', 1.49, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Gala/Royal Gala, per lb, 1,900 ads, $1.49)', DATE '2026-12-05', true, 'price', 0),
('v3-cosmic-crisp-apples-lb', 'Cosmic Crisp (lb)', 2.04, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (COSMIC CRISP, per lb, 2,001 ads, $2.04)', DATE '2026-12-05', true, 'price', 0),
('v3-3-lb-granny-smith', 'Granny Smith 3-lb Bag', 3.11, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Granny Smith, 3 lb bag, 2,835 ads, $3.11)', DATE '2026-12-05', true, 'price', 0),
('v3-white-grapes-lb', 'White Grapes (lb)', 2.96, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (white seedless type, per lb, 3,261 ads, $2.96)', DATE '2026-12-05', true, 'price', 0),
('v3-4-lb-navel-oranges', '4-lb Navel Oranges', 3.54, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Navel, 4 lb bag, 4,616 ads, $3.54)', DATE '2026-12-05', true, 'price', 0),
('v3-navel-orange', 'Navel Orange', 0.93, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Navel, each, 1,785 ads, $0.93)', DATE '2026-12-05', true, 'price', 0),
('v3-2-lb-lemons', '2-lb Bag of Lemons', 3.44, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (2 lb bag, 1,752 ads, $3.44)', DATE '2026-12-05', true, 'price', 0),
('v3-2-lb-limes', '2-lb Bag of Limes', 3.73, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (2 pound bags, 1,680 ads, $3.73)', DATE '2026-12-05', true, 'price', 0),
('v3-dekopon-lb', 'Dekopon (lb)', 3.79, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Dekopon/Shiranui, per lb, 1,195 ads, $3.79)', DATE '2026-12-05', true, 'price', 0),
('v3-2-lb-satsumas', '2-lb Satsumas', 3.11, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (2 lb bag, 1,536 ads, $3.11)', DATE '2026-12-05', true, 'price', 0),
('v3-bosc-pears-lb', 'Bosc Pears (lb)', 1.85, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Bosc, per lb, 3,243 ads, $1.85)', DATE '2026-12-05', true, 'price', 0),
('v3-garden-cucumber', 'Garden Cucumber', 0.71, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (cucumber, each, 4,050 ads, $0.71)', DATE '2026-12-05', true, 'price', 0),
('v3-5-lb-russet-potatoes', '5-lb Russet Potatoes', 3.49, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Russet, 5 lb bag, 4,197 ads, $3.49)', DATE '2026-12-05', true, 'price', 0),
('v3-5-lb-red-potatoes', '5-lb Red Potatoes', 4.97, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (round red, 5 lb bag, 2,904 ads, $4.97)', DATE '2026-12-05', true, 'price', 0),
('v3-5-lb-yellow-potatoes', '5-lb Yellow Potatoes', 3.78, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (yellow type, 5 lb bag, 3,282 ads, $3.78)', DATE '2026-12-05', true, 'price', 0),
('v3-3-lb-yellow-onions', '3-lb Yellow Onions', 3.28, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (yellow, 3 lb bag, 2,809 ads, $3.28)', DATE '2026-12-05', true, 'price', 0),
('v3-white-onions-lb', 'White Onions (lb)', 1.16, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (white, per lb, 2,488 ads, $1.16)', DATE '2026-12-05', true, 'price', 0),
('v3-broccoli-bunch', 'Broccoli Bunch', 3, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (per bunch, 1,907 ads, $3.00)', DATE '2026-12-05', true, 'price', 0),
('v3-cremini-mushrooms-8-oz', 'Cremini Mushrooms', 2.47, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (cremini, 8 oz package, 1,650 ads, $2.47)', DATE '2026-12-05', true, 'price', 0),
('v3-green-bell-pepper', 'Green Bell Pepper', 0.92, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (green bell type, each, 2,765 ads, $0.92)', DATE '2026-12-05', true, 'price', 0),
('v3-romaine-hearts-3', 'Romaine Hearts', 3.02, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (romaine hearts, 3 count, 1,132 ads, $3.02)', DATE '2026-12-05', true, 'price', 0),
('v3-vine-tomatoes-lb', 'Vine Tomatoes (lb)', 2.49, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (vine ripes, per lb, 1,195 ads, $2.49)', DATE '2026-12-05', true, 'price', 0),
('v3-honey-16-oz', '16-oz Honey', 7.37, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (16 oz, 2,074 ads, $7.37)', DATE '2026-12-05', true, 'price', 0),
('v3-head-of-cauliflower', 'Head of Cauliflower', 3.04, 'ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (each, 776 ads, $3.04)', DATE '2026-12-05', true, 'price', 0),
('v3-pound-of-dried-beans', 'Pound of Dried Beans', 1.68, 'bls.gov Oct 2026 avg (dried, any type, all sizes, APU0000714233, $1.680/lb)', DATE '2026-12-05', true, 'price', 0),
('v3-chicken-legs-lb', 'Chicken Legs (lb)', 1.75, 'bls.gov Oct 2026 avg (bone-in, APU0000706212, $1.747/lb)', DATE '2026-12-05', true, 'price', 0),
('v3-sirloin-steak-lb', 'Sirloin Steak (lb)', 13.85, 'bls.gov Oct 2026 avg (USDA Choice boneless, APU0000703613, $13.848/lb)', DATE '2026-12-05', true, 'price', 0),
('v3-whole-wheat-bread-lb', 'Whole Wheat Bread (lb)', 2.81, 'bls.gov May 2026 avg (latest published; whole wheat pan, APU0000702212, $2.814/lb)', DATE '2026-12-05', true, 'price', 0)
on conflict (id) do update set
  name = excluded.name,
  price = excluded.price,
  listing = excluded.listing,
  checked_on = excluded.checked_on,
  active = excluded.active,
  pool = excluded.pool,
  hol_weight = excluded.hol_weight;
