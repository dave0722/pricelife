/**
 * Server-authoritative wealth (David, Nov 21 2026 11:26 PM). The app keeps paying instantly on the device; every payout
 * is also sent to the server, which recomputes it with the same formulas and caps and keeps the official wealth that the
 * Wealth leaderboard ranks. Offline gains wait in a queue (AsyncStorage) and go out later; the server applies its caps
 * then. Once the queue is empty the app shows the server's wealth (header, Journey, everything).
 *  - first sync: this device's local wealth is seeded once (the server clamps it to what its Daily history allows);
 *  - practice / archive runs, solo High/Low runs, finished 1v1s and challenge claims are queued here;
 *  - the Daily is sent by sync.ts (lb_submit) and paid by a server trigger, so it always goes first.
 * Game stats only: no tracking, no analytics. Nothing is sent after "Delete my leaderboard data".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getStore, subscribe, setGame } from '../store/game';
import { now } from '../store/clock';
import { nyDateKey } from '../game/time';
import * as G from '../game/state';
import { holSession } from '../game/resume';
import { logRoadRun } from '../road/server';
import { ROAD_ECONOMY_READY, ROAD_PROGRESS_READY } from '../road/gates';
import { HOL_PROGRESS_READY, ARCHIVE_PROGRESS_READY } from './progressGates';
import { lbApi, LbError, PERMANENT, ServerWealth } from './api';
import { syncNow, syncSnapshot, currentProfile } from './sync';
import { pendingWork, ladderUnsettled } from './queue';
import { isPreviewRideTest } from '../config/previewRide';
import { guestHasPlayed, shouldMintGuestPlaceholder } from './guestPlaceholder';
import { WealthSyncState, WealthEvent, emptyWealth, enqueue, afterSeed, pruneQueued, runEvent, shouldAdopt, shouldDropEvent, seedAmount, progressEvent, openRoadRun, runEarnedSoFar, holProgressEvent, archiveProgressEvent, openHolChain, openArchiveRun } from './wealthQueue';
export type { WealthEvent } from './wealthQueue';

const KEY = 'pricelife.wealth.sync.v1';
let st: WealthSyncState | null = null;
let loading: Promise<WealthSyncState> | null = null;
let running: Promise<void> | null = null;
let backoffUntil = 0; let backoffMs = 0; let lastRefresh = 0;
const listeners = new Set<() => void>();

async function load(): Promise<WealthSyncState> {
  if (st) return st;
  if (!loading) loading = (async () => {
    try { const raw = await AsyncStorage.getItem(KEY); st = raw ? { ...emptyWealth(), ...JSON.parse(raw) } : emptyWealth(); } catch { st = emptyWealth(); }
    return st!;
  })();
  return loading;
}
async function save() { if (!st) return; try { await AsyncStorage.setItem(KEY, JSON.stringify(st)); } catch {} listeners.forEach((l) => l()); }
const valid = (r: any): r is ServerWealth => !!r && r.wealth != null && Number.isFinite(Number(r.wealth));
function serverFrom(r: ServerWealth) {
  return { wealth: Number(r.wealth) || 0, today: Number(r.today) || 0, week: Number(r.week) || 0, all: Number(r.all) || 0, day: r.day, at: Date.now() };
}

/** Queue a payout for the server (ids dedupe). */
export async function queueWealth(e: WealthEvent) {
  if (isPreviewRideTest()) return;
  const s = await load();
  st = enqueue(s, e); if (st !== s) { await save(); void wealthSyncNow(); }
}
/** Put a unique Player###### on the board if this device has no name yet. No-op if already named or opted out.
 *  Only after real play (first answered question or a finished/submitted run) or a press of the Open World button
 *  (David t1010u, see enterWorldPressed). Opening the page or starting a run does not call this. */
export async function ensureBoardPlaceholder() {
  if (isPreviewRideTest()) return;
  const lb = await syncSnapshot();
  if (lb.optOut) return;
  try { await lbApi.ensurePlaceholder(); } catch {}
}
/** David t1010u: pressing Open World puts the guest on the board (World money counts there). Only on the press. */
export function enterWorldPressed() { if (shouldMintGuestPlaceholder({ pressedOpenWorld: true })) void ensureBoardPlaceholder(); }
/** Best-effort server start stamp for a run (timing check); offline runs are still accepted later.
 *  Does not register a new device or mint a board name — that waits until the guest has actually played. */
