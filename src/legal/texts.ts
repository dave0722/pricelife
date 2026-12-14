/* DRAFT legal texts. Have a lawyer review before publishing. Keep in sync with docs/PRIVACY.md and docs/TERMS.md. */
export const LAST_UPDATED = 'December 9, 2026';
export const CONTACT = 'daviddpatchen@gmail.com';
export const PRIVACY_STATS_NOTE = 'Anonymous play stats help improve PriceLife';

export const PRIVACY = `PriceLife Privacy Policy
Last updated: ${LAST_UPDATED}

Short version: You can play without an account. Game progress stays on your device, and an optional save code can move it to another device; Daily Run scores go to the public leaderboard with your profile name and avatar. Anonymous play counts (no names) help us understand how many people play. If you turn on reminders, we store a push subscription so we can send them. When ads are enabled on pricelife.app, Google AdSense may show ads and use cookies as described below.

1. What we store
• Your game progress (fortune, scores, streaks, challenge progress), your chosen character, and your settings (sound, haptics, motion, 3D quality).
• This game progress is stored on your device (app storage / browser local storage). Daily Run scores, your profile name and your avatar are also stored on our database for the public leaderboard (section 3).
• If you play Showdown, a hashed device secret, the name you typed, and your character stay on our database so the match can run.
• If you create a save code in Settings, we store only a hash of that code plus a snapshot of your game progress (name, character, fortune, rides, outfits, streaks and scores). We never store the code itself, and we do not ask for an email or other personal information. Anyone who has the code can restore that progress on another device.
• Anonymous play stats: a hash of that same device secret, the date you played, whether you finished a Daily Run, a Road to Riches run count, whether you started a Showdown, how often you shared a result, and whether you are on a browser, an installed app, or a phone. No names, no IP addresses, and no other personal information. These counts help improve PriceLife.
• Optional reminders: if you turn on Daily reminders, we store a Web Push subscription (the delivery address your browser gives us, plus the encryption keys needed to send a notification) keyed to a hash of your existing anonymous device id, and optionally the time zone reported by your device. If you finish today's Daily Run or Daily Ladder, we store that date on the subscription only so we do not send an evening "still open" nudge after you have already played. No names, no play history, and no other personal information. You can turn reminders off in Settings at any time.
• Open World: your district unlocks and World rewards (Price Hunts, deliveries, races), with the net worth they are checked against, are stored on our database under the same hashed device secret as the leaderboard, so they can be validated and kept.

2. What we do NOT collect
• No accounts, phone numbers, contacts, location, photos, or microphone. The game never asks for an email address; the only place you can give one is the optional contact form on the website (section 9).
• We do not sell your personal data. There are no in-app purchases in this version.
• Advertising, cookies, and Google AdSense are described in section 8. They are not used until ads are turned on at pricelife.app. PriceLife sets no cookies of its own and uses no analytics service; the browser storage it uses is listed at https://pricelife.app/cookies

3. Leaderboard
• The leaderboard shows real players only. There are no computer-generated players.
• When you play a Daily Run, a hash of your device secret, the run's start time, your per-question points, and the date are sent to our database so your score can be checked and ranked. Scores from the Guess Game, the Archive, and Showdown are not sent.
• Your profile name and your avatar (your character and the outfit you have earned) are shown publicly on the leaderboard next to your Daily Run scores, automatically, once you play a Daily Run. Please don't use your real full name.
• Leaderboard names are unique and filtered for offensive words. If your profile name is taken or not allowed, you are shown under an anonymous "Player" name until you choose another. We may remove a name that breaks these rules.
• On the Leaderboard screen (tap EDIT on your own row) you can change your name, hide yourself from the board, show an anonymous "Player" name instead of your profile name, or delete your leaderboard data. Hidden players do not appear to anyone else.
• Delete my leaderboard data erases your leaderboard name, avatar and every leaderboard score from our database and stops sending scores from this device until you turn it back on. You can also email ${CONTACT}.

4. Children
• PriceLife is a general-audience game with no gambling, real-money prizes, or chat. The only user-generated content is the player name, which is filtered and shown on the leaderboard. It does not knowingly collect personal information from anyone, including children under 13.

5. Deleting your data
• Settings → Reset Progress permanently deletes all game data stored on this device and turns off reminders for this browser (the push subscription is removed from our database). Uninstalling the app (or clearing the site data in your browser) also deletes it. A save code you already wrote down can still restore that progress on this or another device.
• Settings → Daily reminders (off) removes this browser's push subscription from our database and stops the reminders.
• Leaderboard → EDIT → Delete my leaderboard data erases your leaderboard name, avatar, scores and save code from our database.

6. Sharing your score
• If you tap Share, your device's share sheet opens with a short text summary of your score (no item names or prices). An anonymous share count may be recorded with the play stats above. The text itself is not sent to us; it only goes where you choose to post it.

7. Anonymous play counts
• Settings includes the note: "Anonymous play stats help improve PriceLife."
• Clearing this site's data in your browser creates a new anonymous id on this device. Settings → Reset Progress does not, because it only deletes game progress. Already-sent counts stay in our database and are not tied to your name.

8. Advertising
• When ads are enabled on pricelife.app, PriceLife uses Google AdSense (including H5 Games ads) to show banner, interstitial, and optional rewarded ads.
• Google is a third-party advertising vendor. Google and its partners may use cookies or similar technologies to show ads, measure them, and (if you consent) personalize them.
• How Google uses information from sites that use its services: https://policies.google.com/technologies/partner-sites
• Until ads are turned on, no Google advertising script is loaded: the website only carries Google's ownership meta tag and an ads.txt file, which set no cookies.
• You can opt out of personalized Google ads at https://adssettings.google.com and of interest-based ads from participating companies at https://www.aboutads.info/choices/.
• In regions that require it (for example under the GDPR or certain US state privacy laws), a consent management platform (CMP) will ask whether you allow personalized ads before they are used. You can change that choice later in the CMP or through the links above.
• Ads are not shown on localhost, preview hosts, or *.netlify.app. They are only served on the custom domain once the publisher account and this policy are in place.

9. Contact
• Questions about this policy or about ads: ${CONTACT}
• The contact form at https://pricelife.app/contact stores the topic and your message, plus a name and email address only if you type them, so we can answer you. No IP address is stored. Messages are deleted after 180 days, or sooner if you ask.
`;

