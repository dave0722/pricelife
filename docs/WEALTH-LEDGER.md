# Server-authoritative wealth (Nov 21 2026, 11:26 PM)

Migration: `supabase/migrations/20261122000000_wealth_ledger.sql` (apply after 20261121235000_item_pools).
Client: `src/leaderboard/wealthSync.ts` (queue + seed + adopt), `wealthQueue.ts` (pure), `wealthMath.ts` (the same math, for tests).
Tests: `qa/sql/wealth_ledger_test.sql` (local Postgres only), `tests/unit/wealthLedger.test.ts`, `tests/unit/wealthQueue.test.ts`,
`qa/e2e/fixes-1121-shots.spec.ts` (mocked Supabase).

## What the server stores (game stats only)
Per anonymous leaderboard player (SHA-256 of the device secret, same as today): total wealth, wealth earned per NY day /
week / all time, the day's bonus-play pot and paid-1v1 count, and one row per credited run / match / claim (ids, per-question
points or right-answer counts) for idempotency and the challenge checks. No PII, no device data, no analytics, no tracking.
"Delete my leaderboard data" deletes all of it (cascade).

## How each payout is checked
| Mode | What the client sends | What the server checks / computes |
|---|---|---|
| Daily | per-question points (existing `lb_submit`) | existing checks (allowed values, server start time, >= 2 s/question, once per day); a trigger pays the wealth |
| Practice | 10 item ids + the picked price per item | ids distinct and in the active price pool; **server scores every pick against its own prices**; >= 2 s/question when the run started online; x0.5 for the first 3 runs of the NY day, x0.15 after; shared pot |
| Archive | date + per-question points | date between launch and today; Daily rules for the values; >= 2 s/question if started online; shared pot |
| High/Low solo | item chain + higher/lower picks | items distinct and in the hol pool; **server decides right/wrong from its own prices**; nothing after the 3rd miss; >= 1.2 s/answer if started online; shared pot |
| 1v1 (price / High/Low) | the match id | read from the finished match itself (server-scored), player must be in it, opponent present; 5 paid per NY day; once per match |
| Challenges | today's ids | must be in today's server-known set, once each; rounds / right / streak / best run / aces / runs / practice / daily done / 1v1 played / 1v1 won are counted from today's server records |

Caps everywhere: the one-ride-per-gain cap (`capFortuneGain`), the 1,200-point daily pot shared by practice + archive +
solo High/Low, 5 paid 1v1s a day, rate limits per player (120 run submits/h, 60 match credits/h, 30 claims/h, 10 seeds/h).

## Seed of existing players
The first sync sends the device's local wealth once. The server keeps `max(server wealth, min(local, plausible))`, where
plausible = a replay of the player's server-recorded Dailies plus, for every active day (at least 1, +2 grace days), a full
day of the capped modes (the whole pot at the best combo, 5 perfect 1v1s, the 3 biggest challenge rewards). Later seeds do
nothing. Existing server Dailies are back-filled into the ledger by the migration.

## Residual risk (what a determined cheater could still do)
- Practice: the 6 options are generated on the device, so a modified client can always "pick" the exact price. The server
  still scores it, but it cannot tell a real pick from a forged one. Bounded by the pot: at most 1,200 paid points a day.
- High/Low solo: the chain is drawn on the device, so a modified client can choose easy pairs and answer from public prices.
  Same pot bound.
- Offline runs (no server start stamp) skip the timing check; they still count against the pot and the rate limits.
- Archive and the Daily send per-question points (as the Daily always has); timing is enforced only via the server start stamp.
- Challenges based on item difficulty / category / quick picks / shares can't be verified (no per-item data for the Daily on
  the server); they need at least one server-recorded price run that day and pay once.
- Several devices = several anonymous players (no accounts). Each one is capped the same way.
- The seed allowance can over-credit a brand-new player with a forged local save by up to ~3 days of maximum play.
Net effect: a cheater can at most play "perfectly" inside the caps every day; the Daily (the main ranked score) keeps its
existing checks.
