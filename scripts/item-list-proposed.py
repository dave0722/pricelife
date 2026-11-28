D = {}
D["Groceries"] = """Loaf of Bread|2.00
Dozen Eggs|3.50
Gallon of Milk|4.00
Pound of Bananas|0.65
Pound of Butter|4.75
Pound of Ground Beef|5.75
Pound of Bacon|7.00
Whole Chicken|9.00
Box of Cereal|4.50
Bag of Chips|4.50
Jar of Peanut Butter|3.75
Block of Cheese|4.50
Avocado|1.50
Pint of Ice Cream|5.50
Frozen Pizza|6.50
Watermelon|6.00
Ribeye Steak|16.00
Turkey (14 lb)|25.00
Case of Bottled Water|6.00
12-Pack of Soda|8.50
Candy Bar|2.00
Box of Mac & Cheese|1.50
Pound of Coffee|8.00""".split("\n")
D["Food & Drink"] = """Coffee-Shop Latte|5.50
Large Cheese Pizza|18.00
Glazed Doughnut|1.50
Fast-Food Burger|6.00
Burger Combo Meal|11.00
Large Fries|4.00
Bubble Tea|6.50
Burrito|11.00
Stadium Hot Dog|7.00
Stadium Beer|13.00
Movie Popcorn|9.00
Sushi Roll|9.00
Chicken Wings (10)|15.00
Taco|3.50
Birthday Cake|60.00
Cupcake|4.00
Ice Cream Cone|5.50
Milkshake|6.00
Energy Drink|3.00
Smoothie|8.00
Bottle of Wine|15.00
Six-Pack of Beer|11.00
Bottle of Champagne|60.00
Steakhouse Steak|55.00
Bowl of Ramen|16.00
Breakfast Sandwich|5.00
Soft Pretzel|4.00
Slice of Pizza|3.50
Cotton Candy|5.00
Lobster Dinner|50.00""".split("\n")
D["Household"] = """Roll of Paper Towels|2.50
Toilet Paper 12-Pack|12.00
Dish Soap|3.50
Laundry Detergent|13.00
Trash Bags (40)|11.00
LED Light Bulb|3.00
AA Batteries (8)|9.00
Bath Towel|15.00
Bed Pillow|25.00
Queen Sheet Set|45.00
Scented Candle|20.00
Smoke Detector|20.00
Shower Curtain|15.00
Doormat|20.00
Kitchen Trash Can|40.00
Broom|15.00
Mop|25.00
Toaster|30.00
Coffee Maker|50.00
Blender|60.00
Microwave|120.00
Air Fryer|90.00
Slow Cooker|45.00
Stand Mixer|400.00
Vacuum Cleaner|180.00
Robot Vacuum|300.00
Space Heater|50.00
Box Fan|30.00
Window AC Unit|300.00
Dehumidifier|200.00
Refrigerator|1500.00
Washing Machine|800.00
Clothes Dryer|750.00
Dishwasher|700.00
Gas Stove|1100.00
Chest Freezer|300.00
Water Heater|1300.00
Queen Mattress|1000.00
Sofa|1200.00
Recliner|600.00
Dining Table|700.00
Office Chair|250.00
Bookshelf|90.00
Lamp|40.00
Area Rug|200.00
Wall Clock|25.00
Mirror|80.00
Frying Pan|30.00
Cast Iron Skillet|30.00
Knife Set|100.00
Set of Dinner Plates|50.00
Coffee Mug|12.00
Water Bottle|30.00
Lunch Box|20.00
Christmas Tree|90.00
Hot Tub|7000.00
Grill|400.00
Patio Set|700.00""".split("\n")
D["Tech"] = """Flagship Smartphone|1000.00
Budget Smartphone|200.00
Tablet|450.00
Laptop|900.00
Gaming PC|1800.00
Gaming Console|500.00
Handheld Console|400.00
Video Game|70.00
Smartwatch|400.00
Fitness Tracker|100.00
Wireless Earbuds|180.00
Noise-Cancel Headset|350.00
65-inch TV|700.00
Soundbar|250.00
Bluetooth Speaker|100.00
Smart Speaker|50.00
Streaming Stick|40.00
Computer Monitor|250.00
Webcam|70.00
Computer Mouse|30.00
Keyboard|60.00
Gaming Headset|100.00
Gaming Chair|300.00
Phone Charger|20.00
Phone Case|30.00
Power Bank|40.00
USB Flash Drive|12.00
External Hard Drive|80.00
Printer|100.00
Router|130.00
Video Doorbell|150.00
Security Camera|80.00
Drone|500.00
Action Camera|400.00
DSLR Camera|1200.00
Instant Camera|80.00
E-Reader|150.00
VR Headset|500.00
Graphing Calculator|120.00
Electric Toothbrush|80.00
Hair Dryer|50.00
Projector|600.00
Smart Thermostat|200.00
Walkie-Talkies|40.00
3D Printer|400.00""".split("\n")
D["Clothing"] = """Plain T-Shirt|15.00
Pair of Jeans|60.00
Hoodie|50.00
Running Shoes|140.00
Basketball Shoes|160.00
Flip-Flops|20.00
Work Boots|160.00
Winter Coat|200.00
Rain Jacket|100.00
Baseball Cap|28.00
Beanie|20.00
Pack of Socks|15.00
Leather Belt|40.00
Leather Wallet|50.00
Sunglasses|180.00
Men's Suit|500.00
Prom Dress|250.00
Wedding Dress|1900.00
Tuxedo Rental|180.00
Swimsuit|50.00
Backpack|50.00
Pajama Set|40.00
Winter Gloves|30.00
Cowboy Boots|250.00
Rain Boots|60.00
Pro Sports Jersey|130.00
Bathrobe|50.00
Necktie|40.00
Scarf|30.00
Halloween Costume|50.00""".split("\n")
D["Tools"] = """Claw Hammer|20.00
Screwdriver Set|25.00
Cordless Drill|130.00
Tape Measure|15.00
Wrench Set|45.00
Toolbox|50.00
Circular Saw|150.00
Chainsaw|350.00
Ladder|150.00
Leaf Blower|180.00
Lawn Mower|400.00
Riding Mower|2800.00
Snow Blower|900.00
Pressure Washer|300.00
Generator|900.00
Shop Vac|100.00
Garden Hose|35.00
Wheelbarrow|100.00
Shovel|30.00
Flashlight|25.00
Duct Tape|8.00
Gallon of Paint|45.00
Work Gloves|15.00
Padlock|12.00
Extension Cord|20.00
Car Jump Starter|100.00
Air Compressor|180.00
Welder|500.00
Workbench|250.00
Bag of Charcoal|20.00""".split("\n")
D["Toys & Games"] = """Teddy Bear|25.00
Deck of Cards|5.00
Puzzle Cube|12.00
Board Game|35.00
Jigsaw Puzzle|20.00
Brick Building Set|60.00
Yo-Yo|8.00
Water Gun|20.00
Foam Dart Blaster|30.00
Remote Control Car|60.00
Fashion Doll|15.00
Action Figure|20.00
Kite|20.00
Slime Kit|20.00
Modeling Dough Set|15.00
Toy Train Set|120.00
Dollhouse|150.00
Kids' Bike|150.00
Ride-On Toy Car|350.00
Trampoline|400.00
Swing Set|800.00
Bounce House|300.00
Pack of Trading Cards|5.00
Chess Set|40.00
Pinball Machine|7000.00
Arcade Cabinet|3000.00
Ping Pong Table|400.00
Pool Table|3500.00
Foosball Table|300.00
Air Hockey Table|400.00""".split("\n")
D["Sports & Outdoors"] = """Basketball|40.00
Football|30.00
Soccer Ball|30.00
Baseball Glove|70.00
Baseball Bat|90.00
Golf Balls (Dozen)|50.00
Golf Driver|550.00
Set of Golf Clubs|1500.00
Tennis Racket|180.00
Skateboard|110.00
Scooter|80.00
Electric Scooter|500.00
Mountain Bike|1000.00
Road Bike|2000.00
Electric Bike|1500.00
Bike Helmet|60.00
Yoga Mat|30.00
Dumbbells (Pair)|60.00
Treadmill|1200.00
Exercise Bike|800.00
Snowboard|450.00
Skis|600.00
Ski Lift Ticket|200.00
Surfboard|600.00
Kayak|500.00
Canoe|900.00
Paddleboard|600.00
Tent|200.00
Sleeping Bag|80.00
Camping Stove|60.00
Cooler|50.00
Hiking Boots|170.00
Fishing Rod|80.00
Hunting Rifle|800.00
Crossbow|500.00
Compound Bow|700.00
Hockey Stick|200.00
Boxing Gloves|60.00
Monthly Gym Pass|40.00
Basketball Hoop|500.00
Pickleball Paddle|80.00
Bowling Ball|150.00
Super Bowl Ticket|8000.00
NBA Courtside Seat|3000.00
Golf Cart|10000.00""".split("\n")
D["Pets"] = """Bag of Dog Food|60.00
Cat Litter|18.00
Dog Leash|20.00
Dog Bed|60.00
Cat Tree|90.00
Dog Toy|12.00
Fish Tank|150.00
Goldfish|3.00
Hamster|20.00
Parakeet|35.00
Bearded Dragon|150.00
Purebred Puppy|2500.00
Rescue Dog Adoption|250.00
Pet Microchip|50.00
Vet Checkup|70.00
Dog Grooming|80.00
Horse|5000.00
Saddle|1200.00
Chicken Coop|300.00
Live Chicken|25.00""".split("\n")
D["Health & Beauty"] = """Toothpaste|4.00
Toothbrush|4.00
Shampoo|8.00
Deodorant|7.00
Bar of Soap|1.50
Sunscreen|12.00
Razor Pack|20.00
Lipstick|12.00
Mascara|12.00
Perfume|120.00
Cologne|100.00
Nail Polish|10.00
Bandages Box|5.00
Pain Relievers|10.00
Vitamins|15.00
Haircut|35.00
Manicure|35.00
Massage|100.00
Teeth Whitening|500.00
Hearing Aids|4000.00
Braces|6000.00
Prescription Glasses|350.00
Contact Lenses (Year)|500.00
Wheelchair|300.00
Ambulance Ride|1200.00
Tattoo (Small)|100.00
Ear Piercing|40.00
Hair Straightener|60.00
Electric Shaver|90.00
Face Moisturizer|20.00""".split("\n")
D["Vehicles"] = """Compact Car|25000.00
Midsize Sedan|30000.00
Pickup Truck|60000.00
Minivan|42000.00
SUV|45000.00
Electric Car|48000.00
Sports Car|70000.00
Supercar|300000.00
Hypercar|3000000.00
Muscle Car|50000.00
Motorcycle|12000.00
Dirt Bike|9000.00
Moped|2500.00
ATV|9000.00
Snowmobile|14000.00
Jet Ski|12000.00
Speedboat|60000.00
Pontoon Boat|45000.00
Sailboat|80000.00
Fishing Boat|35000.00
Yacht|5000000.00
Superyacht|300000000.00
RV|120000.00
Camper Trailer|35000.00
School Bus|130000.00
City Bus|600000.00
Semi Truck|170000.00
Fire Truck|900000.00
Ambulance|250000.00
Police Car|55000.00
Garbage Truck|350000.00
Tow Truck|100000.00
Limousine|100000.00
Forklift|30000.00
Tractor|60000.00
Bulldozer|300000.00
Excavator|250000.00
Small Plane|450000.00
Private Jet|25000000.00
Helicopter|3000000.00
Hot Air Balloon|40000.00
Airliner|100000000.00
Subway Car|2500000.00
Train Locomotive|3500000.00
Used Car|26000.00""".split("\n")
D["Luxury & Rare"] = """Luxury Watch|10000.00
Diamond Ring (1 ct)|5000.00
Gold Bar (1 kg)|114000.00
Ounce of Gold|3550.00
Ounce of Silver|41.00
Designer Handbag|3000.00
Designer Sneakers|900.00
Fur Coat|8000.00
Grand Piano|90000.00
Mansion|10000000.00
Private Island|15000000.00
Penthouse|20000000.00
First-Class Flight|8000.00
Space Flight Seat|450000.00
Racehorse|400000.00
Bottle of Rare Whisky|30000.00
Caviar (1 oz)|100.00
Truffle (1 lb)|1500.00
Wagyu Steak|150.00
Pearl Necklace|1500.00
Gold Chain|2000.00
Crystal Chandelier|10000.00
Swimming Pool|65000.00
Tiny House|70000.00
Average US Home|420000.00
Wine Cellar|50000.00
Personal Chef (Year)|100000.00
Ivy League Tuition|65000.00
Luxury Cruise|10000.00""".split("\n")
D["Collectibles"] = """Rookie Baseball Card|50.00
Vintage Comic Book|300.00
Signed Baseball|200.00
Signed Jersey|500.00
Vinyl Record|30.00
Gold Coin (1 oz)|3700.00
Silver Dollar Coin|50.00
Rare Stamp|1000.00
Vintage Guitar|30000.00
Electric Guitar|800.00
Acoustic Guitar|400.00
Drum Set|800.00
Violin|600.00
Trumpet|700.00
Saxophone|1800.00
Digital Piano|700.00
Upright Piano|6000.00
Meteorite (Small)|100.00
Dinosaur Fossil Tooth|200.00
Antique Clock|1500.00
Sealed Retro Game|5000.00
Rare Trading Card|10000.00
10-Carat Diamond|1000000.00
T. rex Skeleton|30000000.00
Banksy Print|50000.00
Picasso Painting|100000000.00
Rare Sneakers|2000.00
Classic Car|80000.00
Vintage Arcade Game|3000.00
Vinyl Toy Figure|15.00""".split("\n")
D["Military"] = """Humvee|220000.00
M4 Rifle|1000.00
Kevlar Helmet|500.00
Body Armor Vest|1500.00
Night Vision Goggles|10000.00
Javelin Missile|200000.00
Stinger Missile|480000.00
Tomahawk Missile|2000000.00
Patriot Missile|4000000.00
Hellfire Missile|150000.00
Abrams Tank|10000000.00
Bradley Vehicle|4000000.00
Stryker Vehicle|5000000.00
MRAP Truck|600000.00
F-35 Fighter Jet|80000000.00
F-16 Fighter Jet|65000000.00
F-22 Raptor|150000000.00
B-2 Bomber|2100000000.00
B-21 Bomber|700000000.00
Black Hawk Helicopter|20000000.00
Apache Helicopter|35000000.00
Chinook Helicopter|40000000.00
Osprey Aircraft|90000000.00
C-130 Cargo Plane|100000000.00
Air Force One Jet|2600000000.00
Reaper Drone|30000000.00
Switchblade Drone|60000.00
Aircraft Carrier|13000000000.00
Navy Destroyer|2200000000.00
Attack Submarine|4000000000.00
Army MRE|12.00
Combat Boots|150.00
Military Parachute|5000.00
HIMARS Launcher|5000000.00
Howitzer|3500000.00
Hand Grenade|50.00
Sniper Rifle|10000.00
Machine Gun|10000.00""".split("\n")
D["Big & Wild"] = """Pro Football Stadium|2000000000.00
Mega Cruise Ship|2000000000.00
Space Telescope|10000000000.00
Space Shuttle Launch|450000000.00
Mars Rover|2700000000.00
Satellite|300000000.00
Skyscraper|1000000000.00
Wind Turbine|4000000.00
Oil Rig|650000000.00
Rollercoaster|20000000.00
Ferris Wheel|1000000.00
Pro Football Team|6000000000.00
Super Bowl Ad (30s)|8000000.00
Blockbuster Movie|200000000.00
Olympic Gold Medal|900.00
Lighthouse|1000000.00
Movie Theater|3000000.00
Water Tower|2000000.00
Giraffe|60000.00
Elephant|150000.00
Panda Loan (Year)|1000000.00
Personal Submarine|5000000.00
Space Station|150000000000.00
Moon Rocket Launch|4100000000.00
Trip to Space Station|55000000.00
Nuclear Reactor|15000000000.00
World's Tallest Tower|1500000000.00
Pro Basketball Team|4500000000.00
Hosting the Olympics|15000000000.00
Super Bowl Ring|50000.00
Particle Collider|4750000000.00
Supercomputer|600000000.00
AI Data Center|10000000000.00
Chip Factory|20000000000.00
Theme Park|3000000000.00
Real Castle|5000000.00
Ghost Town|1000000.00
Texas Ranch|20000000.00
Golf Course|10000000.00
Tunnel Boring Machine|20000000.00
Mining Dump Truck|5000000.00
Icebreaker Ship|1000000000.00
Container Ship|200000000.00
Oil Tanker|120000000.00
NASA Spacesuit|12000000.00
Big Fireworks Show|500000.00
Record Painting|450300000.00
Record Car Sale|143000000.00
Record Pink Diamond|71200000.00
Record Baseball Card|12600000.00
Stegosaurus Skeleton|44600000.00
Record Home Sale|238000000.00
Stradivarius Violin|15000000.00
Fabergé Egg|30000000.00
Taxi Medallion|150000.00
Solid Gold Toilet|12100000.00
Dog Cloning|50000.00""".split("\n")
import csv, collections, os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
base=[(c,n.strip(),float(p)) for c,ls in D.items() for l in ls for n,p in [l.split("|")]]
V={}
for line in open(os.path.join(HERE,'item-price-verify.txt')):
    line=line.strip()
    if not line or line.startswith('#'): continue
    nm,pr,src,st=line.split('|')
    old,new=(nm.split('=>')+[None])[:2]
    V[old]=(new or old,float(pr),src,st)
