#!/usr/bin/env python3
"""Generates src/game/itemsRoadExtra2.ts + supabase/migrations/20261206230000_road_extra2_items.sql (NOT applied) + src/ui/itemImagesExtra2.ts.
Inputs (re-fetch to regenerate): /tmp/pricesrc/{usda_rows.json,usda_org.json,bls_official.json} from the official BLS API / USDA AMS FVWRETAIL Dec 4 2026 PDF."""
import json, re, sys, os
R='/workspace/wt-world-polish'
usda=json.load(open('/tmp/pricesrc/usda_rows.json')); org=json.load(open('/tmp/pricesrc/usda_org.json'))
bls={s:(y,m,v) for s,y,m,v in json.load(open('/tmp/pricesrc/bls_official.json'))}
inv=json.load(open('/tmp/item_inventory.json')); have_names=set(re.sub(r'[^a-z0-9]','',n) for n in inv['names']); have_ids=set(inv['ids'])
RPT="ams.usda.gov FVWRETAIL Fri Dec 4 2026 (ads 11/28-12/10 2026) national "
AP="apple.com/shop/buy-%s all-models page, official US starting price $%s, retrieved Dec 5 2026 "
def U(rows,c,v,u):
    for r in rows:
        if r['commodity']==c and r['variety'].strip()==v and r['unit']==u: return r
    raise SystemExit(f'USDA row missing: {c}|{v}|{u}')
items=[]
def add(id_,name,img,price,basis,cat):
    items.append((id_,name,img,round(price,2),basis,cat))
def conv(id_,name,img,c,v,u,desc,cat='everyday'):
    r=U(usda,c,v,u); add(id_,name,img,r['price'],f"{RPT}conventional wtd avg ({desc}, {u}, {r['ads']:,} ads, ${r['price']:.2f})",cat)
def orgc(id_,name,img,c,v,u,desc,cat='everyday'):
    r=U(org,c,v,u); add(id_,name,img,r['price'],f"{RPT}organic wtd avg ({desc}, {u}, {r['ads']:,} ads, ${r['price']:.2f})",cat)
MON={'Oct':'October','May':'May','Sep':'September','Jul':'July'}
def b(id_,name,img,sid,desc,unit,mult=1,cat='everyday',label=None):
    y,m,v=bls[sid]; p=v*mult
    add(id_,name,img,p,f"bls.gov {m[:3]} {y} avg ({desc}, {sid}, ${v:.3f}{unit})"+(" "+label if label else ''),cat)
