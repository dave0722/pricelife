# PriceLife AdSense readiness audit (Dec 9 2026, before changes)

Scope: live https://pricelife.app (prod = commit b87aba0, Worker `pricelife`), code in world-polish @ b87aba0.
AdSense status (Nov 29): "Needs attention: Low value content".

## Findings

### Content / low-value signals (most likely rejection cause)
1. **"/" is the game, not a website.** index.html has a static intro inside #root, but it is hidden for 0.7 s and React replaces it on mount. A rendering crawler (Googlebot / AdSense reviewer, both run JS) sees the canvas game UI: almost no readable publisher text on the home page.
2. **The intro is styled position:fixed and fades in only on slow loads** — effectively invisible content; could look like hidden text.
3. **Only 12 content URLs** (how-to-play, faq, about, contact, privacy, terms, guides + 5 guides). No page explains Road to Riches progression, the Open World, Racing, Deliveries/Price Hunts, USD pricing or development history, though all those features exist.
4. **No "hub" / editorial section**; guides index has 5 cards only. Game Modes, Racing, World have no page at all.
5. **Thin pages:** /contact (3.6 KB, email only, no form), /guides index (3.9 KB, just cards), /terms (4.7 KB).
6. **No real screenshots** on any content page (zero <img> in all static pages).
7. No development/updates page, although the git history (540 commits since Nov 19 2026) documents real feature work.

### Navigation
8. Main nav: Play, How to Play, Guides, FAQ, About, Contact. Missing Open World, Road to Riches, Gaming Hub. "Play" points to "/" which is also "Home": no separate home.
9. Footer lacks Cookie information and Advertising disclosure pages (they don't exist).
10. Content pages "Play free" button goes to "/", which (for new visitors) instantly starts a Road to Riches round — no landing explanation.

### Trust / legal
11. **No contact form** — email only. No spam-protected form, no confirmation.
12. **No Cookie page.** Privacy says cookies are described in section 8, but there is no plain inventory of browser storage keys (pricelife.save.v1, device id, save code, push prompt, etc.).
13. **No Advertising disclosure page.**
14. Privacy says "No accounts, email addresses …" — must be updated if a contact form (optional email) is added.
15. Privacy doesn't describe Open World data (net worth / district unlocks / World point claims are stored server-side with the leaderboard identity).
16. Privacy has no link to Google's "How Google uses information from sites that use our services" (policies.google.com/technologies/partner-sites), which AdSense's required disclosures ask for.

### Ad code
17. **adsbygoogle.js is loaded on every game page view on pricelife.app** (ADSENSE_VERIFY_SCRIPT in scripts/pwa-postexport.cjs) even though ADSENSE_ENABLED=false and no CMP is configured. It can set Google cookies with no ads and no consent (EEA/UK risk), and gives no benefit: site ownership is already verifiable with the meta tag + ads.txt.
18. src/revenue/ads.ts (dormant) reserves a **display "anchor" slot immediately above the tab bar** on menu screens. Next to navigation buttons = accidental-click/"mistaken for controls" risk. Must stay off; recommend removing it before enabling ads.
19. Rewarded 2x-points offer + interstitials use the H5 Games Ads (Ad Placement API) product, which is a separate Google program with its own eligibility; not part of a normal AdSense review. Stays off.
20. No ad units on content pages (correct for now).

### Technical SEO
21. robots.txt OK (Allow: /, sitemap line). sitemap.xml lists 13 URLs; needs every new URL.
22. Canonical present on content pages and home; Article structured data on guides **has no author** and no datePublished; no FAQPage data; WebSite schema missing.
23. Titles / descriptions unique on existing pages (OK).
24. OG image is the 512px icon only (minor).
25. HTTPS: http→https is enforced by HSTS preload (.app TLD). **www.pricelife.app does not resolve / respond** (curl gets nothing) — the www redirect script and _redirects rule are moot. Needs a DNS record + redirect rule in Cloudflare if David wants www to work (external change; not done).
26. /play returns 404 (no game URL other than "/").
27. 404 page is a real HTTP 404 (good).
28. Content types correct (text/html, text/plain, application/xml).

### Performance / mobile
29. Content pages are light static HTML (≤11 KB + 4 KB CSS), no JS bundle (good). Home "/" loads the ~4.3 MB game bundle before anything meaningful appears.
30. Content CSS is responsive (nav wraps under 520px) — OK; header gets tall on phones with more links (to fix with a compact nav).

### Forced login
31. None. No account is ever required (good). Leaderboard/Showdown names are optional.

## Plan
- Content homepage at "/", game moved to "/play" (index.html of the app copied to play.html). "/" forwards to /play when the URL has any query (challenge, ?home, ?play=ladder…) or the device already has a save (returning players keep landing on Title) or the app is launched standalone. Manifest start_url = /play.
- Gaming Hub (/hub) + 7 new articles, upgraded How to Play / FAQ / Tips / About / Contact, new Cookies + Advertising pages, Updates page.
- Contact form → isolated Supabase table + rate-limited RPC (insert-only).
- Drop the adsbygoogle.js loader (keep meta + ads.txt). Disable the anchor slot in code.
- Structured data: WebSite, Article (author David Patchen), FAQPage mirroring the visible FAQ.
