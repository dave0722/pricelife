# Project memory

## Product intent & audience

- **PriceLife**: price-guessing game delivered as a PWA (Expo). Players estimate real-world item prices across multiple game modes.
- Audience: casual gamers who enjoy trivia/estimation games with progression, collection, and competitive elements.
- Goal of current engagement: **incrementally upgrade** the existing game — strictly additive, no feature removal or rebuild.

## Brand personality & voice

- Playful, wealth/fortune-themed (Road to Riches, Billionaire, Showdown).
- Celebratory and reward-driven; progression and milestones are central to engagement.

## Visual design & UX direction

- Multi-screen PWA with at minimum: Home, Profile, and per-mode screens.
- Existing UI surfaces: Home dashboard, Profile (has tabs/sections), leaderboard, challenges, outfits/cosmetics.
- Upgrades should extend existing screens (e.g., new Profile tab for achievements) rather than introduce entirely new navigation patterns.
- Toast/notification pattern implied for unlock feedback.

## Decisions, constraints & rationale

- **No rebuild, no feature removal** — all upgrades must layer on top of existing code.
- Existing systems already in place: streak tracking, wealth ledger, leaderboard (Supabase-backed), outfit/cosmetic unlocks, challenges.
- Proposed upgrade candidates (not yet confirmed by user): Daily Streak Rewards, Achievements/Badges, Weekly Tournament, Item Collections/Showcase.
- Assistant recommended **Achievements/Badges** as first upgrade: self-contained, no schema migration, rewards all play styles, fits existing Profile screen.
- Backend: Supabase used for leaderboard infrastructure; new features should leverage it where possible.

## Open questions & assumptions

- User has not yet confirmed which upgrade to implement first.
- Scope of "upgrade" is open-ended — awaiting user prioritization.
- Assumed: existing streak and wealth-ledger logic is accessible/extensible for new reward systems.
- Assumed: no schema migration needed for achievements (pure client-side logic); weekly tournament would require Supabase schema work.