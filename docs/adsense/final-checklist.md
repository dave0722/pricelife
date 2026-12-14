# Final AdSense-readiness checklist (preview, Dec 9 2026 ~9:40 PM ET)

Preview: https://pricelife-preview-polish.pricelife.workers.dev/ (Worker pricelife-preview-polish, built from branch adsense-overhaul = prod b87aba0 + overhaul commits). Preview pages carry noindex by design (EXPO_PUBLIC_PREVIEW=1); prod builds don't.

## PASS (tested on the preview)
- Homepage without login: static content home at /, 630 words, h1 + sections + screenshots + FAQ + footer; no game JS on the page (curl + Playwright).
- Googlebot curl of / returns the full content (h1 "Guess the price. Build a fortune.", all h2 sections) in the HTML.
- Every public URL returns 200 with the right content type (html, css, xml, text/plain, image/webp); unknown URL returns a real 404.
- Internal links: 23 content pages scanned, 0 broken href/src (check.cjs on the deployed build).
- Every article URL (11 guides + how-to-play + updates + hub) renders with one h1, unique title + description, byline "David Patchen, PriceLife developer", Article JSON-LD with that author.
- FAQPage JSON-LD generated from the visible FAQ questions; WebSite JSON-LD on home.
- Contact form: real submission from Playwright -> "Thanks! Your message was sent…" confirmation; row landed in site.contact_messages (then deleted). Honeypot + 4 s minimum fill time + server-side rate limits in the RPC.
- About, Privacy (updated: Open World data, contact form + 180-day retention, cookies link, Google partner-sites link, no ad script), Terms (added saves/security, cheating, virtual wealth, availability/liability), Cookies, Advertising disclosure: all 200, linked in every footer.
- Mobile (iPhone 14), tablet (820 px) and desktop (1366 px): no horizontal overflow; screenshots in shots/.
- No console errors on home, article, contact (mobile + desktop) or /play.
- robots.txt (Allow all + Sitemap) and sitemap.xml (25 URLs) served.
- /play loads the game: a fresh device lands on "QUESTION 1 OF 10" of Road to Riches.
- Query URLs on / (e.g. /?home, /?c=…) forward to /play with the query; a device with a save (returning player) is forwarded from / to /play (Title screen). Navigating Home from a content page stays on the home page.
- Manifest start_url = ./play (id unchanged, so installed apps stay the same app); service worker app shell = ./play, "/" handled as a content page.
- adsbygoogle.js no longer loaded anywhere; only the google-adsense-account meta + ads.txt remain. No ad slots on any page. ADSENSE_ENABLED still false.

## FAIL / needs David
- www.pricelife.app has no DNS answer (curl gets nothing), so the www→apex redirect can't work. Needs a Cloudflare DNS record + redirect rule (external change, not done).
- Mobile nav scrolls sideways under 640 px (all 8 links are there but the last ones are off-screen until swiped). Works; could be a menu button later.

## UNVERIFIED
- Search Console / indexing status (no access; nothing submitted).
- Real iPhone/Android Safari/Chrome (only Playwright emulation).
- Installed-PWA upgrade path on a real device (old SW -> new SW with /play shell): logic reviewed, not device-tested.
- Open World screenshot is from an early-December build (fresh capture timed out in headless WebGL); race shots are from Dec 5 race builds.
- Lighthouse score not measured (content pages are ~10-20 KB HTML + 9 KB CSS + lazy WebP, no JS except the contact form).
- Prod: nothing deployed to pricelife.app.

## Next steps for David (external, not done)
1. Approve the prod deploy of this branch.
2. In AdSense: set up Google's certified CMP (Privacy & messaging) before ads, then request review.
3. Add www DNS + redirect if wanted.
4. Read contact messages in Supabase: table site.contact_messages (auto-deleted after 180 days).
5. Keep the dormant in-app "anchor" ad slot above the tab bar OFF (src/revenue/ads.ts); it sits next to navigation buttons.