missing=[n for _,n,_ in base if n not in V]; extra=[k for k in V if k not in {n for _,n,_ in base}]
assert not missing and not extra,(missing,extra)
rows=[]; changes=[]
for c,n,p in base:
    nn,np_,src,st=V[n]
    rows.append((c,nn,np_,src,st))
    if abs(np_-p)>1e-9 or nn!=n: changes.append((c,n,nn,p,np_,src,st))
assert len({r[1].lower() for r in rows})==len(rows)
assert all(len(r[1])<=22 for r in rows),[r[1] for r in rows if len(r[1])>22]
def fmt(p): return f"${p:,.2f}" if p<100 and p!=int(p) else f"${p:,.0f}"
LBL={'V':'verified','P':'partly verified','U':'UNVERIFIED'}
with open(os.path.join(ROOT,'marketing/item-list-proposed.csv'),'w',newline='') as f:
    w=csv.writer(f); w.writerow(['category','name','price_usd','source','status'])
    for c,n,p,src,st in rows: w.writerow([c,n,f"{p:.2f}",src,LBL[st]])
cnt=collections.Counter(r[4] for r in rows)
md=["# PriceLife proposed item list (prices checked Nov 20, 2026)","",
 f"{len(rows)} items. Names are generic and 22 characters max. Prices are US average retail, or reported official/news figures for military, records and big projects.","",
 f"Status: {cnt['V']} verified, {cnt['P']} partly verified (price picked inside a source's range or from an adjacent figure), {cnt['U']} unverified (marked with a warning sign).","",
 "| Category | Items |","|---|---|"]+[f"| {c} | {len(D[c])} |" for c in D]
