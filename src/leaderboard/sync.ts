/**
 * Keeps the real-player leaderboard in step with the local game, with no changes to the game store:
 *  - a Daily Run that begins (online) registers a server-side start time (anti-cheat timing);
 *  - a finished Daily Run (today or yesterday, New York) is submitted once as its per-question points; a Daily Price
 *    Ladder is submitted as its submits (lb_ladder_submit), which the server scores itself;
 *  - the optional 2x reward on a Daily result doubles that day's ranked points once.
 * Progress is remembered in AsyncStorage so each step happens once per date; network failures retry with backoff.
 * The name picked on first run or in Settings is claimed immediately so it shows on every board; a taken name is
 * rejected (the player is asked for another) instead of silently becoming Player######.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getStore, subscribe } from '../store/game';
import { now } from '../store/clock';
import { nyDateKey, addDays } from '../game/time';
import { lbApi, LbError, PERMANENT } from './api';
import { runTotal } from './rules';
import { SyncState, pendingWork, profileSig, ProfileInput, ladderSaveState, LadderSave } from './queue';
import { characterFor } from '../game/characters';
import { NICK_MESSAGES } from './nickname';
import { t } from '../i18n';
import { outfitFor } from '../ui/neon/player';
export type { SyncState } from './queue';

const KEY = 'pricelife.lb.sync.v1';
const empty = (): SyncState => ({ started: {}, submitted: {}, doubleWanted: {}, doubled: {} });
let state: SyncState | null = null;
let loading: Promise<SyncState> | null = null;
let running: Promise<void> | null = null;
let again = false;
let backoffUntil = 0;
let backoffMs = 0;
/** Why the last send failed (cleared on the next success): the result screen shows it instead of failing silently. */
let lastError: string | null = null;
const listeners = new Set<() => void>();

async function load(): Promise<SyncState> {
  if (state) return state;
  if (!loading) loading = (async () => {
    try { const raw = await AsyncStorage.getItem(KEY); state = raw ? { ...empty(), ...JSON.parse(raw) } : empty(); } catch { state = empty(); }
    return state!;
  })();
  return loading;
}
function prune(s: SyncState, today: string) {
  const keep = (d: string) => d >= addDays(today, -7);
  for (const k of ['started', 'submitted', 'doubleWanted', 'doubled', 'restart', 'restartTried'] as const) if (s[k]) for (const d of Object.keys(s[k])) if (!keep(d)) delete (s[k] as any)[d];
}
async function save() { if (!state) return; try { await AsyncStorage.setItem(KEY, JSON.stringify(state)); } catch {} listeners.forEach((l) => l()); }

/** The in-game profile as the board should show it: the player name, the painted character and the earned outfit. */
export function currentProfile(): ProfileInput {
  const g = getStore().game;
  let outfit = 0; try { outfit = outfitFor(g); } catch {}
  return { name: g.profile?.nickname ?? '', character: characterFor(g.profile?.characterId).id, outfit: Math.max(0, Math.min(3, outfit | 0)) };
}
let lastProfile: import('./api').LbProfile | null = null;
export function lastSyncedProfile() { return lastProfile; }

/** After "Delete my leaderboard data": stop sending; `false` turns the board back on (profile re-registers on next play). */
export async function setOptOut(v: boolean) {
  const s = await load(); s.optOut = v || undefined; if (v) delete s.profileSig; await save(); if (!v) syncNow(true);
}
/**
 * Profile-screen rename guard: for a device already on the board, a name another player owns is rejected before the
 * profile changes. Offline / not registered yet -> allowed (registration later prompts if the name is taken).
 */
export async function checkProfileName(name: string): Promise<{ ok: boolean; suggestion?: string | null; reason?: string }> {
  try {
    const s = await load();
    if (s.optOut) return { ok: true };
    // Always ask the server, including first-run (a missing profileSig used to skip the check and mint Player###### / taken names).
    const r = await lbApi.checkName(name);
    if (r.available) return { ok: true };
    if (r.reason === 'name_taken') return { ok: false, suggestion: r.suggestion ?? null, reason: 'name_taken' };
    return { ok: false, reason: r.reason ?? 'name_taken' };
  } catch {}
  return { ok: true };
}
/** Forget the last synced profile so it is sent again (e.g. after "use my profile name"). */
export async function resyncProfile() { const s = await load(); delete s.profileSig; await save(); return syncNow(true); }

function nameMsg(reason?: string | null, suggestion?: string | null): string {
  if (reason === 'name_taken' || reason === 'taken') return suggestion ? t('That name is taken. Try {name}.', { name: suggestion }) : t('That name is taken. Please choose a different name.');
  const key = (reason ?? '').replace(/^fallback_/, '');
  return (NICK_MESSAGES as any)[key] ?? t('That name can’t be shown on the leaderboard. Please choose a different name.');
}

