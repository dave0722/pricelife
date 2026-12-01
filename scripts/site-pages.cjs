// Writes PriceLife's crawlable static pages (how to play, FAQ, about, contact, privacy, terms, guides), sitemap.xml and
// robots.txt into an exported web folder, and gives index.html a server-rendered intro inside #root (React replaces it
// on mount, so the game itself is unchanged). Called by scripts/pwa-postexport.cjs. Content: site/pages.cjs.
// No tracking, no ad code (only the AdSense ownership meta tag), no third-party requests.
const fs = require('fs');
const path = require('path');
const { pages, CONTACT } = require('../site/pages.cjs');

const ORIGIN = 'https://pricelife.app';
const ADSENSE_META = '<meta name="google-adsense-account" content="ca-pub-5714506265295616">';
const WWW_REDIRECT = '<script>(function(){var h=location.hostname;if(h==="www.pricelife.app"){location.replace("https://pricelife.app"+location.pathname+location.search+location.hash)}})();</script>';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- legal pages from the in-app source of truth (src/legal/texts.ts) ----
function legal() {
  const src = fs.readFileSync(path.join(__dirname, '../src/legal/texts.ts'), 'utf8');
  const consts = {}; for (const m of src.matchAll(/export const (\w+) = '([^']*)';/g)) consts[m[1]] = m[2];
  const tmpl = (name) => src.match(new RegExp('export const ' + name + ' = `([\\s\\S]*?)`;'))[1].replace(/\$\{(\w+)\}/g, (_, k) => consts[k]);
  const linkify = (s) => esc(s).replace(/https?:\/\/[^\s)]+/g, (u) => `<a href="${u}" rel="noopener">${u}</a>`).replace(new RegExp(CONTACT.replace(/\./g, '\\.'), 'g'), `<a href="mailto:${CONTACT}">${CONTACT}</a>`);
  const toHtml = (text) => {
    const lines = text.split('\n'); const title = lines.shift(); const out = []; let list = false;
    for (const raw of lines) {
      const l = raw.trim(); if (!l) { if (list) { out.push('</ul>'); list = false; } continue; }
      if (l.startsWith('• ')) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${linkify(l.slice(2))}</li>`); continue; }
      if (list) { out.push('</ul>'); list = false; }
      if (/^\d+\. /.test(l)) out.push(`<h2>${esc(l)}</h2>`);
      else if (/^Last updated:/.test(l)) out.push(`<p class="meta">${esc(l)}</p>`);
      else out.push(`<p>${linkify(l)}</p>`);
    }
    if (list) out.push('</ul>');
    return { title, html: out.join('\n') };
  };
  const p = toHtml(tmpl('PRIVACY')); const t = toHtml(tmpl('TERMS'));
  return [
    { path: '/privacy', file: 'privacy.html', nav: 'Privacy', title: 'PriceLife Privacy Policy', description: 'What PriceLife stores, what it never collects, how the leaderboard and save codes work, advertising, and how to delete your data.', h1: p.title, body: p.html + '\n<p class="meta">The same policy is shown in the game under Settings.</p>' },
    { path: '/terms', file: 'terms.html', nav: 'Terms', title: 'PriceLife Terms of Use', description: 'The terms for playing PriceLife: virtual money with no cash value, prices for entertainment, no gambling, fair play and contact details.', h1: t.title, body: t.html },
  ];
}

const CSS = `/* PriceLife static pages (scripts/site-pages.cjs) */
:root{--bg:#0B0B0F;--bg2:#0B1030;--card:rgba(18,26,58,.86);--cyan:#22E6FF;--pink:#FF3FD0;--gold:#FFD23F;--green:#39FF6A;--text:#fff;--dim:#C9B8F2}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;min-height:100vh;color:var(--text);font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Inter,Arial,sans-serif;background:radial-gradient(1200px 600px at 50% -10%,#3A1A78 0%,var(--bg2) 45%,var(--bg) 100%) fixed}
a{color:var(--cyan)}a:hover{color:#fff}
.wrap{max-width:780px;margin:0 auto;padding:0 20px}
header.site{position:sticky;top:0;z-index:5;background:rgba(8,11,36,.92);backdrop-filter:blur(8px);border-bottom:1px solid rgba(34,230,255,.25)}
header.site .wrap{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:10px;padding-bottom:10px}
.logo{font-weight:900;font-size:22px;letter-spacing:.5px;text-decoration:none;color:#fff;text-shadow:0 0 8px var(--pink),0 0 18px rgba(255,63,208,.6)}
.logo span{color:var(--gold);text-shadow:0 0 8px rgba(255,210,63,.8)}
nav.main{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:15px;flex:1}nav.main a{text-decoration:none;color:var(--dim)}nav.main a[aria-current]{color:var(--cyan)}
.play{margin-left:auto;text-decoration:none;font-weight:800;color:#1A0624;background:linear-gradient(180deg,#FFE27A,var(--gold));padding:7px 16px;border-radius:999px;box-shadow:0 0 14px rgba(255,210,63,.55)}
main{padding:28px 0 40px}
h1{font-size:34px;line-height:1.2;margin:.2em 0 .5em;text-shadow:0 0 12px rgba(34,230,255,.55)}
h2{font-size:23px;margin:1.6em 0 .4em;color:var(--cyan)}
.lead{font-size:19px;color:#E9E2FF}.meta{color:var(--dim);font-size:14px}
ul{padding-left:1.2em}li{margin:.35em 0}
table{border-collapse:collapse;width:100%;margin:1em 0;background:var(--card);border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.08)}th{color:var(--gold)}
.tag{font-weight:800;padding:1px 8px;border-radius:999px;border:1px solid currentColor;font-size:14px;white-space:nowrap}
.tag.gold{color:var(--gold)}.tag.pink{color:var(--pink)}.tag.cyan{color:var(--cyan)}.tag.green{color:#4CD07D}.tag.dim{color:var(--dim)}
.toc{display:flex;flex-wrap:wrap;gap:8px;margin:1em 0}.toc a{text-decoration:none;border:1px solid rgba(34,230,255,.45);border-radius:999px;padding:3px 12px;font-size:15px}
.formula{font-family:ui-monospace,Menlo,Consolas,monospace;background:var(--card);border:1px solid rgba(34,230,255,.35);border-radius:10px;padding:10px 14px}
.cards{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin:1em 0}
.card{display:block;text-decoration:none;color:#fff;background:var(--card);border:1px solid rgba(34,230,255,.4);border-radius:16px;padding:16px;box-shadow:0 0 16px rgba(34,230,255,.12)}
.card:hover{border-color:var(--pink);box-shadow:0 0 18px rgba(255,63,208,.35)}.card strong{display:block;font-size:18px;margin-bottom:4px}.card span{color:var(--dim);font-size:15px}
.cta{margin:2em 0 .5em}.btn{display:inline-block;margin:0 8px 8px 0;text-decoration:none;font-weight:800;color:#1A0624;background:linear-gradient(180deg,#FFE27A,var(--gold));padding:11px 22px;border-radius:14px;box-shadow:0 0 16px rgba(255,210,63,.5)}
.btn.ghost{background:transparent;color:var(--cyan);border:1.5px solid var(--cyan);box-shadow:0 0 12px rgba(34,230,255,.35)}
.crumbs{font-size:14px;color:var(--dim)}.crumbs a{color:var(--dim)}
footer.site{border-top:1px solid rgba(255,255,255,.08);padding:22px 0 40px;color:var(--dim);font-size:14px}footer.site nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:10px}footer.site a{color:var(--dim)}
@media (max-width:520px){body{font-size:16px}h1{font-size:28px}nav.main{order:3;flex-basis:100%}}
`;

const NAV = [['/', 'Play'], ['/how-to-play', 'How to Play'], ['/guides', 'Guides'], ['/faq', 'FAQ'], ['/about', 'About'], ['/contact', 'Contact']];
const FOOT = [['/', 'Play PriceLife'], ['/how-to-play', 'How to Play'], ['/guides', 'Guides'], ['/faq', 'FAQ'], ['/about', 'About'], ['/contact', 'Contact'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Use']];

function shell(pg, { preview }) {
  const canon = ORIGIN + pg.path;
  const cur = (href) => (pg.path === href || (href === '/guides' && pg.guide) ? ' aria-current="page"' : '');
  const crumbs = pg.guide ? `<p class="crumbs"><a href="/">Home</a> &rsaquo; <a href="/guides">Guides</a></p>` : '';
  const ld = { '@context': 'https://schema.org', '@type': pg.guide ? 'Article' : 'WebPage', headline: pg.h1, name: pg.title, description: pg.description, url: canon, isPartOf: { '@type': 'WebSite', name: 'PriceLife', url: ORIGIN + '/' } };
  return `<!doctype html>
<html lang="en">
<head>${WWW_REDIRECT}
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pg.title)} | PriceLife</title>
<meta name="description" content="${esc(pg.description)}">
${preview ? '<meta name="robots" content="noindex,nofollow">\n' : ''}<link rel="canonical" href="${canon}">
<meta name="theme-color" content="#0B0B0F">
<meta property="og:type" content="${pg.guide ? 'article' : 'website'}">
<meta property="og:site_name" content="PriceLife">
<meta property="og:title" content="${esc(pg.title)}">
<meta property="og:description" content="${esc(pg.description)}">
<meta property="og:url" content="${canon}">
<meta property="og:image" content="${ORIGIN}/icon-512.png">
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="stylesheet" href="/site.css">
${ADSENSE_META}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<header class="site"><div class="wrap"><a class="logo" href="/">Price<span>Life</span></a><nav class="main" aria-label="Main">${NAV.slice(1).map(([h, l]) => `<a href="${h}"${cur(h)}>${l}</a>`).join('')}</nav><a class="play" href="/">Play free</a></div></header>
<main class="wrap">
${crumbs}<h1>${esc(pg.h1)}</h1>
${pg.body.trim()}
</main>
<footer class="site"><div class="wrap"><nav aria-label="Footer">${FOOT.map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}</nav>
<p>PriceLife is a free price-guessing game. All money in the game is virtual and has no cash value. Prices are approximate and for entertainment only. Made by David Patchen. Contact: <a href="mailto:${CONTACT}">${CONTACT}</a></p></div></footer>
</body>
</html>
`;
}

// Server-rendered intro for the home page. It sits inside #root, so React's createRoot replaces it the moment the game
// mounts (returning players still land on the Title screen). It fades in only after 0.7 s, so a normal load never shows
// it; a slow load or a visitor without JavaScript sees a real, scrollable description of the game and links to the pages.
const HOME_TITLE = 'PriceLife: Guess the Price Game. Free, No Account';
const HOME_DESC = 'Free price-guessing game: type what real items cost, rank the Daily Price Ladder, play Higher or Lower and 1v1 Showdowns, and drive your virtual fortune up the 3D Road to Riches.';
function homeIntro() {
  return `<div id="pl-intro" style="position:fixed;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;background:#0B0B0F;color:#fff;font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;-webkit-user-select:text;user-select:text;animation:plIn .4s ease .7s both">
<style>@keyframes plIn{from{opacity:0}to{opacity:1}}#pl-intro a{color:#22E6FF}#pl-intro h2{color:#22E6FF;font-size:20px;margin:1.4em 0 .3em}#pl-intro nav a{margin-right:14px;display:inline-block}</style>
<div style="max-width:720px;margin:0 auto;padding:28px 20px 48px">
<h1 style="font-size:32px;margin:0 0 .3em;text-shadow:0 0 10px #FF3FD0">PriceLife: guess the price, build a fortune</h1>
<p>Loading the game&hellip; If it doesn't start, make sure JavaScript is turned on, or read about the game below.</p>
<p>PriceLife is a free price-guessing game for your phone or computer browser. See a real-world item, from a dozen eggs to a record-breaking auction lot, and guess what it costs. The closer you are, the more virtual money you earn, and your fortune carries you along the 3D Road to Riches from Broke to Trillionaire. No account, no purchases, and all money in the game is virtual.</p>
<h2>Game modes</h2>
<p><strong>Road to Riches:</strong> the main game. Type the price of 10 items, 15 seconds each, with 3 lives. Good guesses earn a short drive where you steer to collect coins, on rides from a skateboard to a spaceplane.</p>
<p><strong>Daily Price Ladder:</strong> one puzzle a day, the same for everyone. Drag 6 items into price order, cheapest at the bottom, in 1:30 with 3 hearts.</p>
<p><strong>Higher or Lower:</strong> does the next item cost more or less? 10 seconds per guess, 3 lives, and the price gaps tighten as your streak grows.</p>
<p><strong>Showdown 1v1:</strong> challenge a friend with a link or a 6-character code. Same items, same order, and the server picks the winner.</p>
<h2>Learn more</h2>
<nav><a href="/how-to-play">How to play</a><a href="/guides">Guides</a><a href="/guides/price-guessing-tips">Price-guessing tips</a><a href="/guides/how-prices-are-researched">How prices are researched</a><a href="/faq">FAQ</a><a href="/about">About</a><a href="/contact">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
</div></div>`;
}

function injectHome(html) {
  if (html.includes('id="pl-intro"')) return html;
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(HOME_TITLE)}</title>\n<link rel="canonical" href="${ORIGIN}/">\n<meta property="og:url" content="${ORIGIN}/">\n<meta property="og:type" content="website">`);
  html = html.replace('<div id="root"></div>', `<div id="root">${homeIntro()}</div>`);
  return html;
}

/** Build everything into `dir`. Returns the list of page URL paths (for the service worker and the precache filter). */
function buildSite(dir, { preview = false } = {}) {
  const all = [...pages, ...legal()];
  fs.writeFileSync(path.join(dir, 'site.css'), CSS);
  for (const pg of all) { const f = path.join(dir, pg.file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, shell(pg, { preview })); }
  const today = new Date().toISOString().slice(0, 10);
  const urls = ['/', ...all.map((p) => p.path)];
  fs.writeFileSync(path.join(dir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<!-- PriceLife sitemap (scripts/site-pages.cjs) -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${ORIGIN}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(dir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  const ip = path.join(dir, 'index.html');
  fs.writeFileSync(ip, injectHome(fs.readFileSync(ip, 'utf8')));
  return { paths: all.map((p) => p.path), files: all.map((p) => '/' + p.file).concat(['/site.css', '/sitemap.xml']) };
}

module.exports = { buildSite, HOME_TITLE, HOME_DESC };
