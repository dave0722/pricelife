/**
 * Showdown client state (separate from the single-player save). The server owns the truth: this keeps the latest
 * match state, the rounds, the reveal of the last pick, opponent presence and connection status, and polls as a
 * fallback to Realtime so a dropped socket never stalls a match.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { api, subscribe, serverNow, MatchState, Round, AnswerResult, Peek, HistoryRow, Live, ShowdownError, HolAnswerResult, RideAnswerResult, SdMode } from './api';
import { REVEAL_MS, phaseAt, inviteLink, errorText } from './logic';
import { PUBLIC_SITE } from './config';
import { checkin } from '../analytics/checkin';
import { ensureBoardPlaceholder } from '../leaderboard/wealthSync';
import { IS_E2E } from '../store/clock';
import { isAdsMock } from '../revenue/ads';

export interface SdState {
  match: MatchState | null;
  rounds: Round[] | null;
  reveal: (AnswerResult & { until: number }) | null;
  picking: number | null; // option index being submitted
  oppOnline: boolean;
  offline: boolean;
  busy: boolean;
  error: string | null;
  invite: { code: string; peek: Peek | null; error: string | null } | null;
  history: HistoryRow[] | null;
  historyError: string | null;
  rematchCode: string | null; // opponent invited us to a rematch
  /** Higher or Lower 1v1: the last answer while its reveal plays */
  holReveal: (HolAnswerResult & { until: number }) | null;
  rideReveal: (RideAnswerResult & { until: number }) | null;
}
let st: SdState = { match: null, rounds: null, reveal: null, picking: null, oppOnline: false, offline: false, busy: false, error: null, invite: null, history: null, historyError: null, rematchCode: null, holReveal: null, rideReveal: null };
const subs = new Set<() => void>();
function set(p: Partial<SdState>) { st = { ...st, ...p }; subs.forEach((f) => f()); }
export function getSd() { return st; }
export function useSd<T>(sel: (s: SdState) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sel(st), () => sel(st));
}

let live: Live | null = null; let liveFor = '';
let poll: any = null;
let registered = '';
let identity: { name: string; character: string } = { name: 'Player', character: 'char1' };

/** Name/character come from the single-player profile (the typed in-game name). */
export function setIdentity(name: string, character: string | null) { identity = { name, character: character || 'char1' }; }
async function ensureRegistered() {
  const key = identity.name + '|' + identity.character;
  if (registered === key) return;
  await api.register(identity.name, identity.character);
  registered = key;
}
function fail(e: any): string {
  const code = e instanceof ShowdownError ? e.code : 'request';
  set({ offline: code === 'offline' });
  return code;
}
function applyState(m: MatchState) {
  const prev = st.match;
  if (prev && prev.id === m.id && prev.me && m.me && m.me.answered < prev.me.answered) m = { ...m, me: prev.me }; // never step back on a stale poll
  set({ match: m, offline: false });
  if (m.status === 'live' && prev?.status !== 'live') void checkin('showdown');
  ensureLive(m);
  if ((m.status === 'live' || m.status === 'done') && !st.rounds && serverNow() >= Date.parse(m.start_at!) - 3000) loadRounds();
}
async function loadRounds() {
  const m = st.match; if (!m) return;
  try { const r = await api.rounds(m.id); if (st.match?.id === m.id) set({ rounds: r }); } catch (e) { fail(e); }
}
function ensureLive(m: MatchState) {
  if (liveFor === m.id) return;
  live?.close(); liveFor = m.id;
  live = subscribe(m.id, m.me.role, {
    event: (ev, p) => {
      const cur = st.match; if (!cur || cur.id !== m.id) return;
      if (ev === 'progress' && p?.role && p.role !== cur.me.role && cur.opp) {
        if ((p.answered ?? 0) >= cur.opp.answered) set({ match: { ...cur, opp: { ...cur.opp, score: p.score, answered: p.answered, correct: p.correct } } });
      } else if (ev === 'match') refresh();
      else if (ev === 'rematch' && typeof p?.code === 'string') set({ rematchCode: p.code });
    },
    presence: (roles) => set({ oppOnline: roles.some((r) => r !== m.me.role) }),
  });
}
export async function refresh() {
  const m = st.match; if (!m) return;
  try { applyState(await api.state(m.id)); } catch (e) { fail(e); }
}
/** Poll while a Showdown screen is open (Realtime makes it instant; this is the safety net). */
export function startPolling(ms = 3000) {
  stopPolling();
  poll = setInterval(() => {
    const m = st.match; if (!m) return;
    const ph = phaseAt(m, serverNow());
    if (m.status === 'done' || m.status === 'expired' || m.status === 'cancelled') return;
    if (ph === 'countdown' && !st.rounds && serverNow() >= Date.parse(m.start_at!) - 3000) loadRounds();
    refresh();
  }, ms);
}
export function stopPolling() { if (poll) clearInterval(poll); poll = null; }
export function closeLive() { live?.close(); live = null; liveFor = ''; }