export async function noteRunStart(rid: string, mode: 'practice' | 'archive' | 'hol') {
  if (isPreviewRideTest()) return;
  const s = await load();
  if (!s.seeded) return; // never registers a device just for starting a run
  try { await lbApi.runStart(rid, mode); } catch {}
}
/** A World RPC answered with the player's wealth (wealth_json): show it right away (World money / spending, David t1010u). */
export async function applyServerWealth(r: unknown) {
  if (!valid(r)) return; await load(); if (!st) return;
  st = { ...st, server: serverFrom(r) }; await save(); await adopt();
}
export function lastServerWealth() { return st?.server ?? null; }
/** After a save-code restore: this device is already on the official ledger, so do not seed local fortune. */
export async function markWealthRestored(wealth: number, day: string) {
  const s = await load();
  st = { ...s, seeded: true, seededAt: Date.now(), pending: [], server: { wealth: Math.max(0, Math.floor(Number(wealth) || 0)), today: s.server?.today ?? 0, week: s.server?.week ?? 0, all: s.server?.all ?? 0, day, at: Date.now() } };
  await save();
}

export function onWealthChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

async function step(): Promise<boolean> {
  const s = await load();
  const g = getStore().game;
  const lb = await syncSnapshot();
  if (lb.optOut) return false;
  // only devices with something to rank (or already on the board) talk to the server
  if (!s.seeded && !lb.profileSig && !(g.fortune > 0) && !s.pending.length) return false;
  // the Daily (and the profile) go first, through the leaderboard sync
  const w = pendingWork(lb, g, nyDateKey(now()), currentProfile());
  if (w.profile || w.start || w.submit || w.double || w.ladderProgress) { await syncNow(); return false; }
  try {
    if (!s.seeded) {
      // Wait for a run in progress to finish: its answers are already in local wealth, and the finished run is sent as
      // its own event (Today / This Week), so seeding mid-run would count those answers twice.
      // Per-question Road wealth (ROAD_PROGRESS_READY): an open Road run does not wait. Its answers are left out of the
      // seed and booked by its road_progress event, so a guest's first answers reach the board right away.
      const game = getStore().game;
      const gr = game.run as any;
      const openRoad = ROAD_PROGRESS_READY ? openRoadRun(game) : null;
      const openArch = ARCHIVE_PROGRESS_READY ? openArchiveRun(game) : null;
      const openHol = HOL_PROGRESS_READY ? openHolChain(game) : null;
      const openRun = openRoad || openArch;
      if (gr && !gr.finished && gr !== openRun) return false;
      // Higher or Lower keeps its run off g.run (on the screen, or parked). Do not seed mid-game: those answers are
      // already in local fortune and are booked by hol_progress / holFinish.
      if (getStore().ui.screen === 'hol') return false;
      if (holSession(game) && !openHol) return false;
      const at = Date.now();
      const held = (openRoad ? runEarnedSoFar(openRoad) : 0) + (openArch ? runEarnedSoFar(openArch) : 0) + (openHol && typeof openHol.earned === 'number' ? Math.max(0, Math.round(openHol.earned)) : 0);
      const r = await lbApi.seedWealth(Math.max(0, seedAmount(s, game.fortune) - held));
      if (!valid(r)) throw new LbError('server');
      st = { ...afterSeed(s, at), server: serverFrom(r) };
    } else if (s.pending.length) {
      const e = s.pending[0];
      let r: ServerWealth | null = null;
      try {
        if (e.kind === 'practice' && e.road && ROAD_ECONOMY_READY) { r = await lbApi.roadSubmit(e.id, e.items, e.picks, e.ride ?? 'walk', e.coins ?? 0); if (valid(r)) void logRoadRun(e.id, e.items, e.picks); }
        else if (e.kind === 'practice') { r = await lbApi.runSubmit(e.id, 'practice', { items: e.items, picks: e.picks }); if (e.road && valid(r)) void logRoadRun(e.id, e.items, e.picks); }
        else if (e.kind === 'road_progress') r = ROAD_PROGRESS_READY ? await lbApi.roadProgress(e.run, e.items, e.picks) : null;
        else if (e.kind === 'hol_progress') r = HOL_PROGRESS_READY ? await lbApi.runProgress(e.run, 'hol', { items: e.items, dirs: e.dirs }) : null;
        else if (e.kind === 'archive_progress') r = ARCHIVE_PROGRESS_READY ? await lbApi.runProgress(e.run, 'archive', { day: e.day, points: e.points }) : null;
        else if (e.kind === 'road_buy') r = ROAD_ECONOMY_READY ? await lbApi.roadBuy(e.id, e.ride, e.stat) : null;
        else if (e.kind === 'archive') r = await lbApi.runSubmit(e.id, 'archive', { day: e.day, points: e.points });
        else if (e.kind === 'hol') r = await lbApi.runSubmit(e.id, 'hol', { items: e.items, dirs: e.dirs });
        else if (e.kind === 'match') r = await lbApi.matchCredit(e.id);
        else r = await lbApi.claimChallenges(e.day, e.ids);
      } catch (err) {
        const code = err instanceof LbError ? err.code : 'server';
        // offline / too_fast / rate_limited: retry later. A true reject is dropped, except a Road
        // `bad_items` miss (catalog hole) which must stay queued so shouldAdopt cannot wipe local wealth.
        if (!shouldDropEvent(PERMANENT.has(code), code, e)) throw err instanceof LbError ? err : new LbError(code);
      }
      st = { ...s, pending: s.pending.slice(1), server: valid(r) ? serverFrom(r) : s.server };
    } else if (Date.now() - lastRefresh > 60_000 || !s.server) {
      lastRefresh = Date.now();
      const r = await lbApi.wealth();
      if (!valid(r)) return false;
      st = { ...s, server: serverFrom(r) };
    } else return false;
    st = pruneQueued(st!, Date.now());
    backoffMs = 0;
    await save();
    await adopt();
    return true;
  } catch (e) {
    const code = e instanceof LbError ? e.code : 'server';
    backoffMs = Math.min(5 * 60_000, backoffMs ? backoffMs * 2 : code === 'too_fast' ? 6_000 : 15_000);
    backoffUntil = Date.now() + backoffMs;
    setTimeout(() => void wealthSyncNow(), backoffMs + 50);
    return false;
  }
}

