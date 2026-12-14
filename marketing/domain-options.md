# PriceLife domain options

Checked 21 November 2026, America/New_York. Nothing was registered or purchased.

Availability was checked at the registry, not only at rdap.org. A 404 from rdap.org is not enough for some ccTLDs: for `.io`, `.co`, and `.me` it can mean “no RDAP bootstrap,” not “available.” Those were confirmed at the registry RDAP servers listed below. `.gg` could not be confirmed (no IANA RDAP, and WHOIS port 43 timed out), so it is not listed as available.

## The pick

**playpricelife.com** — best available `.com`. Short, clearly about playing the game, and unregistered at Verisign RDAP (`https://rdap.verisign.com/com/v1/domain/playpricelife.com`, HTTP 404).

`pricelife.com` is already taken: registered 21 April 2008, expires 21 April 2027 at 2:50 PM Eastern, registrar Moniker, nameservers on SnapNames (aftermarket). No public asking price was found. `pricelife.net`, `pricelife.xyz` (Afternic), `pricelife.ai`, `thepricelife.com`, and `price.life` (Afternic) are also taken.

Netlify custom-domain setup is free once a domain is pointed at the site. Do not serve ads on `pricelife.netlify.app`.

## Available names

Prices are USD. Porkbun figures come from a live search (per-name, including premium flag) or, where noted, from Porkbun’s public TLD price API. First-year promo prices are listed as first year; renewal is the ongoing cost. An optional Porkbun `$1` first-year coupon (`AWESOMENESS`, one use) is not included in the numbers below.

Cloudflare’s public TLD list is at [domains.cloudflare.com/api/tlds](https://domains.cloudflare.com/api/tlds). They sell `.com`, `.io`, `.app`, `.game`, `.fun`, `.co`, `.me`, and `.dev`, but not `.gg`. Their public search is [cloudflare.com/domains](https://www.cloudflare.com/domains/). Live first-year and renewal quotes could not be pulled without a Cloudflare account/API token, so those cells are blank rather than guessed.

Namecheap’s pricing and search pages returned HTTP 403 to automated requests. Their help article for the 1 November 2026 `.com` change lists **$15.98 / year** to register and **$19.98 / year** to renew, excluding the ICANN fee ([source](https://www.namecheap.com/support/knowledgebase/article.aspx/10840/2201/com-price-change-november-1-2026)). That is an official TLD list price, not a checkout quote for these exact names.

| Domain | Registry check | Porkbun first year | Porkbun renewal | Notes |
| --- | --- | --- | --- | --- |
| **playpricelife.com** (pick) | Verisign RDAP 404 | Standard `.com` **$11.81** (public TLD API; per-name search did not return a row) | **$11.81** | Unregistered `.com` uses standard pricing. [Porkbun TLD API](https://api.porkbun.com/api/json/v3/pricing/get?tlds=com) |
| getpricelife.com | Verisign RDAP 404 | $11.81 (same TLD API) | $11.81 | Strong alternative `.com`. |
| pricelifegame.com | Verisign RDAP 404 | $11.81 (same TLD API) | $11.81 | Clear, a bit longer. |
| trypricelife.com | Verisign RDAP 404 | $11.81 (same TLD API) | $11.81 | |
| gopricelife.com | Verisign RDAP 404 | $11.81 (same TLD API) | $11.81 | |
| pricelife.io | Identity Digital RDAP 404; Porkbun search **AVAILABLE**, not premium | **$28.12** (first-year promo; regular $51.80) | **$51.80** | Exact brand. Higher renewal. [Porkbun search](https://porkbun.com/checkout/search?q=pricelife.io) |
| pricelife.app | Google Registry RDAP 404; Porkbun **AVAILABLE**, not premium | **$8.75** (promo; regular $14.93) | **$14.93** | Excellent for a PWA. [Porkbun search](https://porkbun.com/checkout/search?q=pricelife) |
| pricelife.me | Identity Digital RDAP 404; Porkbun **AVAILABLE**, not premium | **$17.27** | **$17.27** | Short exact brand. |
| pricelife.co | `rdap.registry.co` 404 | TLD list **$15.76** (promo); no per-name Porkbun row | TLD list **$31.20** | Available at the registry; confirm checkout price before buying (could still be premium). |
| pricelife.fun | Radix RDAP 404 | TLD list **$2.57** (promo); no per-name Porkbun row | TLD list **$31.41** | Cheap first year, much higher renewal. Confirm at checkout. |

Also available, but not recommended as the main URL: **pricelife.dev** (Porkbun $8.75 / $12.87, not premium) and **pricelife.game** (available, not premium, but **$340.37 / $340.37**). **pricelife.live** and **pricelife.pro** also returned registry RDAP 404.

`.gg` is not listed: availability was not confirmed, and Cloudflare does not sell it.

## Sources

- Verisign `.com` RDAP: `https://rdap.verisign.com/com/v1/domain/<name>`
- Google Registry `.app` / `.dev`: `https://pubapi.registry.google/rdap/domain/<name>`
- Identity Digital `.io` / `.me`: `https://rdap.identitydigital.services/rdap/domain/<name>`
- `.co`: `https://rdap.registry.co/co/domain/<name>`
- Radix `.fun`: `https://rdap.radix.host/rdap/domain/<name>`
- Porkbun public TLD prices: `https://api.porkbun.com/api/json/v3/pricing/get?tlds=com,io,app,gg,game,fun,co,me,dev`
- Porkbun live search: `https://porkbun.com/checkout/search?q=<name>`
- Cloudflare TLD list: `https://domains.cloudflare.com/api/tlds`
- Cloudflare search UI: `https://www.cloudflare.com/domains/`
- Namecheap `.com` list prices (1 Nov 2026): `https://www.namecheap.com/support/knowledgebase/article.aspx/10840/2201/com-price-change-november-1-2026`