export const sd = {
  async create(mode: SdMode = 'ride'): Promise<boolean> {
    set({ busy: true, error: null });
    try { await ensureRegistered(); const m = await createFor(mode); reset(); applyState(m); return true; }
    catch (e) { set({ error: errorText(fail(e)) }); return false; }
    finally { set({ busy: false }); }
  },
  async openInvite(code: string) {
    set({ invite: { code, peek: null, error: null }, error: null });
    try { await ensureRegistered(); const p = await api.peek(code); set({ invite: { code, peek: p, error: p.status === 'not_found' ? 'not_found' : null } }); }
    catch (e) { set({ invite: { code, peek: null, error: fail(e) } }); }
  },
  async join(code: string): Promise<boolean> {
    set({ busy: true, error: null });
    try { await ensureRegistered(); const m = await api.join(code); reset(); applyState(m); set({ invite: null }); return true; }
    catch (e) { const c = fail(e); set({ error: errorText(c), invite: st.invite ? { ...st.invite, error: c } : null }); return false; }
    finally { set({ busy: false }); }
  },
  async resume(id: string): Promise<boolean> {
    try { await ensureRegistered(); const m = await api.state(id); reset(); applyState(m); return true; } catch (e) { set({ error: errorText(fail(e)) }); return false; }
  },
  async ready(on = true) {
    const m = st.match; if (!m) return;
    set({ busy: true });
    try { applyState(await api.ready(m.id, on)); } catch (e) { set({ error: errorText(fail(e)) }); } finally { set({ busy: false }); }
  },
  async leave() {
    const m = st.match; if (!m) return;
    try { await api.leave(m.id); } catch (e) { fail(e); }
    closeLive(); stopPolling(); reset(); set({ match: null });
  },
  /** Tap option `choice` of the current item. Scored by the server; retried with the same index if the network blips. */
  async pick(choice: number) {
    const m = st.match; if (!m || st.picking != null || st.reveal) return;
    const idx = m.me.answered;
    set({ picking: choice });
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await api.answer(m.id, idx, choice);
        void ensureBoardPlaceholder();
        const cur = st.match!;
        const until = Date.now() + (r.exact ? REVEAL_MS.exact : REVEAL_MS.miss);
        set({ picking: null, offline: false, reveal: { ...r, until }, match: { ...cur, me: { ...cur.me, score: r.score, answered: r.answered, correct: r.correct, next_allowed_at: r.next_allowed_at } } });
        setTimeout(() => { if (st.reveal && st.reveal.idx === r.idx) set({ reveal: null }); }, until - Date.now());
        return;
      } catch (e) {
        const c = fail(e);
        if (c === 'too_fast') { await new Promise((res) => setTimeout(res, 300)); continue; }
        if (c === 'offline' || c === 'server') { await new Promise((res) => setTimeout(res, 600 * (attempt + 1))); continue; }
        set({ picking: null }); if (c === 'time_up' || c === 'not_live') refresh(); else if (c === 'out_of_order') refresh(); return;
      }
    }
    set({ picking: null });
  },
  /** Higher or Lower 1v1: answer the current pair. Server-scored; retried with the same index on a network blip. */
  async holPick(dir: 'higher' | 'lower') {
    const m = st.match; if (!m || st.picking != null || st.holReveal) return;
    const idx = m.me.answered;
    set({ picking: dir === 'higher' ? 1 : 0 });
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        holApply(await api.holAnswer(m.id, idx, dir)); void ensureBoardPlaceholder();
        return;
      } catch (e) {
        const c = fail(e);
        if (c === 'too_fast') { await new Promise((res) => setTimeout(res, 250)); continue; }
        if (c === 'offline' || c === 'server') { await new Promise((res) => setTimeout(res, 600 * (attempt + 1))); continue; }
        set({ picking: null }); refresh(); return;
      }
    }
    set({ picking: null });
  },
  /** Higher or Lower 1v1: my 10 s ran out. The server is the judge (it applies timeouts on its own clock, +1.5 s grace). */
  async holTimeout(idx: number) {
    const m = st.match; if (!m || st.picking != null || st.holReveal) return;
    set({ picking: 2 });
    for (let attempt = 0; attempt < 10; attempt++) {
      try { holApply(await api.holTimeout(m.id, idx)); void ensureBoardPlaceholder(); return; }
      catch (e) {
        const c = fail(e);
        if (c === 'not_yet') { await new Promise((res) => setTimeout(res, 500)); continue; }
        if (c === 'offline' || c === 'server') { await new Promise((res) => setTimeout(res, 600 * (attempt + 1))); continue; }
        break;
      }
    }
    set({ picking: null }); refresh();
  },
  /** Road to Riches 1v1: submit a typed dollar guess for the current item. */
  async ridePick(pick: number) {
    const m = st.match; if (!m || st.picking != null || st.rideReveal) return;
    const idx = m.me.answered;
    set({ picking: 0 });
    for (let attempt = 0; attempt < 4; attempt++) {
      try { rideApply(await api.rideAnswer(m.id, idx, pick)); void ensureBoardPlaceholder(); return; }
      catch (e) {
        const c = fail(e);
        if (c === 'too_fast') { await new Promise((res) => setTimeout(res, 250)); continue; }
        if (c === 'offline' || c === 'server') { await new Promise((res) => setTimeout(res, 600 * (attempt + 1))); continue; }
        set({ picking: null }); refresh(); return;
      }
    }
    set({ picking: null });
  },
  /** Road to Riches 1v1: my 15 s ran out. The server judges (it applies timeouts on its own clock, +1.5 s grace). */
  async rideTimeout(idx: number) {
    const m = st.match; if (!m || st.picking != null || st.rideReveal) return;
    set({ picking: -1 });
    for (let attempt = 0; attempt < 10; attempt++) {
      try { rideApply(await api.rideTimeout(m.id, idx)); void ensureBoardPlaceholder(); return; }
      catch (e) {
        const c = fail(e);
        if (c === 'not_yet') { await new Promise((res) => setTimeout(res, 500)); continue; }
        if (c === 'offline' || c === 'server') { await new Promise((res) => setTimeout(res, 600 * (attempt + 1))); continue; }
        break;
      }
    }
    set({ picking: null }); refresh();
  },
  async loadHistory() {
    try { await ensureRegistered(); set({ history: await api.history(30), historyError: null, offline: false }); }
    catch (e) { set({ historyError: errorText(fail(e)) }); }
  },
  /** Start a rematch: a fresh invite, announced to the opponent on the old match's channel. */
  async rematch(): Promise<boolean> {
    const old = live;
    set({ busy: true });
    try {
      await ensureRegistered(); const m = await createFor(st.match?.mode === 'hol' || st.match?.mode === 'ride' ? st.match.mode : 'ride');
      old?.send('rematch', { code: m.code });
      closeLive(); reset(); applyState(m); return true;
    } catch (e) { set({ error: errorText(fail(e)) }); return false; }
    finally { set({ busy: false }); }
  },
  clearError() { set({ error: null }); },
  linkFor(code: string) {
    const base = Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin + location.pathname : PUBLIC_SITE;
    return inviteLink(base, code);
  },
};
/** Show one server-scored Higher or Lower guess (an answer or a timeout): reveal the price, update my numbers + next deadline. */
function holApply(r: HolAnswerResult) {
  const cur = st.match!;
  const until = Date.now() + HOL_REVEAL_MS;
  const rounds = st.rounds ? st.rounds.map((x) => (x.idx === r.idx + 1 ? { ...x, price: r.price } : x)) : st.rounds;
  set({ picking: null, offline: false, rounds, holReveal: { ...r, until }, match: { ...cur, deadline: r.deadline ?? null, me: { ...cur.me, score: r.score, answered: r.answered, correct: r.correct, next_allowed_at: r.next_allowed_at } } });
  setTimeout(() => { if (st.holReveal && st.holReveal.idx === r.idx) set({ holReveal: null }); }, until - Date.now());
}
function rideApply(r: RideAnswerResult) {
  const cur = st.match!;
  const until = Date.now() + (r.exact ? REVEAL_MS.exact : REVEAL_MS.miss);
  const rounds = st.rounds ? st.rounds.map((x) => (x.idx === r.idx ? { ...x, price: r.price } : x)) : st.rounds;
  set({ picking: null, offline: false, rounds, rideReveal: { ...r, until }, match: { ...cur, deadline: r.deadline ?? null, me: { ...cur.me, score: r.score, answered: r.answered, correct: r.correct, next_allowed_at: r.next_allowed_at, lives_left: r.lives_left } } });
  setTimeout(() => { if (st.rideReveal && st.rideReveal.idx === r.idx) set({ rideReveal: null }); }, until - Date.now());
}
function reset() { set({ rounds: null, reveal: null, holReveal: null, rideReveal: null, picking: null, oppOnline: false, rematchCode: null, error: null }); }
/** Higher or Lower reveal on screen (count-up + verdict); the server pauses 800 ms between answers. */
export const HOL_REVEAL_MS = 1500;
async function createFor(mode: SdMode): Promise<MatchState> {
  if (mode === 'hol' || mode === 'ride') {
    try { return await api.createMode(mode); }
    catch (e) { if (e instanceof ShowdownError && (e.code === 'request' || e.code === 'bad_mode')) throw new ShowdownError(mode === 'hol' ? 'hol_unavailable' : 'ride_unavailable'); throw e; }
  }
  return api.create();
}

// ---------- pending invite from the URL ----------
let pendingInvite: string | null = null;
export function setPendingInvite(code: string | null) { pendingInvite = code; if (code) set({ invite: { code, peek: null, error: null } }); }
export function takePendingInvite(): string | null { const c = pendingInvite; return c; }
export function clearPendingInvite() { pendingInvite = null; }

if (IS_E2E && typeof globalThis !== 'undefined') {
  (globalThis as any).__pricelifeSeedShowdown = (m: MatchState) => {
    set({ match: m, rounds: null, reveal: null, rematchCode: null, busy: false, error: null, offline: false, invite: null });
  };
}

/** E2E / ads-mock helper: park a finished match on the result screen without a live server. */
export function debugSetMatch(m: MatchState | null) {
  if (!(IS_E2E || isAdsMock())) return;
  set({ match: m, rounds: null, reveal: null, picking: null, error: null, busy: false, rematchCode: null, offline: false });
}