/** Show the server's wealth once nothing is on its way (never mid-run). */
async function adopt() {
  const s = st; if (!s) return;
  const g = getStore().game;
  // A finished Ladder that has not reached the server yet is still on its way: its pay is only booked when the submit lands,
  // so the (older) server wealth must not overwrite it (Nov 28 2026: a refused submit wiped a +$28.9M Ladder).
  if (ladderUnsettled(await syncSnapshot(), g, nyDateKey(now()))) return;
  // A solo Higher or Lower game is not g.run: it pays per right guess on the device and only reaches the server when the game
  // ends. Adopting the (older) server wealth while one is open or parked would wipe those gains and the milestone (Nov 27 2026 10:53 PM).
  const holActive = getStore().ui.screen === 'hol' || !!holSession(g);
  const runActive = (!!g.run && !g.run.finished) || holActive;
  if (shouldAdopt(s, g.fortune, runActive)) setGame((x) => G.adoptServerWealth(x, s.server!.wealth));
  else if (s.server && s.seeded && !(g.run && !g.run.finished) && !s.pending.length && g.tierFixRev !== 1 && s.server.wealth === g.fortune) setGame((x) => G.reconcileMilestone(x, s.server!.wealth));
}

export function wealthSyncNow(force = false): Promise<void> {
  if (isPreviewRideTest()) return Promise.resolve();
  if (force) backoffUntil = 0;
  if (Date.now() < backoffUntil) return running ?? Promise.resolve();
  if (running) return running;
  running = (async () => { try { for (let i = 0; i < 12; i++) { if (!(await step())) break; } } catch {} finally { running = null; } })();
  return running;
}

let inited = false; let lastSig = '';
/** Call once after boot: queues finished practice / archive runs and keeps the server wealth fresh. */
export function initWealthSync() {
  if (isPreviewRideTest()) return;
  if (inited) return; inited = true;
  // Only mint if this device already played (an answer or a finished run). Opening the page, or a fresh auto-started run, does not.
  const boot = getStore();
  const hol = holSession(boot.game);
  if (guestHasPlayed(boot.game, hol && 'dirs' in hol ? (hol as { dirs?: unknown[] }).dirs : undefined)) void ensureBoardPlaceholder();
  const tick = () => {
    const g = getStore().game; const r = g.run as any;
    const sig = `${r ? `${r.mode}|${r.rid ?? ''}|${r.finished ? 1 : 0}|${Array.isArray(r.guesses) ? r.guesses.length : 0}` : '-'}|${g.fortune}`;
    if (sig === lastSig) return; lastSig = sig;
    // every answer of a Road run is booked at once (an unfinished run still counts); the finished run is booked as before
    const e = runEvent(r, Date.now()) ?? (ROAD_PROGRESS_READY ? progressEvent(r, Date.now()) : null) ?? (ARCHIVE_PROGRESS_READY ? archiveProgressEvent(r ?? getStore().game.pausedModes?.archive, Date.now()) : null);
    if (e) void queueWealth(e); else void wealthSyncNow();
  };
  subscribe(tick); tick();
  setInterval(() => void wealthSyncNow(), 90_000);
}
/** Test-only. */
export function __resetWealthForTests() { st = null; loading = null; running = null; backoffUntil = 0; backoffMs = 0; inited = false; lastSig = ''; lastRefresh = 0; }
