import AsyncStorage from '@react-native-async-storage/async-storage';
import { isPreviewRideTest } from '../config/previewRide';
const KEY = 'pricelife.save.v1';

/** Save key used before the PriceLife rename; read once and migrated so existing saves carry over. */
export const LEGACY_KEYS = ['pricillion.save.v1'];
export async function loadRaw(): Promise<unknown> {
  // Preview ?ride= test links never read or write the real save (David, Nov 28 1:20 PM).
  if (isPreviewRideTest()) return null;
  try {
    let s = await AsyncStorage.getItem(KEY);
    if (!s) {
      for (const k of LEGACY_KEYS) {
        const old = await AsyncStorage.getItem(k);
        if (old) {
          JSON.parse(old); // only migrate a readable save
          await AsyncStorage.setItem(KEY, old);
          await AsyncStorage.removeItem(k).catch(() => {});
          s = old; break;
        }
      }
    }
    return s ? JSON.parse(s) : null;
  } catch {
    return null; // corrupted save -> start fresh rather than crash
  }
}
export async function saveRaw(v: unknown): Promise<void> {
  if (isPreviewRideTest()) return;
  try { await AsyncStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage full / unavailable: keep playing in memory */ }
}
export async function wipe(): Promise<void> {
  if (isPreviewRideTest()) return;
  try { await AsyncStorage.removeItem(KEY); for (const k of LEGACY_KEYS) await AsyncStorage.removeItem(k); } catch {}
}