for c in D:
    md+=["",f"## {c} ({len(D[c])})",""]
    for cc,n,p,src,st in rows:
        if cc==c: md.append(f"- {'⚠️ ' if st=='U' else ''}**{n}**: {fmt(p)} ({src})")
open(os.path.join(ROOT,'marketing/item-list-proposed.md'),'w').write("\n".join(md)+"\n")
big=sorted(changes,key=lambda x:-abs(__import__('math').log(max(x[4],0.01)/max(x[3],0.01))))
cm=["# Item price changes (Nov 20, 2026 check)","",f"{len(rows)} items checked, {len(changes)} changed (price or name). Sorted by size of change.","",
 "| Category | Old name | New name | Old | New | Change | Source |","|---|---|---|---|---|---|---|"]
for c,n,nn,p,np_,src,st in big:
    pct=(np_-p)/p*100
    cm.append(f"| {c} | {n} | {nn if nn!=n else ''} | {fmt(p)} | {fmt(np_)} | {pct:+.0f}% | {src} |")
cm+=["","## Unverified items",""]+([] if any(r[4]=="U" for r in rows) else ["None. Every item has a source; partly verified items are listed in the CSV status column."])
for c,n,p,src,st in rows:
    if st=='U': cm.append(f"- {c}: **{n}** ({fmt(p)}): {src}")
