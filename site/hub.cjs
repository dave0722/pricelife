// PriceLife Gaming Hub articles (AdSense overhaul, Dec 9 2026). Facts come from the code at the shipped commit
// (src/game/*, src/world/*, live world.districts) and git history. Written by David Patchen, PriceLife developer.
// img(name, alt): a WebP screenshot in /img/ (scripts/site-pages.cjs drops the figure if the file is missing).
const UPDATED = '2026-12-09';
const img = (name, alt, cap) => ({ __img: name, alt, cap });

const hub = [
{
  path: '/guides/road-to-riches', file: 'guides/road-to-riches.html', guide: true, updated: UPDATED,
  title: 'How Road to Riches Works: Runs, Rides, Levels and Rewards',
  description: 'A complete guide to Road to Riches, the main PriceLife mode: how a 10-item run works, lives and timers, the ten wealth levels from Broke to Trillionaire, rides, the garage and the daily earning limit.',
  h1: 'How Road to Riches works',
  body: `
<p class="lead">Road to Riches is the heart of PriceLife. You type the price of real items, every good guess earns virtual money, and that money carries you up a ten-level road from <em>Broke</em> to <em>Trillionaire</em>, changing your ride along the way. This guide explains exactly how a run works and how progress adds up.</p>
<nav class="toc" aria-label="On this page"><a href="#run">A run</a><a href="#score">Points</a><a href="#levels">Wealth levels</a><a href="#rides">Rides and garage</a><a href="#limits">Daily limit</a><a href="#tips">Tips</a></nav>
{{img:rr-round|A Road to Riches price question on a phone, with the item, the price range hint and the number pad|A Road to Riches question: the item, the range hint and the timer.}}
<h2 id="run">What happens in a run</h2>
<p>A run is <strong>10 items</strong>. For each item you see a picture, a short name and a price range, and you type the price you think it sells for in the United States, in whole dollars.</p>
<ul>
<li><strong>15 seconds per item.</strong> The garage's Time Boost upgrade adds one second per level, up to five extra seconds.</li>
<li><strong>A range hint</strong> that always contains the real price. The real price is deliberately placed off-centre, so guessing the middle of the range is not a winning strategy on its own.</li>
<li><strong>3 lives.</strong> You lose one when a guess is more than 50% away from the real price, or when the clock runs out. Lose all three and the run ends early.</li>
<li><strong>A short drive</strong> after a good guess: about ten seconds behind the wheel of your current ride, steering left and right to collect coins. Coins add a little extra to your fortune, and an occasional boost coin stretches the drive.</li>
</ul>
<p>Leaving a run (for example by switching apps) does not throw it away. When you come back, the menu offers <strong>Resume</strong> and you continue from the next question.</p>
<h2 id="score">How a guess is scored</h2>
<p>Closeness is measured in percent of the real price, so the same rule is fair for a $3 snack and a $3 million house:</p>
<table><thead><tr><th>Your guess is within</th><th>Points</th><th>Card</th></tr></thead><tbody>
<tr><td>1%</td><td>100</td><td><span class="tag gold">Legendary</span> (within 2%)</td></tr>
<tr><td>5%</td><td>80</td><td><span class="tag pink">Epic</span> (within 7%)</td></tr>
<tr><td>10%</td><td>60</td><td><span class="tag cyan">Rare</span> (within 15%)</td></tr>
<tr><td>20%</td><td>40</td><td><span class="tag green">Uncommon</span> (within 30%)</td></tr>
<tr><td>35%</td><td>20</td><td><span class="tag dim">Close</span> (within 50%)</td></tr>
<tr><td>50%</td><td>0</td><td></td></tr>
<tr><td>More than 50% off, or no answer</td><td>&minus;25 and a life</td><td><span class="tag dim">Miss</span></td></tr>
</tbody></table>
<p><strong>Example:</strong> a pair of wireless earbuds really costs $129. A guess of $120 is 7% off and scores 60. A guess of $199 is 54% off: a miss, minus 25 points and a life. The lesson is that on mid-priced items it pays to stay inside the range hint and avoid wild guesses.</p>
<h2 id="levels">The ten wealth levels</h2>
<p>Points become virtual dollars. How much each point is worth grows with your fortune, which is why the early levels go quickly and the later ones take real dedication. These are the thresholds in the game today:</p>
<table><thead><tr><th>Level</th><th>Fortune needed</th><th>Ride</th></tr></thead><tbody>
<tr><td>Broke</td><td>$0</td><td>Lamborfeeties (your own two feet)</td></tr>
<tr><td>Starter</td><td>$5,000</td><td>Skateboard</td></tr>
<tr><td>Getting By</td><td>$600,000</td><td>Bicycle</td></tr>
<tr><td>Comfortable</td><td>$5 million</td><td>Moped scooter</td></tr>
<tr><td>Rich</td><td>$40 million</td><td>SUV</td></tr>
<tr><td>Wealthy</td><td>$300 million</td><td>Electric GT</td></tr>
<tr><td>Elite</td><td>$2.5 billion</td><td>Stretch limo</td></tr>
<tr><td>Billionaire</td><td>$20 billion</td><td>Helicopter</td></tr>
<tr><td>Mogul</td><td>$150 billion</td><td>Fighter jet</td></tr>
<tr><td>Trillionaire</td><td>$1 trillion</td><td>Spaceplane</td></tr>
</tbody></table>
<p>Each level also opens a new stretch of road scenery. Your level is never taken away, and a single huge payout can never jump you past a ride: the game caps any one gain so you always see each new ride arrive. All of this money is virtual. It cannot be bought, withdrawn or exchanged.</p>
<h2 id="rides">Rides and the garage</h2>
<p>Your current ride is the vehicle you drive between questions. The garage lets you upgrade rides with <strong>Road Cash</strong>, the money earned on the road. Upgrades such as Time Boost make runs easier, and the value of your upgrades counts toward your net worth, which matters in the <a href="/guides/open-world">Open World</a>.</p>
<h2 id="limits">The daily earning limit</h2>
<p>To keep the leaderboard fair and progress steady, the replayable modes share one daily pot of paid points: Road to Riches, the Guess Game (practice), the Archive and solo Higher or Lower together pay out up to <strong>1,200 points a day</strong> (New York time). After that you can keep playing as long as you like: questions keep coming, scores still count, and the game shows a clear note that fortune payouts resume after midnight New York time. The Daily Price Ladder is separate and pays double once a day.</p>
<h2 id="tips">Tips for faster progress</h2>
<ul>
<li>Play the <a href="/guides/daily-price-ladder-strategy">Daily Price Ladder</a> every day: it pays double and builds your streak.</li>
<li>Protect your lives. A safe guess near where you think the price is beats a bold guess that could be 50% off.</li>
<li>Use the full clock on expensive items, where a few percent is worth a lot of points.</li>
<li>Read <a href="/guides/price-guessing-guide">The Ultimate Price Guessing Guide</a> for estimation techniques.</li>
</ul>
<p class="cta"><a class="btn" href="/play">Play Road to Riches</a> <a class="btn ghost" href="/guides/game-modes">All game modes</a></p>`,
},
{
  path: '/guides/open-world', file: 'guides/open-world.html', guide: true, updated: UPDATED,
  title: 'PriceLife Open World Guide: Districts, Vehicles, Hunts and Deliveries',
  description: 'Everything about PriceLife Open World: exploring on foot and by vehicle, how net worth unlocks the six districts, Price Hunts, delivery contracts, speedway races and how World earnings work.',
  h1: 'PriceLife Open World guide',
  body: `
<p class="lead">PriceLife Open World is a 3D city you can walk, drive and fly around, built into the same game and the same virtual fortune as the price-guessing modes. Your wealth from Road to Riches decides which districts you can enter, and the activities in the World pay back into that same fortune.</p>
<nav class="toc" aria-label="On this page"><a href="#start">Getting in</a><a href="#move">Moving around</a><a href="#districts">Districts</a><a href="#activities">Activities</a><a href="#money">Earnings</a></nav>
{{img:world-city|A street in PriceLife Open World with houses and the on-screen joystick|Exploring the Open World on foot (early December 2026 build).}}
<h2 id="start">Getting into the World</h2>
<p>Open the World from the World tile on the home map or the World button on the Road to Riches screen. You start in the Starter Neighborhood. The game remembers where you left off, on foot or in a vehicle, and puts you back there next time.</p>
<h2 id="move">Exploring on foot, by car and in the air</h2>
<ul>
<li><strong>On foot:</strong> your character can walk and run. Running has no stamina timer.</li>
<li><strong>Vehicles:</strong> the World has around 40 vehicles, from bikes and city cars to sports cars, vans, helicopters and planes. Vehicles unlock with your wealth level, the same way rides unlock on the Road. Walk up to one and get in; get out anywhere.</li>
<li><strong>Controls:</strong> on a phone you steer with an on-screen joystick and buttons; on a computer you can use the keyboard. A camera button switches between the regular chase view, a zoomed-out view and first person.</li>
<li><strong>The map:</strong> the map screen shows the whole city, which districts are open and where activities are.</li>
</ul>
<h2 id="districts">Districts and how they unlock</h2>
<p>The city is split into six districts. Each one has a gate (a security gate, a bridge checkpoint, a causeway toll and so on) and a <strong>net worth</strong> requirement. Net worth is your cash fortune plus the value of your garage upgrades. Districts open in order, and once a district is unlocked it stays unlocked for good, even if your net worth later changes. The server checks every unlock, so it cannot be faked.</p>
<table><thead><tr><th>District</th><th>Net worth needed</th><th>What's there</th></tr></thead><tbody>
<tr><td>Starter Neighborhood</td><td>Free</td><td>Your first street, starter garage and corner shop</td></tr>
<tr><td>Suburban Heights</td><td>$100,000</td><td>Bigger homes, a shopping strip, harder races</td></tr>
<tr><td>Downtown City</td><td>$5 million</td><td>Skyscrapers, rooftop parking, luxury dealerships</td></tr>
<tr><td>Luxury Hills</td><td>$300 million</td><td>Mansions and scenic hill roads</td></tr>
<tr><td>Billionaire Island</td><td>$20 billion</td><td>Waterfront mansions and a marina</td></tr>
<tr><td>Elite International District</td><td>$1 trillion</td><td>Resorts and a private airport</td></tr>
</tbody></table>
<p>These are the live requirements on the PriceLife server as of the date at the top of this page. Players whose wealth already passed a threshold are granted the district automatically.</p>
<h2 id="activities">Things to do</h2>
<h3>Price Hunts</h3>
<p>Real products are hidden around the city. Walk or drive up to a discovery point, inspect the item, guess its price and see the reveal. You are paid for accuracy, just like a typed guess in Road to Riches. Every hunt item comes from PriceLife's researched item database, and the reveal shows what the price is based on (an average, a list price or a recorded sale).</p>
<h3>Delivery contracts</h3>
<p>Each district has a job board listing three contracts. Accept one, drive to the pickup, load the cargo and take it to its destination. Contract types change the challenge:</p>
<ul>
<li><strong>Fragile:</strong> every hard knock costs 25% of the cargo's condition; a broken load pays nothing.</li>
<li><strong>Urgent:</strong> a time limit, with a 25% bonus for arriving on time and half pay if late. Sports cars earn an extra 20% on urgent jobs.</li>
<li><strong>Multi-stop:</strong> each stop pays more than the last.</li>
<li><strong>Valuable</strong> jobs pay more, and <strong>premium</strong> jobs need a luxury car. Large cargo needs a van, pickup or SUV.</li>
</ul>
<p>Each contract can be completed once per New York day.</p>
<h3>Speedway races</h3>
<p>The speedway hosts Sprint, Circuit and Championship races against five AI rivals. See the <a href="/guides/racing">Racing guide</a> for formats and prizes.</p>
<h2 id="money">How World earnings work</h2>
<p>There is one economy. World activities pay <strong>World points</strong>, which are converted into dollars at a rate tied to your current fortune, so rewards grow as you get richer. World payouts count against a daily cap of <strong>600 World points</strong> per New York day. Nothing in the World can be bought with real money, and nothing has cash value.</p>
<p class="cta"><a class="btn" href="/play">Play PriceLife</a> <a class="btn ghost" href="/guides/racing">Racing guide</a></p>`,
},
{
  path: '/guides/racing', file: 'guides/racing.html', guide: true, updated: UPDATED,
  title: 'PriceLife Racing Guide: Formats, AI Rivals and Prizes',
  description: 'How speedway racing works in PriceLife Open World: Sprint, Circuit and Championship formats, the five AI rivals and their styles, the prize table, daily limits and tips for winning.',
  h1: 'PriceLife racing guide',
  body: `
<p class="lead">The PriceLife speedway is a racetrack inside the Open World where you take your own car against five computer-controlled rivals. Races pay World points by finishing position, converted into your fortune at a rate that grows with your wealth.</p>
{{img:race-track|Overhead view of the PriceLife speedway hairpin with racing kerbs|The speedway's hairpin, seen from above.}}
<h2>Entering a race</h2>
<p>Drive to the speedway and stop at the registration kiosk. Pick a format and register, and you are placed on the starting grid. You need a wheeled road vehicle: bikes, boards and aircraft can't enter.</p>
<h2>The three formats</h2>
<table><thead><tr><th>Format</th><th>Laps</th><th>How to unlock</th></tr></thead><tbody>
<tr><td>Sprint</td><td>1</td><td>Open from the start. You start from the back half of the grid.</td></tr>
<tr><td>Circuit Race</td><td>3</td><td>Open from the start. Tyres, braking and overtakes matter.</td></tr>
<tr><td>Championship</td><td>5</td><td>Finish on the podium (top three) in a Circuit Race.</td></tr>
</tbody></table>
{{img:race-mobile|A PriceLife speedway race on a phone, with the lap timer, the next checkpoint and the touch controls|Racing on a phone: lap timer at the top, touch controls at the bottom.}}
<h2>Your AI opponents</h2>
<p>Every race has the same five rivals. They all run at one pace profile, but each has a personality that changes how they race:</p>
<ul>
<li><strong>Vega Cross</strong> (aggressive): passes close, holds the line, makes more mistakes.</li>
<li><strong>Rook Mason</strong> (cautious): brakes early and rarely errs.</li>
<li><strong>Nova Pike</strong> (balanced): a steady all-rounder.</li>
<li><strong>Dash Kelly</strong> (fast starter): quick off the line.</li>
<li><strong>Echo Lane</strong> (consistent): very few mistakes, lap after lap.</li>
</ul>
<h2>Prizes</h2>
<p>Prizes are set in World points per finishing place:</p>
<table><thead><tr><th>Format</th><th>1st</th><th>2nd</th><th>3rd</th><th>Other finish</th></tr></thead><tbody>
<tr><td>Sprint</td><td>60</td><td>40</td><td>25</td><td>8</td></tr>
<tr><td>Circuit Race</td><td>160</td><td>100</td><td>60</td><td>16</td></tr>
<tr><td>Championship</td><td>320</td><td>200</td><td>120</td><td>32</td></tr>
</tbody></table>
<p>Points are converted into dollars at a rate based on your fortune, so the same win is worth more the richer you are, and the results screen shows the dollar value for your current wealth. Race prizes share the World's daily cap of 600 points.</p>
<h2>Daily limits and fair play</h2>
<ul>
<li>Your first 6 paid races each New York day pay in full, the next 6 pay half, and after that races pay a quarter.</li>
<li>A finish is only paid if it is physically plausible for the car and track, and the server re-checks every claim.</li>
</ul>
<h2>Tips for winning</h2>
<ul>
<li>Start with Sprints to learn the track before committing to three or five laps.</li>
<li>Brake before the hairpin, not in it: a clean exit is faster than a late lunge.</li>
<li>Watch Dash Kelly at the start and expect Vega Cross to defend hard on the inside.</li>
<li>A faster car helps, and better cars unlock as your wealth grows.</li>
</ul>
<p class="cta"><a class="btn" href="/play">Play PriceLife</a> <a class="btn ghost" href="/guides/open-world">Open World guide</a></p>`,
},
{
  path: '/guides/game-modes', file: 'guides/game-modes.html', guide: true, updated: UPDATED,
  title: 'PriceLife Game Modes Explained: Which One Should You Play?',
  description: 'Every PriceLife mode side by side: Road to Riches, Daily Price Ladder, Higher or Lower, Guess Game, Archive, Showdown 1v1, daily challenges and Open World, with timers, lives and rewards.',
  h1: 'PriceLife game modes explained',
  body: `
<p class="lead">PriceLife has several ways to play, all built on one skill: knowing what things cost. Here is what each mode asks of you, how long it takes and what it pays, so you can pick the right one for a coffee break or a long session.</p>
{{img:home-map|The PriceLife home screen: Open World and Road to Riches play buttons, the wealth road from Broke to Rich, and the Mini Games and Ladder button|The home screen, with the Open World, Road to Riches and the mini games.}}
<table><thead><tr><th>Mode</th><th>You do</th><th>Length</th><th>Pays</th></tr></thead><tbody>
<tr><td>Road to Riches</td><td>Type exact prices</td><td>10 items, 15 s each, 3 lives</td><td>Fortune (daily limit)</td></tr>
<tr><td>Daily Price Ladder</td><td>Sort 6 items by price</td><td>2:00, 3 hearts</td><td>Double fortune, once a day</td></tr>
<tr><td>Higher or Lower</td><td>Is the next item dearer?</td><td>10 s per guess, 3 lives</td><td>Fortune per right answer (daily limit)</td></tr>
<tr><td>Guess Game</td><td>Practice typed prices</td><td>Short runs</td><td>Reduced fortune (daily limit)</td></tr>
<tr><td>Archive</td><td>Replay past daily sets</td><td>As the original</td><td>Fortune (daily limit)</td></tr>
<tr><td>Showdown 1v1</td><td>Race a friend live</td><td>Same items for both</td><td>Up to 5 paid matches a day</td></tr>
<tr><td>Open World</td><td>Explore, hunt, deliver, race</td><td>As long as you like</td><td>World points (600 a day)</td></tr>
</tbody></table>
<h2>Road to Riches</h2>
<p>The main mode. Type the price of 10 items with a range hint, earn points for closeness, and drive your ride between questions. Best for steady progress. <a href="/guides/road-to-riches">Full Road to Riches guide</a>.</p>
<h2>Daily Price Ladder</h2>
<p>One puzzle a day, identical for every player and reset at midnight New York time. Drag six items onto a six-step ladder, cheapest at the bottom. Submit whenever you like; correct steps lock and reveal their price, wrong ones bounce back and cost a heart. Steps locked on the first submit are worth 150, the second 100, later 50, plus 100 for a perfect first submit (1,000 maximum). <a href="/guides/daily-price-ladder-strategy">Ladder strategy</a>.</p>
<h2>Higher or Lower</h2>
<p>You see one price and a second item without one: tap up or down. The two prices always differ by at least 1.3 times, and the gaps narrow over your first 20 answers from up to 10 times down to 4 times, so long streaks get genuinely hard. <a href="/guides/higher-or-lower-strategy">Higher or Lower strategy</a>.</p>
<h2>Guess Game and Archive</h2>
<p>The Guess Game is relaxed typed-price practice with a shuffled item pool, so items don't repeat until you have seen them all. The first three runs of a day pay half rate, later runs a smaller share. The Archive replays earlier daily sets with the same items; replays never change your streak.</p>
<h2>Showdown 1v1</h2>
<p>Invite a friend with a link or a 6-character code. Both players get the same items in the same order, the server checks every answer and picks the winner. Choose a typed-price match (highest points wins, ties go to more exact answers) or a Higher or Lower match (most right answers). Garage upgrades don't apply, so it's a fair fight.</p>
<h2>Daily challenges</h2>
<p>Three challenges a day, one easy, one medium and one hard, drawn from a rotating pool. Each pays once per day.</p>
<h2>Open World</h2>
<p>A 3D city where your wealth unlocks districts, with Price Hunts, delivery contracts and speedway races. <a href="/guides/open-world">Open World guide</a> and <a href="/guides/racing">Racing guide</a>.</p>
<h2>Which mode should I play?</h2>
<ul><li><strong>Two minutes:</strong> the Daily Price Ladder.</li><li><strong>Ten minutes:</strong> a Road to Riches run or two.</li><li><strong>With a friend:</strong> Showdown.</li><li><strong>To relax:</strong> drive around the Open World.</li></ul>
<p class="cta"><a class="btn" href="/play">Play now</a></p>`,
},
{
  path: '/guides/price-guessing-guide', file: 'guides/price-guessing-guide.html', guide: true, updated: UPDATED,
  title: 'The Ultimate Price Guessing Guide: How to Estimate What Anything Costs',
  description: 'A practical guide to estimating prices: anchors and reference prices, unit pricing, how retail prices are built, category price ladders, luxury and record sales, with worked examples.',
  h1: 'The ultimate price guessing guide',
  body: `
<p class="lead">Estimating a price is a skill you can train. Good estimators don't memorise thousands of prices; they keep a few reliable reference points and reason from them. This guide sets out the methods, with examples you can use in PriceLife and at the shop.</p>
<nav class="toc" aria-label="On this page"><a href="#anchors">Anchors</a><a href="#retail">How retail prices are built</a><a href="#ladder">Category ladders</a><a href="#cheap">Cheap or expensive?</a><a href="#examples">Worked examples</a></nav>
<h2 id="anchors">1. Start from anchors you trust</h2>
<p>An anchor is a price you know well: a gallon of milk, a tank of gas, your phone, your rent. When you meet an unfamiliar item, compare it to the nearest anchor and adjust. "A blender is a small kitchen appliance like a toaster, but with a stronger motor" gets you closer than a blind guess.</p>
<p>Build anchors across the scale: a few under $10, a few around $100, $1,000, $30,000 (a new mid-size car) and $400,000 (a typical US house). Then most items fall between two of them.</p>
<h2 id="retail">2. Understand how retail prices are built</h2>
<ul>
<li><strong>Charm pricing:</strong> shop prices cluster just under round numbers: $4.99, $19.99, $299. If your estimate is $21, $19.99 is more likely than $22.50.</li>
<li><strong>Price points by category:</strong> electronics sit on familiar tiers ($49, $99, $199, $499, $999). Groceries are priced per unit or per pound.</li>
<li><strong>Size and quantity:</strong> a bigger pack costs more in total but usually less per unit. Ask "how much per ounce, per item, per use?"</li>
<li><strong>Brand premium:</strong> a famous brand can cost two to five times a generic one for the same function.</li>
<li><strong>List price vs. sale price:</strong> PriceLife uses typical US retail or average prices, not a one-day deal.</li>
</ul>
<h2 id="ladder">3. Think in category ladders</h2>
<p>Within a category, prices climb in rough multiples. Knowing the steps helps you place an item quickly:</p>
<table><thead><tr><th>Category</th><th>Budget</th><th>Mid-range</th><th>Premium</th></tr></thead><tbody>
<tr><td>Headphones</td><td>$20 to $50</td><td>$100 to $200</td><td>$300 and up</td></tr>
<tr><td>Watches</td><td>$20 to $100</td><td>$200 to $1,000</td><td>$5,000 and up</td></tr>
<tr><td>Cars (new)</td><td>About $25,000</td><td>$40,000 to $60,000</td><td>$100,000 and up</td></tr>
</tbody></table>
<p>These bands are rules of thumb for reasoning, not quotes. Identify which rung an item is on from its materials, brand and features, then refine within it.</p>
<h2 id="cheap">4. Signals that an item is expensive (or cheap)</h2>
<ul>
<li><strong>Materials:</strong> solid wood, leather, precious metal and carbon fibre push prices up; plastic and pressed board pull them down.</li>
<li><strong>Labour and rarity:</strong> hand-made, limited or one-of-a-kind items carry big premiums. Auction records for art and collectibles can be millions of times a mass-produced equivalent.</li>
<li><strong>Weight and size:</strong> large items cost more to ship and store, which shows in the price.</li>
<li><strong>Consumables:</strong> things you buy every week are usually cheap per unit; things you buy once a decade are not.</li>
</ul>
<h2 id="examples">5. Worked examples</h2>
<p><strong>A dozen large eggs.</strong> Anchor: you know a carton of milk is a few dollars. Eggs are a similar staple, but their US average price has swung a lot in recent years, so think "a few dollars" and check recent memory rather than an old price.</p>
<p><strong>A cordless drill.</strong> Power tools sit on tiers. A basic homeowner drill is under $100; a professional brushless kit with batteries is a few hundred. If the picture shows two batteries and a case, aim at the upper tier.</p>
<p><strong>A used private jet.</strong> No everyday anchor helps here, so use known orders of magnitude: small jets cost millions, large business jets tens of millions. Getting the right power of ten matters far more than the exact digits, because scoring is in percent.</p>
<h2>Why percent matters</h2>
<p>PriceLife scores how far off you are as a percentage of the real price. Being $5 off on a $10 item is a 50% miss; being $5,000 off a $100,000 car is a 5% bullseye. Read <a href="/guides/percent-off-explained">Percent off, explained</a> for more examples, and <a href="/guides/price-guessing-tips">tips for getting better</a> for practice drills.</p>
<p class="cta"><a class="btn" href="/play">Test yourself in PriceLife</a></p>`,
},
{
  path: '/guides/us-dollar-pricing', file: 'guides/us-dollar-pricing.html', guide: true, updated: UPDATED,
  title: 'How US Dollar Pricing Works in PriceLife (and Tips for International Players)',
  description: 'Why PriceLife prices are in US dollars, what "US retail price" means, where the numbers come from, and how players outside the United States can guess well.',
  h1: 'How US dollar pricing works in PriceLife',
  body: `
<p class="lead">Every price in PriceLife is a United States price in US dollars (USD). That holds whatever language the game is shown in and wherever you play from. This page explains why, what those prices represent and how to play well if you live elsewhere.</p>
<h2>Why US dollars?</h2>
<ul>
<li><strong>One fair answer for everyone.</strong> The Daily Price Ladder and the leaderboard are shared by all players, so each item needs a single correct price.</li>
<li><strong>Checkable sources.</strong> The United States publishes detailed, public average-price data, such as the Bureau of Labor Statistics average prices and USDA retail produce prices, which lets PriceLife base everyday items on official numbers rather than guesses.</li>
<li><strong>A common reference.</strong> Many products, from phones to cars, are launched with a published US list price (MSRP).</li>
</ul>
<h2>What "US retail price" means here</h2>
<p>For everyday goods, the answer is a typical US price: a national average or a common list price, not a single store's promotion. For new products it is usually the manufacturer's suggested US retail price. For rare items, luxury goods and collectibles it is a reported sale result, such as an auction record, and those are historical prices. Sales tax is not included, because US prices are normally shown before tax. Read <a href="/guides/how-prices-are-researched">how PriceLife researches its prices</a> for the full method.</p>
<h2>Not your local price</h2>
<p>If you live outside the US, the price of the same item where you are may be quite different because of taxes (VAT is often included in shelf prices abroad), import duties, local competition and exchange rates. PriceLife does not convert prices into your currency, so a guess based on your local price tag can be off. Think "what would this cost in an American store?"</p>
<h2>Tips for international players</h2>
<ul>
<li><strong>Convert once, roughly.</strong> If you know a local price, convert it to dollars at a round exchange rate, then adjust.</li>
<li><strong>Remove VAT.</strong> If your country includes 20% VAT in shelf prices, the pre-tax price is about 17% lower.</li>
<li><strong>Use global price points.</strong> Phones, consoles and many electronics launch at round US prices like $499 or $999 that are widely reported.</li>
<li><strong>Remember US units.</strong> Groceries are often per pound or per gallon in US data: a gallon is about 3.8 litres, a pound about 454 grams.</li>
<li><strong>Use the range hint.</strong> In Road to Riches the range always contains the answer, which removes most currency confusion.</li>
</ul>
<h2>Language vs. currency</h2>
<p>The game follows your device's language (English, Spanish, Portuguese, French, German and Hindi are available), but numbers stay in dollars. Changing the language changes the words, not the prices.</p>
<p class="cta"><a class="btn" href="/play">Play PriceLife</a> <a class="btn ghost" href="/guides/price-guessing-guide">Price guessing guide</a></p>`,
},
];

