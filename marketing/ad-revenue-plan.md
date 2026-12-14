# PriceLife ad revenue plan

Researched 21 November 2026. Phase 1 only: research and plan. No signups, no spending, no code, and no deploy were done for this plan.

The privacy policy and in-game legal text still say this version has no advertising SDKs. That has to change before any ads go live, and David has to approve the new wording.

## The pick

**Start with Google AdSense H5 Games Ads on a cheap custom domain, not on `pricelife.netlify.app`.**

Use an interstitial after a finished Daily, Practice, or Archive run, and an optional rewarded ad on the summary screen for a virtual bonus (extra practice fortune, or a Practice-only hint or extra time). Keep a small banner off the timed question and off 1v1. Do not pay for Reddit or TikTok traffic until this is live and actually serving ads.

That is the best return for the money and effort right now because PriceLife's own traffic is still small, the $500 budget should barely be touched, and this is the only option that monetizes the site David already promotes. A typical custom domain is a small yearly cost, well under the budget. The game already has a no-op revenue hook at app open, run finished, and tier upgrade, plus a `summary_bonus` offer flag (`src/revenue/hooks.ts`). Google's published AdSense for Content share is about 68% when the ad is bought through Google Ads (publishers receive 80% after the advertiser platform's fee). Google does not publish a separate share for H5 Games Ads, so that 68% figure should not be treated as a guarantee for game interstitials and rewarded ads. ([AdSense revenue share](https://support.google.com/adsense/answer/180195))

Honest limit: with today's traffic, earnings will start small, and the first payout waits until the account balance reaches **$100**, then pays on the monthly cycle (issued between the 21st and 26th of the month). Portals can bring more players later, but they do not replace ads on David's own site, several take a much smaller share, and Poki's preferred deal asks for web exclusivity.

## Ranked by expected return for money and effort

Ranking assumes PriceLife's current small audience, a $500 budget that should not be spent on traffic yet, and time to first payout. No RPM forecast is included. Public typical rates are cited only where a source states them, and those are not a prediction for this game.

| Rank | Option | Why it sits here | Money out of the $500 | Time to first payout | Fit for small traffic |
| --- | --- | --- | --- | --- | --- |
| 1 | **AdSense H5 Games Ads on a custom domain** | Highest published publisher share among options that publish one; monetizes the URL already used in Reddit and TikTok; cheapest setup; hooks already exist. H5 access is by application and not guaranteed. | Domain only, if David approves the exact name and price. No ad spend. | Site review is usually a few days, sometimes 2–4 weeks, plus a separate H5 application with no published SLA. Payout after $100, then monthly. With small traffic, reaching $100 may take a while. | Works at any traffic level once approved. Earnings scale with players, so this will be modest until traffic grows. |
| 2 | **CrazyGames Full Launch (non-exclusive)** | $0 cost, they bring the players, and exclusivity is optional. Monetization is off in Basic Launch and only starts after Full Launch and SDK ads. Share is not a published percentage. | $0 | Basic Launch has no monetization. After Full Launch, payouts are monthly once unpaid earnings reach €100 (NET 60 on paper, they say they aim nearer the 10th of the next month). | Best *potential* volume if they accept the game, but acceptance and promotion are uncertain for a branded daily/1v1 PWA. A portal build would need their SDK and could not carry David's AdSense ads. |
| 3 | **GameDistribution** | They syndicate to many sites and bring traffic at $0. Developer share is only 33% of *net* (after their ad and hosting costs). Approval can take up to 3 weeks. | $0 | Up to 3 weeks to publish, then pay within 60 days after the monthly report if the share is at least €100. | Volume can help, but the share is the lowest published number in this list, and the GD build cannot include third-party ads or outbound links without their consent. |
| 4 | **Poki** | Large curated audience and a clear 50/50 split on players they bring (100% on players who come to the game directly). The preferred deal is web-exclusive, default 5-year term. Non-exclusive deals are a one-time flat fee with no revenue share. | $0 | Only if they accept the game and an agreement is signed. Payouts are wire or PayPal; they do not publish a minimum in the payouts doc. | High traffic *if* curated in, but 5-year web exclusivity is a poor trade for a game David is already marketing on his own URL. Skip unless they offer terms that keep the official PriceLife site. |
| 5 | **AdinPlay (Venatus)** | Built for browser games (video, rewarded, interstitials, banners). No published traffic minimum, share, or payout terms. Outside reports say solo and low-traffic applications are often ignored. | $0 to apply | Unknown; set in a private agreement. Venatus's older standard terms (not confirmed as AdinPlay's) were Net 90 and $100. | Revisit once PriceLife has real, steady traffic. Not a first step. |
| 6 | **Playgama Ad (self-hosted SDK)** | Interstitial, rewarded, and banners through a managed stack, but they ask for a site or portal with *active traffic*, a Google MCM connection, and ads.txt. Their *distribution* partner terms say 40% of net (marketing sometimes says up to 50%). Ad SDK payout terms are not published. | $0 to apply | Unknown for the Ad SDK. Distribution partners: $100 minimum, paid no earlier than 30 days after month end. | Aimed at platforms that already have traffic. Too heavy, and likely too early, for PriceLife. |
| 7 | **AppLixir** | Rewarded-video only, and they state a **5,000 daily active user** minimum. They market web rewarded CPMs at $8–15 versus $0.50–2 for banners, and a $100 Net-30 payout. | $0 once eligible | Not eligible now. | Revisit later as a complement to AdSense, not a replacement. |
| 8 | **Ezoic** | New sites generally need **250,000+ monthly active users** (rule in effect 19 February 2026). Share is at least 82% of *their* net, and the default payout threshold is only $20. | $0, but not eligible | Not eligible now. | Wrong stage. Do not plan on this. |

