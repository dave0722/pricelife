// Writes PriceLife's crawlable website into an exported web folder (AdSense overhaul, Dec 9 2026):
//  - "/" (index.html) is a static content home page; the game moves to "/play" (play.html, the Expo app shell).
//    "/" forwards to /play (query kept) for: any URL with a query (challenge links, ?home, ?play=ladder...), a device that
//    already has a save (returning players keep landing on the game's Title), and the installed app (standalone).
//  - how to play, FAQ, about, contact (working form), privacy, terms, cookies, advertising, Gaming Hub + guides, updates,
//    sitemap.xml, robots.txt, a real 404. Content: site/pages.cjs, site/hub.cjs, site/trust.cjs, src/legal/texts.ts.
// No tracking, no cookies, no ad script (only the AdSense ownership meta tag + ads.txt). Called by scripts/pwa-postexport.cjs.
const fs = require('fs');
const path = require('path');
const { pages: basePages, CONTACT } = require('../site/pages.cjs');
const { hub, hubPage } = require('../site/hub.cjs');
const { pages: trustPages } = require('../site/trust.cjs');

const ORIGIN = 'https://pricelife.app';
const ADSENSE_META = '<meta name="google-adsense-account" content="ca-pub-5714506265295616">';
const SITE_UPDATED = '2026-12-09';
const FIRST_PUBLISHED = '2026-11-29';
const IMG_DIR = path.join(__dirname, '../site/img');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const AUTHOR = { '@type': 'Person', name: 'David Patchen', jobTitle: 'PriceLife developer', url: ORIGIN + '/about' };

// public Supabase endpoint + publishable key (the same ones the shipped game uses) for the contact form RPC
function supa() {
  const src = fs.readFileSync(path.join(__dirname, '../src/showdown/config.ts'), 'utf8');
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL || (src.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [''])[0];
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY || (src.match(/sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+/) || [''])[0];
  return { url, key };
}

// ---- legal pages from the in-app source of truth (src/legal/texts.ts) ----
function legal() {
  const src = fs.readFileSync(path.join(__dirname, '../src/legal/texts.ts'), 'utf8');
  const consts = {}; for (const m of src.matchAll(/export const (\w+) = '([^']*)';/g)) consts[m[1]] = m[2];
  const tmpl = (name) => src.match(new RegExp('export const ' + name + ' = `([\\s\\S]*?)`;'))[1].replace(/\$\{(\w+)\}/g, (_, k) => consts[k]);
  const linkify = (s) => esc(s).replace(/https?:\/\/[^\s)]+/g, (u) => '<a href="' + u + '" rel="noopener">' + u + '</a>').replace(new RegExp(CONTACT.replace(/\./g, '\\.'), 'g'), '<a href="mailto:' + CONTACT + '">' + CONTACT + '</a>');
  const toHtml = (text) => {
    const lines = text.split('\n'); const title = lines.shift(); const out = []; let list = false;
    for (const raw of lines) {
      const l = raw.trim(); if (!l) { if (list) { out.push('</ul>'); list = false; } continue; }
      if (l.startsWith('• ')) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + linkify(l.slice(2)) + '</li>'); continue; }
      if (list) { out.push('</ul>'); list = false; }
      if (/^\d+\. /.test(l)) out.push('<h2>' + esc(l) + '</h2>');
      else if (/^Last updated:/.test(l)) out.push('<p class="meta">' + esc(l) + '</p>');
      else out.push('<p>' + linkify(l) + '</p>');
    }
    if (list) out.push('</ul>');
    return { title, html: out.join('\n') };
  };
  const p = toHtml(tmpl('PRIVACY')); const t = toHtml(tmpl('TERMS'));
  return [
    { path: '/privacy', file: 'privacy.html', title: 'PriceLife Privacy Policy', description: 'What PriceLife stores, what it never collects, the leaderboard, save codes, the Open World, the contact form, advertising, retention and how to delete your data.', h1: p.title, body: p.html + '\n<p class="meta">The same policy is shown in the game under Settings. See also <a href="/cookies">cookies and browser storage</a> and the <a href="/advertising">advertising disclosure</a>.</p>' },
    { path: '/terms', file: 'terms.html', title: 'PriceLife Terms of Use', description: 'The terms for playing PriceLife: accounts and saves, virtual money with no cash value, fair play and cheating, prices for entertainment, availability, liability and contact.', h1: t.title, body: t.html },
  ];
}

