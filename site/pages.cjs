// Crawlable static pages for pricelife.app (AdSense "low value content" fix, Nov 29 2026).
// Every game fact here comes from the code (src/game/*, src/road/*, src/showdown/*); keep them in sync when rules change.
// No invented stats, prices, player counts or testimonials. Privacy / Terms are rendered from src/legal/texts.ts.
const CONTACT = 'daviddpatchen@gmail.com';

const pages = [
  {
    path: '/how-to-play', file: 'how-to-play.html', nav: 'How to Play',
    title: 'How to Play PriceLife: Rules for Every Mode',
    description: 'Full rules for PriceLife: Road to Riches, the Daily Price Ladder, Higher or Lower, Showdown 1v1 and the Open World. Timers, lives, scoring bands and how your virtual fortune grows.',
    h1: 'How to play PriceLife',
    body: `
<p class="lead">PriceLife is a free price-guessing game you play in your browser. You look at an everyday item, a gadget, a car or something wildly expensive, and you guess what it really costs. The closer you get, the more virtual money you earn, and that money moves you up a ten-level road from <em>Broke</em> to <em>Trillionaire</em>. Nothing is ever charged, and all money in the game is pretend.</p>
<nav class="toc" aria-label="On this page"><a href="#road">Road to Riches</a><a href="#ladder">Daily Price Ladder</a><a href="#hol">Higher or Lower</a><a href="#showdown">Showdown 1v1</a><a href="#world">Open World</a><a href="#scoring">Scoring</a><a href="#fortune">Your fortune</a></nav>

<h2 id="road">Road to Riches (the main game)</h2>
<p>Road to Riches is the mode on the big tile of the home screen, labelled <strong>Road to Riches · Type the price</strong>. A run has <strong>10 items</strong>. For each one you type the price you think it sells for, in whole dollars, using the number pad.</p>
<ul>
<li><strong>Clock:</strong> 15 seconds per item. The garage's Time Boost upgrade adds one second per level, up to five extra seconds.</li>
<li><strong>Range hint:</strong> each item shows a price range that always contains the real price. The real price is deliberately not in the middle of the range, so the hint narrows things down without giving the answer away.</li>
<li><strong>Lives:</strong> you have 3. You lose one if your guess is more than 50% off the real price or if the clock runs out.</li>
<li><strong>The drive:</strong> after a good guess you take the wheel of your current ride for a short drive (10 seconds) and steer left and right to collect coins. Some drives include a special boost coin that extends the drive. Coins add a small amount to your fortune.</li>
</ul>
<p>After each guess a card shows how close you were, using accuracy tiers: <span class="tag gold">Legendary</span> within 2% of the real price, <span class="tag pink">Epic</span> within 7%, <span class="tag cyan">Rare</span> within 15%, <span class="tag green">Uncommon</span> within 30%, <span class="tag dim">Close</span> within 50%, and <span class="tag dim">Miss</span> for anything further off.</p>
<p>As your fortune grows you unlock faster rides. In order they are Lamborfeeties (your own two feet), a skateboard, a bicycle, a moped scooter, an SUV, an electric GT, a stretch limo, a Chinook helicopter, a fighter jet and finally a spaceplane. The garage lets you upgrade a ride with Road Cash, which is the fortune you earned on the road. Upgrading never spends your fortune itself.</p>

<h2 id="ladder">Daily Price Ladder</h2>
<p>Once a day there is one Price Ladder, numbered (Daily Ladder #1, #2 and so on) and the same for every player. It resets at midnight New York time.</p>
<ul>
<li>You get <strong>6 items</strong> in a tray and a ladder with 6 steps. Drag each item onto a step so the cheapest is at the bottom and the most expensive at the top.</li>
<li>You can tap <strong>Submit</strong> as soon as one item is placed. Only placed items are checked. An item on its exact step locks in place and its price is revealed. Items on the wrong step fly back to the tray.</li>
<li>Any submit with a wrong step costs one of your <strong>3 hearts</strong>. The game ends after three misses or when the 2:00 clock runs out. The clock pauses for about a second on each reveal.</li>
<li><strong>Points:</strong> a step that locks on your first submit is worth 150, on the second 100, and on the third or later 50. Getting all six right on the very first submit adds a 100-point perfect bonus, so the maximum is 1,000.</li>
</ul>
<p>Daily play earns double fortune and builds your day streak. Your score goes on the public daily leaderboard under your profile name (you can hide yourself or delete your leaderboard data at any time).</p>

<h2 id="hol">Higher or Lower</h2>
<p>You see one item with its price and a second item without. Tap up if you think the second item costs more, or down if it costs less. The second item then becomes the one you compare against next.</p>
<ul>
<li>You have <strong>10 seconds</strong> per guess and <strong>3 lives</strong>. A wrong answer or no answer costs a life. Your score is the number of right answers.</li>
<li>The two prices are never closer than 1.3 times each other, so there are no coin flips between near-identical prices. At the start the gap can be up to 10 times, and over your first 20 answers the widest allowed gap narrows to 4 times, so a run gets harder the longer it lasts.</li>
<li>Streaks of 5, 10, 15, 20, 25, 30, 40, 50, 75 and 100 get a celebration.</li>
</ul>

<h2 id="showdown">Showdown 1v1</h2>
<p>Showdown is a live match against a friend. One player taps <strong>Invite a Friend</strong> and shares the link or the 6-character code; the other joins with it. Invites that nobody accepts expire after 24 hours. When both players tap Ready, a 5-second countdown starts the match. There are two match types:</p>
<ul>
<li><strong>Road to Riches 1v1:</strong> the same 10 items in the same order for both of you. Type each price with 15 seconds per item and 3 lives each. Highest points wins; if points are tied, more exact answers wins. Garage upgrades do not apply, so the match is fair.</li>
<li><strong>Higher or Lower 1v1:</strong> the same items in the same order for both of you. Keep going until your 3 lives are gone. Most right answers wins.</li>
</ul>
<p>The server checks every answer and decides the winner. A finished match adds your points to your fortune at your normal rate. Up to five Showdown payouts count per day; further matches still count for the win.</p>

<h2 id="more">Archive and challenges</h2>
<p>The <strong>Archive</strong> lets you replay past daily sets with the same items. Replays never change your streak. Every day also brings three <strong>daily challenges</strong> (one easy, one medium, one hard) drawn from a rotating pool; each pays once per day.</p>

<h2 id="world">PriceLife Open World</h2>
<p>PriceLife Open World is a free 3D area you can walk and drive around, separate from the price-guessing modes. You open it from the World tile on the map or the World button on the Road to Riches screen. You start in the Starter Neighborhood and can explore on foot or get into a vehicle. Further districts stay locked until your virtual net worth is high enough, and once you unlock one it stays unlocked. Vehicles unlock as your virtual wealth grows. Everything in the Open World uses the same virtual money as the rest of the game: nothing in it can be bought with real money, and nothing has cash value.</p>

<h2 id="scoring">How scoring works for typed guesses</h2>
<p>When you type a price, PriceLife measures how far off you were as a percentage of the real price: the difference between your guess and the real price, divided by the real price. Points follow these bands:</p>
<table><thead><tr><th>How far off</th><th>Points</th></tr></thead><tbody>
<tr><td>Within 1%</td><td>100</td></tr><tr><td>Within 5%</td><td>80</td></tr><tr><td>Within 10%</td><td>60</td></tr><tr><td>Within 20%</td><td>40</td></tr><tr><td>Within 35%</td><td>20</td></tr><tr><td>Within 50%</td><td>0</td></tr><tr><td>More than 50% off, or no answer</td><td>&minus;25</td></tr>
</tbody></table>
<p>A run's total never drops below zero. Read <a href="/guides/percent-off-explained">Percent off, explained</a> for worked examples of why the same dollar mistake can be tiny on a car and huge on a coffee.</p>

<h2 id="fortune">Your fortune and the ten wealth levels</h2>
<p>Every point you score turns into virtual dollars, and how much each point is worth grows as you climb. The ten levels are Broke, Starter, Getting By, Comfortable, Rich, Wealthy, Elite, Billionaire, Mogul and Trillionaire, and each one opens a new stretch of road scenery, from the Back Roads to The Riches. Your fortune is never spent and never taken away. It has no cash value and cannot be withdrawn or exchanged.</p>
<p class="cta"><a class="btn" href="/">Play PriceLife now</a></p>`,
  },
  {
    path: '/faq', file: 'faq.html', nav: 'FAQ',
    title: 'PriceLife FAQ: Accounts, Saves, Prices and More',
    description: 'Answers to common PriceLife questions: is it free, do I need an account, where do the prices come from, how do saves and the leaderboard work, and does it work offline.',
    h1: 'Frequently asked questions',
    body: `
<h2>Is PriceLife free?</h2>
<p>Yes. There are no purchases in PriceLife, and all money, rides and homes in the game are virtual with no cash value. There is no gambling, no wagering and no real-money prize.</p>
<h2>Do I need an account?</h2>
<p>No. You can start playing straight away. Your progress is stored on your own device. PriceLife does not ask for an email address, phone number or password.</p>
<h2>How do I move my progress to another phone?</h2>
<p>Open Settings and create a save code. On the other device, enter that code to restore your progress. We only keep a hash of the code, never the code itself, so write it down somewhere safe. Anyone who has the code can restore that progress.</p>
<h2>Where do the prices come from?</h2>
<p>Each item's price is researched from public sources such as government average-price data for groceries and fuel, retailer listings for products, and reported sale results for rare and luxury items. Prices are approximate and for entertainment, and they can differ from what you see where you live. We explain the process in <a href="/guides/how-prices-are-researched">How PriceLife researches its prices</a>.</p>
<h2>Why was my guess marked as a miss when it looked close?</h2>
<p>Closeness is measured in percent, not dollars. Being $20 off on a $25 item is 80% off, which is a miss, while being $2,000 off on a $40,000 car is only 5% off. See <a href="/guides/percent-off-explained">Percent off, explained</a>.</p>
<h2>When does the daily game reset?</h2>
<p>At midnight New York time (Eastern Time). The Daily Price Ladder is the same for everyone on a given day.</p>
<h2>Who is on the leaderboard?</h2>
<p>Only real players. There are no computer-generated players. Your profile name and avatar appear next to your daily score once you play the daily game. On the Leaderboard screen, tap EDIT on your own row to change your name, hide yourself, show an anonymous "Player" name, or delete your leaderboard data. Please don't use your real full name.</p>
<h2>Can I play offline?</h2>
<p>Mostly. PriceLife is a progressive web app: after your first visit your browser keeps a copy of the game, so it opens and plays even on a weak or missing connection, and scores sync when you are back online. Showdown and the leaderboard need a connection. You can also add PriceLife to your home screen from your browser's menu so it opens like an app.</p>
<h2>What languages does it support?</h2>
<p>The game follows your device's language. It is available in English, Spanish, Portuguese, French, German and Hindi.</p>
<h2>Does PriceLife work on slower phones?</h2>
<p>Yes. The 3D road adjusts its quality automatically, and Settings has options for reduced motion, 3D quality, sound and haptics.</p>
<h2>Is PriceLife suitable for kids?</h2>
<p>PriceLife is a general-audience game with no gambling, no real-money prizes and no chat. The only text other players can see is the leaderboard name, which is filtered for offensive words. It does not knowingly collect personal information from anyone, including children under 13.</p>
<h2>How do I delete my data?</h2>
<p>Settings &rarr; Reset Progress deletes the game data stored on your device. Leaderboard &rarr; EDIT &rarr; Delete my leaderboard data erases your leaderboard name, avatar, scores and save code from our database. You can also <a href="/contact">contact us</a>. Full details are in the <a href="/privacy">privacy policy</a>.</p>
<h2>I found a wrong price or a bug. Where do I report it?</h2>
<p>Email <a href="mailto:${CONTACT}">${CONTACT}</a>. If it's a price, include the item name and, if you can, a link to where you saw a different price.</p>`,
  },
  {
    path: '/about', file: 'about.html', nav: 'About',
    title: 'About PriceLife',
    description: 'What PriceLife is, why it was made, and the principles behind it: free to play, no account, real players only, and prices researched from public sources.',
    h1: 'About PriceLife',
    body: `
<p class="lead">PriceLife is a price-guessing game for anyone who has ever stood in a shop and thought, "how much?!" It turns a skill most of us use every day, estimating what things cost, into a quick game you can play in a few minutes.</p>
<h2>What you do in PriceLife</h2>
<p>You see a real-world item and guess its price. Items range from groceries and household basics to gadgets, cars, homes and record-breaking auction sales. Good guesses earn virtual money that moves you along the Road to Riches, a 3D road where you upgrade from your own feet to a spaceplane. There is a fresh Daily Price Ladder every day, a quick Higher or Lower mode, and Showdown matches against friends.</p>
<h2>Why it exists</h2>
<p>Knowing roughly what things cost is genuinely useful. It helps you spot a bad deal, budget for a big purchase, and notice when prices change. Most people are surprisingly good at prices they see every week and surprisingly far off on things they rarely buy. PriceLife is a light way to practise both, with instant feedback on how close you were.</p>
<h2>How PriceLife is built</h2>
<ul>
<li><strong>Free and account-free.</strong> No purchases, no sign-up, no email address needed. Progress lives on your device, with an optional save code to move it.</li>
<li><strong>Real players only.</strong> The leaderboard shows real players and nobody else. There are no bots padding the rankings and no made-up numbers.</li>
<li><strong>Researched prices.</strong> Prices come from public sources and are labelled as approximate. See <a href="/guides/how-prices-are-researched">how prices are researched</a>.</li>
<li><strong>Fair play.</strong> Daily and Showdown scores are checked by the server.</li>
<li><strong>Runs anywhere.</strong> It is a web app that works in a phone or desktop browser, can be installed to the home screen, and keeps working offline.</li>
</ul>
<h2>Who makes it</h2>
<p>PriceLife is made by David Patchen, an independent developer who designs, builds and runs the game. Artwork, characters and sound were made for the game, and open-source libraries and freely licensed assets are credited in the game under Settings &rarr; Credits. PriceLife is not affiliated with any brand, store, manufacturer or auction house shown in the game.</p>
<h2>Get in touch</h2>
<p>Questions, price corrections and feedback are welcome. See the <a href="/contact">contact page</a>.</p>
<p class="cta"><a class="btn" href="/">Play PriceLife</a> <a class="btn ghost" href="/how-to-play">Read the rules</a></p>`,
  },
  {
    path: '/contact', file: 'contact.html', nav: 'Contact',
    title: 'Contact PriceLife',
    description: 'How to reach PriceLife support: report a wrong price, a bug, a leaderboard name, or ask about your data.',
    h1: 'Contact',
    body: `
<p class="lead">PriceLife is made by David Patchen. The best way to reach him is by email: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
<h2>What to include</h2>
<ul>
<li><strong>A wrong or outdated price:</strong> the item name, the mode you saw it in, and, if you can, a link to a source showing a different price.</li>
<li><strong>A bug:</strong> what you were doing, what happened, and your phone or browser (for example "iPhone, Safari" or "Android, Chrome"). A screenshot helps a lot.</li>
<li><strong>A leaderboard name that breaks the rules:</strong> the name and the day it appeared.</li>
<li><strong>Your data:</strong> most data can be deleted directly in the game (see the <a href="/privacy">privacy policy</a>). If you need help, say what you would like removed. Please don't send your save code by email.</li>
</ul>
<p>PriceLife is run by one person, David, so replies can take a few days. Please don't include personal information you don't need to share.</p>`,
  },
  {
    path: '/guides', file: 'guides.html', nav: 'Guides',
    title: 'PriceLife Guides: Price-Guessing Tips and Strategy',
    description: 'Guides to getting better at guessing prices: estimation tips, percent error explained, Daily Price Ladder strategy, Higher or Lower strategy, and how prices are researched.',
    h1: 'Guides',
    body: `
<p class="lead">Short, practical guides to estimating prices, for PriceLife and for real life.</p>
<div class="cards">
<a class="card" href="/guides/price-guessing-tips"><strong>How to guess prices better</strong><span>Anchors, unit prices and the mental tricks that get you closer.</span></a>
<a class="card" href="/guides/percent-off-explained"><strong>Percent off, explained</strong><span>Why $20 off can be a miss and $2,000 off can be a great guess.</span></a>
<a class="card" href="/guides/daily-price-ladder-strategy"><strong>Daily Price Ladder strategy</strong><span>Which items to place first and how to spend your hearts.</span></a>
<a class="card" href="/guides/higher-or-lower-strategy"><strong>Higher or Lower strategy</strong><span>Thinking in ratios and staying alive as the gaps narrow.</span></a>
<a class="card" href="/guides/how-prices-are-researched"><strong>How PriceLife researches its prices</strong><span>The sources behind the numbers, and their limits.</span></a>
</div>`,
  },
  {
    path: '/guides/price-guessing-tips', file: 'guides/price-guessing-tips.html', nav: null, guide: true,
    title: 'How to Guess Prices Better: Practical Estimation Tips',
    description: 'Practical techniques for estimating what things cost: anchor items, unit prices, splitting an item into parts, thinking in ranges, and checking your guess against the percent-off rule.',
    h1: 'How to guess prices better',
    body: `
<p class="lead">Estimating a price is a skill, and like any skill it improves with a few good habits. These are the techniques that tend to help most, whether you're playing PriceLife or standing in a shop.</p>
<h2>1. Start from an anchor you actually know</h2>
<p>Almost nobody knows the price of everything, but everyone knows the price of a few things: the coffee they buy, a tank of fuel, their phone, their rent. Use those as anchors. Ask "is this more or less than my phone? About twice as much? A tenth?" Comparing to something familiar is far more reliable than pulling a number out of the air.</p>
<h2>2. Think about how often people buy it</h2>
<p>Things people buy every week sit in a narrow band of prices because shops compete on them and shoppers notice changes. Things bought once in a lifetime, such as a boat, a wedding dress or a piano, vary hugely. For frequent purchases, trust your memory. For rare ones, lean on reasoning (the next tips) rather than gut feel.</p>
<h2>3. Break the item into parts</h2>
<p>If an item is unfamiliar, estimate what it is made of and how hard it is to make. Is it mostly plastic or mostly metal? Mass-produced or hand-built? Does it contain electronics, a motor, a screen? A product with a screen and a battery rarely costs as little as a simple tool, and anything hand-made or custom costs more than its factory equivalent.</p>
<h2>4. Watch the unit and the size</h2>
<p>Many mistakes come from guessing the right price for the wrong quantity: a pound versus a kilogram, a single item versus a pack, a pint versus a gallon. Read the item name carefully before you type. In PriceLife the name tells you exactly what is being priced, for example a dozen eggs or a gallon of milk rather than "eggs" or "milk".</p>
<h2>5. Think in ranges, then pick a point</h2>
<p>Before committing, set a low and high bound you're confident about ("definitely more than $50, definitely less than $500"). Then pick a point inside. Because prices are spread out on a multiplying scale, the sensible middle of $50 to $500 is closer to $150 than to $275. In Road to Riches, the range hint does this first step for you, and the real price is deliberately not placed in the middle.</p>
<h2>6. Respect the brand and the store</h2>
<p>The same kind of item can differ several times over depending on the brand and where it's sold. A premium brand, a designer label or a luxury dealer pushes prices up a lot. A discount store, a store brand or a used listing pushes them down. If the item names a brand, factor that in.</p>
<h2>7. Remember that "average" is not "cheapest"</h2>
<p>PriceLife prices are typical or average prices, not the best deal you once found on sale. If you remember a bargain, nudge your guess up a little towards the normal shelf price.</p>
<h2>8. Close is good enough</h2>
<p>You score points for being within 50% of the real price, and full points for being within 1%. On a big-ticket item, getting the first digit and the number of zeros right is already a solid result. Don't burn your clock chasing the exact dollar. See <a href="/guides/percent-off-explained">Percent off, explained</a> for how this works.</p>
<h2>9. Learn from every reveal</h2>
<p>When the real price appears, notice which direction you were off. Most people consistently guess too low on some categories (often luxury goods and services) and too high on others (often everyday electronics, which tend to get cheaper over time). Knowing your own bias is one of the fastest ways to improve.</p>
<p class="cta"><a class="btn" href="/">Try it in PriceLife</a></p>`,
  },
  {
    path: '/guides/percent-off-explained', file: 'guides/percent-off-explained.html', nav: null, guide: true,
    title: 'Percent Off, Explained: How Close Is a Good Price Guess?',
    description: 'How percent error works, with simple examples, and how PriceLife turns it into points and Legendary, Epic and Rare tiers.',
    h1: 'Percent off, explained',
    body: `
<p class="lead">"How close was I?" sounds like a simple question, but the answer depends on how you measure. PriceLife measures closeness in percent of the real price, and once you see why, the scoring makes a lot more sense.</p>
<h2>The formula</h2>
<p>Percent off is the size of your mistake divided by the real price, times 100:</p>
<p class="formula">percent off = |your guess &minus; real price| &divide; real price &times; 100</p>
<p>The vertical bars mean "ignore the sign": being $10 too high and $10 too low are the same size of mistake.</p>
<h2>Why dollars alone would be unfair</h2>
<p>Imagine two guesses, each $20 off. On a $25 item, $20 off is 80% off: you guessed $5 or $45 for something that costs $25, which is a long way out. On a $40,000 car, $20 off is 0.05%: practically perfect. Measuring in dollars would make cheap items far too easy and expensive items impossible. Measuring in percent makes a $3 item and a $3 million item equally fair.</p>
<h2>Worked examples</h2>
<p>These use round, made-up numbers purely to show the arithmetic:</p>
<table><thead><tr><th>Real price</th><th>Your guess</th><th>Percent off</th><th>Points</th></tr></thead><tbody>
<tr><td>$100</td><td>$101</td><td>1%</td><td>100</td></tr>
<tr><td>$100</td><td>$96</td><td>4%</td><td>80</td></tr>
<tr><td>$1,000</td><td>$1,150</td><td>15%</td><td>40</td></tr>
<tr><td>$50,000</td><td>$65,000</td><td>30%</td><td>20</td></tr>
<tr><td>$20</td><td>$29</td><td>45%</td><td>0</td></tr>
<tr><td>$20</td><td>$35</td><td>75%</td><td>&minus;25 (and a life in Road to Riches)</td></tr>
</tbody></table>
<h2>The point bands</h2>
<p>PriceLife's typed-price modes use the same bands: within 1% scores 100, within 5% scores 80, within 10% scores 60, within 20% scores 40, within 35% scores 20, and within 50% scores 0. More than 50% off, or no answer, costs 25 points.</p>
<h2>The accuracy tiers</h2>
<p>The card you see after each Road to Riches guess uses wider, friendlier tiers: Legendary within 2%, Epic within 7%, Rare within 15%, Uncommon within 30%, Close within 50%, and Miss beyond that. They describe how close your own guess was. They are not a comparison with other players.</p>
<h2>A quirk worth knowing: too high and too low aren't symmetric</h2>
<p>Because percent off is measured against the real price, guessing too low can never be more than 100% off (the lowest possible guess is close to zero), while guessing too high has no limit. If the real price is $100, a guess of $50 and a guess of $150 are both 50% off, but a guess of $300 is 200% off. So when you're unsure on an expensive-looking item, a wildly high guess is riskier than a cautious one.</p>
<h2>Using it in real life</h2>
<p>Thinking in percent is useful outside the game too. A $5 saving matters on a $15 purchase (a third off) and barely registers on a $1,500 one. When comparing deals, convert savings into percent and you'll spot the ones that are actually worth chasing.</p>
<p class="cta"><a class="btn" href="/">Put it into practice</a></p>`,
  },
  {
    path: '/guides/daily-price-ladder-strategy', file: 'guides/daily-price-ladder-strategy.html', nav: null, guide: true,
    title: 'Daily Price Ladder Strategy: Order Six Prices Like a Pro',
    description: 'Strategy for the PriceLife Daily Price Ladder: where to start, when to submit, how to use your three hearts and how scoring rewards getting it right early.',
    h1: 'Daily Price Ladder strategy',
    body: `
<p class="lead">The Daily Price Ladder gives you six items and asks one question: which order do their prices go in, cheapest at the bottom? You have 2:00, three hearts, and the points reward getting steps right early. Here's how to approach it.</p>
<h2>Know how the points work</h2>
<p>A step that locks on your first submit scores 150. On the second submit it scores 100, and on the third or later, 50. Placing all six correctly on the very first submit adds a 100-point bonus, for a maximum of 1,000. So the ladder rewards confidence, but every wrong submit also costs a heart, and three wrong submits end the game.</p>
<h2>Start with the extremes</h2>
<p>The cheapest and most expensive items are usually the easiest to spot. Place the bottom and top steps first. The middle steps are where similar prices hide, so leave them until you've thought about them.</p>
<h2>Submit early when you're sure</h2>
<p>You don't have to fill the whole ladder before submitting: you can submit as soon as one item is placed, and only placed items are checked. A good rhythm is to place the items you're certain of and submit. Correct items lock in place at full value and their prices are revealed, which then gives you anchors for the rest.</p>
<h2>Use revealed prices as anchors</h2>
<p>Every locked step shows its real price. If the bottom item turns out to be $4 and the top $40,000, you now know the scale of the day. Ask of each remaining item: is it nearer the bottom anchor or the top? Remember that prices spread on a multiplying scale, so the middle of $4 and $40,000 is in the hundreds, not around $20,000.</p>
<h2>Spend hearts deliberately</h2>
<p>A wrong step costs a heart, but only one per submit, however many steps are wrong. If you're torn between two orderings of the middle items, it can be worth placing both uncertain items in your best order and submitting together, rather than testing them one at a time and risking two separate misses.</p>
<h2>Watch the clock, but not too closely</h2>
<p>The clock pauses for about a second on each reveal, so locking items doesn't eat into your thinking time. Ninety seconds is enough to reason about each item for a moment, so use it.</p>
<h2>Come back tomorrow</h2>
<p>The ladder is the same for every player on a given day and resets at midnight New York time. Playing daily builds your streak and earns double fortune. If you miss a day, the Archive lets you replay past daily sets for practice; replays don't affect your streak.</p>
<p class="cta"><a class="btn" href="/">Play today's ladder</a></p>`,
  },
  {
    path: '/guides/higher-or-lower-strategy', file: 'guides/higher-or-lower-strategy.html', nav: null, guide: true,
    title: 'Higher or Lower Strategy: Build Long Streaks in PriceLife',
    description: 'How to build long streaks in PriceLife Higher or Lower: think in ratios, use the visible price as an anchor, and adapt as the price gaps narrow.',
    h1: 'Higher or Lower strategy',
    body: `
<p class="lead">In Higher or Lower you always know one price: the item on screen. Your only job is to decide whether the next item costs more or less. That makes it the quickest PriceLife mode, and a great way to sharpen your sense of scale.</p>
<h2>How the pairs are chosen</h2>
<p>Two prices in a pair are never closer than 1.3 times each other, so you'll never face two items at nearly identical prices. Early in a run the gap can be as large as 10 times. Over your first 20 answers, the largest allowed gap narrows to 4 times, so later questions are closer calls. You have 10 seconds per guess and 3 lives.</p>
<h2>Think in ratios, not differences</h2>
<p>Because the pairs are chosen by ratio, the useful question isn't "is it $100 more?" but "is it at least a third more, or a quarter less?" A ratio of 1.3 is small: a $30 item versus a $39 one. If you can't see a clear reason one item should be noticeably pricier, think about it more carefully before tapping.</p>
<h2>Ask what drives the price</h2>
<p>Quick checks that usually point the right way:</p>
<ul>
<li><strong>Size and materials.</strong> Bigger and heavier things, and things made from metal, wood or precious materials, tend to cost more than small plastic ones.</li>
<li><strong>Complexity.</strong> Anything with an engine, a screen or many moving parts is usually pricier than something without.</li>
<li><strong>Labour and rarity.</strong> Hand-made, custom, collectible or one-of-a-kind items jump in price.</li>
<li><strong>Services vs. goods.</strong> Services that take a skilled person's time, such as a repair, a ticket to a live event or a professional fee, are easy to underestimate.</li>
</ul>
<h2>Use the anchor on screen</h2>
<p>The visible price tells you the scale. If the first item is $12 and the second is a kitchen appliance, "higher" is likely. If the first item is a car and the second is a watch, think about the brand before assuming "lower", because luxury watches can rival cars.</p>
<h2>Don't panic at milestones</h2>
<p>Streaks of 5, 10, 15, 20 and beyond get a celebration. That's a good moment to slow down, because the price gaps are getting tighter and you only have three lives. A steady pace beats speed.</p>
<h2>Take it to a friend</h2>
<p>Once you're comfortable, try a Higher or Lower Showdown: you and a friend get the same items in the same order, and the most right answers wins.</p>
<p class="cta"><a class="btn" href="/">Start a streak</a></p>`,
  },
  {
    path: '/guides/how-prices-are-researched', file: 'guides/how-prices-are-researched.html', nav: null, guide: true,
    title: 'How PriceLife Researches Its Prices',
    description: 'Where PriceLife item prices come from: government average-price data, retailer listings, list prices and reported sale results, and why every price is an approximation.',
    h1: 'How PriceLife researches its prices',
    body: `
<p class="lead">A price-guessing game is only as good as its prices. This page explains where PriceLife's numbers come from, what kind of price each one is, and the limits you should keep in mind.</p>
<h2>What kind of price is it?</h2>
<p>"The price" of something can mean several things, so each item is researched as one specific kind of price:</p>
<ul>
<li><strong>Average prices</strong> for everyday goods whose price is tracked nationally, such as staple groceries and fuel.</li>
<li><strong>Typical retail prices</strong> for products sold widely, based on what major retailers list.</li>
<li><strong>List prices</strong> (manufacturer's suggested prices) for some new products, such as a base-model car or a games console, where the list price is the common reference point. Other vehicles use reported average transaction prices instead.</li>
<li><strong>Reported sale prices</strong> for one-off items such as famous auction lots, where the recorded sale is the only meaningful price.</li>
</ul>
<h2>The sources</h2>
<p>For groceries and household staples, the starting point is public government data. In the United States, the Bureau of Labor Statistics publishes monthly average prices for common foods (such as eggs, milk, bread and ground beef) as part of its consumer price program, and the Energy Information Administration publishes weekly retail fuel prices. USDA retail reports cover fresh produce and meat. Where an item is sold in a specific size that the official series doesn't cover, the published price per unit is scaled to the item's size.</p>
<p>For products, the price is taken from current retailer listings, and product records note which seller was checked and on what date. For vehicles, either the manufacturer's list price or a reported average transaction price is used, depending on the item. For rare, luxury and record-breaking items, the price comes from the publicly reported sale.</p>
<h2>Why we name items so precisely</h2>
<p>An item called "eggs" could mean six eggs or thirty. PriceLife item names spell out the quantity and form, such as a dozen large eggs or a gallon of whole milk, so that your guess and the researched price are about exactly the same thing.</p>
<h2>The limits</h2>
<ul>
<li><strong>Prices are approximate.</strong> They are typical or average values, not the cheapest deal or the highest sticker.</li>
<li><strong>Prices change.</strong> Food and fuel move month to month, and electronics often get cheaper over time. A price that was accurate when researched can drift.</li>
<li><strong>Prices vary by place.</strong> Most prices are US prices in US dollars and can differ a lot by region, store and country.</li>
<li><strong>For entertainment only.</strong> Always check real prices before buying anything. PriceLife isn't affiliated with any brand, store, manufacturer or auction house.</li>
</ul>
<h2>Spotted a price that looks wrong?</h2>
<p>Please tell us. Email <a href="mailto:${CONTACT}">${CONTACT}</a> with the item name and, ideally, a link to a source. Corrections make the game better for everyone.</p>`,
  },
];

module.exports = { pages, CONTACT };
