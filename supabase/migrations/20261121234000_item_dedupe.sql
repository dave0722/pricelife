-- Nov 21 2026 (David, 9:38 PM): "All the cars have to be accurate and different. No repeating items for different prices."
-- Six Higher-or-Lower exotics were the same sale as a v3 item at a slightly different price. Each pair is merged into
-- the v3 item (exact auction price + named source); the exotic copy leaves the draw (hol_weight 0, already inactive),
-- and the v3 item is drawn like an exotic (hol_weight 4). Nothing is deleted (old rounds keep their rows). Idempotent.
-- Needs 20261121210000_showdown_higher_lower.sql (hol_weight column) first.
-- Near-duplicates (parent review 10:05 PM): six catalog items were the same kind of thing as another item at a different price
-- (arcade cabinet x2, Mario cartridge x2, gold ounce = gold coin, silver ounce = silver dollar, record jersey x2, record team sale x2).
-- Each is replaced in place (same Daily slot) by a different, sourced item; the old row is deactivated, never deleted.
insert into showdown.items (id, name, price, listing, seller, url, checked_on, active) values
  ('v3-megalodon-tooth', 'Megalodon Tooth', 300, 'Megalodon Tooth', 'fossilera.com buyers guide: 5 to 5.5 inch commercial-grade megalodon tooth $200-400', null, '2026-11-21', true),
  ('v3-apple-1-computer', 'Apple-1 Computer', 905000, 'Apple-1 Computer', 'bonhams.com / Reuters: 1976 Apple-1 sold for $905,000, Bonhams New York, Oct 22 2014', null, '2026-11-21', true),
  ('v3-cartier-love-bracelet', 'Cartier Love Bracelet', 7950, 'Cartier Love Bracelet', 'cartier.com US list price, classic 18K yellow gold LOVE bracelet (read Nov 16 2026, thecaratcut.com)', null, '2026-11-21', true),
  ('v3-box-of-chocolates', 'Box of Chocolates', 40, 'Box of Chocolates', 'godiva.com: Assorted Chocolate Gold Gift Box, 19 pc, $40 (Nov 2026)', null, '2026-11-21', true),
  ('v3-record-sword', 'Record Sword', 17400000, 'Record Sword', 'bonhams.com / CNN: Tipu Sultan''s bedchamber sword sold for GBP 14,080,900 (about $17.4M), Bonhams London, May 23 2023', null, '2026-11-21', true),
  ('v3-casino-resort', 'Vegas Casino Resort', 4300000000, 'Vegas Casino Resort', 'rwlasvegas.com fact sheet / Bloomberg: Resorts World Las Vegas cost $4.3B, opened Jun 24 2021', null, '2026-11-21', true)