// ---- extra copy for existing pages ----
const FAQ_EXTRA = `
<h2>How do you play PriceLife?</h2>
<p>Look at an item and guess its US price. In Road to Riches you type the price; in the Daily Price Ladder you sort six items by price; in Higher or Lower you say whether the next item costs more or less. The closer you are, the more virtual money you earn. The <a href="/how-to-play">full rules</a> explain every mode.</p>
<h2>Can you play on mobile?</h2>
<p>Yes. PriceLife was designed for phones first and runs in Safari, Chrome and other modern mobile browsers. You can add it to your home screen so it opens like an app. The 3D road and the Open World lower their quality automatically on older phones.</p>
<h2>Does it work on desktop?</h2>
<p>Yes. It runs in desktop browsers such as Chrome, Edge, Firefox and Safari. You can type prices with your keyboard, and the Open World can be driven with the keyboard.</p>
<h2>How does wealth progression work?</h2>
<p>Points turn into virtual dollars, and your fortune moves you through ten levels from Broke ($0) to Trillionaire ($1 trillion), each with a new ride and new road scenery. Your net worth (fortune plus garage upgrades) also unlocks Open World districts, from Suburban Heights at $100,000 to the Elite International District at $1 trillion. See <a href="/guides/road-to-riches">How Road to Riches works</a>.</p>
<h2>How do game rewards work?</h2>
<p>Every reward is earned by playing: points for close guesses, coins on drives, double pay on the Daily Price Ladder, daily challenge rewards, Open World hunts, deliveries and races. Replayable modes share a daily limit of 1,200 paid points, and the Open World has its own 600-point daily cap. Rewards are virtual, never bought, and never given for clicking ads.</p>
<h2>How are prices determined?</h2>
<p>Each item has a researched US price: government average-price data (such as BLS and USDA) for groceries and fuel, manufacturer list prices for products, and reported sales for rare and luxury items. See <a href="/guides/how-prices-are-researched">how prices are researched</a> and <a href="/guides/us-dollar-pricing">how US dollar pricing works</a>.</p>`;

function contactBody() {
  const { url, key } = supa();
  return `
<p class="lead">PriceLife is made by David Patchen, an independent developer. Use the form below or email <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
<form id="cf" class="form" novalidate>
<label for="cf-topic">Topic</label>
<select id="cf-topic" name="topic"><option value="bug">Report a bug or technical problem</option><option value="price">Wrong or outdated price</option><option value="leaderboard">Leaderboard name</option><option value="privacy">My data / privacy</option><option value="feedback">Feedback or idea</option><option value="other">Something else</option></select>
<label for="cf-name">Name <span class="meta">(optional)</span></label>
<input id="cf-name" name="name" maxlength="80" autocomplete="nickname">
<label for="cf-email">Email <span class="meta">(optional, only if you want a reply)</span></label>
<input id="cf-email" name="email" type="email" maxlength="200" autocomplete="email">
<label for="cf-msg">Message</label>
<textarea id="cf-msg" name="message" rows="6" minlength="10" maxlength="4000" required></textarea>
<div class="hp" aria-hidden="true"><label for="cf-web">Leave this empty</label><input id="cf-web" name="website" tabindex="-1" autocomplete="off"></div>
<button class="btn" type="submit">Send message</button>
<p id="cf-status" class="status" role="status" aria-live="polite"></p>
<p class="meta">Messages are stored privately for up to 180 days so David can read and answer them, then deleted. No IP address is stored. See the <a href="/privacy">privacy policy</a>.</p>
</form>
<script>(function(){var f=document.getElementById('cf'),s=document.getElementById('cf-status'),t0=Date.now(),busy=false;
f.addEventListener('submit',function(e){e.preventDefault();if(busy)return;var m=f.message.value.trim(),em=f.email.value.trim();
if(m.length<10){s.className='status err';s.textContent='Please write at least a short sentence (10 characters).';f.message.focus();return}
if(em&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){s.className='status err';s.textContent='That email address does not look right. Leave it empty if you do not need a reply.';f.email.focus();return}
busy=true;s.className='status';s.textContent='Sending\u2026';
fetch('${url}/rest/v1/rpc/site_contact_submit',{method:'POST',headers:{'apikey':'${key}','Content-Type':'application/json'},body:JSON.stringify({p_topic:f.topic.value,p_name:f.name.value,p_email:em,p_message:m,p_elapsed_ms:Date.now()-t0,p_hp:f.website.value,p_page:location.pathname})})
.then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(x){busy=false;
if(x.ok&&x.j&&x.j.ok){f.reset();s.className='status ok';s.textContent='Thanks! Your message was sent. If you left an email address, David will reply there, usually within a few days.';return}
var er=x.j&&x.j.error;s.className='status err';s.textContent=er==='rate_limited'?'Too many messages right now. Please try again later or email ${CONTACT}.':er==='too_long'?'Your message is too long (4,000 characters maximum).':er==='bad_email'?'That email address does not look right.':'Sorry, the message could not be sent. Please email ${CONTACT}.'})
.catch(function(){busy=false;s.className='status err';s.textContent='Sorry, the message could not be sent (no connection?). Please email ${CONTACT}.'})})})();<\/script>
<h2>Reporting a technical problem</h2>
<ul>
<li><strong>What happened:</strong> what you were doing, what you expected, and what you saw instead.</li>
<li><strong>Your device:</strong> for example "iPhone 14, Safari" or "Windows, Chrome". Whether you play in the browser or from the home-screen icon.</li>
<li><strong>The mode:</strong> Road to Riches, Daily Price Ladder, Higher or Lower, Showdown or Open World.</li>
<li><strong>A screenshot</strong> helps a lot: email it to <a href="mailto:${CONTACT}">${CONTACT}</a>.</li>
</ul>
<h2>Wrong prices, names and data</h2>
<ul>
<li><strong>A wrong or outdated price:</strong> the item name, the mode, and a link to a source showing a different US price.</li>
<li><strong>A leaderboard name that breaks the rules:</strong> the name and the day it appeared.</li>
<li><strong>Your data:</strong> most data can be deleted directly in the game (see the <a href="/privacy">privacy policy</a>). Please never send your save code.</li>
</ul>
<p>PriceLife is run by one person, so replies can take a few days. There is no phone line or postal address for support.</p>`;
}