# ---- BLS (official API, Oct 2026 unless noted)
b('v3-pound-of-ground-chuck','Pound of Ground Chuck','x2_cut_of_meat','APU0000703111','ground chuck 100% beef','/lb')
b('v3-lean-ground-beef-lb','Lean Ground Beef (lb)','x2_cut_of_meat','APU0000703113','lean and extra lean','/lb')
b('v3-pound-of-chuck-roast','Pound of Chuck Roast','x2_meat_on_bone','APU0000703213','USDA Choice boneless','/lb')
b('v3-pound-of-round-roast','Pound of Round Roast','x2_meat_on_bone','APU0000703311','USDA Choice boneless','/lb')
b('v3-pound-of-stew-beef','Pound of Stew Beef','x2_cut_of_meat','APU0000703432','boneless beef for stew','/lb')
b('v3-pound-of-round-steak','Pound of Round Steak','x2_cut_of_meat','APU0000703511','USDA Choice boneless','/lb')
b('v3-pound-of-sirloin-steak','Pound of Sirloin Steak','x2_cut_of_meat','APU0000703613','USDA Choice boneless','/lb')
b('v3-pound-of-beef-steak','Pound of Beef Steak','x2_cut_of_meat','APU0000FC3101','all uncooked beef steaks','/lb')
b('v3-chicken-legs-lb','Chicken Legs (lb)','x2_poultry_leg','APU0000706212','bone-in','/lb')
b('v3-pound-of-pork-chops-all','Pound of Pork Chops (All)','x2_meat_on_bone','APU0000FD3101','all pork chops','/lb')
b('v3-boneless-pork-chops-lb','Boneless Pork Chops (lb)','x2_meat_on_bone','APU0000704212','boneless','/lb')
b('v3-pound-of-whole-wheat-bread','Whole Wheat Bread (lb)','x2_bread','APU0000702212','pan, per lb; latest published','/lb')
b('v3-half-gallon-ice-cream','Half Gallon of Ice Cream','x2_ice_cream','APU0000710411','prepackaged regular, 1/2 gal','')
b('v3-gallon-of-lowfat-milk','Gallon of Low-Fat Milk','x2_glass_of_milk','APU0000FJ1101','fresh low-fat/reduced-fat/skim','/gal')
b('v3-pound-of-lemons','Pound of Lemons','x2_lemon','APU0000711412','per lb','/lb')
b('v3-pound-of-grapefruit','Pound of Grapefruit','x2_tangerine','APU0000711411','per lb; latest published','/lb')
b('v3-pound-of-romaine','Pound of Romaine','x2_leafy_green','APU0000FL2101','romaine lettuce','/lb')
b('v3-can-of-corn-lb','Canned Corn (lb)','x2_canned_food','APU0000714221','any style, all sizes; latest published','/lb')
b('v3-pound-of-dried-beans','Pound of Dried Beans','x2_beans','APU0000714233','any type','/lb')
b('v3-pint-of-beer','Pint of Beer','x2_beer_mug','APU0000720111','malt beverages, per 16 fl oz','/16 oz')
b('v3-can-of-soda','Can of Soda','x2_cup_with_straw','APU0000FN1102','12 pk 12 oz cans, per 12 oz','/12 oz')
b('v3-two-liter-soda','2-Liter Soda','x2_cup_with_straw','APU0000FN1101','all soft drinks, per 2 liters','')
b('v3-liter-of-wine','Liter of Wine','x2_wine_glass','APU0000720311','red and white table wine, per liter','/L')
b('v3-gallon-of-midgrade-gas','Gallon of Midgrade Gas','x2_fuel_pump','APU000074715','midgrade unleaded','/gal')
b('v3-gallon-of-premium-gas','Gallon of Premium Gas','x2_fuel_pump','APU000074716','premium unleaded','/gal')
b('v3-pound-of-ham-all','Pound of Ham (All)','x2_meat_on_bone','APU0000FD2101','all ham excl. canned and luncheon slices','/lb')
# ---- USDA conventional
for c,v,nm,sl,img,u in [
 ('Apples','Fuji','Fuji Apples (lb)','fuji-apples-lb','x2_red_apple','per lb'),
 ('Apples','Gala/Royal Gala','Gala Apples (lb)','gala-apples-lb','x2_red_apple','per lb'),
 ('Apples','Honeycrisp','Honeycrisp Apples (lb)','honeycrisp-apples-lb','x2_red_apple','per lb'),
 ('Apples','COSMIC CRISP','Cosmic Crisp Apples (lb)','cosmic-crisp-apples-lb','x2_red_apple','per lb'),
 ('Apples','Pink Lady/Cripps Pink','Pink Lady Apples (lb)','pink-lady-apples-lb','x2_red_apple','per lb'),
 ('Apples','Red Delicious','Red Delicious Apples (lb)','red-delicious-apples-lb','x2_red_apple','per lb'),
 ('Apples','McIntosh','McIntosh Apples (lb)','mcintosh-apples-lb','x2_red_apple','per lb'),
 ('Apples','Golden Delicious','Golden Delicious (lb)','golden-delicious-lb','x2_green_apple','per lb'),
 ('Apples','Granny Smith','Granny Smith 3-lb Bag','granny-smith-3lb-bag','x2_green_apple','3 lb bag'),
 ('Apples','Gala/Royal Gala','Gala Apples 3-lb Bag','gala-apples-3lb-bag','x2_red_apple','3 lb bag'),
 ('Pears','Bartlett','Bartlett Pears (lb)','bartlett-pears-lb','x2_pear','per lb'),
 ('Pears','Bosc','Bosc Pears (lb)','bosc-pears-lb','x2_pear','per lb'),
 ('Pears',"D'Anjou","D'Anjou Pears (lb)",'danjou-pears-lb','x2_pear','per lb'),
 ('Oranges','Navel','Navel Oranges 4-lb Bag','navel-oranges-4lb-bag','x2_tangerine','4 lb bag'),
 ('Oranges','Navel','Navel Orange (each)','navel-orange-each','x2_tangerine','each'),
 ('Oranges','Navel, Cara Cara','Cara Cara Orange','cara-cara-orange','x2_tangerine','each'),
 ('Tangerines/Mandarins','','Mandarins 3-lb Bag','mandarins-3lb-bag','x2_tangerine','3 lb bag'),
 ('Satsumas','','Satsumas 2-lb Bag','satsumas-2lb-bag','x2_tangerine','2 lb bag'),
 ('Dekopon (Shiranui)','','Dekopon (lb)','dekopon-lb','x2_tangerine','per lb'),
 ('Grapes','Black Seedless','Black Seedless Grapes (lb)','black-seedless-grapes-lb','x2_grapes','per lb'),
 ('Grapes','White Seedless Type','White Seedless Grapes (lb)','white-seedless-grapes-lb','x2_grapes','per lb'),
 ('Blueberries','','Blueberries 18 oz','blueberries-18-oz','x2_blueberries','18 oz package'),
 ('Limes','','Limes 2-lb Bag','limes-2lb-bag','x2_lime','2 pound bags'),
 ('Lemons','','Lemons 2-lb Bag','lemons-2lb-bag','x2_lemon','2 lb bag'),
 ('Avocados','Hass','Hass Avocados (4)','hass-avocados-4','x2_avocado','4 count mesh'),
 ('Potatoes','RUSSET','Russet Potatoes 5 lb','russet-potatoes-5lb','x2_potato','5 lb bag'),
 ('Potatoes','RUSSET','Russet Potatoes 10 lb','russet-potatoes-10lb','x2_potato','10 lb bag'),
 ('Potatoes','YELLOW TYPE','Yellow Potatoes 5 lb','yellow-potatoes-5lb','x2_potato','5 lb bag'),
 ('Potatoes','ROUND RED','Red Potatoes 5 lb','red-potatoes-5lb','x2_potato','5 lb bag'),
 ('Potatoes','FINGERLING','Fingerling Potatoes','fingerling-potatoes-24-oz','x2_potato','24 oz bag'),
 ('Sweet Potatoes','','Sweet Potatoes (lb)','sweet-potatoes-lb','x2_sweet_potato','per lb'),
 ('Sweet Potatoes','','Sweet Potatoes 3-lb Bag','sweet-potatoes-3lb-bag','x2_sweet_potato','3 lb bag'),
 ('Onions, Dry','YELLOW','Yellow Onions 3-lb Bag','yellow-onions-3lb-bag','x2_onion','3 lb bag'),
 ('Onions, Dry','YELLOW MARKED SWEET','Sweet Onions (lb)','sweet-onions-lb','x2_onion','per lb'),
 ('Onions, Dry','RED','Red Onions (lb)','red-onions-lb','x2_onion','per lb'),
 ('Squash','Spaghetti','Spaghetti Squash (lb)','spaghetti-squash-lb','x2_pumpkin','per lb'),
 ('Squash','Acorn','Acorn Squash (lb)','acorn-squash-lb','x2_pumpkin','per lb'),
 ('Squash','Kabocha','Kabocha Squash (lb)','kabocha-squash-lb','x2_pumpkin','per lb'),
 ('Squash','Yellow Crookneck/Straightneck','Yellow Squash (lb)','yellow-squash-lb','x2_cucumber','per lb'),
 ('Cabbage','RED TYPE','Red Cabbage (lb)','red-cabbage-lb','x2_leafy_green','per lb'),
 ('Broccoli','','Broccoli Bunch','broccoli-bunch','x2_broccoli','per bunch'),
 ('Cauliflower','','Cauliflower (each)','cauliflower-each','x2_broccoli','each'),
 ('Cucumbers','LONG SEEDLESS - Greenhouse','English Cucumber','english-cucumber','x2_cucumber','each'),
 ('Lettuce','Romaine (Hearts)','Romaine Hearts (3)','romaine-hearts-3','x2_leafy_green','3 count'),
 ('Salad (Mixed Types)','5-','Salad Mix 5-9 oz','salad-mix-5-9-oz','x2_green_salad','9 oz package'),
 ('Salad (Mixed Types)','10-','Salad Mix 10-12 oz','salad-mix-10-12-oz','x2_green_salad','12 oz package'),
 ('Mushrooms','CREMINI','Cremini Mushrooms 8 oz','cremini-mushrooms-8oz','x2_mushroom','8 oz package'),
 ('Mushrooms','WHITE','White Mushrooms 8 oz','white-mushrooms-8oz','x2_mushroom','8 oz package'),
 ('Mushrooms','PORTOBELLA','Portobello Mushrooms','portobello-mushrooms-6oz','x2_mushroom','6 oz package'),
 ('Tomatoes','GRAPE TYPE','Grape Tomatoes 10 oz','grape-tomatoes-10oz','x2_tomato','10 oz package'),
 ('Tomatoes','VINE RIPES','Vine-Ripe Tomatoes (lb)','vine-ripe-tomatoes-lb','x2_tomato','per lb'),
 ('Peppers (Bell Type)','RED','Red Bell Pepper','red-bell-pepper','x2_bell_pepper','each'),
 ('Peppers (Bell Type)','GREEN','Green Bell Pepper','green-bell-pepper','x2_bell_pepper','each'),
 ('Peppers (Bell Type)','YELLOW','Yellow Bell Pepper','yellow-bell-pepper','x2_bell_pepper','each'),
 ('Mixed Mini Sweet Peppers','','Mini Sweet Peppers 1 lb','mini-sweet-peppers-1lb','x2_bell_pepper','1 lb package'),
 ('Serrano Peppers','','Serrano Peppers (lb)','serrano-peppers-lb','x2_hot_pepper','per lb'),
 ('Poblano Pepper','','Poblano Peppers (lb)','poblano-peppers-lb','x2_hot_pepper','per lb'),
 ('Carrots','','Carrots 2-lb Bag','carrots-2lb-bag','x2_carrot','2 lb bag'),
  ('Collards','','Collard Greens (lb)','collard-greens-lb','x2_leafy_green','per lb'),
 ('Bok Choy','BABY BOK CHOY','Baby Bok Choy (lb)','baby-bok-choy-lb','x2_leafy_green','per lb'),
 ('Cactus Pears','','Cactus Pears (lb)','cactus-pears-lb','x2_pear','per lb'),
 ('Apple Pears','','Apple Pears (lb)','apple-pears-lb','x2_pear','per lb'),
 ('Watermelons','Red Flesh Seedless Miniature','Mini Watermelon','mini-watermelon','x2_watermelon','each'),
 ('Hemp Seeds Shelled','','Hemp Seeds 8 oz','hemp-seeds-8-oz','x2_herb','8 oz'),
 ('Ornamentals','Tulips','Tulips (15)','tulips-15','x2_bouquet','bunched 15s'),
 ('Apples, Processed','Juice','Apple Juice (1 gal)','apple-juice-1-gal','x2_red_apple','128 oz (1 gallon)'),
 ('Clementines','','Clementines 5-lb Box','clementines-5lb','x2_tangerine','5 lb package'),
 ('Strawberries','','Strawberries 1 lb','strawberries-1lb','x2_strawberry','1 lb package'),
 ('Pineapples','','Pineapple (each)','pineapple-each','x2_pineapple','each'),
 ('Mangoes','Round Varieties','Mango (each)','mango-each','x2_mango','each'),
]:
    try: conv('v3-'+sl,nm,img,c,v,u,(c+' '+v).strip().title() if v else c)
    except SystemExit as e: print('SKIP',e)