on conflict (id) do update set name = excluded.name, price = excluded.price, listing = excluded.listing, seller = excluded.seller, url = excluded.url, checked_on = excluded.checked_on, active = true;
update showdown.items set hol_weight = 3 where id in ('v3-megalodon-tooth', 'v3-apple-1-computer', 'v3-cartier-love-bracelet', 'v3-box-of-chocolates', 'v3-record-sword', 'v3-casino-resort');
update showdown.items set active = false, hol_weight = 0 where id in ('v3-vintage-arcade-game', 'v3-record-nes-game', 'v3-ounce-of-gold', 'v3-ounce-of-silver', 'v3-record-nba-jersey', 'v3-record-nfl-team-sale');
update showdown.items set seller = 'apnews.com: T. rex ''Gus'' sold for $50.1M, Sotheby''s New York, Jul 14 2026' where id = 'v3-t-rex-skeleton';
update showdown.items set name = 'Da Vinci Painting', price = 450312500, listing = 'Da Vinci Painting', seller = 'christies.com: Salvator Mundi sold for $450,312,500, Christie''s New York, Nov 15 2017', checked_on = '2026-11-21', hol_weight = 4 where id = 'v3-record-painting';
update showdown.items set name = '1955 Mercedes Coupe', price = 143000000, listing = '1955 Mercedes Coupe', seller = 'rmsothebys.com: 300 SLR Uhlenhaut Coupe sold for EUR 135M (about $143M, CNBC), May 5 2022', checked_on = '2026-11-21', hol_weight = 4 where id = 'v3-record-car-sale';
update showdown.items set name = '59-Carat Pink Diamond', price = 71200000, listing = '59-Carat Pink Diamond', seller = 'guinnessworldrecords.com / AP: CTF Pink Star sold for $71.2M, Sotheby''s Hong Kong, Apr 4 2017', checked_on = '2026-11-21', hol_weight = 4 where id = 'v3-record-pink-diamond';
update showdown.items set name = '1962 Ferrari Race Car', price = 51705000, listing = '1962 Ferrari Race Car', seller = 'sothebys.com / hagerty.com: 1962 Ferrari 330 LM / 250 GTO sold for $51.7M, RM Sotheby''s New York, Nov 13 2023', checked_on = '2026-11-21', hol_weight = 4 where id = 'v3-record-race-car';
update showdown.items set name = 'Stegosaurus Skeleton', price = 44600000, listing = 'Stegosaurus Skeleton', seller = 'sothebys.com / BBC: Stegosaurus ''Apex'' sold for $44.6M, Sotheby''s New York, Jul 17 2024', checked_on = '2026-11-21', hol_weight = 4 where id = 'v3-stegosaurus-skeleton';
update showdown.items set name = 'Trip to Space Station', price = 70000000, listing = 'Trip to Space Station', seller = 'businessinsider.com (Jun 2025): Axiom Space ISS seat about $70M', checked_on = '2026-11-21', hol_weight = 4 where id = 'v3-trip-to-space-station';
insert into showdown.item_choices (item_id, variant, options, correct_index) values
  ('v3-record-painting', 0, '{518100000,492000000,450312500,187600000,432400000,468500000}', 2),
  ('v3-record-painting', 1, '{550300000,484200000,450312500,199200000,527600000,587100000}', 2),
  ('v3-record-painting', 2, '{400000000,420500000,876800000,473600000,494500000,450312500}', 5),
  ('v3-record-painting', 3, '{435700000,817400000,450312500,480000000,381400000,410900000}', 2),
  ('v3-record-painting', 4, '{959100000,580100000,508100000,544900000,466000000,450312500}', 5),
  ('v3-record-painting', 5, '{450312500,360900000,343000000,388200000,413100000,725600000}', 0),
  ('v3-record-painting', 6, '{513400000,824200000,394700000,430800000,482600000,450312500}', 5),
  ('v3-record-painting', 7, '{144400000,450312500,337000000,424800000,365200000,389100000}', 1),
  ('v3-record-car-sale', 0, '{114000000,118000000,143000000,137000000,129000000,49000000}', 2),
  ('v3-record-car-sale', 1, '{129000000,138000000,150000000,53100000,158000000,143000000}', 5),
  ('v3-record-car-sale', 2, '{127000000,162000000,60500000,143000000,138000000,154000000}', 3),
  ('v3-record-car-sale', 3, '{130000000,137000000,148000000,143000000,261000000,124000000}', 3),
  ('v3-record-car-sale', 4, '{143000000,125000000,57300000,167000000,135000000,156000000}', 0),
  ('v3-record-car-sale', 5, '{155000000,51700000,128000000,143000000,124000000,134000000}', 3),
  ('v3-record-car-sale', 6, '{153000000,190000000,166000000,325000000,143000000,177000000}', 4),
  ('v3-record-car-sale', 7, '{173000000,143000000,160000000,133000000,269000000,151000000}', 1),
  ('v3-record-pink-diamond', 0, '{94400000,80000000,31600000,86600000,74100000,71200000}', 5),
  ('v3-record-pink-diamond', 1, '{71200000,82600000,77700000,26700000,62500000,65400000}', 0),
  ('v3-record-pink-diamond', 2, '{71200000,76900000,56900000,120000000,61700000,66400000}', 0),
  ('v3-record-pink-diamond', 3, '{59400000,57200000,26300000,62800000,65700000,71200000}', 5),
  ('v3-record-pink-diamond', 4, '{124000000,59200000,63600000,74300000,71200000,66000000}', 4),
  ('v3-record-pink-diamond', 5, '{137000000,86400000,78700000,71200000,74000000,82600000}', 3),
  ('v3-record-pink-diamond', 6, '{89100000,93700000,77500000,82900000,30600000,71200000}', 5),
  ('v3-record-pink-diamond', 7, '{65300000,74100000,68300000,71200000,131000000,61800000}', 3),
  ('v3-record-race-car', 0, '{58270000,51705000,60430000,53290000,49050000,21380000}', 1),
  ('v3-record-race-car', 1, '{53700000,59710000,104700000,47900000,51705000,55420000}', 4),
  ('v3-record-race-car', 2, '{44630000,42050000,48600000,16760000,38470000,51705000}', 5),
  ('v3-record-race-car', 3, '{45350000,53440000,51705000,92200000,57290000,49180000}', 2),
  ('v3-record-race-car', 4, '{51705000,40220000,42660000,91390000,48750000,44920000}', 0),
  ('v3-record-race-car', 5, '{44740000,19690000,41750000,51705000,43070000,47860000}', 3),
  ('v3-record-race-car', 6, '{51705000,40440000,44870000,47600000,82720000,42240000}', 0),
  ('v3-record-race-car', 7, '{59610000,44760000,98460000,51705000,56440000,48260000}', 3),
  ('v3-stegosaurus-skeleton', 0, '{51100000,46800000,97900000,54100000,58900000,44600000}', 5),
  ('v3-stegosaurus-skeleton', 1, '{38300000,82500000,51900000,40900000,44600000,48500000}', 4),
  ('v3-stegosaurus-skeleton', 2, '{54300000,46200000,44600000,52100000,95100000,49600000}', 2),
  ('v3-stegosaurus-skeleton', 3, '{51400000,48300000,55600000,44600000,59100000,20100000}', 3),
  ('v3-stegosaurus-skeleton', 4, '{47900000,44600000,19500000,51900000,50100000,43100000}', 1),
  ('v3-stegosaurus-skeleton', 5, '{48100000,41300000,54700000,91100000,44600000,52200000}', 4),
  ('v3-stegosaurus-skeleton', 6, '{44600000,40300000,48100000,42800000,52600000,88600000}', 0),
  ('v3-stegosaurus-skeleton', 7, '{44600000,42600000,41100000,76300000,39100000,37100000}', 0),
  ('v3-trip-to-space-station', 0, '{75000000,90000000,70000000,82000000,32000000,80000000}', 2),
  ('v3-trip-to-space-station', 1, '{75000000,30000000,70000000,85000000,90000000,82000000}', 2),
  ('v3-trip-to-space-station', 2, '{58000000,70000000,27000000,60000000,67000000,75000000}', 1),
  ('v3-trip-to-space-station', 3, '{70000000,64000000,72000000,30000000,60000000,66000000}', 0),
  ('v3-trip-to-space-station', 4, '{137000000,65000000,70000000,80000000,60000000,75000000}', 2),
  ('v3-trip-to-space-station', 5, '{72000000,84000000,75000000,70000000,30000000,64000000}', 3),
  ('v3-trip-to-space-station', 6, '{80000000,65000000,134000000,73000000,70000000,60000000}', 4),
  ('v3-trip-to-space-station', 7, '{136000000,68000000,70000000,58000000,75000000,60000000}', 2),
  ('v3-megalodon-tooth', 0, '{280,350,300,320,340,110}', 2),
  ('v3-megalodon-tooth', 1, '{260,100,230,290,250,300}', 5),
  ('v3-megalodon-tooth', 2, '{370,330,340,400,300,120}', 4),
  ('v3-megalodon-tooth', 3, '{290,340,114,270,300,310}', 4),
  ('v3-megalodon-tooth', 4, '{300,100,260,320,280,250}', 0),
  ('v3-megalodon-tooth', 5, '{280,340,310,600,370,300}', 5),
  ('v3-megalodon-tooth', 6, '{330,360,310,400,300,700}', 4),
  ('v3-megalodon-tooth', 7, '{330,280,600,300,310,340}', 3),
  ('v3-apple-1-computer', 0, '{1060000,1160000,905000,2000000,990000,1240000}', 2),
  ('v3-apple-1-computer', 1, '{759000,331000,796000,829000,905000,964000}', 4),
  ('v3-apple-1-computer', 2, '{1010000,1090000,354000,958000,843000,905000}', 5),
  ('v3-apple-1-computer', 3, '{905000,946000,1070000,1030000,2070000,1170000}', 0),
  ('v3-apple-1-computer', 4, '{1070000,905000,973000,1010000,1120000,431000}', 1),
  ('v3-apple-1-computer', 5, '{1140000,985000,1050000,1190000,905000,1930000}', 4),
  ('v3-apple-1-computer', 6, '{1090000,1170000,1020000,956000,905000,398000}', 4),
  ('v3-apple-1-computer', 7, '{846000,966000,351000,744000,785000,905000}', 5),
  ('v3-cartier-love-bracelet', 0, '{7630,13000,7320,6820,8320,7950}', 5),
  ('v3-cartier-love-bracelet', 1, '{6250,12800,7160,7690,7950,6650}', 4),
  ('v3-cartier-love-bracelet', 2, '{8340,7950,3730,9450,9910,8890}', 1),
  ('v3-cartier-love-bracelet', 3, '{6970,6460,6000,13300,7950,7620}', 4),
  ('v3-cartier-love-bracelet', 4, '{3070,8980,8220,7950,7700,7180}', 3),
  ('v3-cartier-love-bracelet', 5, '{3070,8970,8400,9790,7370,7950}', 5),
  ('v3-cartier-love-bracelet', 6, '{9940,8560,17100,7310,7950,9260}', 4),
  ('v3-cartier-love-bracelet', 7, '{9110,7950,7470,8760,8370,3290}', 1),
  ('v3-box-of-chocolates', 0, '{40,14,34,37,32,42}', 0),
  ('v3-box-of-chocolates', 1, '{45,70,37,39,41,40}', 5),
  ('v3-box-of-chocolates', 2, '{70,40,33,38,30,35}', 1),
  ('v3-box-of-chocolates', 3, '{40,45,17.45,37,41,50}', 0),
  ('v3-box-of-chocolates', 4, '{12,30,40,33,38,35}', 2),
  ('v3-box-of-chocolates', 5, '{40,45,38,17,42,50}', 0),
  ('v3-box-of-chocolates', 6, '{45,50,16.34,47,40,41}', 4),
  ('v3-box-of-chocolates', 7, '{40,34,37,43,35,16}', 0),
  ('v3-record-sword', 0, '{19800000,18400000,6880000,17400000,16100000,19000000}', 3),
  ('v3-record-sword', 1, '{33400000,14900000,19000000,17400000,15900000,20400000}', 3),
  ('v3-record-sword', 2, '{35900000,17400000,18300000,20900000,20100000,19400000}', 1),
  ('v3-record-sword', 3, '{16300000,17400000,6770000,15800000,16800000,14500000}', 1),
  ('v3-record-sword', 4, '{14900000,18800000,16800000,32600000,17400000,15500000}', 4),
  ('v3-record-sword', 5, '{17400000,16300000,15100000,13900000,13400000,31000000}', 0),
  ('v3-record-sword', 6, '{6960000,17400000,15500000,16200000,18600000,19500000}', 1),
  ('v3-record-sword', 7, '{18800000,15400000,17400000,16900000,15900000,31400000}', 2),
  ('v3-casino-resort', 0, '{4300000000,4600000000,4000000000,3800000000,3600000000,8100000000}', 0),
  ('v3-casino-resort', 1, '{1540000000,3800000000,3400000000,4100000000,3700000000,4300000000}', 5),
  ('v3-casino-resort', 2, '{4300000000,4800000000,5100000000,9500000000,4500000000,5500000000}', 0),
  ('v3-casino-resort', 3, '{4300000000,5100000000,4800000000,1650000000,4000000000,4600000000}', 0),
  ('v3-casino-resort', 4, '{4000000000,4700000000,5000000000,4300000000,5400000000,1900000000}', 3),
  ('v3-casino-resort', 5, '{5100000000,5400000000,4300000000,4000000000,8800000000,4600000000}', 2),
  ('v3-casino-resort', 6, '{5100000000,5600000000,4300000000,4900000000,4600000000,8900000000}', 2),
  ('v3-casino-resort', 7, '{4500000000,1840000000,4300000000,4800000000,4100000000,3900000000}', 2)
on conflict (item_id, variant) do update set options = excluded.options, correct_index = excluded.correct_index;
-- Exotic copies out of the draw: the six merged sales above, plus four exotics that repeat a catalog item at another price
-- (T. rex Sue = T. rex Skeleton, Honus Wagner card = Record Baseball Card, first New Shepard seat = Space Flight Seat, Lanai = Private Island).
update showdown.items set active = false, hol_weight = 0 where id in ('hol-salvator-mundi', 'hol-uhlenhaut-coupe', 'hol-pink-star', 'hol-iss-seat', 'hol-ferrari-gto', 'hol-stegosaurus', 'hol-sue-trex', 'hol-honus-wagner', 'hol-first-space-seat', 'hol-hawaiian-island');