function pagesAll() {
  const base = basePages.map((pg) => {
    const p = { ...pg };
    if (p.path === '/faq') { p.body = p.body.replace('<h2>Do I need an account?</h2>', FAQ_EXTRA.trim() + '\n<h2>Do I need an account?</h2>'); p.title = 'PriceLife FAQ: Free? Mobile? Desktop? Prices, Rewards and Saves'; p.description = 'Answers to common PriceLife questions: is it free, how to play, mobile and desktop, wealth progression, rewards, where prices come from, saves and the leaderboard.'; }
    if (p.path === '/contact') { p.body = contactBody(); p.description = 'Contact PriceLife: send a message with the form or by email to report a bug, a wrong price, a leaderboard name, or ask about your data.'; p.h1 = 'Contact PriceLife'; }
    if (p.path === '/guides') { p.title = 'PriceLife Game Guides: Modes, Strategy and Price-Guessing Tips'; p.description = 'All PriceLife game guides: Road to Riches, Open World, racing, game modes, Daily Price Ladder and Higher or Lower strategy, price estimation and US pricing.'; p.h1 = 'Game guides'; p.body = p.body.replace('<div class="cards">', '<div class="cards">\n<a class="card" href="/guides/road-to-riches"><strong>How Road to Riches works</strong><span>Runs, wealth levels, rides and the daily limit.</span></a>\n<a class="card" href="/guides/open-world"><strong>Open World guide</strong><span>Districts, vehicles, Price Hunts and deliveries.</span></a>\n<a class="card" href="/guides/racing"><strong>Racing guide</strong><span>Formats, AI rivals and prizes.</span></a>\n<a class="card" href="/guides/game-modes"><strong>Game modes explained</strong><span>Every mode side by side.</span></a>\n<a class="card" href="/guides/price-guessing-guide"><strong>The ultimate price guessing guide</strong><span>Anchors, retail pricing, worked examples.</span></a>\n<a class="card" href="/guides/us-dollar-pricing"><strong>How US dollar pricing works</strong><span>Tips for players outside the US.</span></a>') + '\n<p>Looking for everything in one place? Visit the <a href="/hub">PriceLife Gaming Hub</a>.</p>'; }
    if (p.path === '/about') { p.body = p.body.replace('<h2>Who makes it</h2>', '<h2>What makes PriceLife different</h2>\n<ul>\n<li><strong>Percent-based scoring:</strong> being close counts the same way on a $3 snack and a $3 million house.</li>\n<li><strong>A world you earn:</strong> the wealth you build guessing prices unlocks districts, vehicles and races in a 3D Open World.</li>\n<li><strong>Daily shared puzzle:</strong> the Daily Price Ladder is the same for everyone, every day.</li>\n<li><strong>Honest numbers:</strong> real players only on the leaderboard, prices from public sources, no purchases.</li>\n</ul>\n<p>Read the <a href="/updates">development log</a> to see how the game has grown, and the <a href="/hub">Gaming Hub</a> for guides.</p>\n<h2>Who makes it</h2>'); }
    if (p.path === '/how-to-play') { p.body = p.body.replace('<p class="cta"><a class="btn" href="/">Play PriceLife now</a></p>', '<h2 id="accuracy">How to improve your accuracy</h2>\n<ul>\n<li><strong>Use the range hint</strong> as a fence, not an answer: the real price is never exactly in the middle.</li>\n<li><strong>Think in percent.</strong> On cheap items, small dollar errors are big misses; on expensive items, aim for the right magnitude first.</li>\n<li><strong>Keep anchors:</strong> remember a handful of prices you are sure of and compare new items to them.</li>\n<li><strong>Guess US prices before tax,</strong> not local prices. See <a href="/guides/us-dollar-pricing">how US dollar pricing works</a>.</li>\n</ul>\n<p>More in <a href="/guides/price-guessing-guide">The ultimate price guessing guide</a> and <a href="/guides/game-modes">Game modes explained</a>.</p>\n<p class="cta"><a class="btn" href="/play">Play PriceLife now</a></p>'); }
    if (p.path === '/guides/price-guessing-tips') { p.title = 'Tips for Getting Better at Price Guessing (and Common Mistakes)'; p.body = p.body.replace(/<p class="cta">[\s\S]*$/, '') + '\n<h2>Common mistakes</h2>\n<ul>\n<li><strong>Guessing your local price.</strong> PriceLife uses US prices in dollars, before sales tax.</li>\n<li><strong>Splitting the range hint.</strong> The answer is deliberately off-centre.</li>\n<li><strong>Thinking in dollars instead of percent.</strong> $10 off a $15 item is a 67% miss and costs a life.</li>\n<li><strong>Anchoring on sale prices.</strong> A deal you saw once is not the typical price.</li>\n<li><strong>Running the clock out.</strong> No answer always costs a life; a reasonable guess might score.</li>\n</ul>\n<h2>A ten-minute practice drill</h2>\n<p>Play one Guess Game run and, before each answer, say out loud which anchor you are comparing to. After the reveal, note whether you were high or low. If you spot a pattern, for example always guessing high on groceries or low on luxury goods, correcting that one bias is a quick way to improve.</p>\n<p class="cta"><a class="btn" href="/play">Practise in PriceLife</a> <a class="btn ghost" href="/guides/price-guessing-guide">The ultimate guide</a></p>'; }
    p.body = p.body.replace(/href="\/"( class="btn)/g, 'href="/play"$1');
    return p;
  });
  return [...base, hubPage, ...hub, ...trustPages, ...legal()];
}
const CSS = `/* PriceLife website (scripts/site-pages.cjs) */
:root{--bg:#0B0B0F;--bg2:#0B1030;--card:rgba(18,26,58,.86);--cyan:#22E6FF;--pink:#FF3FD0;--purple:#9B5CFF;--gold:#FFD23F;--green:#39FF6A;--text:#fff;--dim:#C9B8F2}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;min-height:100vh;color:var(--text);font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Inter,Arial,sans-serif;background:radial-gradient(1200px 600px at 50% -10%,#3A1A78 0%,var(--bg2) 45%,var(--bg) 100%) fixed}
a{color:var(--cyan)}a:hover{color:#fff}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;z-index:9;background:#000;padding:6px 10px}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}.wide{max-width:1100px}
header.site{position:sticky;top:0;z-index:5;background:rgba(8,11,36,.94);backdrop-filter:blur(8px);border-bottom:1px solid rgba(34,230,255,.25)}
header.site .wrap{display:flex;align-items:center;gap:12px;padding-top:9px;padding-bottom:9px;max-width:1100px}
.logo{font-weight:900;font-size:22px;letter-spacing:.5px;text-decoration:none;color:#fff;text-shadow:0 0 8px var(--pink),0 0 18px rgba(255,63,208,.6);white-space:nowrap}
.logo span{color:var(--gold);text-shadow:0 0 8px rgba(255,210,63,.8)}
nav.main{display:flex;gap:4px 14px;font-size:15px;flex:1;overflow-x:auto;scrollbar-width:none;white-space:nowrap}nav.main::-webkit-scrollbar{display:none}nav.main a{text-decoration:none;color:var(--dim);padding:4px 0}nav.main a[aria-current]{color:var(--cyan);border-bottom:2px solid var(--cyan)}
.play{text-decoration:none;font-weight:800;color:#1A0624;background:linear-gradient(180deg,#FFE27A,var(--gold));padding:7px 16px;border-radius:999px;box-shadow:0 0 14px rgba(255,210,63,.55);white-space:nowrap}
main{padding:24px 0 40px}
h1{font-size:34px;line-height:1.2;margin:.2em 0 .5em;text-shadow:0 0 12px rgba(34,230,255,.55)}
h2{font-size:23px;margin:1.6em 0 .4em;color:var(--cyan)}h3{font-size:19px;margin:1.2em 0 .3em;color:var(--gold)}
.lead{font-size:19px;color:#E9E2FF}.meta{color:var(--dim);font-size:14px}.byline{color:var(--dim);font-size:14px;margin:-.4em 0 1.2em}
ul{padding-left:1.2em}li{margin:.35em 0}code{font-size:.9em;background:rgba(255,255,255,.08);padding:1px 5px;border-radius:5px}
.tablewrap{overflow-x:auto}table{border-collapse:collapse;width:100%;margin:1em 0;background:var(--card);border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.08);vertical-align:top}th{color:var(--gold)}
@media (max-width:520px){th,td{padding:7px 8px;font-size:15px}}
.tag{font-weight:800;padding:1px 8px;border-radius:999px;border:1px solid currentColor;font-size:14px;white-space:nowrap}
.tag.gold{color:var(--gold)}.tag.pink{color:var(--pink)}.tag.cyan{color:var(--cyan)}.tag.green{color:#4CD07D}.tag.dim{color:var(--dim)}
.toc{display:flex;flex-wrap:wrap;gap:8px;margin:1em 0}.toc a{text-decoration:none;border:1px solid rgba(34,230,255,.45);border-radius:999px;padding:3px 12px;font-size:15px}
.formula{font-family:ui-monospace,Menlo,Consolas,monospace;background:var(--card);border:1px solid rgba(34,230,255,.35);border-radius:10px;padding:10px 14px}
.cards{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin:1em 0}
.card{display:block;text-decoration:none;color:#fff;background:var(--card);border:1px solid rgba(34,230,255,.4);border-radius:16px;padding:16px;box-shadow:0 0 16px rgba(34,230,255,.12)}
a.card:hover{border-color:var(--pink);box-shadow:0 0 18px rgba(255,63,208,.35)}.card strong{display:block;font-size:18px;margin-bottom:4px}.card span,.card p{color:var(--dim);font-size:15px;margin:0}
figure{margin:1.4em 0}figure img{display:block;max-width:100%;height:auto;border-radius:14px;border:1px solid rgba(34,230,255,.35);box-shadow:0 0 22px rgba(155,92,255,.25)}figcaption{color:var(--dim);font-size:14px;margin-top:6px}
.shots{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}.shots figure{margin:0}
.cta{margin:2em 0 .5em}.btn{display:inline-block;margin:0 8px 8px 0;text-decoration:none;font-weight:800;color:#1A0624;background:linear-gradient(180deg,#FFE27A,var(--gold));padding:11px 22px;border:0;border-radius:14px;box-shadow:0 0 16px rgba(255,210,63,.5);font-size:17px;cursor:pointer}
.btn.ghost{background:transparent;color:var(--cyan);border:1.5px solid var(--cyan);box-shadow:0 0 12px rgba(34,230,255,.35)}
.crumbs{font-size:14px;color:var(--dim)}.crumbs a{color:var(--dim)}
.hero{text-align:center;padding:34px 0 10px}.hero h1{font-size:44px;margin-bottom:.2em}.hero h1 em{font-style:normal;color:var(--gold);text-shadow:0 0 14px rgba(255,210,63,.7)}.hero .lead{max-width:640px;margin:0 auto 1.2em}.hero .btn{font-size:20px;padding:14px 30px}
.modes{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}.mode{background:var(--card);border:1.5px solid var(--purple);border-radius:18px;padding:18px;box-shadow:0 0 22px rgba(155,92,255,.3)}.mode.gold{border-color:var(--gold);box-shadow:0 0 22px rgba(255,210,63,.25)}.mode h3{margin-top:0}
.steps{counter-reset:s;list-style:none;padding:0;display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.steps li{background:var(--card);border-radius:14px;padding:14px 14px 14px 52px;position:relative;border:1px solid rgba(34,230,255,.3)}.steps li:before{counter-increment:s;content:counter(s);position:absolute;left:14px;top:12px;width:28px;height:28px;border-radius:50%;background:var(--pink);color:#fff;font-weight:900;text-align:center;line-height:28px}
details{background:var(--card);border-radius:12px;padding:10px 14px;margin:8px 0;border:1px solid rgba(255,255,255,.08)}summary{cursor:pointer;font-weight:700}
.form{display:grid;gap:6px;max-width:560px;background:var(--card);padding:18px;border-radius:16px;border:1px solid rgba(34,230,255,.35)}.form label{font-weight:700;margin-top:6px}.form input,.form select,.form textarea{font:inherit;color:#fff;background:#0E1438;border:1px solid rgba(34,230,255,.45);border-radius:10px;padding:10px}.form button{justify-self:start;margin-top:10px}
.hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}.status{min-height:1.4em;margin:4px 0;font-weight:700}.status.ok{color:var(--green)}.status.err{color:#FF7A9A}
footer.site{border-top:1px solid rgba(255,255,255,.08);padding:22px 0 40px;color:var(--dim);font-size:14px}footer.site .wrap{max-width:1100px}footer.site nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:10px}footer.site a{color:var(--dim)}
@media (max-width:640px){body{font-size:16px}h1{font-size:28px}.hero h1{font-size:34px}header.site .wrap{flex-wrap:wrap}nav.main{order:3;flex-basis:100%;flex-wrap:wrap;overflow:visible;white-space:normal;gap:2px 14px}nav.main a{padding:6px 0}.play{margin-left:auto}}
`;

const NAV = [['/', 'Home'], ['/play', 'Play'], ['/guides/open-world', 'Open World'], ['/guides/road-to-riches', 'Road to Riches'], ['/guides', 'Game Guides'], ['/hub', 'Gaming Hub'], ['/about', 'About'], ['/contact', 'Contact']];
const FOOT = [['/', 'Home'], ['/play', 'Play PriceLife'], ['/hub', 'Gaming Hub'], ['/guides', 'Game Guides'], ['/how-to-play', 'How to Play'], ['/faq', 'FAQ'], ['/updates', 'Updates'], ['/about', 'About'], ['/contact', 'Contact'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Use'], ['/cookies', 'Cookies'], ['/advertising', 'Advertising Disclosure']];

let SIZES = {}; try { SIZES = JSON.parse(fs.readFileSync(path.join(IMG_DIR, 'sizes.json'), 'utf8')); } catch (_) {}
const USED_IMG = new Set();
function figure(name, alt, cap, eager) {
  if (!SIZES[name] || !fs.existsSync(path.join(IMG_DIR, name + '.webp'))) return '';
  USED_IMG.add(name); const [w, h] = SIZES[name];
  return '<figure><img src="/img/' + name + '.webp" width="' + w + '" height="' + h + '" alt="' + esc(alt) + '"' + (eager ? '' : ' loading="lazy"') + ' decoding="async">' + (cap ? '<figcaption>' + esc(cap) + '</figcaption>' : '') + '</figure>';
}
const renderImgs = (body) => body.replace(/\{\{img:([\w-]+)\|([^|}]*)\|?([^}]*)\}\}/g, (_, n, a, c) => figure(n, a, c));
const wrapTables = (body) => body.replace(/<table>/g, '<div class="tablewrap"><table>').replace(/<\/table>/g, '</table></div>');
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&rarr;/g, '→').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
function faqLd(body) { const qs = []; for (const m of body.matchAll(/<h2>([^<]+)<\/h2>\s*<p>([\s\S]*?)<\/p>/g)) qs.push({ '@type': 'Question', name: strip(m[1]), acceptedAnswer: { '@type': 'Answer', text: strip(m[2]) } }); return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qs }; }