**Do not buy Reddit or TikTok traffic until ads are actually serving.** Paying for visits before the game can earn from them is a cost with no offset.

## Proposed placements

The game is a 10-question run with a 20-second timer on each question, then a result card, then the next question, and a summary at the end. Showdown is a live 1v1 on a clock against a real opponent. Ads have to stay out of those moments. Google's H5 Games Ads policy also bars full-screen ads that interrupt continuous play, appear unexpectedly, or trigger after every interaction. ([H5 Games Ads guidance](https://support.google.com/adsense/answer/9959170))

Recommended, in order:

1. **Interstitial after a finished Daily, Practice, or Archive run.** This is a natural break, after the last result and before or as the player reaches the summary. The existing `run_finished` hook is already fired there. Do not show one between questions, on the mid-run result card, or after every tap. Cap frequency with the Ad Placement API so a player who grinds Practice is not hit after every single run.
2. **Optional rewarded ad on the summary screen.** The code already has `canOffer('summary_bonus')`. The in-repo go-live note suggested a "double this run" offer on the summary. Google requires rewards to have no value outside the game and no real-money value. PriceLife's terms already say in-game fortune is virtual and has no cash value. Safe rewards:
   - Bonus virtual fortune after a finished Practice run (or a modest bonus after Daily, as long as it does not change the scored points or any competitive standing).
   - A Practice-only hint (for example, narrowing the price range) or a few extra seconds on a Practice question.
   - Do **not** offer hints, extra time, or score changes on Daily or Archive, and never in Showdown. That would make those modes unfair.
3. **A small banner on menu screens only**, if it can sit in the layout without crowding the neon UI: Map, Challenges, Journey, Leaderboard, Settings, Profile. **Never** on the timed question, the mid-run result, or any Showdown play or lobby-to-play flow. Prefer no banner on the Title screen, so the first impression stays clean.
4. **No preroll before the game UI loads**, and no ad when the player is leaving the site. Google treats those as easy-to-confuse or unexpected.
5. **No ads during 1v1.** A full-screen ad in a live match against a real person would be unfair and would break the "never simulate or cheapen real multiplayer" bar. After the Showdown result, a single interstitial is optional later, but it should not be in the first version.

If H5 Games Ads is not approved, fall back to ordinary AdSense display units on those same menu screens only, and keep the interstitial/rewarded plan ready for a later approval or a portal SDK.

## What David must approve or do

Nothing below has been started. Each item needs a clear yes, and any spend needs the exact amount approved first.

**Needed now, in his name:**

