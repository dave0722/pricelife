# Age rating notes (for the store questionnaires)

**Expected result:** Apple **4+**; Google Play / IARC **Everyone (E)** / PEGI 3. Final ratings come from the questionnaires.

Answers that apply to v1.0:

| Question | Answer |
|---|---|
| Violence, blood, horror, sexual content, nudity, profanity, drugs, alcohol, tobacco | None |
| Simulated gambling | **No.** No chance-based wagering, no slot machines, no loot boxes. Score depends only on picking the real price (knowledge), never on chance or payment. |
| Real-money gambling / contests / prizes | No |
| In-app purchases / ads | No (v1). The `src/revenue/hooks.ts` hook is a no-op |
| User-generated content, chat, social features | Limited. The online leaderboard shows real players' player names (unique; letters, numbers and `_ . -`, 2–16, profanity-filtered on device and server) and their character avatar next to Daily Run scores; players can rename, hide, go anonymous or delete their entry. No chat or free text |
| Location, personal data, accounts | None collected. See docs/PRIVACY.md |
| Web browsing / unrestricted internet | No |
| Shares location / data with third parties | No |
| Virtual currency | Yes, purely cosmetic "fortune" with no cash value and no way to buy it |
| Made for Kids / Teacher Approved | **Do not opt in** to the Kids category. It is fine for kids, but Kids-category rules are strict. Target "Everyone / 4+ general audience" |
| Google Play target audience | Choose **13+** (or 18+) to avoid the Families policy requirements, or include under-13s only if you complete the Families self-certification. With no data collection and no ads, the Families program is achievable later |

Content notes: the theme is "wealth" (houses, cars, jets). Prices are generic items such as groceries, cars and real estate. There are no brands and no real people.

If ads are added later: re-answer "Contains ads" and the data safety form, and add a consent flow (UMP/ATT). If IAP is added, re-answer "in-app purchases".
