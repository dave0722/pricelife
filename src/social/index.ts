/**
 * Social integration points (see docs/SOCIAL-PLAN.md). The leaderboard is the real-player Supabase board (no accounts:
 * an anonymous device id + an optional public nickname); auth and friends are still local placeholders.
 * A future Firebase (web, Google sign-in) or Google Play Games (Android) build registers its own implementations
 * with `registerSocial(...)` at startup; screens only ever talk to `social()`.
 */
import { onlineLeaderboard, LeaderboardProvider } from '../game/leaderboard';

export interface SocialUser { id: string; displayName: string; avatarUrl?: string | null; provider: 'local' | 'google' | 'play-games' }

/** Identity: who is signed in (local guest by default). */
export interface AuthProvider {
  readonly kind: 'local' | 'firebase' | 'play-games';
  currentUser(): SocialUser | null;
  /** UI calls this from a button; the local provider never signs in. */
  signIn(): Promise<SocialUser | null>;
  signOut(): Promise<void>;
  onChange(cb: (u: SocialUser | null) => void): () => void;
}

export interface FriendScore { user: SocialUser; dailyPoints: Record<string, number>; career: number; outfit: number }

/** Friends graph + their scores (friend code / invite link based). */
export interface FriendsProvider {
  /** Short shareable code for "add me" links (null when not signed in / unsupported). */
  myFriendCode(): Promise<string | null>;
  addFriend(codeOrLink: string): Promise<{ ok: boolean; error?: string }>;
  removeFriend(userId: string): Promise<void>;
  listFriends(): Promise<FriendScore[]>;
}

/** What a finished daily publishes (written by the store after a daily run; ignored locally). */
export interface ScorePublisher {
  publishDaily(dateKey: string, points: number, wealth: number): Promise<void>;
  publishProfile(p: { nickname: string; characterId: string | null; fortune: number; dailyPoints: number; outfit: number }): Promise<void>;
}

const localAuth: AuthProvider = {
  kind: 'local',
  currentUser: () => null,
  signIn: async () => null,
  signOut: async () => {},
  onChange: () => () => {},
};
const localFriends: FriendsProvider = {
  myFriendCode: async () => null,
  addFriend: async () => ({ ok: false, error: 'Friends need an account (coming soon).' }),
  removeFriend: async () => {},
  listFriends: async () => [],
};
const localPublisher: ScorePublisher = { publishDaily: async () => {}, publishProfile: async () => {} };

export interface Social { auth: AuthProvider; friends: FriendsProvider; leaderboard: LeaderboardProvider; publisher: ScorePublisher; /** true once a real backend is registered */ online: boolean }
let current: Social = { auth: localAuth, friends: localFriends, leaderboard: onlineLeaderboard, publisher: localPublisher, online: false };
export function social(): Social { return current; }
export function registerSocial(s: Partial<Social>) { current = { ...current, ...s, online: s.online ?? true }; }