for c,v,nm,sl,img,u in [
 ('Apples','Envy','Envy Apples (lb)','envy-apples-lb','x2_red_apple','per lb'),
 ('Apples','OPAL','Opal Apples (lb)','opal-apples-lb','x2_green_apple','per lb'),
 ('Apples','Ambrosia','Ambrosia Apples (lb)','ambrosia-apples-lb','x2_red_apple','per lb'),
 ('Apples','Braeburn','Braeburn Apples (lb)','braeburn-apples-lb','x2_red_apple','per lb'),
 ('Apples','COSMIC CRISP','Cosmic Crisp 3-lb Bag','cosmic-crisp-3lb-bag','x2_red_apple','3 lb bag'),
 ('Apples','Fuji','Fuji Apples 3-lb Bag','fuji-apples-3lb-bag','x2_red_apple','3 lb bag'),
 ('Apples','Pink Lady/Cripps Pink','Pink Lady 3-lb Bag','pink-lady-3lb-bag','x2_red_apple','3 lb bag'),
 ('Apples','Red Delicious','Red Delicious 3-lb Bag','red-delicious-3lb-bag','x2_red_apple','5 lb bag'),
 ('Oranges','Navel','Navel Oranges 8-lb Bag','navel-oranges-8lb-bag','x2_tangerine','8 lb bag'),
 ('Tangerines/Mandarins','','Mandarins 5-lb Box','mandarins-5lb-box','x2_tangerine','5 lb package'),
 ('Tangerines/Mandarins','','Mandarin (each)','mandarin-each','x2_tangerine','each'),
 ('Limes','','Lime (each)','lime-each','x2_lime','each'),
 ('Pineapples','','Pineapple (per lb)','pineapple-per-lb','x2_pineapple','per lb'),
 ('Kiwifruit','Hayward','Kiwi (each)','kiwi-each','x2_kiwi_fruit','each'),
 ('Mangoes','Yellow Varieties','Yellow Mango','yellow-mango','x2_mango','each'),
 ('Pomegranates','','Pomegranate (per lb)','pomegranate-per-lb','x2_pomegranate','per lb'),
 ('Potatoes','YELLOW TYPE','Yellow Potatoes (lb)','yellow-potatoes-lb','x2_potato','per lb'),
 ('Potatoes','RUSSET','Russet Potatoes (lb)','russet-potatoes-lb','x2_potato','per lb'),
 ('Potatoes','ROUND RED','Red Potatoes (lb)','red-potatoes-lb','x2_potato','per lb'),
 ('Onions, Dry','WHITE','White Onions (lb)','white-onions-lb','x2_onion','per lb'),
 ('Onions, Dry','RED','Red Onions 2-lb Bag','red-onions-2lb','x2_onion','2 lb bag'),
 ('Beans','ROUND GREEN TYPE','Green Beans 12 oz','green-beans-12oz','x2_beans','12 oz bag'),
 ('Brussels Sprouts','','Brussels Sprouts 12 oz','brussels-sprouts-12oz','x2_broccoli','12 oz bag'),
 ('Cauliflower','','Cauliflower (lb)','cauliflower-lb','x2_broccoli','per lb'),
 ('Eggplant','','Eggplant (each)','eggplant-each','x2_eggplant','each'),
 ('Lettuce','Green Leaf','Green Leaf Lettuce','green-leaf-lettuce','x2_leafy_green','each'),
 ('Lettuce','Romaine','Romaine Lettuce (each)','romaine-lettuce-each','x2_leafy_green','each'),
 ('Spinach','FLAT TYPE 8-','Spinach 8-10 oz','spinach-8-10oz','x2_leafy_green','10 oz package'),
 ('Cucumbers','PERSIAN - Greenhouse','Persian Cucumbers (lb)','persian-cucumbers-lb','x2_cucumber','per lb'),
 ('Carrots','','Carrots (lb)','carrots-lb','x2_carrot','per lb'),
 ('Carrots','','Carrots 1-lb Bag','carrots-1lb-bag','x2_carrot','1 lb bag'),
 ('Tomatoes','GRAPE TYPE','Grape Tomatoes 16 oz','grape-tomatoes-16oz','x2_tomato','16 oz'),
 ('Peppers (Bell Type)','ORANGE','Orange Bell Pepper','orange-bell-pepper','x2_bell_pepper','each'),
 ('Squash','Butternut','Butternut Squash','butternut-squash-lb2','x2_pumpkin','per lb'),
 ('Squash','GREY','Grey Squash (lb)','grey-squash-lb','x2_cucumber','per lb'),
 ('Squash','Buttercup','Buttercup Squash (lb)','buttercup-squash-lb','x2_pumpkin','per lb'),
 ('Cabbage','ROUND GREEN TYPE','Green Cabbage (lb)','green-cabbage-lb','x2_leafy_green','per lb'),
 ('Corn-Sweet','','Sweet Corn (each)','sweet-corn-each','x2_ear_of_corn','each'),
 ('Corn-Sweet','','Sweet Corn Tray','sweet-corn-tray','x2_ear_of_corn','trays 4-5 ears film'),
 ('Honey','','Honey 12 oz','honey-12-oz','x2_honey_pot','12 oz'),
 ('Ornamentals','Poinsettias','Poinsettia 8-inch','poinsettia-8-inch','x2_bouquet','8 Inch Pot'),
 ('Ornamentals','Poinsettias','Poinsettia 4-inch','poinsettia-4-inch','x2_bouquet','4 Inch Pot'),
 ('Hemp Seeds Shelled','','Hemp Seeds 16 oz','hemp-seeds-16-oz','x2_herb','16 oz'),
 ('Cranberries','','Cranberries 12 oz','cranberries-12-oz','x2_blueberries','12 oz bag'),
 ('Persimmons','','Persimmon (each)','persimmon-each','x2_tangerine','each'),
]:
    try: conv('v3-'+sl,nm,img,c,v,u,(c+' '+v).strip().title() if v else c)
    except SystemExit as e: print('SKIP',e)