export type RegisterResult =
  | { ok: true }
  | { ok: false; reason: string; error: string; suggestion?: string | null };

/**
 * Put the in-game name on the leaderboard now (first run or Settings). Uses lb_claim_name so a taken or invalid
 * name is an error, not a silent Player######. Offline is returned to the caller; the queue will retry later.
 */
export async function registerProfile(): Promise<RegisterResult> {
  const s = await load();
  if (s.optOut) return { ok: true };
  const p = currentProfile();
  if (!p.name || p.name === 'You') return { ok: false, reason: 'short', error: nameMsg('short') };
  try {
    const same = lastProfile?.name_status === 'ok' && (lastProfile.nickname || '') === p.name && s.profileSig === profileSig(p);
    if (same) return { ok: true };
    const nameChanged = !lastProfile || lastProfile.name_status !== 'ok' || (lastProfile.nickname || '') !== p.name;
    const r = nameChanged ? await lbApi.claimName(p.name, p.character, p.outfit) : await lbApi.profile(p.name, p.character, p.outfit);
    if (r.name_status && r.name_status !== 'ok' && r.name_status !== 'custom') {
      lastProfile = r;
      return { ok: false, reason: r.name_status, suggestion: r.suggestion ?? null, error: nameMsg(r.name_status, r.suggestion) };
    }
    s.profileSig = profileSig(p);
    lastProfile = r;
    await save();
    return { ok: true };
  } catch (e) {
    const code = e instanceof LbError ? e.code : 'server';
    if (code === 'offline') return { ok: false, reason: 'offline', error: t('You need a connection to put your name on the leaderboard.') };
    if (code === 'name_taken' || code === 'taken') {
      let suggestion: string | null = null;
      try { suggestion = (await lbApi.checkName(p.name)).suggestion ?? null; } catch {}
      return { ok: false, reason: 'name_taken', suggestion, error: nameMsg('name_taken', suggestion) };
    }
    if (code === 'rate_limited' || code === 'too_fast') return { ok: false, reason: 'rate_limited', error: nameMsg('rate_limited') };
    if (['short', 'letters', 'offensive', 'reserved'].includes(code)) return { ok: false, reason: code, error: nameMsg(code) };
    if (code === 'server') return { ok: false, reason: 'server', error: t('Could not reach the leaderboard. Your name is saved on this device and will be sent when you are back online.') };
    return { ok: false, reason: code, error: nameMsg(code) };
  }
}

function acceptedProfile(r: { name_status?: string } | null | undefined) {
  return !r?.name_status || r.name_status === 'ok' || r.name_status === 'custom';
}

async function step(): Promise<boolean> {
  const s = await load();
  const g = getStore().game;
  const today = nyDateKey(now());
  prune(s, today);
  const run = g.run;
  if (run && run.mode === 'daily' && run.rewardClaimed && !s.doubleWanted[run.date]) { s.doubleWanted[run.date] = true; await save(); }
  // A Ladder the server refused as too_late (clock paused past its 15 minute window) gets ONE fresh start + resend.
  for (const d of [today, addDays(today, -1)]) {
    if (s.submitted[d] === 'rejected:too_late' && !s.restartTried?.[d] && g.daily?.history?.[d]?.ladder) {
      delete s.submitted[d]; s.restart = { ...(s.restart ?? {}), [d]: true }; s.restartTried = { ...(s.restartTried ?? {}), [d]: true }; await save();
    }
  }
  const w = pendingWork(s, g, today, currentProfile());
  if (!w.profile && !w.start && !w.submit && !w.double && !w.ladderProgress) return false;
  try {
    if (w.profile) {
      const prev = lastProfile;
      const nameChanged = !prev || prev.name_status !== 'ok' || (prev.nickname || '') !== w.profile.name;
      const p = nameChanged ? await lbApi.claimName(w.profile.name, w.profile.character, w.profile.outfit) : await lbApi.profile(w.profile.name, w.profile.character, w.profile.outfit);
      lastProfile = p;
      if (!acceptedProfile(p)) throw new LbError(p.name_status === 'taken' ? 'name_taken' : (p.name_status || 'request'));
      s.profileSig = profileSig(w.profile);
    }
    else if (w.start) { await lbApi.start(w.start); s.started[w.start] = true; if (s.restart) delete s.restart[w.start]; }
    else if (w.submit && w.submit.ladder) { const r = await lbApi.ladderSubmit(w.submit.day, w.submit.ladder); s.submitted[w.submit.day] = r.status; if (r.doubled) s.doubled[w.submit.day] = 'already'; lastError = null; }
    else if (w.ladderProgress) { await lbApi.ladderProgress(w.ladderProgress.day, w.ladderProgress.attempts); lastError = null; }
    else if (w.submit) {
      const total = w.submit.points ? runTotal(w.submit.day, w.submit.points) : null;
      if (!w.submit.points || total == null) s.submitted[w.submit.day] = 'nolog';
      else { const r = await lbApi.submit(w.submit.day, w.submit.points); s.submitted[w.submit.day] = r.status; if (r.doubled) s.doubled[w.submit.day] = 'already'; }
    } else if (w.double) { const r = await lbApi.double(w.double); s.doubled[w.double] = r.status; }
    backoffMs = 0;
    await save();
    return true;
  } catch (e) {
    const code = e instanceof LbError ? e.code : 'server';
    if (w.submit?.ladder) lastError = code;
    if (code === 'too_late' && w.submit?.ladder && !s.restartTried?.[w.submit.day]) {
      lastError = null;
      s.restart = { ...(s.restart ?? {}), [w.submit.day]: true }; s.restartTried = { ...(s.restartTried ?? {}), [w.submit.day]: true };
      await save();
      return true;
    }
    if (PERMANENT.has(code)) {
      if (w.profile) s.profileSig = profileSig(w.profile);
      else if (w.start) { s.started[w.start] = true; if (s.restart) delete s.restart[w.start]; } // e.g. a date the server no longer accepts
      else if (w.submit) s.submitted[w.submit.day] = 'rejected:' + code;
      else if (w.double) s.doubled[w.double] = 'rejected:' + code;
      await save();
      return true;
    }
    backoffMs = Math.min(5 * 60_000, backoffMs ? backoffMs * 2 : (code === 'too_fast' ? 6_000 : 15_000));
    backoffUntil = Date.now() + backoffMs;
    setTimeout(() => kick(), backoffMs + 50);
    listeners.forEach((l) => l());
    return false;
  }
}

