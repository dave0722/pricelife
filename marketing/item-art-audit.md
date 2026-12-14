# Item art audit (2026-11-20)

Every one of the 540 catalog-v3 items was checked: does its picture show that exact item?

- **255 items** already had an exact Microsoft Fluent Emoji 3D picture (MIT license) and keep it.
- **285 items** had a stand-in (closest emoji, e.g. Blender showed a cup with a straw). All 285 now have a new picture of the item itself.
- **0 swaps** were needed.

## How the new pictures were made

Fluent Emoji (and OpenMoji / Twemoji / Noto) have no glyph for these objects (blender, air fryer, cordless drill, specific aircraft, etc.).
They were generated for PriceLife as original 3D icons in the Fluent 3D look (soft glossy shapes, no outlines), using two Fluent 3D emoji as style references,
on a magenta key background, then cut out to transparent 384px WebP by `scripts/slice-item-sheets.py` (sheets in `assets-src/item-sheets/`, cell map in `scripts/item-sheets.json`).
They are original artwork made for this app (no third-party icon set), so there is no attribution requirement; no brand logos or brand names are shown.
Generic real-world designs (e.g. military aircraft types) are depicted without insignia.

## Representative (not literal) pictures

Services/sales cannot be photographed as an object; these use a picture of what is bought:

- Monthly Gym Pass: membership card + dumbbell
- Vet Checkup: puppy wearing a stethoscope
- Pet Microchip: microchip scanner + chip
- Manicure: painted nails + polish
- Teeth Whitening: whitening tray + white tooth
- Tattoo (Small): tattoo machine + inks
- Ear Piercing: stud earrings + piercing tool
- Super Bowl Ad (30s): TV showing a football + stopwatch
- Blockbuster Movie: clapperboard + film reel
- Hosting the Olympics: Olympic-style torch
- Pro Basketball Team: championship trophy
- Record Team Sale / Record NFL Team Sale: stadium / football helmet with a price tag
- Record Domain Name: browser window with a globe
- Record Home Sale: luxury mansion
- Space Flight Seat: capsule seat
- Jet Charter (1 hr): private jet
- Manhattan Apartment: Manhattan apartment building


## Stand-ins fixed