1. **Approve a custom domain and its price** before any purchase. A standard domain is a small yearly cost from the $500 budget. `pricelife.netlify.app` is a weak fit for AdSense: David can put code and an `ads.txt` on that subdomain, but he does not control `netlify.app`. Netlify staff have said a custom domain is needed in practice, and AdSense community product experts have said the same. Google's official "own the site" page does not literally ban free host subdomains, but it does require that he own the site and can place the ad code. ([Owning the site](https://support.google.com/adsense/answer/91205), [Netlify forum](https://answers.netlify.com/t/can-i-use-adsense-in-netlify-blog/20789), [AdSense community thread](https://support.google.com/adsense/thread/370497105))
2. **Create a Google AdSense account in his name.** He will have to enter identity and address, US tax information (W-9), and later a payment method once the $10 payment-method threshold is reached. As of June 2026, Google says he may need to verify his identity before the account can show ads or receive payments. Identity verification is now a $0 threshold; address verification is still $10. ([Sign up for AdSense](https://support.google.com/adsense/answer/10162), [Payment thresholds](https://support.google.com/adsense/answer/1709871))
3. **Give a real support email** to replace the placeholder in the privacy policy and terms (`CONTACT` in `src/legal/texts.ts`).
4. **Approve updated Privacy Policy and Terms** before ads ship. The current drafts are marked DRAFT, say no advertising SDKs are included, and ask for a lawyer review. AdSense also requires the policy to disclose Google advertising cookies and how users can opt out. ([Required content](https://support.google.com/adsense/answer/1348695))
5. **Approve the placements above** (and the exact on-screen reward copy) before any implementation or deploy. The usual rule still stands: show screenshots and get a yes before putting it live.
6. **Apply for H5 Games Ads** through Google's form once the AdSense account exists. Approval is not guaranteed. ([Sign up for H5 Games Ads](https://support.google.com/adsense/answer/1705831))

**We would do, after those approvals:**

- Point the approved domain at the existing Netlify site and keep the current URL redirecting.
- Publish `ads.txt` at the domain root (not mandatory, but strongly recommended).
- Turn on Google's free Consent Management Platform in AdSense Privacy & messaging: a certified CMP with IAB TCF is required for personalized ads to users in the EEA, UK, and Switzerland. Enable the US state "Do Not Sell or Share" message as well. ([EU/UK/CH CMP requirement](https://support.google.com/adsense/answer/13554020), [Google CMP](https://support.google.com/adsense/answer/16918505), [US state messages](https://support.google.com/adsense/answer/10961479))
- Integrate the Ad Placement API at the existing hooks, then show David screenshots and wait for a deploy yes.

**Decide later, do not do now:**

- Submit a portal-specific build to CrazyGames and/or GameDistribution (non-exclusive). This is the main way to get *other people's* traffic without spending the $500. It needs a separate SDK build, and Showdown / Daily progress may have to be simplified or wired to the portal's account system. Show each submission and the listing copy first.
- Do not sign a Poki web-exclusive deal unless David has seen the term length and what happens to pricelife.com / the current site.
- Do not apply to Ezoic or AppLixir until the published traffic floors are met.
- Do not spend the $500 on paid traffic until ads are serving.

---

## Option details

### 1. Google AdSense, including H5 Games Ads

- **What it is.** Ordinary AdSense can show display ads on pages. H5 Games Ads is a separate, by-application product on top of an approved AdSense account. It uses the Ad Placement API (`adBreak()` / `adConfig()`) for interstitials and rewarded ads, including display and video. ([Get started with H5 Games Ads](https://support.google.com/adsense/answer/9959170), [Ad Placement API](https://developers.google.com/ad-placement/apis))
- **Approval.** Need an approved AdSense account, the game-hosting site added and reviewed to "Ready," and a separate H5 application. A Google product expert in May 2026 said H5 approval alone is not enough; the site itself must be approved. Access "is not guaranteed" and is "subject to partner eligibility." Game-only sites can also struggle the standard site review if Google finds too little unique content; a real domain, original game, and complete privacy/terms/about pages reduce that risk but do not remove it. ([H5 signup](https://support.google.com/adsense/answer/1705831), [Community thread on site vs H5 approval](https://support.google.com/adsense/thread/430046891), [Add a site](https://support.google.com/adsense/answer/12169212))
- **Custom domain.** Strongly recommended. See the action list above. `netlify.app` is not a domain David owns.
- **Traffic minimum.** None published for AdSense or H5 Games Ads.
- **Privacy, ads.txt, consent.** Privacy policy must cover Google advertising cookies and opt-out links. `ads.txt` is "not mandatory, but it's highly recommended," at `https://example.com/ads.txt`. Personalized ads in the EEA, UK, and Switzerland require a Google-certified CMP integrated with the IAB TCF. Google's own CMP is available in the AdSense account and also supports US state opt-out messages.
- **Revenue share and rates.** AdSense for Content: publishers receive 80% after the advertiser platform's fee; when the buy is through Google Ads, publishers "keep about 68% of the revenue." Google "don't disclose the revenue share for all AdSense products." No official typical RPM for H5 game ads is published, so none is quoted here. ([Revenue share](https://support.google.com/adsense/answer/180195))
- **Payout.** For USD accounts the payment threshold is $100, the payment-method threshold is $10, and payments are monthly, issued between the 21st and 26th if there is no hold. ([Thresholds](https://support.google.com/adsense/answer/1709871), [Payments FAQs](https://support.google.com/adsense/answer/7164701))
- **Setup time.** Account and site review: usually a few days, sometimes 2–4 weeks. Identity verification may be required before ads or payments (from June 2026). H5 application has no published timeline.

### 2. AdinPlay

- **What it is.** A browser-game ad platform (now part of Venatus) for video, display, rewarded video, and interstitials, with header bidding and Venatus direct campaigns. The game's code, not the network, decides when an ad shows. ([AdinPlay publishers](https://adinplay.com/publishers))
- **Approval.** No published traffic minimum, country rule, or required pages. Sign-up or contact the publisher team. Terms are per agreement. A third-party 2026 roundup (citing older forum threads and a competitor) says applications are often ignored and the integration guide is typically given only after acceptance; treat that as unverified color, not an AdinPlay policy. ([Pubsleuth AdinPlay overview, checked mid-November 2026](https://pubsleuth.com/ad-networks/adinplay), [Publisher contact](https://adinplay.com/contact/for-publishers))
- **Domain, ads.txt, consent.** Not spelled out on the public publisher page. A custom domain and CMP would still be needed to run ads on PriceLife itself.
- **Share, rates, payout.** Not published. Do not assume Venatus's older Net 90 / $100 web-publisher terms apply to AdinPlay until a contract says so.
- **Setup time.** Unknown until they reply. Poor near-term ROI for a small solo site.

### 3. GameDistribution

- **What it is.** Azerion's HTML5 distribution network. The game is uploaded with their SDK (pre-rolls, mid-rolls, rewarded). They host it and place it with publisher sites. ([Developer page](https://gamedistribution.com/developers/), [Developer terms, updated 19 June 2025](https://static.gamedistribution.com/terms/developer.html))
- **Approval and rules.** Register, implement the SDK, pass QA (up to 3 weeks). No identical games in the catalog, no IP violations, clean design. The GD build must stay identical to the latest version published elsewhere, be in English, include no third-party ads, purchases, or tracking, and include no link to an outside domain without their consent. Games may not be distributed as a paid app or subscription under the same terms.
- **Domain.** They host the distributed copy. David's own site can stay up, but that copy would not use GD's ads if it is also running AdSense.
- **Share and payout.** Developer gets **33% of Net Revenue**. Net is gross ad receipts minus in-game ad and hosting costs and invalid-traffic deductions. Paid within 60 days after the monthly report is available, if the share is at least **€100** (smaller amounts roll over).
- **Setup time.** Up to 3 weeks after a correct SDK build. First payout could be a couple of months after that, and only once €100 has accrued at a 33% share.

### 4. CrazyGames

- **What it is.** A large web-game portal. Basic Launch can go live without the SDK and **has no monetization**. Full Launch requires the SDK, a gameplay-start event, visual QA, PEGI-12, ads only through their SDK, and (when accounts apply) CrazyGames account integration instead of an external login. ([Requirements](https://docs.crazygames.com/requirements/intro/), [FAQ](https://docs.crazygames.com/faq/), [Developer terms, 14 April 2026](https://files.crazygames.com/documents/developer_terms_20260414.pdf))
- **Exclusivity.** Default is non-exclusive, so PriceLife can stay on David's site. An optional two-month exclusivity after Full Launch raises compensation by 50% for those two months, but exclusivity means the sole right among browser-game websites, which would conflict with keeping the official PriceLife site up. Not worth it here.
- **Share.** No published percentage. Compensation is calculated monthly from traffic and ad performance. Full Launch, their SDK, no foreign portal branding, and no ads except theirs are required to be paid.
- **Payout.** Tipalti (wire, ACH, eCheck, or PayPal, depending on country). **€100** minimum, monthly. Official terms are NET 60; they say they currently aim for around the 10th of the following month. ([Payouts](https://docs.crazygames.com/payouts/))
- **Setup time.** Preview and QA, then Basic Launch (no pay), then Full Launch if selected. Timeline is not a fixed SLA.
- **Fit.** Possible later channel for extra players at $0. A PWA with device progress and real 1v1 may need a trimmed or SDK-adapted portal build. Do not count on this for the first dollar from the official site.

### 5. Poki

- **What it is.** A hand-curated portal. Preferred deal: web exclusive (browser, Discord, and YouTube Playables) for a default 5-year term. Steam, app stores, and consoles stay with the developer. ([Working with Poki](https://developers.poki.com/guide/working-with-poki), [Revenue deal types](https://developers.poki.com/guide/revenue-deal-types))
- **Share.** Official docs: 100% of revenue from players who come to the game directly (search, bookmarks, social, own community); **50/50** on players Poki brings. They also say the 5-year term and share are "indicative" and the real terms are in the agreement. Non-exclusive deals are a one-time flat license fee with no revenue share and no marketing investment.
- **Payout.** Wire or PayPal, in a preferred currency. No minimum is stated on the payouts page. ([Payouts & billing](https://developers.poki.com/guide/payouts-billing))
- **Why it ranks lower.** The 50/50-plus-their-traffic offer is strong on paper, but web exclusivity would block or complicate the official PriceLife site and other portals for years. That is a bad trade while David is sending TikTok and Reddit traffic to his own URL.

### 6. Ezoic

- **What it is.** An ad optimization platform and Google Certified Publishing Partner, aimed at content sites more than single-game PWAs.
- **Approval.** New sites generally need **250,000+ monthly active users**, verified with Google Analytics. Grandfathering applies only to publishers already on Ezoic before 19 February 2026. Sites must follow Google publisher policies and be able to run JavaScript. ([Ezoic requirements](https://support.ezoic.com/kb/article/getting-started-ezoics-requirements))
- **Share and payout.** Terms (updated 12 June 2026): at least **82% of Net Revenue** on display ads, after Ezoic's costs and adjustments. Default payment threshold **$20**, Net 30 (a month's earnings paid at the end of the next month). ([Ezoic terms](https://www.ezoic.com/terms), [Ezoic payments](https://support.ezoic.com/kb/article/ezoic-payments))
- **Fit.** Not eligible. The low $20 threshold does not matter until the traffic floor is met.

### 7. Other options checked

**AppLixir.** Web rewarded-video network. Public FAQ last updated 28 April 2026: **5,000 DAU** minimum, free to join if qualified, $100 payout on Net-30 by bank transfer or PayPal, integration often under an hour plus 2–5 business days for onboarding. They state rewarded web CPMs of $8–15 versus $0.50–2 for banners; that is their marketing claim, not a PriceLife forecast. They say the SDK includes Didomi for TCF and CCPA. Not eligible now; a possible later add-on for rewarded ads only. ([AppLixir FAQ](https://www.applixir.com/faq/))

**Playgama Ad.** Managed interstitial, rewarded, and banner SDK for "a web, HTML5, or WebGL game, portal or platform with active traffic." Onboarding uses Google MCM, root-domain ads.txt, domain approval, and a mandatory CMP. Playgama *distribution* partner terms are 40% of net (marketing sometimes says 50% or "up to 50%"), $100 minimum, bank transfer, no earlier than 30 days after month end. Ad SDK commercial terms are not published. Too early, and more of a fit for a portal than a single game. ([Playgama Ad](https://playgama.com/adv/), [Onboarding](https://wiki.playgama.com/playgama-ad/getting-started/onboarding-process))

**AdMob alone** is for native apps. H5 Games Ads can connect to AdMob when the same game is later wrapped in an app WebView. Not the first step for the PWA.

## Suggested sequence

1. David approves a custom domain (name and price), an AdSense signup in his name, a support email, and the placement list above.
2. Domain goes live, legal pages are updated and approved, `ads.txt` and Google's CMP are added, AdSense site review is requested, and the H5 form is submitted.
3. After a yes on screenshots, ship interstitials and rewarded ads through the existing revenue hooks, with menu banners only if they do not hurt the layout.
4. Once ads are actually serving, traffic experiments (including a small Reddit or TikTok test) can be reconsidered against real earnings.
5. If David wants a second, $0 traffic channel, prepare a non-exclusive CrazyGames and/or GameDistribution build and show him the listing before submitting. Do not sign away the official site to Poki.

## Sources

- Google AdSense: [H5 signup](https://support.google.com/adsense/answer/1705831), [H5 get started](https://support.google.com/adsense/answer/9959170), [Ad Placement API](https://developers.google.com/ad-placement/apis), [Ad Placement API signup](https://developers.google.com/ad-placement/docs/signup), [Revenue share](https://support.google.com/adsense/answer/180195), [Payment thresholds](https://support.google.com/adsense/answer/1709871), [Payments FAQs](https://support.google.com/adsense/answer/7164701), [Required privacy content](https://support.google.com/adsense/answer/1348695), [ads.txt guide](https://support.google.com/adsense/answer/12171612), [Owning the site](https://support.google.com/adsense/answer/91205), [Add a site](https://support.google.com/adsense/answer/12169212), [Site status](https://support.google.com/adsense/answer/12170222), [Sign up](https://support.google.com/adsense/answer/10162), [EEA/UK/CH CMP rules](https://support.google.com/adsense/answer/13554020), [Google CMP](https://support.google.com/adsense/answer/16918505), [US state messages](https://support.google.com/adsense/answer/10961479)
- AdSense community (not official policy): [H5 vs site approval, May 2026](https://support.google.com/adsense/thread/430046891), [netlify.app discussion](https://support.google.com/adsense/thread/370497105)
- Netlify: [AdSense on Netlify, including custom-domain note](https://answers.netlify.com/t/can-i-use-adsense-in-netlify-blog/20789)
- AdinPlay: [Publishers](https://adinplay.com/publishers), [Publisher contact](https://adinplay.com/contact/for-publishers), third-party overview [Pubsleuth](https://pubsleuth.com/ad-networks/adinplay)
- GameDistribution: [Developers](https://gamedistribution.com/developers/), [Terms, 19 June 2025](https://static.gamedistribution.com/terms/developer.html)
- CrazyGames: [Requirements](https://docs.crazygames.com/requirements/intro/), [Payouts](https://docs.crazygames.com/payouts/), [FAQ](https://docs.crazygames.com/faq/), [Terms, 14 April 2026](https://files.crazygames.com/documents/developer_terms_20260414.pdf)
- Poki: [Working with Poki](https://developers.poki.com/guide/working-with-poki), [Deal types](https://developers.poki.com/guide/revenue-deal-types), [Payouts](https://developers.poki.com/guide/payouts-billing)
- Ezoic: [Requirements](https://support.ezoic.com/kb/article/getting-started-ezoics-requirements), [Payments](https://support.ezoic.com/kb/article/ezoic-payments), [Terms, 12 June 2026](https://www.ezoic.com/terms)
- AppLixir: [FAQ, 28 April 2026](https://www.applixir.com/faq/)
- Playgama: [Ad product](https://playgama.com/adv/), [Onboarding](https://wiki.playgama.com/playgama-ad/getting-started/onboarding-process)
