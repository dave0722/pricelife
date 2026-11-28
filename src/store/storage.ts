import AsyncStorage from '@react-native-async-storage/async-storage';
const KEY = 'pricelife.save.v1';
/** Save key used before the PriceLife rename; read once and migrated so existing saves carry over. */
export const LEGACY_KEYS = ['pricillion.save.v1'];
export async function loadRaw(): Promise<unknown> {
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
  try { await AsyncStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage full / unavailable: keep playing in memory */ }
}
export async function wipe(): Promise<void> {
  try { await AsyncStorage.removeItem(KEY); for (const k of LEGACY_KEYS) await AsyncStorage.removeItem(k); } catch {}
}
