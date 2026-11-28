/**
 * Issue, cache, publish and restore no-account save codes. Failures stay in the UI; they never block play.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { nyDateKey } from '../game/time';
import * as G from '../game/state';
import { getStore, setGame, setUi, toast, flushSave, go, subscribe } from '../store/game';
import { now } from '../store/clock';
import { lbApi, LbError } from './api';
import { buildSnapshot } from './snapshot';
import { CODE_STORAGE_KEY, formatSaveCode, isValidSaveCode, normalizeSaveCode } from './saveCode';
import { markWealthRestored } from './wealthSync';
import { resyncProfile, setOptOut } from './sync';
import { t } from '../i18n';

export async function cachedSaveCode(): Promise<string | null> {
  try {
    const s = await AsyncStorage.getItem(CODE_STORAGE_KEY);
    return s && isValidSaveCode(s) ? normalizeSaveCode(s) : null;
  } catch { return null; }
}

export async function cacheSaveCode(code: string): Promise<void> {
  try { await AsyncStorage.setItem(CODE_STORAGE_KEY, normalizeSaveCode(code)); } catch {}
}

export async function issueSaveCode(): Promise<{ code: string } | { error: string }> {
  try {
    const snap = buildSnapshot(getStore().game);
    const r = await lbApi.issueSaveCode(snap);
    if (!r?.code || !isValidSaveCode(r.code)) return { error: t('Could not make a code. Try again.') };
    await cacheSaveCode(r.code);
    return { code: normalizeSaveCode(r.code) };
  } catch (e) {
    const code = e instanceof LbError ? e.code : 'server';
    if (code === 'rate_limited' || code === 'too_fast') return { error: t('Too many new codes today. Try again tomorrow.') };
    if (code === 'offline') return { error: t('You need a connection to make a save code.') };
    return { error: t('Could not make a code. Try again.') };
  }
}

export async function publishSave(): Promise<void> {
  try {
    const code = await cachedSaveCode();
    if (!code) return;
    await lbApi.publishSave(buildSnapshot(getStore().game));
  } catch {}
}

export async function restoreFromCode(raw: string): Promise<{ ok: true } | { error: string }> {
  if (!isValidSaveCode(raw)) return { error: t('Enter the 10-character code from your other device.') };
  try {
    const r = await lbApi.restoreSave(normalizeSaveCode(raw));
    const wealth = Number(r.wealth);
    const official = Number.isFinite(wealth) ? wealth : 0;
    const snap = r.snapshot && typeof r.snapshot === 'object'
      ? r.snapshot
      : {
          version: G.SAVE_VERSION,
          profile: {
            characterId: r.profile?.character ?? 'char1',
            nickname: r.profile?.nickname || 'You',
            onboarded: true,
          },
          fortune: official,
        };
    setGame(() => G.applySaveSnapshot(snap, official, now()));
    if (r.profile?.nickname) {
      setGame((g) => ({
        ...g,
        profile: {
          ...g.profile,
          nickname: r.profile.nickname || g.profile.nickname,
          characterId: r.profile.character || g.profile.characterId,
          onboarded: true,
        },
      }));
    }
    await cacheSaveCode(raw);
    await markWealthRestored(official, (r as any).day || nyDateKey(now()));
    await setOptOut(false);
    await resyncProfile();
    await flushSave();
    setUi({ welcomeBack: null, restoreOpen: false });
    toast(t('Save restored'));
    go('map', { reset: true });
    return { ok: true };
  } catch (e) {
    const code = e instanceof LbError ? e.code : 'server';
    if (code === 'bad_code') return { error: t("That code didn't work. Check it and try again.") };
    if (code === 'rate_limited' || code === 'too_fast') return { error: t('Too many tries. Wait a bit and try again.') };
    if (code === 'too_many') return { error: t('This save is already on the maximum number of devices.') };
    if (code === 'offline') return { error: t('You need a connection to restore a save.') };
    return { error: t('Could not restore. Try again.') };
  }
}

export const displaySaveCode = formatSaveCode;

/** Same device secret already has a server profile (e.g. after Reset): prefill name only, never auto-restore progress. */
export async function probeWelcomeBack(): Promise<void> {
  const g = getStore().game;
  if (g.profile.onboarded) return;
  try {
    const r = await lbApi.whoami();
    const nick = r?.profile?.nickname;
    if (!r?.registered || !nick) return;
    const character = r.profile?.character || g.profile.characterId || 'char1';
    setUi({ welcomeBack: { nickname: nick, character } });
    setGame((s) => ({
      ...s,
      profile: { ...s.profile, nickname: nick, characterId: character, onboarded: false },
    }));
  } catch {}
}

/** Keep a published snapshot fresh after real play. Never publishes a wiped / not-yet-onboarded save. */
export function initSaveTransfer() {
  let t: ReturnType<typeof setTimeout> | null = null;
  const bump = () => {
    const g = getStore().game;
    if (!g.profile.onboarded) return;
    const played = g.fortune > 0 || g.stats.runs > 0 || g.daily.streak > 0 || Object.keys(g.daily.history || {}).length > 0;
    if (!played) return;
    if (t) clearTimeout(t);
    t = setTimeout(() => { t = null; void publishSave(); }, 8_000);
  };
  subscribe(bump);
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { void publishSave(); });
}
