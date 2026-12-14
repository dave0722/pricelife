#!/usr/bin/env node
// Turns an `expo export -p web` folder into an installable, offline-capable PWA.
// Usage: node scripts/pwa-postexport.cjs dist-web
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dir = path.resolve(process.argv[2] || 'dist-web');
const root = path.resolve(__dirname, '..');

for (const f of ['icon-192.png', 'icon-512.png', 'icon.png']) fs.copyFileSync(path.join(root, 'assets', f), path.join(dir, f));
// Ship /ads.txt for AdSense site review of pricelife.app. ADSENSE_ENABLED stays off; this file
// only declares the publisher and does not turn on interstitials, the anchor, or rewarded ads.
const adsTxtLine = 'google.com, pub-5714506265295616, DIRECT, f08c47fec0942fa0\n';
fs.writeFileSync(path.join(dir, 'ads.txt'), adsTxtLine);
// Crawlable static pages (how to play, FAQ, about, contact, privacy, terms, guides) + sitemap.xml + robots.txt, and a
// server-rendered intro inside index.html's #root (AdSense "low value content", Nov 29 2026). See scripts/site-pages.cjs.
const SITE = require('./site-pages.cjs').buildSite(dir, { preview: process.env.EXPO_PUBLIC_PREVIEW === '1' });
// maskable icon = pixel coin inside the 80% safe zone on the Black theme background (scripts/make-brand.py)
const manifest = {
  name: 'PriceLife — Guess the Price',
  short_name: 'PriceLife',
  description: 'Guess real-world prices, build a virtual fortune and race up the Road to Riches. Free, offline, no account.',
  id: './',
  start_url: './play', // the game; '/' is the website home page (AdSense overhaul, Dec 9 2026)
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0B0B0F',
  theme_color: '#0B0B0F',
  categories: ['games', 'entertainment', 'education'],
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
fs.writeFileSync(path.join(dir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

// precache list = every exported file
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push('/' + path.relative(dir, p).split(path.sep).join('/')); } })(dir);
// Road to Riches 3D assets (~14 MB: models, HDR, plates) are cached on first use, not on install.
const precache = files.filter((f) => !f.endsWith('metadata.json') && !f.startsWith('/road/') && !f.startsWith('/world/') && !['/sw.js', '/404.html', '/_redirects', '/_headers', '/.nojekyll', '/ads.txt'].includes(f) && !SITE.files.includes(f)).map((f) => (f === '/play.html' ? './play' : '.' + f));
// the Road assets are runtime-cached under the same name: their sizes go in too, so a re-encoded model / HDR (same file
// name) gets a new cache and installed apps fetch the new file instead of keeping the old one
const roadSig = files.filter((f) => f.startsWith('/road/') || f.startsWith('/world/')).map((f) => f + ':' + fs.statSync(path.join(dir, f)).size).join('|');
const version = crypto.createHash('sha1').update(precache.join('|') + fs.readFileSync(path.join(dir, 'play.html')) + fs.readFileSync(path.join(dir, 'index.html')) + roadSig).digest('hex').slice(0, 10);
// Private preview build (EXPO_PUBLIC_PREVIEW=1): its own cache namespace, so it can never touch the live app's caches.
const PREVIEW = process.env.EXPO_PUBLIC_PREVIEW === '1';
const CACHE_PREFIX = PREVIEW ? 'pricelife-preview' : 'pricelife';
const assetVer = (process.env.EXPO_PUBLIC_WORLD_V || crypto.createHash('sha1').update(roadSig).digest('hex')).slice(0, 10);
const sw = `// PriceLife service worker (generated). Offline-first: everything is precached on install.
const CACHE = '${CACHE_PREFIX}-${version}';
// World / Road 3D assets live in their OWN cache, named by a content hash of those assets only: a code-only deploy keeps them (no 20 MB re-download),
// a changed model / texture gets a new name and the old cache is deleted. Code (index.html + JS) is never in it, so it can never be stale.
const ASSETS = '${CACHE_PREFIX}-assets-${assetVer}';
const PRECACHE = ${JSON.stringify(precache)};
// static content pages (scripts/site-pages.cjs): network-first, cached under their own URL, never as the app shell
const PAGES = ${JSON.stringify(SITE.paths)};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== ASSETS).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname === '/ads.txt') return;
  { const ap = new URL(req.url).pathname; if (ap.startsWith('/world/') || ap.startsWith('/road/')) { e.respondWith(caches.open(ASSETS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok && r.status === 200) c.put(req, r.clone()); return r; })))); return; } }
  const home = new URL('./play', self.registration.scope).href; // the game shell ("/" is a content page in PAGES)
  let pth = new URL(req.url).pathname; if (pth.endsWith('.html')) pth = pth.slice(0, -5); if (pth.length > 1 && pth.endsWith('/')) pth = pth.slice(0, -1);
  if (req.mode === 'navigate' && (PAGES.includes(pth) || pth.endsWith('.xml') || pth.endsWith('.txt'))) { e.respondWith(fetch(req).then((r) => { if (r.ok && !r.redirected) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return r; }).catch(() => caches.match(req).then((hit) => hit || caches.match(home)))); return; }
  if (req.mode === 'navigate') { e.respondWith(fetch(req).then((r) => { if (r.ok && !/^\\/challenge/.test(pth)) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(home, c)); } return r; }).catch(() => caches.match(home))); return; }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); } return r; })));
});
self.addEventListener('push', (e) => {
  let data = { title: 'PriceLife', body: "Today's Daily Ladder is ready. Rank the prices before time runs out.", url: './play?play=ladder' };
  try { if (e.data) data = Object.assign(data, e.data.json()); } catch (_) {}
  e.waitUntil(self.registration.showNotification(data.title || 'PriceLife', {
    body: data.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    data: { url: data.url || './' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (c.url && c.url.startsWith(self.registration.scope) && 'focus' in c) {
        if (c.navigate) try { c.navigate(target); } catch (_) {}
        return c.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});
`;
fs.writeFileSync(path.join(dir, 'sw.js'), sw);