add('v3-apple-studio-display-xdr','Studio Display XDR','x2_desktop_computer',2899,AP%('mac',2899)+"(Studio Display XDR)",'tech')
# ---- USDA organic national
for c,v,nm,sl,img,u in [
 ('Bananas','','Organic Bananas (lb)','org-bananas-lb','x2_banana','per lb'),
 ('Apples','COSMIC CRISP','Organic Cosmic Crisp (lb)','org-cosmic-crisp-lb','x2_red_apple','per lb'),
 ('Apples','Honeycrisp','Organic Honeycrisp (lb)','org-honeycrisp-lb','x2_red_apple','per lb'),
 ('Apples','Granny Smith','Organic Granny Smith (lb)','org-granny-smith-lb','x2_green_apple','per lb'),
 ('Apples','Fuji','Organic Fuji 2-lb Bag','org-fuji-2lb','x2_red_apple','2 lb bag'),
 ('Avocados','Hass','Organic Hass Avocado','org-hass-avocado','x2_avocado','each'),
 ('Blueberries','','Organic Blueberries 6 oz','org-blueberries-6oz','x2_blueberries','6 oz package'),
 ('Oranges','Navel','Organic Navel Orange (lb)','org-navel-orange-lb','x2_tangerine','per lb'),
 ('Lemons','','Organic Lemons 2-lb Bag','org-lemons-2lb','x2_lemon','2 lb bag'),
 ('Pears','Bartlett','Organic Bartlett Pears (lb)','org-bartlett-pears-lb','x2_pear','per lb'),
 ('Pineapples','','Organic Pineapple','org-pineapple','x2_pineapple','each'),
 ('Pomegranates','','Organic Pomegranate','org-pomegranate','x2_pomegranate','each'),
 ('Grapes','White Seedless Type','Organic Grapes (lb)','org-grapes-lb','x2_grapes','per lb'),
 ('Potatoes','RUSSET','Organic Russet 3-lb Bag','org-russet-3lb','x2_potato','3 lb bag'),
 ('Onions, Dry','RED','Organic Red Onions 2 lb','org-red-onions-2lb','x2_onion','2 lb bag'),
 ('Asparagus','GREEN','Organic Asparagus (lb)','org-asparagus-lb','x2_leafy_green','per lb'),
 ('Carrots','BABY PEELED','Organic Baby Carrots 1 lb','org-baby-carrots-1lb','x2_carrot','1 lb bag'),
 ('Cucumbers','','Organic Cucumber','org-cucumber','x2_cucumber','each'),
 ('Squash','Zucchini','Organic Zucchini (lb)','org-zucchini-lb','x2_cucumber','per lb'),
 ('Mushrooms','CREMINI','Organic Cremini 8 oz','org-cremini-8oz','x2_mushroom','8 oz package'),
 ('Tomatoes','GRAPE TYPE','Organic Grape Tomatoes','org-grape-tomatoes','x2_tomato','1 pint package'),
 ('Salad (Mixed Types)','','Organic Salad Mix 5-9 oz','org-salad-mix','x2_green_salad','5-9 oz package'),
 ('Honey','','Organic Honey 16 oz','org-honey-16oz','x2_honey_pot','16 oz'),
 ('Hemp (Seed) Oil','','Hemp Seed Oil 16 oz','hemp-seed-oil-16oz','x2_herb','16 oz'),
 ('Sweet Potatoes','','Organic Sweet Potatoes 3 lb','org-sweet-potatoes-3lb','x2_sweet_potato','3 lb bag'),
]:
    try: orgc('v3-'+sl,nm,img,c,v,u,(c+' '+v).strip().title() if v else c)
    except SystemExit as e: print('SKIP',e)
