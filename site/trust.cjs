// Trust pages and the development log (AdSense overhaul, Dec 9 2026). Only what the code does is described here.
const CONTACT = 'daviddpatchen@gmail.com';
const UPDATED = '2026-12-09';
const pages = [
{
  path: '/cookies', file: 'cookies.html', updated: UPDATED,
  title: 'Cookies and Browser Storage at PriceLife',
  description: 'Exactly what PriceLife stores in your browser (local storage keys, the offline cache), why, how to clear it, and how Google advertising cookies would be handled if ads are turned on.',
  h1: 'Cookies and browser storage',
  body: `
<p class="lead">PriceLife does not set any cookies of its own and uses no analytics service or tracking pixels. It does use your browser's local storage to keep your game on your device. This page lists what is stored and why.</p>
<h2>Local storage used by the game</h2>
<p>These entries are created only when you play (the content pages you are reading store nothing). They are needed for the game to work, so they are not optional, and they never leave your device unless a section of the <a href="/privacy">privacy policy</a> says so.</p>
<table><thead><tr><th>What</th><th>Key (prefix)</th><th>Purpose</th></tr></thead><tbody>
<tr><td>Game save</td><td><code>pricelife.save.v1</code></td><td>Fortune, scores, streaks, character, settings</td></tr>
<tr><td>Device secret</td><td><code>pricelife.showdown.id.v1</code></td><td>A random id; only a hash of it is sent, for the leaderboard, Showdown and anonymous play counts</td></tr>
<tr><td>Save code</td><td><code>pricelife.save.code.v1</code></td><td>Your save code, if you created one</td></tr>
<tr><td>Leaderboard and wealth sync</td><td><code>pricelife.lb.*</code>, <code>pricelife.wealth.sync.v1</code></td><td>Queued scores and your board settings</td></tr>
<tr><td>Open World</td><td><code>pricelife.world.*</code></td><td>Where you parked, vehicle condition, delivery in progress, World points</td></tr>
<tr><td>Preferences</td><td><code>pricelife.lang</code>, <code>pricelife.ambient</code>, <code>pricelife.push.prompt.v1</code>, <code>pricelife.challenges.done.v1</code></td><td>Language, effects, whether you were asked about reminders, today's challenges</td></tr>
</tbody></table>
<h2>Offline cache</h2>
<p>PriceLife is a progressive web app. A service worker keeps a copy of the game files in your browser's cache so it opens offline. The cache holds program files and artwork only, never personal data.</p>
<h2>Clearing it</h2>
<p>In the game, Settings &rarr; Reset Progress deletes your save. Clearing "site data" for pricelife.app in your browser settings removes everything above, including the offline cache. If you have no save code, clearing it loses your progress for good.</p>
<h2>Advertising cookies</h2>
<p>PriceLife does not show ads today, and no advertising script is loaded. The site carries Google's ownership tag and an <code>ads.txt</code> file, which set no cookies. If advertising is turned on later through Google AdSense, Google and its partners may use cookies or similar technologies to serve and measure ads. Before that happens, visitors in regions that require it (such as the EEA, the UK and Switzerland) will be asked for consent through a Google-certified consent tool, with the option to refuse as easy as accepting, and this page will be updated. See the <a href="/advertising">advertising disclosure</a>, <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">how Google uses information from sites that use its services</a>, and opt out of personalised ads at <a href="https://adssettings.google.com" rel="noopener">adssettings.google.com</a> or <a href="https://www.aboutads.info/choices/" rel="noopener">aboutads.info</a>.</p>
<p class="meta">Last updated: December 9, 2026.</p>`,
},
{
  path: '/advertising', file: 'advertising.html', updated: UPDATED,
  title: 'Advertising Disclosure | How PriceLife Handles Ads',
  description: 'PriceLife advertising disclosure: no ads are shown today; if Google ads are added they will be clearly separate from game controls and rewards and never encourage clicks.',
  h1: 'Advertising disclosure',
  body: `
<p class="lead">PriceLife is free, made by one independent developer, and may in future be supported by advertising. This page explains our rules for ads, written before any are shown.</p>
<h2>Today</h2>
<p>No ads are shown anywhere on PriceLife, and no ad script runs. Advertising is switched off in the code.</p>
<h2>If ads are added</h2>
<ul>
<li><strong>Provider:</strong> Google AdSense (publisher ID pub-5714506265295616, as listed in our <a href="/ads.txt">ads.txt</a>).</li>
<li><strong>Clearly labelled and separate.</strong> Ads will be visually distinct from PriceLife's interface and labelled as advertisements.</li>
<li><strong>Never near controls.</strong> No ads inside gameplay, next to answer choices or the number pad, beside game or navigation buttons, on loading screens, or on screens with no content.</li>
<li><strong>Never rewarded for clicks.</strong> PriceLife will never ask you to click an ad or give any in-game reward for clicking one. Game rewards are earned only by playing.</li>
<li><strong>No effect on prices or results.</strong> Advertisers have no influence on which items appear, their prices, or scoring. Brands shown in the game are not sponsors.</li>
<li><strong>Consent first where required.</strong> Personalised ads will only be used where you have agreed through a Google-certified consent tool, and you will be able to change your choice.</li>
</ul>
<h2>Your choices</h2>
<p>Learn <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">how Google uses information from sites that use its services</a>, manage personalised Google ads at <a href="https://adssettings.google.com" rel="noopener">adssettings.google.com</a>, or opt out of interest-based ads from participating companies at <a href="https://www.aboutads.info/choices/" rel="noopener">aboutads.info</a>. More in our <a href="/cookies">cookie information</a> and <a href="/privacy">privacy policy</a>.</p>
<h2>Questions</h2>
<p>If you ever see an ad on PriceLife that looks misleading or sits too close to the game, please <a href="/contact">tell us</a>.</p>
<p class="meta">Last updated: December 9, 2026.</p>`,
},
{
  path: '/updates', file: 'updates.html', guide: true, updated: UPDATED,
  title: 'PriceLife Development and Updates Log',
  description: 'A dated history of PriceLife development from the first build in November 2026: game modes, Road to Riches, the Open World, racing, deliveries, item research and fixes.',
  h1: 'Development and updates',
  body: `
<p class="lead">PriceLife is built and run by one developer, David Patchen. This log is compiled from the project's actual change history, so every entry is something that shipped or reached testing on the date shown.</p>
<h2>December 2026</h2>
<ul>
<li><strong>Dec 9:</strong> 30 more researched grocery items (USDA retail produce prices and BLS average prices), and fixed artwork for items such as the pie pumpkin.</li>
<li><strong>Dec 5 to 8:</strong> Open World districts now follow your real wealth on the server, and anyone who already qualified was granted them automatically. Speedway race prizes now scale with your wealth. Lamborfeeties (walking) is twice as fast in the World and running has no timer. Road to Riches clearly says when the daily earning limit is used up instead of silently paying nothing.</li>
<li><strong>Dec 5:</strong> The Open World map was rebuilt about twice as large in each direction, with delivery routes re-planned on real roads. The speedway with Sprint, Circuit and Championship races arrived. Higher or Lower stopped repeating recent items and gained Play Again; the Daily Price Ladder clock became 2:00.</li>
<li><strong>Dec 4:</strong> The Open World went live for everyone, from the World tile and the Road to Riches screen, and remembers where you left off.</li>
<li><strong>Dec 3:</strong> First Open World build in testing: the Starter Neighborhood, the Suburban Heights gate, net worth, vehicles by wealth level, traffic, a loading screen and camera views.</li>
<li><strong>Dec 1:</strong> New visitors go straight into a Road to Riches question; the Daily Ladder, Higher or Lower and the Archive pay per question.</li>
</ul>
<h2>November 2026</h2>
<ul>
<li><strong>Nov 29:</strong> The first guide pages (How to Play, FAQ, guides) were published.</li>
<li><strong>Nov 27 to 28:</strong> Road to Riches gained at least 40 unique runs before any repeat, coin wealth on drives and more everyday gadgets.</li>
<li><strong>Nov 25 to 26:</strong> Road to Riches became the main mode, with a 3D road built from free CC0 assets and wealth-paced scenery. The game started following the device language (English, Hindi, Spanish, Brazilian Portuguese, French, German).</li>
<li><strong>Nov 22:</strong> The Daily Price Ladder replaced the old daily run (Ladder #1 was Nov 23). Save codes to move progress without an account, optional push reminders, and a server-checked wealth leaderboard.</li>
<li><strong>Nov 21:</strong> Higher or Lower and rotating daily challenges. Every computer-generated rival was removed from the leaderboard: it shows real players only.</li>
<li><strong>Nov 20:</strong> Showdown 1v1 against friends, and a new item catalogue in which each price was checked against a named source.</li>
<li><strong>Nov 19:</strong> The first build: an installable, offline-capable web app with the neon look and percent-based closeness scoring for typed prices.</li>
</ul>
<h2>What's next</h2>
<p>Work in progress includes more researched items and more polish for the Open World districts. Plans change, so nothing is promised until it ships and appears here.</p>
<p>Found a bug or a wrong price? <a href="/contact">Send a report</a>.</p>`,
},
];
module.exports = { pages, CONTACT };