| Category | Item | Was (stand-in emoji) | Now |
|---|---|---|---|
| Groceries | Gallon of Milk | Glass of milk | generated 3D icon `gen_gallon_of_milk.webp` |
| Groceries | Pound of Ground Beef | Cut of meat | generated 3D icon `gen_pound_of_ground_beef.webp` |
| Groceries | Whole Chicken | Poultry leg | generated 3D icon `gen_whole_chicken.webp` |
| Groceries | Box of Cereal | Bowl with spoon | generated 3D icon `gen_box_of_cereal.webp` |
| Groceries | Bag of Chips | Potato | generated 3D icon `gen_bag_of_chips.webp` |
| Groceries | Jar of Peanut Butter | Peanuts | generated 3D icon `gen_jar_of_peanut_butter.webp` |
| Groceries | Pound of Cheddar | Cheese wedge | generated 3D icon `gen_pound_of_cheddar.webp` |
| Groceries | Pound of Ribeye | Cut of meat | generated 3D icon `gen_pound_of_ribeye.webp` |
| Groceries | Case of Bottled Water | Droplet | generated 3D icon `gen_case_of_bottled_water.webp` |
| Groceries | 12-Pack of Soda | Cup with straw | generated 3D icon `gen_12_pack_of_soda.webp` |
| Groceries | Box of Mac & Cheese | Cheese wedge | generated 3D icon `gen_box_of_mac_cheese.webp` |
| Groceries | Pound of Coffee | Hot beverage | generated 3D icon `gen_pound_of_coffee.webp` |
| Food & Drink | Burger Combo Meal | Hamburger | generated 3D icon `gen_burger_combo_meal.webp` |
| Food & Drink | Chicken Wings (10) | Poultry leg | generated 3D icon `gen_chicken_wings_10.webp` |
| Food & Drink | Milkshake | Cup with straw | generated 3D icon `gen_milkshake.webp` |
| Food & Drink | Energy Drink | High voltage | generated 3D icon `gen_energy_drink.webp` |
| Food & Drink | Bottle of Wine | Wine glass | generated 3D icon `gen_bottle_of_wine.webp` |
| Food & Drink | Six-Pack of Beer | Clinking beer mugs | generated 3D icon `gen_six_pack_of_beer.webp` |
| Food & Drink | Steakhouse Steak | Cut of meat | generated 3D icon `gen_steakhouse_steak.webp` |
| Food & Drink | Cotton Candy | Candy | generated 3D icon `gen_cotton_candy.webp` |
| Household | Dish Soap | Soap | generated 3D icon `gen_dish_soap.webp` |
| Household | Laundry Detergent | Lotion bottle | generated 3D icon `gen_laundry_detergent.webp` |
| Household | Trash Bags (40) | Wastebasket | generated 3D icon `gen_trash_bags_40.webp` |
| Household | AA Batteries (8) | Battery | generated 3D icon `gen_aa_batteries_8.webp` |
| Household | Bath Towel | Bathtub | generated 3D icon `gen_bath_towel.webp` |
| Household | Bed Pillow | Bed | generated 3D icon `gen_bed_pillow.webp` |
| Household | Queen Sheet Set | Bed | generated 3D icon `gen_queen_sheet_set.webp` |
| Household | Smoke Detector | Fire | generated 3D icon `gen_smoke_detector.webp` |
| Household | Shower Curtain | Shower | generated 3D icon `gen_shower_curtain.webp` |
| Household | Doormat | Door | generated 3D icon `gen_doormat.webp` |
| Household | Mop | Bucket | generated 3D icon `gen_mop.webp` |
| Household | Toaster | Bread | generated 3D icon `gen_toaster.webp` |
| Household | Coffee Maker | Hot beverage | generated 3D icon `gen_coffee_maker.webp` |
| Household | Blender | Cup with straw | generated 3D icon `gen_blender.webp` |
| Household | Microwave | Fork and knife with plate | generated 3D icon `gen_microwave.webp` |
| Household | Air Fryer | French fries | generated 3D icon `gen_air_fryer.webp` |
| Household | Slow Cooker | Pot of food | generated 3D icon `gen_slow_cooker.webp` |
| Household | Stand Mixer | Cooking | generated 3D icon `gen_stand_mixer.webp` |
| Household | Vacuum Cleaner | Broom | generated 3D icon `gen_vacuum_cleaner.webp` |
| Household | Robot Vacuum | Robot | generated 3D icon `gen_robot_vacuum.webp` |
| Household | Space Heater | Fire | generated 3D icon `gen_space_heater.webp` |
| Household | Box Fan | Wind face | generated 3D icon `gen_box_fan.webp` |
| Household | Window AC Unit | Snowflake | generated 3D icon `gen_window_ac_unit.webp` |
| Household | Dehumidifier | Droplet | generated 3D icon `gen_dehumidifier.webp` |
| Household | Refrigerator | Ice | generated 3D icon `gen_refrigerator.webp` |
| Household | Washing Machine | Soap | generated 3D icon `gen_washing_machine.webp` |
| Household | Clothes Dryer | T-shirt | generated 3D icon `gen_clothes_dryer.webp` |
| Household | Dishwasher | Fork and knife with plate | generated 3D icon `gen_dishwasher.webp` |
| Household | Gas Stove | Cooking | generated 3D icon `gen_gas_stove.webp` |
| Household | Chest Freezer | Ice | generated 3D icon `gen_chest_freezer.webp` |
| Household | Water Heater | Shower | generated 3D icon `gen_water_heater.webp` |
| Household | Queen Mattress | Bed | generated 3D icon `gen_queen_mattress.webp` |
| Household | Sofa | Couch and lamp | generated 3D icon `gen_sofa.webp` |
| Household | Recliner | Couch and lamp | generated 3D icon `gen_recliner.webp` |
| Household | Dining Table | Fork and knife with plate | generated 3D icon `gen_dining_table.webp` |
| Household | Lamp | Light bulb | generated 3D icon `gen_lamp.webp` |
| Household | Area Rug (8x10) | Yarn | generated 3D icon `gen_area_rug_8x10.webp` |
| Household | Frying Pan | Cooking | generated 3D icon `gen_frying_pan.webp` |
| Household | Cast Iron Skillet | Cooking | generated 3D icon `gen_cast_iron_skillet.webp` |
| Household | Dinnerware Set | Fork and knife with plate | generated 3D icon `gen_dinnerware_set.webp` |
| Household | Water Bottle | Droplet | generated 3D icon `gen_water_bottle.webp` |
| Household | Hot Tub | Hot springs | generated 3D icon `gen_hot_tub.webp` |
| Household | Grill | Fire | generated 3D icon `gen_grill.webp` |
| Household | Patio Set | Umbrella on ground | generated 3D icon `gen_patio_set.webp` |
| Tech | Tablet | Mobile phone | generated 3D icon `gen_tablet.webp` |
| Tech | Handheld Console | Video game | generated 3D icon `gen_handheld_console.webp` |
| Tech | Fitness Tracker | Watch | generated 3D icon `gen_fitness_tracker.webp` |
| Tech | Soundbar | Speaker high volume | generated 3D icon `gen_soundbar.webp` |
| Tech | Smart Speaker | Speaker high volume | generated 3D icon `gen_smart_speaker.webp` |
| Tech | Streaming Stick | Television | generated 3D icon `gen_streaming_stick.webp` |
| Tech | Webcam | Video camera | generated 3D icon `gen_webcam.webp` |
| Tech | Gaming Chair | Chair | generated 3D icon `gen_gaming_chair.webp` |
| Tech | Phone Charger | Electric plug | generated 3D icon `gen_phone_charger.webp` |
| Tech | Phone Case | Mobile phone | generated 3D icon `gen_phone_case.webp` |
| Tech | Power Bank | Battery | generated 3D icon `gen_power_bank.webp` |
| Tech | USB Flash Drive | Computer disk | generated 3D icon `gen_usb_flash_drive.webp` |
| Tech | External Hard Drive | Computer disk | generated 3D icon `gen_external_hard_drive.webp` |
| Tech | Router | Satellite antenna | generated 3D icon `gen_router.webp` |
| Tech | Video Doorbell | Bell | generated 3D icon `gen_video_doorbell.webp` |
| Tech | Security Camera | Video camera | generated 3D icon `gen_security_camera.webp` |
| Tech | Drone | Helicopter | generated 3D icon `gen_drone.webp` |
| Tech | Action Camera | Video camera | generated 3D icon `gen_action_camera.webp` |
| Tech | E-Reader | Books | generated 3D icon `gen_e_reader.webp` |
| Tech | VR Headset | Goggles | generated 3D icon `gen_vr_headset.webp` |
| Tech | Graphing Calculator | Abacus | generated 3D icon `gen_graphing_calculator.webp` |
| Tech | Electric Toothbrush | Toothbrush | generated 3D icon `gen_electric_toothbrush.webp` |
| Tech | Hair Dryer | Wind face | generated 3D icon `gen_hair_dryer.webp` |
| Tech | Smart Thermostat | Thermometer | generated 3D icon `gen_smart_thermostat.webp` |
| Tech | Walkie-Talkies | Telephone receiver | generated 3D icon `gen_walkie_talkies.webp` |
| Tech | 3D Printer | Printer | generated 3D icon `gen_3d_printer.webp` |
| Clothing | Hoodie | Coat | generated 3D icon `gen_hoodie.webp` |
| Clothing | Rain Jacket | Umbrella with rain drops | generated 3D icon `gen_rain_jacket.webp` |
| Clothing | Beanie | Billed cap | generated 3D icon `gen_beanie.webp` |
| Clothing | Leather Belt | Jeans | generated 3D icon `gen_leather_belt.webp` |
| Clothing | Leather Wallet | Purse | generated 3D icon `gen_leather_wallet.webp` |
| Clothing | Men's Suit | Necktie | generated 3D icon `gen_men_s_suit.webp` |
| Clothing | Wedding Dress | Wedding | generated 3D icon `gen_wedding_dress.webp` |
| Clothing | Tuxedo Rental | Top hat | generated 3D icon `gen_tuxedo_rental.webp` |
| Clothing | Pajama Set | Womans clothes | generated 3D icon `gen_pajama_set.webp` |
| Clothing | Cowboy Boots | Womans boot | generated 3D icon `gen_cowboy_boots.webp` |
| Clothing | Rain Boots | Womans boot | generated 3D icon `gen_rain_boots.webp` |
| Clothing | Pro Sports Jersey | T-shirt | generated 3D icon `gen_pro_sports_jersey.webp` |
| Clothing | Halloween Costume | Jack-o-lantern | generated 3D icon `gen_halloween_costume.webp` |
| Tools | Cordless Drill | Screwdriver | generated 3D icon `gen_cordless_drill.webp` |
| Tools | Tape Measure | Straight ruler | generated 3D icon `gen_tape_measure.webp` |
| Tools | Circular Saw | Carpentry saw | generated 3D icon `gen_circular_saw.webp` |
| Tools | Chainsaw | Carpentry saw | generated 3D icon `gen_chainsaw.webp` |
| Tools | Leaf Blower | Leaf fluttering in wind | generated 3D icon `gen_leaf_blower.webp` |
| Tools | Lawn Mower | Seedling | generated 3D icon `gen_lawn_mower.webp` |
| Tools | Riding Mower | Tractor | generated 3D icon `gen_riding_mower.webp` |
| Tools | Snow Blower | Snowflake | generated 3D icon `gen_snow_blower.webp` |
| Tools | Pressure Washer | Droplet | generated 3D icon `gen_pressure_washer.webp` |
| Tools | Generator | High voltage | generated 3D icon `gen_generator.webp` |
| Tools | Shop Vac | Broom | generated 3D icon `gen_shop_vac.webp` |
| Tools | Garden Hose | Potted plant | generated 3D icon `gen_garden_hose.webp` |
| Tools | Wheelbarrow | Rock | generated 3D icon `gen_wheelbarrow.webp` |
| Tools | Shovel | Rock | generated 3D icon `gen_shovel.webp` |
| Tools | Duct Tape | Hammer and wrench | generated 3D icon `gen_duct_tape.webp` |
| Tools | Gallon of Paint | Artist palette | generated 3D icon `gen_gallon_of_paint.webp` |
| Tools | Extension Cord | Electric plug | generated 3D icon `gen_extension_cord.webp` |
| Tools | Car Jump Starter | Battery | generated 3D icon `gen_car_jump_starter.webp` |
| Tools | Air Compressor | Wind face | generated 3D icon `gen_air_compressor.webp` |
| Tools | Welder | Fire | generated 3D icon `gen_welder.webp` |
| Tools | Workbench | Hammer and wrench | generated 3D icon `gen_workbench.webp` |
| Tools | Bag of Charcoal | Fire | generated 3D icon `gen_bag_of_charcoal.webp` |
| Toys & Games | Puzzle Cube | Puzzle piece | generated 3D icon `gen_puzzle_cube.webp` |
| Toys & Games | Brick Building Set | Brick | generated 3D icon `gen_brick_building_set.webp` |
| Toys & Games | Foam Dart Blaster | Bullseye | generated 3D icon `gen_foam_dart_blaster.webp` |
| Toys & Games | Remote Control Car | Racing car | generated 3D icon `gen_remote_control_car.webp` |
| Toys & Games | Fashion Doll | Nesting dolls | generated 3D icon `gen_fashion_doll.webp` |
| Toys & Games | Action Figure | Robot | generated 3D icon `gen_action_figure.webp` |
| Toys & Games | Slime Kit | Test tube | generated 3D icon `gen_slime_kit.webp` |
| Toys & Games | Modeling Dough Set | Artist palette | generated 3D icon `gen_modeling_dough_set.webp` |
| Toys & Games | Toy Train Set | Locomotive | generated 3D icon `gen_toy_train_set.webp` |
| Toys & Games | Dollhouse | House | generated 3D icon `gen_dollhouse.webp` |
| Toys & Games | Ride-On Toy Car | Automobile | generated 3D icon `gen_ride_on_toy_car.webp` |
| Toys & Games | Trampoline | Person bouncing ball | generated 3D icon `gen_trampoline.webp` |
| Toys & Games | Swing Set | Playground slide | generated 3D icon `gen_swing_set.webp` |
| Toys & Games | Bounce House | Balloon | generated 3D icon `gen_bounce_house.webp` |
| Toys & Games | Pack of Trading Cards | Flower playing cards | generated 3D icon `gen_pack_of_trading_cards.webp` |
| Toys & Games | Chess Set | Chess pawn | generated 3D icon `gen_chess_set.webp` |
| Toys & Games | Foosball Table | Soccer ball | generated 3D icon `gen_foosball_table.webp` |
| Toys & Games | Air Hockey Table | Ice hockey | generated 3D icon `gen_air_hockey_table.webp` |
| Sports & Outdoors | Baseball Glove | Baseball | generated 3D icon `gen_baseball_glove.webp` |
| Sports & Outdoors | Baseball Bat | Baseball | generated 3D icon `gen_baseball_bat.webp` |
| Sports & Outdoors | Golf Balls (Dozen) | Flag in hole | generated 3D icon `gen_golf_balls_dozen.webp` |
| Sports & Outdoors | Golf Driver | Flag in hole | generated 3D icon `gen_golf_driver.webp` |
| Sports & Outdoors | Set of Golf Clubs | Flag in hole | generated 3D icon `gen_set_of_golf_clubs.webp` |
| Sports & Outdoors | Electric Scooter | Kick scooter | generated 3D icon `gen_electric_scooter.webp` |
| Sports & Outdoors | Electric Bike | Bicycle | generated 3D icon `gen_electric_bike.webp` |
| Sports & Outdoors | Bike Helmet | Rescue workers helmet | generated 3D icon `gen_bike_helmet.webp` |
| Sports & Outdoors | Yoga Mat | Person in lotus position | generated 3D icon `gen_yoga_mat.webp` |
| Sports & Outdoors | Dumbbells (Pair) | Flexed biceps | generated 3D icon `gen_dumbbells_pair.webp` |
| Sports & Outdoors | Treadmill | Person running | generated 3D icon `gen_treadmill.webp` |
| Sports & Outdoors | Exercise Bike | Bicycle | generated 3D icon `gen_exercise_bike.webp` |
| Sports & Outdoors | Surfboard | Water wave | generated 3D icon `gen_surfboard.webp` |
| Sports & Outdoors | Paddleboard | Water wave | generated 3D icon `gen_paddleboard.webp` |
| Sports & Outdoors | Sleeping Bag | Camping | generated 3D icon `gen_sleeping_bag.webp` |
| Sports & Outdoors | Camping Stove | Fire | generated 3D icon `gen_camping_stove.webp` |
| Sports & Outdoors | Cooler | Ice | generated 3D icon `gen_cooler.webp` |
| Sports & Outdoors | Hunting Rifle | Deer | generated 3D icon `gen_hunting_rifle.webp` |
| Sports & Outdoors | Hockey Stick | Ice hockey | generated 3D icon `gen_hockey_stick.webp` |
| Sports & Outdoors | Monthly Gym Pass | Flexed biceps | generated 3D icon `gen_monthly_gym_pass.webp` |
| Sports & Outdoors | Basketball Hoop | Basketball | generated 3D icon `gen_basketball_hoop.webp` |
| Sports & Outdoors | Golf Cart | Flag in hole | generated 3D icon `gen_golf_cart.webp` |
| Pets | Bag of Dog Food | Dog | generated 3D icon `gen_bag_of_dog_food.webp` |
| Pets | Cat Litter | Cat | generated 3D icon `gen_cat_litter.webp` |
| Pets | Dog Leash | Guide dog | generated 3D icon `gen_dog_leash.webp` |
| Pets | Dog Bed | Dog | generated 3D icon `gen_dog_bed.webp` |
| Pets | Cat Tree | Cat | generated 3D icon `gen_cat_tree.webp` |
| Pets | Dog Toy | Bone | generated 3D icon `gen_dog_toy.webp` |
| Pets | Fish Tank | Tropical fish | generated 3D icon `gen_fish_tank.webp` |
| Pets | Bearded Dragon | Lizard | generated 3D icon `gen_bearded_dragon.webp` |
| Pets | Pet Microchip | Syringe | generated 3D icon `gen_pet_microchip.webp` |
| Pets | Vet Checkup | Stethoscope | generated 3D icon `gen_vet_checkup.webp` |
| Pets | Saddle | Horse face | generated 3D icon `gen_saddle.webp` |
| Pets | Chicken Coop | Chicken | generated 3D icon `gen_chicken_coop.webp` |
| Health & Beauty | Toothpaste | Toothbrush | generated 3D icon `gen_toothpaste.webp` |
| Health & Beauty | Shampoo | Lotion bottle | generated 3D icon `gen_shampoo.webp` |
| Health & Beauty | Deodorant | Lotion bottle | generated 3D icon `gen_deodorant.webp` |
| Health & Beauty | Sunscreen | Sun | generated 3D icon `gen_sunscreen.webp` |
| Health & Beauty | Mascara | Eye | generated 3D icon `gen_mascara.webp` |
| Health & Beauty | Perfume | Lotion bottle | generated 3D icon `gen_perfume.webp` |
| Health & Beauty | Cologne | Lotion bottle | generated 3D icon `gen_cologne.webp` |
| Health & Beauty | Manicure | Nail polish | generated 3D icon `gen_manicure.webp` |
| Health & Beauty | Teeth Whitening | Tooth | generated 3D icon `gen_teeth_whitening.webp` |
| Health & Beauty | Braces | Tooth | generated 3D icon `gen_braces.webp` |
| Health & Beauty | Contact Lenses (Year) | Eye | generated 3D icon `gen_contact_lenses_year.webp` |
| Health & Beauty | Tattoo (Small) | Artist palette | generated 3D icon `gen_tattoo_small.webp` |
| Health & Beauty | Ear Piercing | Ear | generated 3D icon `gen_ear_piercing.webp` |
| Health & Beauty | Hair Straightener | Barber pole | generated 3D icon `gen_hair_straightener.webp` |
| Health & Beauty | Electric Shaver | Razor | generated 3D icon `gen_electric_shaver.webp` |
| Health & Beauty | Face Moisturizer | Lotion bottle | generated 3D icon `gen_face_moisturizer.webp` |
| Vehicles | Minivan | Minibus | generated 3D icon `gen_minivan.webp` |
| Vehicles | Electric Car | Electric plug | generated 3D icon `gen_electric_car.webp` |
| Vehicles | ATV | Motorcycle | generated 3D icon `gen_atv.webp` |
| Vehicles | Snowmobile | Snowflake | generated 3D icon `gen_snowmobile.webp` |
| Vehicles | Jet Ski | Speedboat | generated 3D icon `gen_jet_ski.webp` |
| Vehicles | Pontoon Boat | Motor boat | generated 3D icon `gen_pontoon_boat.webp` |
| Vehicles | Yacht | Passenger ship | generated 3D icon `gen_yacht.webp` |
| Vehicles | RV (Motorhome) | Minibus | generated 3D icon `gen_rv_motorhome.webp` |
| Vehicles | Camper Trailer | Camping | generated 3D icon `gen_camper_trailer.webp` |
| Vehicles | Garbage Truck | Delivery truck | generated 3D icon `gen_garbage_truck.webp` |
| Vehicles | Tow Truck | Delivery truck | generated 3D icon `gen_tow_truck.webp` |
| Vehicles | Forklift | Delivery truck | generated 3D icon `gen_forklift.webp` |
| Vehicles | Bulldozer | Building construction | generated 3D icon `gen_bulldozer.webp` |
| Vehicles | Excavator | Building construction | generated 3D icon `gen_excavator.webp` |
| Luxury & Rare | Gold Bar (1 kg) | Coin | generated 3D icon `gen_gold_bar_1_kg.webp` |
| Luxury & Rare | Fur Coat | Coat | generated 3D icon `gen_fur_coat.webp` |
| Luxury & Rare | Manhattan Apartment | Cityscape | generated 3D icon `gen_manhattan_apartment.webp` |
| Luxury & Rare | Record Wine Bottle | Wine glass | generated 3D icon `gen_record_wine_bottle.webp` |
| Luxury & Rare | Space Flight Seat | Rocket | generated 3D icon `gen_space_flight_seat.webp` |
| Luxury & Rare | Record Whisky | Tumbler glass | generated 3D icon `gen_record_whisky.webp` |
| Luxury & Rare | Caviar (1 oz) | Fish | generated 3D icon `gen_caviar_1_oz.webp` |
| Luxury & Rare | Truffle (1 lb) | Brown mushroom | generated 3D icon `gen_truffle_1_lb.webp` |
| Luxury & Rare | Wagyu Steak (1 lb) | Cut of meat | generated 3D icon `gen_wagyu_steak_1_lb.webp` |
| Luxury & Rare | Pearl Necklace | Prayer beads | generated 3D icon `gen_pearl_necklace.webp` |
| Luxury & Rare | Jet Charter (1 hr) | Airplane | generated 3D icon `gen_jet_charter_1_hr.webp` |
| Luxury & Rare | Swimming Pool | Person swimming | generated 3D icon `gen_swimming_pool.webp` |
| Luxury & Rare | Ounce of Platinum | Coin | generated 3D icon `gen_ounce_of_platinum.webp` |
| Collectibles | Record Comic Book | Closed book | generated 3D icon `gen_record_comic_book.webp` |
| Collectibles | Record Jersey | T-shirt | generated 3D icon `gen_record_jersey.webp` |
| Collectibles | Vinyl Record | Optical disk | generated 3D icon `gen_vinyl_record.webp` |
| Collectibles | Record Stamp | Envelope | generated 3D icon `gen_record_stamp.webp` |
| Collectibles | Upright Piano | Musical keyboard | generated 3D icon `gen_upright_piano.webp` |
| Collectibles | Record NBA Jersey | Basketball | generated 3D icon `gen_record_nba_jersey.webp` |
| Collectibles | Rare Trading Card | Flower playing cards | generated 3D icon `gen_rare_trading_card.webp` |
| Collectibles | Vinyl Toy Figure | Teddy bear | generated 3D icon `gen_vinyl_toy_figure.webp` |
| Military | Humvee | Sport utility vehicle | generated 3D icon `gen_humvee.webp` |
| Military | M4 Rifle | Military helmet | generated 3D icon `gen_m4_rifle.webp` |
| Military | Body Armor Vest | Shield | generated 3D icon `gen_body_armor_vest.webp` |
| Military | Night Vision Goggles | Goggles | generated 3D icon `gen_night_vision_goggles.webp` |
| Military | Javelin Missile | Rocket | generated 3D icon `gen_javelin_missile.webp` |
| Military | Stinger Missile | Rocket | generated 3D icon `gen_stinger_missile.webp` |
| Military | Tomahawk Missile | Rocket | generated 3D icon `gen_tomahawk_missile.webp` |
| Military | Patriot Missile | Rocket | generated 3D icon `gen_patriot_missile.webp` |
| Military | Hellfire Missile | Rocket | generated 3D icon `gen_hellfire_missile.webp` |
| Military | Abrams Tank | Military medal | generated 3D icon `gen_abrams_tank.webp` |
| Military | Bradley Vehicle | Military medal | generated 3D icon `gen_bradley_vehicle.webp` |
| Military | Stryker Vehicle | Military medal | generated 3D icon `gen_stryker_vehicle.webp` |
| Military | MRAP Truck | Articulated lorry | generated 3D icon `gen_mrap_truck.webp` |
| Military | F-35 Fighter Jet | Airplane | generated 3D icon `gen_f_35_fighter_jet.webp` |
| Military | F-16 Fighter Jet | Airplane | generated 3D icon `gen_f_16_fighter_jet.webp` |
| Military | F-22 Raptor | Airplane | generated 3D icon `gen_f_22_raptor.webp` |
| Military | B-2 Bomber | Airplane | generated 3D icon `gen_b_2_bomber.webp` |
| Military | B-21 Bomber | Airplane | generated 3D icon `gen_b_21_bomber.webp` |
| Military | Chinook Helicopter | Helicopter | generated 3D icon `gen_chinook_helicopter.webp` |
| Military | Osprey Aircraft | Helicopter | generated 3D icon `gen_osprey_aircraft.webp` |
| Military | C-130 Cargo Plane | Airplane departure | generated 3D icon `gen_c_130_cargo_plane.webp` |
| Military | Air Force One Jet | Airplane | generated 3D icon `gen_air_force_one_jet.webp` |
| Military | Reaper Drone | Airplane | generated 3D icon `gen_reaper_drone.webp` |
| Military | Switchblade Drone | Airplane | generated 3D icon `gen_switchblade_drone.webp` |
| Military | Navy Destroyer | Ship | generated 3D icon `gen_navy_destroyer.webp` |
| Military | Attack Submarine | Ship | generated 3D icon `gen_attack_submarine.webp` |
| Military | HIMARS Launcher | Rocket | generated 3D icon `gen_himars_launcher.webp` |
| Military | Howitzer | Collision | generated 3D icon `gen_howitzer.webp` |
| Military | Sniper Rifle | Bullseye | generated 3D icon `gen_sniper_rifle.webp` |
| Military | Machine Gun | Military helmet | generated 3D icon `gen_machine_gun.webp` |
| Big & Wild | Mars Rover | Ringed planet | generated 3D icon `gen_mars_rover.webp` |
| Big & Wild | Wind Turbine | Wind face | generated 3D icon `gen_wind_turbine.webp` |
| Big & Wild | Oil Rig | Oil drum | generated 3D icon `gen_oil_rig.webp` |
| Big & Wild | Super Bowl Ad (30s) | Television | generated 3D icon `gen_super_bowl_ad_30s.webp` |
| Big & Wild | Blockbuster Movie | Clapper board | generated 3D icon `gen_blockbuster_movie.webp` |
| Big & Wild | Record License Plate | Automobile | generated 3D icon `gen_record_license_plate.webp` |
| Big & Wild | Water Tower | Droplet | generated 3D icon `gen_water_tower.webp` |
| Big & Wild | Record Ruby Slippers | Womans sandal | generated 3D icon `gen_record_ruby_slippers.webp` |
| Big & Wild | Personal Submarine | Water wave | generated 3D icon `gen_personal_submarine.webp` |
| Big & Wild | Nuclear Reactor | Radioactive | generated 3D icon `gen_nuclear_reactor.webp` |
| Big & Wild | Pro Basketball Team | Basketball | generated 3D icon `gen_pro_basketball_team.webp` |
| Big & Wild | Hosting the Olympics | Trophy | generated 3D icon `gen_hosting_the_olympics.webp` |
| Big & Wild | Particle Collider | Atom symbol | generated 3D icon `gen_particle_collider.webp` |
| Big & Wild | Supercomputer | Desktop computer | generated 3D icon `gen_supercomputer.webp` |
| Big & Wild | AI Data Center | Robot | generated 3D icon `gen_ai_data_center.webp` |
| Big & Wild | Record Meteorite | Comet | generated 3D icon `gen_record_meteorite.webp` |
| Big & Wild | Record Domain Name | Globe with meridians | generated 3D icon `gen_record_domain_name.webp` |
| Big & Wild | Tunnel Boring Machine | Construction | generated 3D icon `gen_tunnel_boring_machine.webp` |
| Big & Wild | Mining Dump Truck | Articulated lorry | generated 3D icon `gen_mining_dump_truck.webp` |
| Big & Wild | Icebreaker Ship | Ship | generated 3D icon `gen_icebreaker_ship.webp` |
| Big & Wild | Container Ship | Ship | generated 3D icon `gen_container_ship.webp` |
| Big & Wild | Oil Tanker | Ship | generated 3D icon `gen_oil_tanker.webp` |
| Big & Wild | Record Team Sale | Basketball | generated 3D icon `gen_record_team_sale.webp` |
| Big & Wild | Record Baseball Card | Baseball | generated 3D icon `gen_record_baseball_card.webp` |
| Big & Wild | Record Home Sale | Cityscape at dusk | generated 3D icon `gen_record_home_sale.webp` |
| Big & Wild | Record NFL Team Sale | American football | generated 3D icon `gen_record_nfl_team_sale.webp` |
| Big & Wild | Solid Gold Toilet | Toilet | generated 3D icon `gen_solid_gold_toilet.webp` |