cm+=([] if not any(r[4]=="U" for r in rows) else ["","## Suggestion","",
 "- Everyday unverified items (box fan, lamp, shovel, deck of cards, toothbrush and so on) are common, cheap items. Keep them, but check them against one retailer listing each before launch.",
 "- Items with no real market price (Giraffe, Ghost Town, Texas Ranch, Lighthouse, Taxi Medallion, Dog Cloning, NASA Spacesuit, Superyacht, Mansion, Penthouse, Personal Chef, Wine Cellar, Crystal Chandelier, Vintage Guitar, Rare Stamp, Vintage Comic Book, Rookie Baseball Card, Signed Jersey, Rare Sneakers, Designer Sneakers, Grand Piano, Fabergé Egg): replace them with items that have a documented sale or list price, or allow one more research pass to source them."])
open(os.path.join(ROOT,'marketing/item-price-changes.md'),'w').write("\n".join(cm)+"\n")
print('total',len(rows),'changed',len(changes),dict(cnt))
for c in D: print(c,len(D[c]))
print('--- biggest')
for c,n,nn,p,np_,src,st in big[:18]: print(f"{n}{' -> '+nn if nn!=n else ''}: {fmt(p)} -> {fmt(np_)} | {src}")
print('--- unverified')
print('; '.join(f"{n}" for c,n,p,src,st in rows if st=='U'))
