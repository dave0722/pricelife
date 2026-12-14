# Social plan: friends scores (web) and Google Play Games (Android)

Status: **planned, not built.** No accounts, no backend, no keys exist yet. Everything ships local-only today.

## Where it plugs in (already in the code)

| Seam | File | Today | Later |
|---|---|---|---|
| `social()` registry | `src/social/index.ts` | local guest auth, empty friends list, no-op publisher, local bot leaderboard | `registerSocial({...})` once at startup (web: Firebase; Android: Play Games) |
| `AuthProvider` | `src/social/index.ts` | `currentUser() === null` | Firebase Auth with Google sign-in (web); Play Games sign-in (Android) |
| `FriendsProvider` | `src/social/index.ts` | `myFriendCode() === null`, `addFriend` refuses | friend code + `?f=CODE` invite link, Firestore `friends` docs |
| `ScorePublisher` | `src/social/index.ts` | no-op | write the finished daily (`dateKey`, points after penalties, wealth) + profile summary |
| `LeaderboardProvider` | `src/game/leaderboard.ts` | `localLeaderboard` (bots + you) | `friends` / `global` boards from the backend; the Leaderboard screen already calls `social().leaderboard` |
| Leaderboard UI | `src/screens/LeaderboardScreen.tsx` | Today / This Week / All Time tabs | add a "Friends" tab (rows are `BoardEntry`, so nothing else changes) |
| Profile UI | `src/screens/ProfileScreen.tsx` | local profile | "Sign in with Google" + "Your friend code" + "Add friend" card under the stats tiles |

## Web: Firebase (proposal)

- Firebase Auth, Google provider only. Guest play stays the default; signing in is optional and links the local save.
- Firestore:
  - `users/{uid}`: nickname, characterId, outfit, fortune, dailyPoints, friendCode, updatedAt.
  - `scores/{dateKey}/entries/{uid}`: points, wealth, marks, submittedAt. The daily is seeded and shared, so points are comparable across players.
  - `friends/{uid}/list/{friendUid}`: mutual, created by redeeming a friend code (a Cloud Function checks the code and writes both sides).
- Security rules: users write only their own docs; a score entry is write-once per date; points ≤ `maxPointsFor(dailyLength(date))`.
- Anti-cheat (light): the server recomputes "possible" by checking the date is today (NY time). Full server replay is out of scope for a casual game.
- Offline: `ScorePublisher` queues writes in localStorage and flushes when online; the PWA keeps working offline.
- Size: modular Firebase SDK (auth + firestore lite), loaded lazily only after "Sign in" is tapped, so first load stays small.

## Android: Google Play Games Services (later)

- Sign-in: the PGS v2 automatic sign-in becomes the `AuthProvider`.
- Leaderboards: "Daily score" (reset daily), "Lifetime daily points", "Fortune" map to `LeaderboardProvider` periods; friends come from the PGS friends list (`FriendsProvider.listFriends`).
- Achievements: the 10 rides, 7 tiers and 4 outfits map 1:1 to achievement IDs (hook: wherever `pendingUpgrade` and outfit unlocks are set in `src/game/state.ts`).
- Needs a native module (Expo config plugin) and a Play Console project. That means accounts, so it waits for approval.

## Before any of this goes live

1. David approves creating the Firebase project and Play Console app (accounts, keys, billing plan).
2. Privacy policy and in-app texts get updated (`src/legal/texts.ts`): Google sign-in, what is stored, and how to delete it.
3. Settings gets "Delete my online data".