/** Run the sync loop now (no-op while backing off unless forced). Resolves when there is nothing left to do. */
export function syncNow(force = false): Promise<void> {
  if (force) backoffUntil = 0;
  if (Date.now() < backoffUntil) return running ?? Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      for (let i = 0; i < 8; i++) { again = false; const did = await step(); if (!did && !again) break; }
    } catch {} finally { running = null; }
  })();
  return running;
}
function kick() { syncNow(); }

/** Result screen: has today's Ladder reached the server? (saving / saved / failed + reason code) */
export async function ladderSaveStatus(day: string): Promise<LadderSave> {
  const s = await load();
  return ladderSaveState(s, day, lastError);
}
/** Result screen Retry: forget the refusal and send the saved run again (one fresh start is allowed again). */
export async function retryLadderSave(day: string) {
  const s = await load();
  if (s.submitted[day] && s.submitted[day] !== 'ok' && s.submitted[day] !== 'already') delete s.submitted[day];
  if (s.restartTried) delete s.restartTried[day];
  lastError = null;
  await save();
  return syncNow(true);
}

let lastSig = '';
export function nameFromProfileSig(sig?: string | null): string | null {
  const n = (sig ?? '').split('|')[0]?.trim() || '';
  return n || null;
}

/** Public board registration flags for the first-result name prompt (no secret values). */
export async function leaderboardFlags(): Promise<{ optOut: boolean; hidden: boolean; boardName: string | null; registeredName: string | null }> {
  const s = await load();
  const synced = lastProfile;
  const registeredName = nameFromProfileSig(s.profileSig);
  return {
    optOut: !!s.optOut,
    hidden: !!synced?.hidden,
    boardName: synced?.nickname ?? null,
    registeredName,
  };
}

let inited = false;
/** Call once after boot. Watches the store cheaply (only when the daily/run signature changes). */
export function initLeaderboardSync() {
  if (inited) return; inited = true;
  const sig = () => {
    const g = getStore().game; const r = g.run;
    const parked = g.pausedModes?.daily;
    const attempts = (r && r.ladder && r.ladder.attempts && r.ladder.attempts.length) || (parked && parked.ladder && parked.ladder.attempts && parked.ladder.attempts.length) || 0;
    return `${r ? `${r.mode}|${r.date}|${r.finished ? 1 : 0}|${r.rewardClaimed ? 1 : 0}` : '-'}|${attempts}|${Object.keys(g.daily?.history ?? {}).length}|${profileSig(currentProfile())}`;
  };
  subscribe(() => { const s = sig(); if (s !== lastSig) { lastSig = s; syncNow(); } });
  lastSig = sig();
  syncNow();
}
export function onSyncChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export async function syncSnapshot(): Promise<SyncState> { return { ...(await load()) }; }
/** Test-only. */
export function __resetSyncForTests() { state = null; loading = null; running = null; backoffUntil = 0; backoffMs = 0; inited = false; lastSig = ''; }
