# PriceLife neon mockup spec (transcribed by the parent from David's mockup image; the image itself can't be shared to you)

Mockup = 6 phone screens in a 3x2 grid (each ~9:19.5 portrait), rounded corners, thin dark gap between.
Overall style: polished, painted/illustrated (NOT pixel art) synthwave night. High-res, glossy, clean vector-like UI with soft outer glows. Think mobile casino/idle-game polish.

## Global palette
- Background: deep navy #0B1030 -> indigo/purple #1A1245 gradient; sky has purple/magenta horizon glow (#7A2BD8 / #C23BE0), stars faint.
- Neon cyan #22E6FF (primary glow, progress bars, active tab, curve lines, road highlights).
- Neon magenta/pink #FF3FD0 / #E040FB (primary CTA outline, selected answer, road light trail).
- Neon green #39FF6A (CORRECT!, earnings +$, checkmarks).
- Gold #FFC53D -> #FF9A1F (crown, coins, chest glow, coin amounts).
- Red/pink #FF3B7A for wrong (x marks, +$0).
- Cards: dark translucent navy #121A3A at ~85% with 1.5px cyan or magenta border + 8–16px outer glow; radius 14–18px.
- Text: white #FFFFFF headings, light lavender-gray #B9C0E0 secondary.

## Typography
- Wordmark "PRICELIFE": heavy bold ITALIC sans (like Montserrat/Poppins ExtraBold Italic), white-to-lavender-to-cyan gradient fill with magenta/purple outer glow; small gold 5-point crown sitting on top center (above the "CE"). Top center of every screen, below a hamburger (≡) icon on the left.
- Headings: bold condensed-ish sans, uppercase for screen titles ("THE ROAD TO RICHES" cyan with glow, "DAILY CHALLENGES" magenta-pink with glow, "PROFILE" cyan, "JOURNEY STATS" cyan small caps top-right).
- Body: clean sans (Inter/Poppins) white. Numbers big bold.

## Screen 1: Home / Road to Riches
- Top bar: ≡ left, PRICELIFE+crown center-left, right a dark pill with 🔥 7 and gold coin 18,500.
- Tagline small cyan caps: "GUESS THE PRICE. UPGRADE YOUR LIFE." then big cyan glowing "THE ROAD TO RICHES".
- Scene fills middle: night hills with dark pine trees, purple flowers, city skyline (purple/blue lit towers) on the upper-left horizon. A winding road from bottom-left/right up to the top, the road edge is a glowing cyan->magenta light ribbon. At each tier there's a glowing node (cyan/magenta dot with halo) on the road and a dark rounded label card with white tier name and value on the next line: Broke $0, Starter $10,000, Comfortable $100,000, Rich $1,000,000, Elite $10,000,000, Billionaire $1,000,000,000 (Billionaire card has magenta border). Next to the lower nodes: illustrated houses that get bigger per tier (small cottage with warm lit windows -> suburban house -> modern villa -> mansion at top with gold lights). A sleek dark sports car (red taillights, cyan rim light) on the road at the lower right.
- Big pill CTA bottom: "▶ PLAY DAILY RUN" white bold text, dark fill, thick magenta neon border + glow.
- Bottom tab bar (dark): Home (house icon, cyan active, small label), Journey (bar chart), Challenges (calendar), Leaderboard (trophy), Settings (gear). Inactive white/gray.

## Screen 2: Round
- Top: ≡, wordmark, right "DAILY RUN / Q1 OF 7" cyan two lines.
- Progress track: horizontal line with 7 dots, first dot big glowing cyan ring, others small hollow.
- Product image large (PS5 + controller) floating above a glowing cyan circular pedestal/ring with light beam/haze behind it (cyan radial glow).
- Question card: dark card cyan border: "What is the current retail price for a PlayStation 5 (Disc Edition)?" white centered.
- 2x2 answer buttons: dark pill-rect, cyan border, left a circled letter (A/B/C/D) in cyan circle, price bold white centered. Selected (C) = magenta border + magenta glow + magenta letter circle.
- Bottom: purple mountains, city skyline, winding road with magenta/cyan light trail.
- (Add our 10s timer: fit it in as a slim neon ring/bar around the progress track or a small cyan countdown near Q x OF 7; must look native to this style.)