function header(cur) { return '<a class="skip" href="#main">Skip to content</a>\n<header class="site"><div class="wrap"><a class="logo" href="/" aria-label="PriceLife home">Price<span>Life</span></a><nav class="main" aria-label="Main">' + NAV.map(([h, l]) => '<a href="' + h + '"' + (cur(h) ? ' aria-current="page"' : '') + '>' + l + '</a>').join('') + '</nav><a class="play" href="/play">Play free</a></div></header>'; }
function footer() { return '<footer class="site"><div class="wrap"><nav aria-label="Footer">' + FOOT.map(([h, l]) => '<a href="' + h + '">' + l + '</a>').join('') + '</nav>\n<p>PriceLife is a free price-guessing game by David Patchen, an independent developer. All money in the game is virtual and has no cash value. Prices are approximate US prices for entertainment. PriceLife is not affiliated with any brand shown. Contact: <a href="mailto:' + CONTACT + '">' + CONTACT + '</a></p></div></footer>'; }
function head(o, preview) {
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + (o.preScript || '') + '<title>' + esc(o.title) + '</title>\n<meta name="description" content="' + esc(o.description) + '">\n' + (preview || o.noindex ? '<meta name="robots" content="noindex,nofollow">\n' : '') + (o.noindex ? '' : '<link rel="canonical" href="' + o.canon + '">\n') +
    '<meta name="theme-color" content="#0B0B0F">\n<meta property="og:type" content="' + (o.article ? 'article' : 'website') + '">\n<meta property="og:site_name" content="PriceLife">\n<meta property="og:title" content="' + esc(o.title) + '">\n<meta property="og:description" content="' + esc(o.description) + '">\n<meta property="og:url" content="' + o.canon + '">\n<meta property="og:image" content="' + ORIGIN + (o.ogImage || '/icon-512.png') + '">\n<meta name="twitter:card" content="summary">\n<link rel="icon" href="/favicon.ico">\n<link rel="apple-touch-icon" href="/icon-192.png">\n<link rel="stylesheet" href="/site.css">\n' + ADSENSE_META + '\n' + (o.ld || []).map((x) => '<script type="application/ld+json">' + JSON.stringify(x).replace(/</g, '\\u003c') + '<\/script>').join('\n') + '\n</head>\n<body>\n';
}