# ---- USPS Notice 123 (pe.usps.com/text/dmm300/Notice123.htm, effective Oct 4 2026) + usps.com first-class page
P="pe.usps.com Notice 123 retail price list effective Oct 4 2026 "
add('v3-postcard-stamp','Postcard Stamp','x2_envelope',0.65,"usps.com/ship/first-class-mail.htm standard postcard stamp $0.65, retrieved Dec 5 2026",'everyday')
add('v3-large-envelope-stamp','Large Envelope Stamp','x2_envelope',1.69,"usps.com/ship/first-class-mail.htm large envelope (flat) stamps start at $1.69, retrieved Dec 5 2026",'everyday')
add('v3-square-envelope-stamp','Square Envelope Stamp','x2_envelope',1.31,"usps.com/ship/first-class-mail.htm square/oversized envelope stamps start at $1.31, retrieved Dec 5 2026",'everyday')
add('v3-money-order','Money Order Fee','x2_money_bag',2.65,P+"(domestic money order fee, $0.01 to $500, $2.65)",'everyday')
add('v3-certified-mail','Certified Mail Fee','x2_memo',5.55,P+"(Certified Mail fee, $5.55)",'everyday')
add('v3-return-receipt','Return Receipt','x2_memo',4.65,P+"(Return Receipt hard copy PS Form 3811 at mailing, $4.65)",'everyday')
add('v3-certificate-of-mailing','Certificate of Mailing','x2_memo',2.45,P+"(individual article PS Form 3817, $2.45)",'everyday')
add('v3-registered-mail','Registered Mail Fee','x2_memo',20.9,P+"(Registered Mail fee with $0 declared value, $20.90)",'everyday')
add('v3-media-mail-1-lb','Media Mail (1 lb)','x2_package',4.39,P+"(Media Mail retail, 1 lb, $4.39)",'everyday')
add('v3-small-flat-rate-box','Small Flat Rate Box','x2_package',14.65,P+"(Priority Mail Small Flat Rate Box, $14.65)",'everyday')
add('v3-legal-flat-rate-envelope','Legal Flat Rate Env.','x2_envelope',14.25,P+"(Priority Mail Legal Flat Rate Envelope, $14.25)",'everyday')
add('v3-padded-flat-rate-envelope','Padded Flat Rate Env.','x2_envelope',15.0,P+"(Priority Mail Padded Flat Rate Envelope, $15.00)",'everyday')
add('v3-medium-flat-rate-box','Medium Flat Rate Box','x2_package',25.8,P+"(Priority Mail Medium Flat Rate Box, $25.80)",'everyday')
add('v3-large-flat-rate-box','Large Flat Rate Box','x2_package',36.1,P+"(Priority Mail Large Flat Rate Box, $36.10)",'everyday')
add('v3-express-flat-rate-envelope','Express Flat Rate Env.','x2_envelope',38.25,P+"(Priority Mail Express Flat Rate Envelope, $38.25)",'everyday')
# ---- NPS + Copyright Office
NPS="nps.gov/planyourvisit/passes.htm America the Beautiful pass price, retrieved Dec 5 2026 "
add('v3-senior-annual-pass','Senior Annual Pass','x2_national_park',20,NPS+"(Senior Annual Pass $20.00)",'everyday')
add('v3-senior-lifetime-pass','Senior Lifetime Pass','x2_national_park',80,NPS+"(Senior Lifetime Pass $80.00)",'everyday')
add('v3-nonresident-park-pass','Non-Resident Park Pass','x2_national_park',250,NPS+"(Non-Resident Annual Pass $250.00)",'everyday')
add('v3-copyright-registration','Copyright Registration','x2_notebook',65,"copyright.gov/about/fees.html Standard Application fee $65 (fees current until Jan 5 2027), retrieved Dec 5 2026",'everyday')
# ---- Apple (apple.com/shop/buy-<line> "Buy ... from $X" lists, retrieved Dec 5 2026; entry configuration)
for id_,nm,img,line,p,desc,cat in [
 ('v3-apple-macbook-air','Apple MacBook Air','x2_laptop','mac',1299,'MacBook Air','tech'),
 ('v3-apple-macbook-pro-14','MacBook Pro 14-inch','x2_laptop','mac',1999,'14-inch MacBook Pro','tech'),
 ('v3-apple-imac','Apple iMac','x2_desktop_computer','mac',1499,'iMac','tech'),
 ('v3-apple-mac-mini','Apple Mac mini','x2_desktop_computer','mac',899,'Mac mini','tech'),
 ('v3-apple-mac-studio','Apple Mac Studio','x2_desktop_computer','mac',2499,'Mac Studio','tech'),
 ('v3-apple-studio-display','Apple Studio Display','x2_desktop_computer','mac',1599,'Studio Display','tech'),
 ('v3-apple-ipad-pro','Apple iPad Pro','x2_tablet','ipad',1199,'iPad Pro','tech'),
 ('v3-apple-ipad-air','Apple iPad Air','x2_tablet','ipad',749,'iPad Air','tech'),
 ('v3-apple-ipad-mini','Apple iPad mini','x2_tablet','ipad',699,'iPad mini','tech'),
 ('v3-iphone-18-pro','iPhone 18 Pro','x2_phone','iphone',1199,'iPhone 18 Pro','tech'),
 ('v3-iphone-air','iPhone Air','x2_phone','iphone',1099,'iPhone Air','tech'),
 ('v3-iphone-17e','iPhone 17e','x2_phone','iphone',699,'iPhone 17e','tech'),
 ('v3-iphone-16','iPhone 16','x2_phone','iphone',799,'iPhone 16','tech'),
 ('v3-apple-watch-series-12','Apple Watch Series 12','x2_watch','watch',399,'Apple Watch Series 12','tech'),
]:
    add(id_,nm,img,p,AP%(line,p)+f"({desc})",cat)
add('v3-google-pixel-10','Google Pixel 10','x2_phone',799,"store.google.com/us/product/pixel_10 official US list price $799 (shown as From $599 with $200 savings), retrieved Dec 5 2026",'tech')
# ---- checks + emit
seen=set(); out=[]
for it in items:
    k=re.sub(r'[^a-z0-9]','',it[1].lower())
    if it[0] in have_ids or k in have_names or it[0] in seen or k in seen: print('DUP skip',it[1]); continue
    seen.add(it[0]); seen.add(k); out.append(it)
print('count',len(out))
img_keys=sorted({i[2] for i in out})
json.dump(out,open('/tmp/pricesrc/extra2_items.json','w'),indent=1)
json.dump(img_keys,open('/tmp/pricesrc/extra2_imgs.json','w'))
print(img_keys)