export const TERMS = `PriceLife Terms of Use
Last updated: ${LAST_UPDATED}

1. The game
PriceLife is a free casual game. All money, fortunes, cars, homes, jets and rewards in the game are virtual, have no cash value, and cannot be exchanged, withdrawn, or transferred.

2. Prices shown
Prices are for entertainment. They are approximate demo values based on typical prices, averages, or reported sales, and may be out of date or differ where you live. Always check real prices before buying anything. PriceLife is not affiliated with any brand, store, manufacturer, or auction house.

3. No gambling
PriceLife involves no wagering, no real-money prizes, and no purchases.

4. Fair play
Please do not modify the app, cheat, submit fake scores, or attempt to interfere with online features such as Showdown and the leaderboard. Scores are checked by the server, and we may remove scores or names that break these rules.

Your player name and avatar are public on the leaderboard. Do not pick a name that is offensive, impersonates someone, or includes personal information. Names that break this rule may be removed.

5. Content and licenses
Game artwork and code are owned by the PriceLife developer, except third-party assets listed in Settings → Credits, which are used under their licenses.

6. No warranty
The game is provided "as is" without warranties. To the extent allowed by law, the developer is not liable for any loss arising from use of the game.

7. Changes
These terms may be updated. Continued play after an update means you accept the new terms.

8. Advertising
Ads in the game are provided by Google AdSense when they are enabled on pricelife.app. See the Privacy Policy for cookies, personalized ads, opt-out links, and the consent management platform.

9. Contact
${CONTACT}

10. Saves and account security
PriceLife has no passwords or accounts. Your progress lives on your device; a save code lets you move it. Treat a save code like a password: anyone who has it can restore that progress, and we cannot recover a lost code or progress deleted from your device.

11. Acceptable behavior and cheating
Do not use offensive, hateful or impersonating leaderboard names; do not use bots, scripts, modified clients, automated play or exploits of bugs to gain fortune, unlocks, race results or leaderboard positions; and do not try to disrupt the servers or other players. Scores and rewards that break these rules may be removed and a device may be hidden from the leaderboard. Please report bugs instead of exploiting them.

12. Virtual wealth and rewards
Fortune, World points, rides, vehicles, districts and outfits are virtual game features with no monetary value. They cannot be bought, sold, transferred for value or redeemed, and the game's balance, rewards and limits may be changed to keep it fair.

13. Availability and limitation of liability
PriceLife is a free service that may change, pause or be unavailable at any time, and features may be added or removed. To the fullest extent allowed by law, the developer's total liability for any claim relating to PriceLife is limited to zero dollars, since the game is free, and the developer is not liable for indirect or consequential losses, including lost progress.
`;

export const CREDITS = `Credits & Licenses

Game design, code, 3D models (procedural), sound effects (synthesized): PriceLife developer.
Character portraits (5 characters x 4 outfits), neon backdrops, road map, vehicles, treasure chests (open and closed) and title art: original images generated for PriceLife; backgrounds removed with rembg (MIT).
Item & UI icons: Microsoft Fluent Emoji 3D — MIT License, Copyright (c) Microsoft Corporation; upscaled with Real-ESRGAN (BSD-3-Clause); character portraits also upscaled with Real-ESRGAN.
Fonts: Montserrat by Julieta Ulanovsky et al., Inter by Rasmus Andersson, Pixelify Sans, Press Start 2P — SIL Open Font License 1.1.
Libraries: React Native, Expo, three.js, React Three Fiber, Reanimated — MIT License.

Prices are demo data for entertainment and are not verified. No brand logos are used.`;