## Screen 3: Result
- Wordmark top. Huge neon-green italic "CORRECT!" with green outer glow, flanked by green outlined chevron/check badges (✓ left, > right).
- "Actual Price: $499" white. A dark rounded pill "Your Guess:   $499".
- "You Earned" white, then huge green glowing "+ $50,000".
- Center: open wooden treasure chest with gold trim overflowing gold coins, strong gold/orange glow, flying coins/sparks burst around it.
- "Journey Progress" left, "Comfortable" magenta right; thick cyan glowing progress bar ~60%; "$150,000 / $100,000" right-aligned below.
- CTA pill "NEXT QUESTION >" magenta border glow.
- Wrong variant: same layout, "WRONG" or "SO CLOSE!" in magenta/red glow, no chest (or closed chest).

## Screen 4: Journey Stats
- Top: wordmark, "JOURNEY STATS" cyan right.
- "185,000" huge white, "Total Wealth" cyan below.
- Bell curve: cyan glowing stroke with soft cyan gradient fill under it, x-axis labels 0, 100K, 250K, 500K, 1M+; vertical magenta marker line with dot at "You" (magenta label "You"); line below "Better than 78% of today's players" (78% in cyan).
- "Daily Run Log (7 Questions)" heading. Vertical cyan timeline with glowing nodes; each row a dark card: Q# , item name, green ✓ or pink ✗, earnings right (+$50,000 green, +$0 pink, ... for pending). Example rows: PlayStation 5, Rolex Datejust, Ford F-150, Hot Tub (✗ +$0), Private Jet, Military Tank, Island Villa (…).
- Bottom: purple mountains + road strip.

## Screen 5: Daily Challenges
- Wordmark. Calendar icon (magenta) + "DAILY CHALLENGES" magenta glow. Subtitle "Complete challenges for bonus rewards!".
- 3 cards (dark, cyan border): icon in a circle (target, chain link, crosshair) left; title ("Play 5 Rounds", "Get 3 Correct in a Row", "Guess Within 5%"); progress bar (cyan; green when complete); count right (3/5, 0/3, 1/1); reward right with gold coin "+25,000", "+50,000", completed shows green check + "+75,000".
- Lower half: illustrated scene: city skyline, glowing winding road, sports car left, glowing open treasure chest right.
- CTA "CLAIM REWARDS!" magenta glow pill.

## Screen 6: Profile
- ≡, wordmark, back chevron (cyan) left of "PROFILE", gear right.
- Profile card: large square avatar (illustrated young man, wavy dark hair, hoodie, purple/cyan rim light, magenta border), name "Dave" white bold, "LEVEL 12" cyan, XP bar cyan ~75%, "185,000 / 250,000".
- 3 stat tiles (dark cards cyan border): trophy icon "12 Daily Wins"; target icon "85% Accuracy"; bar chart "$2.4M Total Earned".
- "CHARACTER UPGRADES" cyan heading; 4 avatar portrait tiles with arrows between: hoodie -> backpack/casual jacket -> sunglasses + tuxedo/bowtie -> gold crown + black suit (gold glowing border on last).
- Bottom mountains + road strip.

## Art direction notes
- Painted digital illustration with glossy highlights, depth via atmospheric haze, rim light, bloom. Very sharp, high resolution. Generate assets at >= 3x (e.g. 1290px wide backgrounds) and export as WebP/PNG; UI chrome in vector (SVG/CSS) for crispness.
- Characters: semi-realistic cartoon (Pixar-ish), not pixel art.
- Keep our 6 travel modes on the road (walk, bike, car, luxury car, limo, private jet) as illustrated sprites in this style; the sports car in the mockup = luxury car tier.