// Verification tags for the pricelife.app AdSense review. Meta is static so the
// crawler sees it in index.html. The library script is inserted only when the
// page is actually served on pricelife.app (not localhost or *.netlify.app).
// It does not enable auto ads, adBreak, or any units — ADSENSE_ENABLED stays off.
const ADSENSE_META = '<meta name="google-adsense-account" content="ca-pub-5714506265295616">';
const ADSENSE_VERIFY_SCRIPT = '<script>(function(){var h=location.hostname;if(h!=="pricelife.app"&&h!=="www.pricelife.app")return;var s=document.createElement("script");s.async=true;s.crossOrigin="anonymous";s.src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5714506265295616";document.head.appendChild(s);})();</script>';
const WWW_REDIRECT = '<script>(function(){var h=location.hostname;if(h==="www.pricelife.app"){location.replace("https://pricelife.app"+location.pathname+location.search+location.hash)}})();</script>';
function ensureAdSenseVerification(html) {
  if (!html.includes('google-adsense-account')) {
    html = html.replace('</head>', ADSENSE_META + '\n</head>'); // meta only: no adsbygoogle.js while ads are off (no cookies without consent)
  }
  return html;
}
function ensureWwwRedirect(html) {
  if (!html.includes('www.pricelife.app"){location.replace')) {
    if (html.includes('<head>')) html = html.replace('<head>', '<head>' + WWW_REDIRECT);
    else html = WWW_REDIRECT + html;
  }
  return html;
}
const GAME = 'play.html'; // the Expo app shell (scripts/site-pages.cjs moved it from index.html)
let html = fs.readFileSync(path.join(dir, GAME), 'utf8');
if (process.env.EXPO_PUBLIC_PREVIEW === '1' && !html.includes('name="robots"')) html = html.replace('</head>', '<meta name="robots" content="noindex,nofollow"/>\n</head>'); // private preview: keep it out of search
if (!html.includes('manifest.webmanifest')) {
  // Mobile: full-bleed under notches (safe-area insets come from env() via react-native-safe-area-context), no pinch-zoom, no pull-to-refresh.
  html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />');
  html = html.replace('</head>', `<link rel="manifest" href="manifest.webmanifest"/>
<link rel="apple-touch-icon" href="icon-192.png"/>
<meta name="apple-mobile-web-app-capable" content="yes"/>
<meta name="mobile-web-app-capable" content="yes"/>
<meta name="apple-mobile-web-app-title" content="PriceLife"/>
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/>
<meta name="format-detection" content="telephone=no"/>
<meta name="description" content="${manifest.description}"/>
<meta property="og:title" content="PriceLife — Guess the Price"/>
<meta property="og:description" content="${manifest.description}"/>
<meta property="og:image" content="icon-512.png"/>
<style>html,body{background:#0B0B0F;height:100%;height:100dvh;overflow:hidden;overscroll-behavior:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-text-size-adjust:100%}input,textarea{-webkit-user-select:text;user-select:text}</style>
</head>`);
  html = html.replace('</body>', `<script>(function(){var e2e=false;try{e2e=!!localStorage.getItem('pricelife.e2e.nowMs')}catch(_){}
/* first visit (no save yet): the offline precache (~900 files) waits 45 s so it never competes with the first round (David, Nov 26 2026) */
var first=true;try{first=!localStorage.getItem('pricelife.save.v1')}catch(_){}
/* a friend-challenge link: the Road / game it opens loads first; the precache waits 60 s instead of fighting it for the link (David, Nov 29 2026) */
var ch=location.pathname.indexOf('/challenge')===0||/[?&][rhc]=/.test(location.search);
if('serviceWorker' in navigator&&location.protocol!=='file:'&&!e2e){addEventListener('load',function(){setTimeout(function(){navigator.serviceWorker.register('sw.js').catch(function(){})},ch?60000:first?45000:0)})}
/* ask the browser not to evict the save (localStorage) under storage pressure; installed PWAs are usually granted this */
if(navigator.storage&&navigator.storage.persist){navigator.storage.persisted().then(function(p){if(!p)navigator.storage.persist()}).catch(function(){})}})();</script>
</body>`);
  html = html.replace('<meta httpEquiv="X-UA-Compatible" content="IE=edge" />', '<meta http-equiv="X-UA-Compatible" content="IE=edge" />');
  fs.writeFileSync(path.join(dir, GAME), html);
}
html = ensureWwwRedirect(ensureAdSenseVerification(fs.readFileSync(path.join(dir, GAME), 'utf8')));
fs.writeFileSync(path.join(dir, GAME), html);
// Friend-challenge landing (Nov 29 2026): /challenge?c=..|h=.. is the same app page with its own link preview
// (static image, no player data). The app reads the query exactly as on /, then shows Title -> Challenge.
{
  const origin = process.env.EXPO_PUBLIC_PREVIEW === '1' ? 'https://pricelife-preview.pricelife.workers.dev' : 'https://pricelife.app';
  const og = [
    '<meta property="og:type" content="website"/>',
    `<meta property="og:url" content="${origin}/challenge"/>`,
    '<meta property="og:title" content="You\'ve been challenged on PriceLife"/>',
    '<meta property="og:description" content="Same prices, same clock. Think you can beat my score?"/>',
    `<meta property="og:image" content="${origin}/og-challenge.png"/>`,
    '<meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/>',
    '<meta name="twitter:card" content="summary_large_image"/>',
    `<meta name="twitter:image" content="${origin}/og-challenge.png"/>`,
  ].join('\n');
  let ch = html.replace(/<meta property="og:(title|description|image|url|type)"[^>]*>\n?/g, '');
  ch = ch.replace(/<title>[^<]*<\/title>/, '<title>You\'ve been challenged on PriceLife</title>');
  if (!ch.includes('name="robots"')) ch = ch.replace('</head>', '<meta name="robots" content="noindex"/>\n</head>'); // same page as /, keep it out of search
  ch = ch.replace('</head>', og + '\n</head>');
  fs.writeFileSync(path.join(dir, 'challenge.html'), ch);
}
// SPA fallback for static hosts (GitHub Pages serves 404.html for unknown paths; Netlify/Cloudflare use _redirects)
// (404.html is a real not-found page written by scripts/site-pages.cjs; the Worker serves it with HTTP 404)
fs.writeFileSync(path.join(dir, '_redirects'), [
  '# www and apex are different browser origins (separate saves). Send www to the apex host.',
  'https://www.pricelife.app/*    https://pricelife.app/:splat    301',
  '/*    /index.html   200',
  '',
].join('\n'));
fs.writeFileSync(path.join(dir, '_headers'), `/
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/play
  Cache-Control: no-cache
/play.html
  Cache-Control: no-cache
/img/*
  Cache-Control: public, max-age=604800
/manifest.webmanifest
  Cache-Control: no-cache
/ads.txt
  Content-Type: text/plain; charset=utf-8
  Cache-Control: no-cache
/site.css
  Content-Type: text/css; charset=utf-8
/sitemap.xml
  Content-Type: application/xml; charset=utf-8
/_expo/*
  Cache-Control: public, max-age=31536000, immutable
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/world/*
  Cache-Control: public, max-age=31536000, immutable
/road/libs/*
  Cache-Control: public, max-age=2592000
`);
fs.writeFileSync(path.join(dir, '.nojekyll'), '');
// robots.txt (with the Sitemap line) is written by scripts/site-pages.cjs
console.log(`PWA ready in ${dir}: ${precache.length} files precached, cache ${version}`);
