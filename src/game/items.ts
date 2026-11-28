/**
 * PriceLife demo price-question database.
 *
 * IMPORTANT: every price here is DEMO DATA. Each entry carries a price basis and
 * a source note, but none has been through the admin verification step the plan
 * requires (status: "unverified"). Before launch, an administrator must confirm
 * each price against the listed source type and set `verifiedOn`.
 *
 * No brand names or brand logos are used; images are Microsoft Fluent Emoji 3D (MIT).
 */
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Category = 'everyday' | 'tech' | 'home' | 'fashion' | 'vehicles' | 'luxury' | 'wild' | 'records';
export type PriceType = 'retail' | 'average' | 'auction' | 'msrp' | 'estimate' | 'procurement';

export interface Item {
  id: string;
  name: string;
  description: string;
  image: string; // key into assets/items
  price: number; // USD
  priceType: PriceType;
  basis: string; // human-readable price basis + source note
  status: 'unverified' | 'verified';
  verifiedOn: string | null;
  difficulty: Difficulty;
  category: Category;
  fact: string;
}

type Row = [id: string, name: string, description: string, image: string, price: number, priceType: PriceType, basis: string, difficulty: Difficulty, category: Category, fact: string];

const ROWS: Row[] = [
  // ---------- EVERYDAY (easy) ----------
  ['bread', 'Loaf of White Bread', 'One 1-lb loaf of sliced white bread.', 'bread', 2, 'average', 'US city average, BLS CPI average-price series (approx.)', 'easy', 'everyday', 'Bread prices are tracked monthly by the US Bureau of Labor Statistics.'],
  ['eggs', 'Dozen Large Eggs', 'A carton of 12 grade-A large eggs.', 'egg', 3.5, 'average', 'US city average, BLS CPI average-price series (approx., volatile)', 'easy', 'everyday', 'Egg prices can swing wildly when bird-flu outbreaks hit farms.'],
  ['milk', 'Gallon of Whole Milk', 'One gallon of fortified whole milk.', 'milk', 4, 'average', 'US city average, BLS CPI average-price series (approx.)', 'easy', 'everyday', 'A gallon of milk weighs about 8.6 pounds.'],
  ['bananas', 'Pound of Bananas', 'About three medium bananas.', 'banana', 0.65, 'average', 'US city average, BLS CPI average-price series (approx.)', 'easy', 'everyday', 'Bananas are one of the cheapest fruits per pound in the US.'],
  ['latte', 'Large Coffee-Shop Latte', 'A 20-oz latte from a typical cafe.', 'coffee', 5.5, 'estimate', 'Typical US cafe menu price (estimate)', 'easy', 'everyday', 'Most of a latte is steamed milk, not coffee.'],
  ['pizza', 'Large Cheese Pizza', 'A 14-inch cheese pizza from a local pizzeria.', 'pizza', 18, 'estimate', 'Typical US pizzeria menu price (estimate)', 'easy', 'everyday', 'Americans eat roughly 3 billion pizzas a year.'],
  ['doughnut', 'Glazed Doughnut', 'One classic glazed doughnut.', 'doughnut', 1.5, 'estimate', 'Typical US bakery price (estimate)', 'easy', 'everyday', 'National Doughnut Day falls on the first Friday of June.'],
  ['popcorn', 'Large Movie Popcorn', 'A large tub of buttered popcorn at the cinema.', 'popcorn', 9, 'estimate', 'Typical US cinema concession price (estimate)', 'easy', 'everyday', 'Concessions are where many theaters make most of their profit.'],
  ['ticket', 'Movie Ticket', 'One adult evening ticket.', 'ticket', 11.5, 'average', 'US average ticket price, industry reports (approx.)', 'easy', 'everyday', 'Matinee showings are usually cheaper than evening ones.'],
  ['gas', 'Gallon of Regular Gas', 'One gallon of regular unleaded.', 'fuel', 3.1, 'average', 'US national average, EIA weekly retail (approx.)', 'easy', 'everyday', 'California usually has the highest gas prices in the continental US.'],
  ['bubbletea', 'Bubble Tea', 'A large milk tea with tapioca pearls.', 'bubbletea', 6.5, 'estimate', 'Typical US tea-shop price (estimate)', 'easy', 'everyday', 'The chewy pearls are made from cassava starch.'],
  ['cake', 'Custom Birthday Cake', 'An 8-inch decorated bakery cake.', 'cake', 60, 'estimate', 'Typical US bakery price (estimate)', 'easy', 'everyday', 'Elaborate custom cakes can cost several hundred dollars.'],
  ['xmastree', 'Real 7-ft Christmas Tree', 'A fresh-cut Fraser fir from a lot.', 'xmastree', 90, 'estimate', 'Typical US tree-lot price (estimate)', 'easy', 'home', 'A Christmas tree takes around 7–10 years to grow.'],
  ['bulb', 'LED Light Bulb', 'One 60-watt-equivalent LED bulb.', 'bulb', 3, 'estimate', 'Typical US hardware-store price (estimate)', 'easy', 'home', 'An LED bulb can last over 10 years of normal use.'],
  ['teddy', 'Plush Teddy Bear', 'A 16-inch soft teddy bear.', 'teddy', 25, 'estimate', 'Typical US toy-store price (estimate)', 'easy', 'everyday', 'The teddy bear was named after President Theodore Roosevelt.'],
  ['hammer', 'Claw Hammer', 'A 16-oz steel claw hammer.', 'hammer', 20, 'estimate', 'Typical US hardware-store price (estimate)', 'easy', 'home', 'A 16-oz hammer is the most common general-purpose size.'],
  ['basketball', 'Indoor Basketball', 'A regulation-size composite basketball.', 'basketball', 40, 'estimate', 'Typical US sporting-goods price (estimate)', 'easy', 'everyday', 'A regulation men\'s ball is 29.5 inches around.'],
  ['backpack', 'School Backpack', 'A sturdy everyday backpack.', 'backpack', 50, 'estimate', 'Typical US retail price (estimate)', 'easy', 'fashion', 'Backpacks should weigh no more than 10–15% of your body weight when full.'],
  ['arcadestick', 'Arcade Fight Stick', 'A tournament-style arcade joystick controller.', 'joystick', 150, 'estimate', 'Typical US retail price (estimate)', 'easy', 'tech', 'Arcade sticks use the same parts as real arcade cabinets.'],
  ['printer', 'Home Inkjet Printer', 'An all-in-one print/scan/copy printer.', 'printer', 100, 'estimate', 'Typical US retail price (estimate)', 'easy', 'tech', 'Many printers are sold near cost; ink is where the profit is.'],
  ['skateboard', 'Complete Skateboard', 'Deck, trucks and wheels, ready to ride.', 'skateboard', 110, 'estimate', 'Typical US skate-shop price (estimate)', 'easy', 'everyday', 'Skateboarding became an Olympic sport in 2021.'],
  ['shoes', 'Running Shoes', 'A pair of mid-range cushioned running shoes.', 'runningshoe', 140, 'estimate', 'Typical US retail price (estimate)', 'easy', 'fashion', 'Runners often replace shoes every 300–500 miles.'],
  ['sunglasses', 'Polarized Sunglasses', 'Mid-range polarized sunglasses.', 'sunglasses', 180, 'estimate', 'Typical US retail price (estimate)', 'easy', 'fashion', 'Polarized lenses cut glare reflected off water and roads.'],
  ['tent', '4-Person Camping Tent', 'A dome tent with rain fly.', 'tent', 200, 'estimate', 'Typical US outdoor-store price (estimate)', 'easy', 'everyday', 'Tents are rated by how many sleeping bags fit, not comfort.'],
  ['toilet', 'Standard Toilet', 'A basic two-piece toilet (fixture only).', 'toilet', 250, 'estimate', 'Typical US home-improvement price (estimate)', 'easy', 'home', 'Modern US toilets use about 1.28–1.6 gallons per flush.'],
  ['headphones', 'Noise-Cancelling Headphones', 'Premium over-ear wireless headphones.', 'headphone', 350, 'estimate', 'Typical US retail price (estimate)', 'easy', 'tech', 'Active noise cancelling plays "anti-noise" to cancel sound waves.'],
  ['robotvac', 'Robot Vacuum', 'A mid-range self-driving vacuum.', 'robot', 400, 'estimate', 'Typical US retail price (estimate)', 'easy', 'home', 'Some robot vacuums map your home with lasers.'],
  ['console', 'Next-Gen Game Console', 'A current-generation home console with disc drive.', 'videogame', 500, 'msrp', 'Typical launch list price of current consoles (estimate)', 'easy', 'tech', 'Consoles are often sold at a loss at launch.'],
  ['tv65', '65-inch 4K TV', 'A mid-range 65" 4K smart TV.', 'tv', 600, 'estimate', 'Typical US retail price (estimate)', 'easy', 'tech', 'TV prices per inch have dropped dramatically over 20 years.'],
  ['bicycle', 'Hybrid Bicycle', 'A mid-range commuter/hybrid bike.', 'bicycle', 650, 'estimate', 'Typical US bike-shop price (estimate)', 'easy', 'vehicles', 'There are over 1 billion bicycles in the world.'],
  ['laptop', 'Mid-Range Laptop', 'A 15-inch everyday laptop.', 'laptop', 800, 'estimate', 'Typical US retail price (estimate)', 'easy', 'tech', 'The first commercial laptops weighed over 20 pounds.'],
  ['phone', 'Flagship Smartphone', 'A top-tier smartphone with 256 GB storage.', 'phone', 1000, 'msrp', 'Typical flagship list price (estimate)', 'easy', 'tech', 'A modern phone is millions of times more powerful than Apollo guidance computers.'],

  // ---------- MEDIUM ----------
  ['mattress', 'Queen Mattress', 'A mid-range queen memory-foam mattress.', 'bed', 1100, 'estimate', 'Typical US retail price (estimate)', 'medium', 'home', 'People spend about a third of their lives in bed.'],
  ['sofa', '3-Seat Sofa', 'A fabric three-seat living-room sofa.', 'couch', 1300, 'estimate', 'Typical US furniture-store price (estimate)', 'medium', 'home', 'A good sofa frame is usually kiln-dried hardwood.'],
  ['camera', 'Full-Frame Mirrorless Camera', 'Camera body only, no lens.', 'camera', 2000, 'estimate', 'Typical US retail price (estimate)', 'medium', 'tech', 'Full-frame sensors are the size of a 35 mm film frame.'],
  ['puppy', 'Purebred Puppy', 'A puppy from a reputable breeder.', 'dog', 2000, 'estimate', 'Typical US breeder price (estimate; varies by breed)', 'medium', 'wild', 'Adoption fees at shelters are usually a fraction of breeder prices.'],
  ['scooter', '50cc Motor Scooter', 'A new small-engine city scooter.', 'scooter', 2200, 'estimate', 'Typical US dealer price (estimate)', 'medium', 'vehicles', 'Many 50cc scooters top out around 30–40 mph.'],
  ['gamingpc', 'High-End Gaming PC', 'A prebuilt desktop with a top graphics card.', 'desktop', 2500, 'estimate', 'Typical US retail price (estimate)', 'medium', 'tech', 'The graphics card is often the most expensive part.'],
  ['handbag', 'Designer Leather Handbag', 'A luxury-label leather tote.', 'purse', 3000, 'estimate', 'Typical luxury boutique price (estimate)', 'medium', 'fashion', 'Some rare handbags resell for more than they cost new.'],
  ['sax', 'Professional Alto Saxophone', 'A pro-grade brass alto sax.', 'sax', 4000, 'estimate', 'Typical US music-store price (estimate)', 'medium', 'luxury', 'The saxophone was invented by Adolphe Sax in the 1840s.'],
  ['ring', '1-Carat Engagement Ring', 'A diamond solitaire in 14k gold.', 'ring', 5500, 'average', 'US average engagement-ring spend, wedding-industry surveys (approx.)', 'medium', 'luxury', 'Lab-grown diamonds now cost far less than mined ones.'],
  ['watch', 'Swiss Automatic Watch', 'A luxury stainless-steel automatic watch.', 'watch', 9000, 'estimate', 'Typical luxury retail price (estimate)', 'medium', 'luxury', 'Automatic watches wind themselves from wrist movement.'],
  ['tuition', 'One Year of In-State Tuition', 'Tuition and fees at a public 4-year college.', 'gradcap', 11600, 'average', 'US average, College Board Trends in College Pricing (approx.)', 'medium', 'everyday', 'Room and board usually costs about as much again.'],
  ['motorcycle', 'Cruiser Motorcycle', 'A new mid-size cruiser motorcycle.', 'motorcycle', 12000, 'estimate', 'Typical US dealer price (estimate)', 'medium', 'vehicles', 'Cruisers have a low seat and relaxed riding position.'],
  ['homebattery', 'Home Battery Backup', 'A whole-home battery, installed.', 'battery', 15000, 'estimate', 'Typical US installed price (estimate)', 'medium', 'home', 'Home batteries can store solar power for night-time use.'],
  ['compactcar', 'New Compact Car', 'A base-trim new compact sedan.', 'car', 23000, 'msrp', 'Typical base list price (estimate)', 'medium', 'vehicles', 'Compact cars are among the most fuel-efficient gas cars.'],
  ['tractor', 'Compact Utility Tractor', 'A small 25-horsepower tractor with loader.', 'tractor', 30000, 'estimate', 'Typical US dealer price (estimate)', 'medium', 'vehicles', 'Compact tractors are popular with hobby farmers.'],
  ['wedding', 'Average US Wedding', 'Total cost of a typical American wedding.', 'wedding', 33000, 'average', 'US average, wedding-industry annual survey (approx.)', 'medium', 'everyday', 'The venue is usually the single biggest wedding cost.'],
  ['newcar', 'Average New Car', 'What Americans pay on average for a new vehicle.', 'suv', 49000, 'average', 'US average transaction price, industry reports (approx.)', 'medium', 'vehicles', 'SUVs and trucks pull the average up.'],
  ['boat', '21-ft Bowrider Boat', 'A new family runabout with outboard motor.', 'motorboat', 60000, 'estimate', 'Typical US dealer price (estimate)', 'medium', 'vehicles', 'Boat owners joke that BOAT stands for "Bust Out Another Thousand".'],
  ['pickup', 'Full-Size Pickup Truck', 'A new well-equipped full-size pickup.', 'pickup', 62000, 'average', 'US average transaction price for full-size pickups (approx.)', 'medium', 'vehicles', 'Full-size pickups are the best-selling vehicles in the US.'],
  ['piano', 'Concert Grand Piano', 'A new 9-foot concert grand.', 'piano', 190000, 'estimate', 'Typical list price of a premium 9-ft grand (estimate)', 'medium', 'luxury', 'A grand piano has about 12,000 parts.'],
  ['sailboat', '40-ft Cruising Sailboat', 'A used blue-water cruising sailboat.', 'sailboat', 200000, 'estimate', 'Typical US used-boat listing (estimate)', 'medium', 'vehicles', 'Sailboats are measured by length overall (LOA).'],
  ['ambulance', 'New Ambulance', 'A fully equipped Type I ambulance.', 'ambulance', 300000, 'estimate', 'Typical municipal procurement price (estimate)', 'medium', 'vehicles', 'Medical equipment can cost as much as the vehicle.'],
  ['house', 'Median US Home', 'Median sale price of an existing US home.', 'house', 415000, 'average', 'US median existing-home sale price, realtor association data (approx.)', 'medium', 'home', 'Home prices vary enormously by region.'],

  // ---------- HARD / WILD ----------
  ['helicopter', 'Light Helicopter', 'A new 4-seat piston helicopter.', 'helicopter', 500000, 'estimate', 'Typical manufacturer list price (estimate)', 'hard', 'vehicles', 'Helicopter pilots need both hands and both feet to fly.'],
  ['plane', '4-Seat Single-Engine Plane', 'A new four-seat training/touring airplane.', 'smallplane', 500000, 'estimate', 'Typical manufacturer list price (estimate)', 'hard', 'vehicles', 'The most-produced aircraft in history is a 4-seat single-engine plane.'],
  ['bus', '40-ft City Bus', 'A new diesel transit bus.', 'bus', 600000, 'procurement', 'Typical US transit-agency procurement price (estimate)', 'hard', 'vehicles', 'Electric buses typically cost hundreds of thousands more.'],
  ['firetruck', 'Fire Engine', 'A new custom pumper fire truck.', 'fireengine', 1000000, 'procurement', 'Typical US municipal procurement price (estimate)', 'hard', 'vehicles', 'Fire trucks are often custom-built and take over a year to deliver.'],
  ['locomotive', 'Diesel Freight Locomotive', 'A new heavy-haul diesel-electric locomotive.', 'locomotive', 3000000, 'procurement', 'Typical railroad procurement price (estimate)', 'hard', 'vehicles', 'A locomotive\'s diesel engine powers electric motors on the axles.'],
  ['island', 'Small Private Island', 'A small undeveloped Caribbean island listing.', 'island', 5000000, 'estimate', 'Typical private-island listing price (estimate)', 'hard', 'wild', 'Some private islands are cheaper than a big-city penthouse.'],
  ['violin', '1721 Stradivari Violin', 'The "Lady Blunt" violin, sold at a 2011 charity auction.', 'violin', 15900000, 'auction', 'Reported auction result, 2011 online charity auction', 'hard', 'records', 'Only around 650 Stradivari instruments survive.'],
  ['racecar', 'Open-Wheel Race Car', 'Estimated cost to build one top-tier open-wheel race car.', 'racecar', 15000000, 'estimate', 'Commonly cited estimate for a top-tier race car build (estimate)', 'hard', 'wild', 'The engine alone can cost millions.'],
  ['coin', '1933 Gold Double Eagle', 'A $20 US gold coin, sold at auction in 2021.', 'coin', 18900000, 'auction', 'Reported auction result, 2021 New York auction', 'hard', 'records', 'It is the only 1933 Double Eagle that can be legally owned privately.'],
  ['rollercoaster', 'Record Steel Roller Coaster', 'Building a record-breaking steel coaster.', 'rollercoaster', 30000000, 'estimate', 'Commonly cited construction cost for major coasters (estimate)', 'hard', 'wild', 'The tallest coasters climb over 450 feet.'],
  ['trex', 'T. rex Skeleton "Stan"', 'A real Tyrannosaurus rex skeleton, sold at auction in 2020.', 'trex', 31800000, 'auction', 'Reported auction result, October 2020 New York auction', 'hard', 'records', 'Stan is about 67 million years old.'],
  ['stego', 'Stegosaurus Skeleton "Apex"', 'A Stegosaurus skeleton, sold at auction in 2024.', 'sauropod', 44600000, 'auction', 'Reported auction result, July 2024 New York auction', 'hard', 'records', 'It set a record for the most expensive fossil sold at auction.'],
  ['racehorse', 'Champion Racehorse', 'A champion thoroughbred stallion sold for breeding in 2000.', 'horse', 70000000, 'auction', 'Widely reported private sale for a champion stallion, 2000 (approx.)', 'hard', 'records', 'Breeding rights, not racing, drive prices this high.'],
  ['rocket', 'Reusable Rocket Launch', 'Published list price for one commercial launch on a reusable medium-lift rocket.', 'rocket', 70000000, 'msrp', 'Published commercial list price (approx.)', 'hard', 'wild', 'Reusing boosters cut launch costs dramatically.'],
  ['bizjet', 'Large-Cabin Private Jet', 'A new long-range business jet.', 'airplane', 75000000, 'estimate', 'Typical manufacturer list price (estimate)', 'hard', 'luxury', 'Some private jets can fly nonstop from New York to Hong Kong.'],
  ['painting', 'Record Renaissance Painting', 'The most expensive painting ever sold at auction (2017).', 'painting', 450300000, 'auction', 'Reported auction result, November 2017 New York auction', 'hard', 'records', 'It sold for more than double the previous painting record.'],
  ['stadium', 'New Pro Football Stadium', 'Construction cost of a new pro-size domed stadium.', 'stadium', 2000000000, 'estimate', 'Commonly cited construction cost (estimate; ranges widely)', 'hard', 'wild', 'Some recent stadiums cost more than $5 billion.'],
  ['cruiseship', 'Mega Cruise Ship', 'Building one of the world\'s largest cruise ships.', 'ship', 2000000000, 'estimate', 'Commonly cited build cost for the largest cruise ships (estimate)', 'hard', 'wild', 'The biggest cruise ships carry over 7,000 passengers.'],
  ['telescope', 'Flagship Space Telescope', 'Total cost of a flagship infrared space telescope launched in 2021.', 'telescope', 10000000000, 'procurement', 'Reported total program cost (approx.)', 'hard', 'records', 'Its mirror is coated with a microscopically thin layer of gold.'],
];

export const ITEMS: Item[] = ROWS.map(([id, name, description, image, price, priceType, basis, difficulty, category, fact]) => ({
  id, name, description, image, price, priceType, basis, status: 'unverified', verifiedOn: null, difficulty, category, fact,
}));

export const ITEM_BY_ID: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

/** Add extra playable items (Practice pool) to the lookup used by in-flight runs. Does not change ITEMS / Daily. */
export function registerItems(extra: readonly Item[]): void {
  for (const i of extra) if (!ITEM_BY_ID[i.id]) ITEM_BY_ID[i.id] = i;
}

export const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  retail: 'Retail price', average: 'National average', auction: 'Auction result', msrp: 'List price', estimate: 'Typical price (estimate)', procurement: 'Purchase cost',
};