function page(pg, { preview }) {
  const canon = ORIGIN + pg.path;
  const isArticle = !!pg.guide || pg.path === '/how-to-play';
  const cur = (href) => pg.path === href || (href === '/guides' && /^\/guides\//.test(pg.path) && !['/guides/open-world', '/guides/road-to-riches'].includes(pg.path));
  const updated = pg.updated || SITE_UPDATED; const published = (hub.includes(pg) || pg.path === '/updates') ? SITE_UPDATED : FIRST_PUBLISHED;
  const ld = [isArticle ? { '@context': 'https://schema.org', '@type': 'Article', headline: pg.h1, description: pg.description, url: canon, mainEntityOfPage: canon, author: AUTHOR, publisher: AUTHOR, datePublished: published, dateModified: updated, inLanguage: 'en' } : { '@context': 'https://schema.org', '@type': 'WebPage', name: pg.title, description: pg.description, url: canon, isPartOf: { '@type': 'WebSite', name: 'PriceLife', url: ORIGIN + '/' } }];
  if (pg.path === '/faq') ld.push(faqLd(pg.body));
  const crumbs = /^\/guides\//.test(pg.path) ? '<p class="crumbs"><a href="/">Home</a> &rsaquo; <a href="/guides">Game Guides</a></p>' : pg.path === '/updates' ? '<p class="crumbs"><a href="/">Home</a> &rsaquo; <a href="/hub">Gaming Hub</a></p>' : '';
  const byline = isArticle ? '<p class="byline">By <a href="/about">David Patchen</a>, PriceLife developer &middot; Updated <time datetime="' + updated + '">' + new Date(updated + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) + '</time></p>\n' : '';
  const firstImg = (pg.body.match(/\{\{img:([\w-]+)/) || [])[1];
  return head({ title: pg.title + ' | PriceLife', description: pg.description, canon, noindex: pg.noindex, article: isArticle, ld, ogImage: firstImg && SIZES[firstImg] ? '/img/' + firstImg + '.webp' : null }, preview) +
    header(cur) + '\n<main id="main" class="wrap">\n' + crumbs + '<h1>' + esc(pg.h1) + '</h1>\n' + byline + wrapTables(renderImgs(pg.body.trim())) + '\n</main>\n' + footer() + '\n</body>\n</html>\n';
}

// "/" forwarding for the game (see the header comment). A visit that comes from one of our own content pages stays on
// the home page, so returning players can still read it from the site navigation.
const FORWARD = '<script>(function(){var l=location;if(l.hostname==="www.pricelife.app"){l.replace("https://pricelife.app"+l.pathname+l.search+l.hash);return}var go=!!l.search;try{if(localStorage.getItem("pricelife.save.v1"))go=true}catch(e){}try{if(matchMedia("(display-mode: standalone)").matches||navigator.standalone)go=true}catch(e){}try{var r=document.referrer&&new URL(document.referrer);if(r&&r.origin===l.origin&&!/^\\/play/.test(r.pathname)&&!l.search)go=false}catch(e){}if(go)l.replace("/play"+l.search+l.hash)})();<\/script>\n';

const HOME_TITLE = 'PriceLife: Free Price-Guessing Game with Road to Riches and an Open World';
const HOME_DESC = 'Guess the US price of real items, build a virtual fortune from Broke to Trillionaire, and unlock a 3D Open World with races and deliveries. Free, no account, on phone or desktop.';

function home({ preview }) {
  const shot = (n, a, c) => figure(n, a, c);
  const shots = [shot('rr-round', 'A Road to Riches question with an item, a price range and the number pad', 'Road to Riches: type the price.'), shot('world-city', 'A street in PriceLife Open World', 'Open World: explore the city.'), shot('race-track', 'The PriceLife speedway hairpin from above', 'The speedway.'), shot('home-map', 'The PriceLife home screen with game mode buttons', 'The home screen.')].filter(Boolean);
  const ld = [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'PriceLife', url: ORIGIN + '/', description: HOME_DESC, inLanguage: 'en', publisher: AUTHOR }];
  const body = `
<section class="hero">
<h1>Guess the price. <em>Build a fortune.</em></h1>
<p class="lead">PriceLife is a free price-guessing game for your phone or computer. See a real item, from a dozen eggs to a private jet, and guess what it costs in the US. Close guesses earn virtual money that carries you from Broke to Trillionaire and unlocks a 3D Open World to drive around. No account, no purchases.</p>
<p><a class="btn" href="/play">Play now, free</a> <a class="btn ghost" href="/how-to-play">How to play</a></p>
</section>
<h2>Two ways to get rich</h2>
<div class="modes">
<div class="mode gold"><h3>Road to Riches</h3><p>The main game. Type the price of 10 items, 15 seconds each, with 3 lives. The closer you are, the more you earn, and between questions you drive your ride along a 3D road, from your own two feet to a spaceplane.</p><p><a href="/guides/road-to-riches">How Road to Riches works &rarr;</a></p></div>
<div class="mode"><h3>Open World</h3><p>A 3D city to walk, drive and fly around. Your net worth unlocks six districts, from the Starter Neighborhood to the Elite International District. Hunt for hidden products and guess their price, run delivery contracts and race five AI rivals at the speedway.</p><p><a href="/guides/open-world">Open World guide &rarr;</a></p></div>
</div>
<h2>How it works</h2>
<ol class="steps">
<li><strong>See an item.</strong> Groceries, gadgets, cars, homes and record-breaking auction lots, each with a researched US price.</li>
<li><strong>Guess the price.</strong> Scoring is by percent, so being close is fair on a $3 snack and a $3 million house.</li>
<li><strong>Grow your fortune.</strong> Points become virtual dollars that move you up ten wealth levels and unlock new rides and districts.</li>
</ol>
${shots.length ? '<h2>Screenshots</h2>\n<div class="shots">' + shots.join('\n') + '</div>' : ''}
<h2>More ways to play</h2>
<div class="cards">
<div class="card"><strong>Daily Price Ladder</strong><span>One puzzle a day, the same for everyone: sort six items by price in two minutes.</span></div>
<div class="card"><strong>Higher or Lower</strong><span>Does the next item cost more or less? The gaps get tighter as your streak grows.</span></div>
<div class="card"><strong>Showdown 1v1</strong><span>Send a friend a link: same items, same order, the server picks the winner.</span></div>
<div class="card"><strong>Speedway racing</strong><span>Sprint, Circuit and Championship races with prizes that grow with your wealth.</span></div>
</div>
<h2>What makes PriceLife different</h2>
<ul>
<li><strong>Real prices, real sources.</strong> Everyday prices come from public data such as US Bureau of Labor Statistics and USDA averages; rare items from reported sales. <a href="/guides/how-prices-are-researched">How prices are researched</a>.</li>
<li><strong>Real players only.</strong> The leaderboard has no bots and no made-up numbers.</li>
<li><strong>Free and account-free.</strong> Your progress stays on your device, with an optional save code to move it.</li>
<li><strong>Plays anywhere.</strong> Phone or desktop browser, installable to your home screen, works offline, in six languages.</li>
</ul>
<h2>From the Gaming Hub</h2>
<div class="cards">
<a class="card" href="/guides/price-guessing-guide"><strong>The ultimate price guessing guide</strong><span>Estimate what anything costs.</span></a>
<a class="card" href="/guides/game-modes"><strong>Game modes explained</strong><span>Pick the right mode.</span></a>
<a class="card" href="/guides/racing"><strong>Racing guide</strong><span>Formats, rivals and prizes.</span></a>
<a class="card" href="/guides/us-dollar-pricing"><strong>US dollar pricing</strong><span>Tips for players outside the US.</span></a>
<a class="card" href="/updates"><strong>Development and updates</strong><span>What's new in PriceLife.</span></a>
<a class="card" href="/hub"><strong>All articles &rarr;</strong><span>The full PriceLife Gaming Hub.</span></a>
</div>
<h2>Quick questions</h2>
<details><summary>Is PriceLife free?</summary><p>Yes. There are no purchases, and all money in the game is virtual with no cash value.</p></details>
<details><summary>Do I need an account?</summary><p>No. Tap Play and you are in. Progress is saved on your device.</p></details>
<details><summary>Does it work on my phone and computer?</summary><p>Yes, in any modern browser on phones, tablets and desktops.</p></details>
<details><summary>Are the prices real?</summary><p>They are researched approximate US prices in US dollars. <a href="/guides/us-dollar-pricing">More on US pricing</a>.</p></details>
<p><a href="/faq">All frequently asked questions &rarr;</a></p>
<p class="cta" style="text-align:center"><a class="btn" href="/play">Start playing</a></p>`;
  return head({ preScript: FORWARD, title: HOME_TITLE, description: HOME_DESC, canon: ORIGIN + '/', ld, ogImage: SIZES['rr-round'] ? '/img/rr-round.webp' : null }, preview) + header((h) => h === '/') + '\n<main id="main" class="wrap wide">\n' + body.trim() + '\n</main>\n' + footer() + '\n</body>\n</html>\n';
}

// The game page (/play): the Expo app shell with its own title and canonical. The old hidden server-rendered intro
// is gone: the content lives on real pages now.
function gamePage(html) {
  return html.replace(/<title>[^<]*<\/title>/, '<title>Play PriceLife: Guess the Price</title>\n<link rel="canonical" href="' + ORIGIN + '/play">\n<meta property="og:url" content="' + ORIGIN + '/play">\n<meta property="og:type" content="website">');
}

/** Build everything into dir. The Expo app's index.html becomes play.html; index.html becomes the content home page. */
function buildSite(dir, { preview = false } = {}) {
  const all = pagesAll();
  fs.writeFileSync(path.join(dir, 'site.css'), CSS);
  fs.writeFileSync(path.join(dir, 'play.html'), gamePage(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')));
  for (const pg of all) { const f = path.join(dir, pg.file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, page(pg, { preview })); }
  fs.writeFileSync(path.join(dir, 'index.html'), home({ preview }));
  fs.writeFileSync(path.join(dir, '404.html'), page({ path: '/404', noindex: true, title: 'Page not found', description: 'This page does not exist on PriceLife.', h1: 'Page not found', body: '<p>We could not find that page. It may have moved, or the link may be mistyped.</p><div class="cta"><a class="btn" href="/">PriceLife home</a><a class="btn ghost" href="/play">Play</a><a class="btn ghost" href="/hub">Gaming Hub</a><a class="btn ghost" href="/contact">Contact</a></div>' }, { preview }));
  if (USED_IMG.size) { fs.mkdirSync(path.join(dir, 'img'), { recursive: true }); for (const n of USED_IMG) fs.copyFileSync(path.join(IMG_DIR, n + '.webp'), path.join(dir, 'img', n + '.webp')); }
  const urls = ['/', '/play', ...all.map((p) => p.path)];
  fs.writeFileSync(path.join(dir, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map((u) => '  <url><loc>' + ORIGIN + u + '</loc><lastmod>' + SITE_UPDATED + '</lastmod></url>').join('\n') + '\n</urlset>\n');
  fs.writeFileSync(path.join(dir, 'robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: ' + ORIGIN + '/sitemap.xml\n');
  const imgs = [...USED_IMG].map((n) => '/img/' + n + '.webp');
  return { paths: ['/', ...all.map((p) => p.path)], files: ['/index.html', ...all.map((p) => '/' + p.file), '/site.css', '/sitemap.xml', '/robots.txt', ...imgs] };
}

module.exports = { buildSite, HOME_TITLE, HOME_DESC };