const hubPage = {
  path: '/hub', file: 'hub.html', updated: UPDATED,
  title: 'PriceLife Gaming Hub: Guides, Strategy and Updates',
  description: 'The PriceLife Gaming Hub: original guides to every mode, the Open World and racing, price-estimation strategy, US pricing, FAQ and the development log.',
  h1: 'PriceLife Gaming Hub',
  body: `
<p class="lead">Everything written about PriceLife in one place: how each mode works, how to get better at estimating prices, and what has changed in the game. Every article is written by the developer from the game itself, and is useful even if you never play.</p>
<h2>Start here</h2>
<div class="cards">
<a class="card" href="/how-to-play"><strong>How to play PriceLife</strong><span>Rules, scoring and rewards for every mode.</span></a>
<a class="card" href="/guides/game-modes"><strong>Game modes explained</strong><span>Every mode side by side, and which to pick.</span></a>
<a class="card" href="/faq"><strong>FAQ</strong><span>Free? Mobile? Desktop? Saves? Prices?</span></a>
</div>
<h2>Modes in depth</h2>
<div class="cards">
<a class="card" href="/guides/road-to-riches"><strong>How Road to Riches works</strong><span>Runs, wealth levels, rides and the daily limit.</span></a>
<a class="card" href="/guides/open-world"><strong>Open World guide</strong><span>Districts, vehicles, Price Hunts and deliveries.</span></a>
<a class="card" href="/guides/racing"><strong>Racing guide</strong><span>Formats, AI rivals and the prize table.</span></a>
<a class="card" href="/guides/daily-price-ladder-strategy"><strong>Daily Price Ladder strategy</strong><span>Place items in the right order.</span></a>
<a class="card" href="/guides/higher-or-lower-strategy"><strong>Higher or Lower strategy</strong><span>Think in ratios, build streaks.</span></a>
</div>
<h2>Price-guessing skills</h2>
<div class="cards">
<a class="card" href="/guides/price-guessing-guide"><strong>The ultimate price guessing guide</strong><span>Anchors, retail pricing and worked examples.</span></a>
<a class="card" href="/guides/price-guessing-tips"><strong>Tips for getting better</strong><span>Drills, strategies and common mistakes.</span></a>
<a class="card" href="/guides/percent-off-explained"><strong>Percent off, explained</strong><span>Why closeness is measured in percent.</span></a>
<a class="card" href="/guides/us-dollar-pricing"><strong>How US dollar pricing works</strong><span>For players everywhere.</span></a>
<a class="card" href="/guides/how-prices-are-researched"><strong>How prices are researched</strong><span>The sources behind the numbers.</span></a>
</div>
<h2>News</h2>
<div class="cards"><a class="card" href="/updates"><strong>Development and updates</strong><span>A dated log of what was built and changed.</span></a></div>`,
};

module.exports = { hub, hubPage, img, UPDATED };
