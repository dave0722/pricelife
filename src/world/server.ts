/**
 * PRICELIFE WORLD server hooks. Authority: world.net_worth, lb_world_status, lb_world_unlock
 * (migration applied live, David t907u). WORLD_SERVER_READY is true, so a production build would
 * take the server's answer only. Preview builds (IS_PREVIEW) still demo unlocks locally and never
 * call lb_world_unlock, so this preview deploy cannot write unlocks for real players.
 */
import { lbApi, type WorldStatus } from '../leaderboard/api';
import { IS_PREVIEW, UNLOCK_ALL } from '../config/preview';
import { netWorthOf, applyServerThresholds, type NetWorth, type DistrictId, DISTRICT_BY_ID } from './districts';

export const WORLD_SERVER_READY = true;
const KEY = 'pricelife.world.v1';
interface Local { unlocked: string[]; vehicle?: string; quality?: string; qualityManual?: boolean; previewUnlocked?: string[]; cam?: string }
function readLocal(): Local {
  try { const v = JSON.parse((globalThis as any).localStorage?.getItem(KEY) ?? 'null'); if (v && Array.isArray(v.unlocked)) return v; } catch {}
  return { unlocked: [] };
}
function writeLocal(l: Local) { if (UNLOCK_ALL) return; /* t964u: session-only override never touches saved progress */ try { (globalThis as any).localStorage?.setItem(KEY, JSON.stringify(l)); } catch {} }
export function localPrefs() { const l = readLocal(); return { vehicle: l.vehicle, quality: l.quality, qualityManual: !!l.qualityManual, cam: l.cam }; }
export function saveLocalPrefs(p: { vehicle?: string; quality?: string; qualityManual?: boolean; cam?: string }) { writeLocal({ ...readLocal(), ...p }); }

export interface WorldSync { nw: NetWorth; unlocked: Set<string>; server: 'live' | 'off' | 'error'; preview: boolean }
/** Unlocks the server confirmed (cached so the gate opens instantly next session) + preview-only local demo unlocks. */
function cachedUnlocks(): Set<string> { if (UNLOCK_ALL) return new Set([...Object.keys(DISTRICT_BY_ID), 'airport']); const l = readLocal(); return new Set([...(l.unlocked ?? []), ...(IS_PREVIEW ? l.previewUnlocked ?? [] : [])].filter((id) => id in DISTRICT_BY_ID || id === 'airport')); }

export async function loadWorld(localFortune: number): Promise<WorldSync> {
  const fallback = (server: WorldSync['server']): WorldSync => ({ nw: netWorthOf(localFortune, 0, null, 'local'), unlocked: cachedUnlocks(), server, preview: IS_PREVIEW });
  if (!WORLD_SERVER_READY || IS_PREVIEW) return fallback('off');
  try {
    const s: WorldStatus = await lbApi.worldStatus();
    applyServerThresholds(s.districts); // t1056u: gate numbers come from the server's world.districts (the validator)
    const unlocked = new Set((s.unlocked ?? []).filter((id) => id in DISTRICT_BY_ID)); // the server has already granted every district this wealth earned
    writeLocal({ ...readLocal(), unlocked: [...unlocked] });
    return { nw: netWorthOf(s.spendable, s.assets, s.lifetime_earned, 'server'), unlocked, server: 'live', preview: false };
  } catch { return fallback('error'); }
}

export type UnlockResult = { ok: true; preview: boolean } | { ok: false; reason: 'soon' | 'short' | 'order' | 'offline'; remaining?: number };
export async function claimDistrict(id: DistrictId, localNetWorth: number): Promise<UnlockResult> {
  if (UNLOCK_ALL) return { ok: true, preview: true };
  if (IS_PREVIEW) { // preview demo only: never on pricelife.app
    if (localNetWorth < DISTRICT_BY_ID[id].required) return { ok: false, reason: 'short', remaining: DISTRICT_BY_ID[id].required - localNetWorth };
    const l = readLocal(); writeLocal({ ...l, previewUnlocked: [...new Set([...(l.previewUnlocked ?? []), id])] }); return { ok: true, preview: true };
  }
  if (!WORLD_SERVER_READY) return { ok: false, reason: 'soon' };
  try {
    const r = await lbApi.worldUnlock(id);
    if (r.status === 'ok' || r.status === 'already') { writeLocal({ ...readLocal(), unlocked: r.unlocked ?? [] }); return { ok: true, preview: false }; }
    return { ok: false, reason: r.status === 'order' ? 'order' : 'short', remaining: r.remaining };
  } catch { return { ok: false, reason: 'offline' }; }
}

/** t946u: the private airport's security gate ($20B net worth, the Billionaire tier). Server side = PENDING migration
 * supabase/pending/20261203220000_world_airport_gate.sql (world.unlock_place); until David applies it, production answers 'soon'
 * and only preview builds demo the unlock locally (never on pricelife.app). */
export const AIRPORT_SERVER_READY = false;
export async function claimPlace(id: 'airport', required: number, localNetWorth: number): Promise<UnlockResult> {
  if (UNLOCK_ALL) return { ok: true, preview: true };
  if (IS_PREVIEW) { if (localNetWorth < required) return { ok: false, reason: 'short', remaining: required - localNetWorth };
    const l = readLocal(); writeLocal({ ...l, previewUnlocked: [...new Set([...(l.previewUnlocked ?? []), id])] }); return { ok: true, preview: true }; }
  if (!AIRPORT_SERVER_READY) return { ok: false, reason: 'soon' };
  return { ok: false, reason: 'soon' };
}
