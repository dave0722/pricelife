# PriceLife master game design prompt (from David, 2026-11-19 10:41 PM ET)
# NOTE: David overrode some items on 2026-11-19 10:43 PM ET:
# 10 questions/day (not 7); closeness scoring PLUS wrong answers lose 25 (a quarter of a correct answer's 100);
# lifetime wealth climb to Trillionaire (not daily reset / $700K tiers); 10 vehicles walk..rocket (no yacht);
# Firebase/server scoring later with friends feature.

Upgrade my existing PriceLife application into a polished, premium-quality mobile game for both iOS and Android.
IMPORTANT: Do not rebuild from scratch. Inspect the existing codebase, preserve working functionality, identify the current framework and architecture, and improve the existing project.

VISUAL IDENTITY (use the neon redesign screenshot as primary reference): deep navy and midnight-blue backgrounds; electric cyan glowing accents; neon magenta and purple highlights; purple gradient panels; glowing buttons and progress indicators; modern retro-futuristic gaming typography; high-quality 3D-style product presentations; a consistent cartoon protagonist; a winding Road to Riches with glowing progression markers. Avoid excessive clutter: premium, readable, polished.

GAME STRUCTURE: 1 Home, 2 Daily Challenge, 3 Practice Mode, 4 Journey, 5 Challenges, 6 Leaderboard, 7 Profile, 8 Settings, 9 Question and results screens. Consistent bottom navigation bar on primary screens.

GAMEPLAY: (original: seven questions; OVERRIDDEN to 10) All players receive the same questions for the same calendar day. Each question displays: large product or object image; item name; short description; four multiple-choice price answers; question progress indicator; optional countdown timer; clear answer selection feedback. After answering, display the actual price, the player's selection, accuracy and points earned.

SCORING: 0-1% error 100; >1-5% 80; >5-10% 60; >10-20% 40; >20-35% 20; >35% 0. Percentage error = |guess - actual| / actual * 100. (original: 7 questions, 700 max; OVERRIDDEN to 10 questions, wrong answers minus 25.) One point = $1,000 virtual wealth.

PROGRESSION (original, OVERRIDDEN): Broke $0, Getting By $50K, Comfortable $125K, Doing Well $250K, Rich $400K, Elite $550K, Billionaire Energy $700K; Walking > Bicycle > Used Car > Sports Car > Luxury Car > Yacht > Private Jet; daily wealth resets. KEEP: lifetime personal best, longest streak and highest milestone saved.

TECHNICAL: fully responsive on iPhone and Android; fast loading; smooth scrolling; no overlapping UI; no tiny buttons; persistent user progress; proper error handling; secure server-side scoring (DEFERRED to Firebase/friends phase); accessible text contrast; reusable components; maintainable code.

First inspect the current project and provide a list of changes, then implement without breaking existing functionality.