## Kept (exact Fluent Emoji 3D, MIT)

10-Carat Diamond, 65-inch TV, Acoustic Guitar, Aircraft Carrier, Airliner, Ambulance, Ambulance Ride, Apache Helicopter, Arcade Cabinet, Army MRE, Average US Home, Avocado, Baby Chick, Backpack, Bandages Box, Banksy Print, Bar of Soap, Baseball Cap, Basketball, Basketball Shoes, Bathrobe, Big Fireworks Show, Birthday Cake, Black Hawk Helicopter, Bluetooth Speaker, Board Game, Bookshelf, Bottle of Champagne, Bowl of Ramen, Bowling Ball, Boxing Gloves, Breakfast Sandwich, Broom, Bubble Tea, Budget Smartphone, Burrito, Candy Bar, Canoe, Chip Factory, Christmas Tree, City Bus, Classic Car, Claw Hammer, Coffee Mug, Coffee-Shop Latte, Combat Boots, Compact Car, Compound Bow, Computer Monitor, Computer Mouse, Crossbow, Cupcake, DSLR Camera, Deck of Cards, Designer Handbag, Diamond Ring (1 ct), Digital Piano, Dirt Bike, Dog Grooming, Dozen Eggs, Drum Set, Electric Guitar, Elephant, Fast-Food Burger, Ferris Wheel, Fire Truck, First-Class Flight, Fishing Boat, Fishing Rod, Flagship Smartphone, Flashlight, Flip-Flops, Football, Frozen Pizza, Gaming Console, Gaming Headset, Gaming PC, Glazed Doughnut, Gold Chain, Gold Coin (1 oz), Goldfish, Golf Course, Haircut, Hamster, Hand Grenade, Hearing Aids (Pair), Helicopter, Hiking Boots, Horse, Hot Air Balloon, Hypercar, Ice Cream Cone, Instant Camera, Ivy League Tuition, Jigsaw Puzzle, Kayak, Kevlar Helmet, Keyboard, Kids' Bike, Kitchen Trash Can, Kite, Knife Set, LED Light Bulb, Lab Diamond (1 ct), Ladder, Laptop, Large Cheese Pizza, Large Fries, Limousine, Lipstick, Loaf of Bread, Lobster Dinner, Lunch Box, Luxury Car, Luxury Cruise, Luxury Watch, Massage, Mega Cruise Ship, Meteorite (Small), Midsize Sedan, Military Parachute, Mirror, Moon Rocket Launch, Moped, Motorcycle, Mountain Bike, Movie Popcorn, Movie Theater, Muscle Car, NBA Game Ticket, Nail Polish, Necktie, Noise-Cancel Headset, Office Chair, Olympic Gold Medal, Ounce of Gold, Ounce of Silver, Pack of Socks, Padlock, Pain Relievers, Pair of Jeans, Panda Loan (Year), Parakeet, Pickleball Paddle, Pickup Truck, Pinball Machine, Ping Pong Table, Plain T-Shirt, Police Car, Pool Table, Pound of Bacon, Pound of Bananas, Pound of Butter, Prescription Glasses, Printer, Private Island, Private Jet, Pro Football Stadium, Pro Football Team, Projector, Prom Dress, Purebred Puppy, Racehorse, Razor Pack, Real Castle, Record Car Sale, Record Coin, Record Guitar, Record Handbag, Record NES Game, Record Painting, Record Picasso, Record Pink Diamond, Record Race Car, Record Sneakers, Record Tuna, Record Video Game, Record Watch, Rescue Dog Adoption, Road Bike, Roll of Paper Towels, Rollercoaster, Running Shoes, SUV, Sailboat, Satellite, Saxophone, Scarf, Scented Candle, School Bus, Scooter, Screwdriver Set, Semi Truck, Signed Baseball, Silver Dollar Coin, Skateboard, Ski Lift Ticket, Skis, Skyscraper, Slice of Pizza, Small Plane, Smartwatch, Smoothie, Snowboard, Soccer Ball, Soft Pretzel, Space Shuttle Launch, Space Station, Space Telescope, Speedboat, Sports Car, Stadium Beer, Stadium Hot Dog, Stegosaurus Skeleton, Stradivarius Violin, Subway Car, Sunglasses, Super Bowl Ring, Super Bowl Ticket, Supercar, Sushi Roll, Swimsuit, T. rex Skeleton, Taco, Teddy Bear, Tennis Racket, Tent, Theme Park, Tiny House, Toilet Paper 12-Pack, Toolbox, Toothbrush, Tractor, Train Locomotive, Trip to Space Station, Trumpet, Tub of Ice Cream, Turkey (16 lb), Used Car, Video Game, Vintage Arcade Game, Violin, Vitamins, Wall Clock, Water Gun, Watermelon, Wheelchair, Winter Coat, Winter Gloves, Wireless Earbuds, Work Boots, Work Gloves, World's Tallest Tower, Wrench Set, Yo-Yo
