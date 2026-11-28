import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import { SFX } from './assets';
import { getStore } from '../store/game';
import { isAdPlaying, onAdPause } from '../revenue/ads';

// beforeAd / afterAd: silence the game while an ad break plays
onAdPause((playing) => { if (playing) Object.values(players).forEach((p) => { try { p?.pause(); } catch {} }); });

const players: Record<string, AudioPlayer | null> = {};
let audioReady = false;

function ensureAudio() {
  if (audioReady) return;
  audioReady = true;
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' } as any).catch(() => {});
}

export type Sfx = keyof typeof SFX;

export function sfx(name: Sfx) {
  if (!getStore().game.settings.sound || isAdPlaying()) return;
  try {
    ensureAudio();
    let p = players[name];
    if (!p) {
      p = createAudioPlayer(SFX[name]);
      p.volume = name === 'tick' ? 0.4 : 0.8;
      players[name] = p;
    }
    p.seekTo(0);
    p.play();
  } catch {
    /* audio is optional: never crash the game for it */
  }
}

export function haptic(kind: 'tap' | 'success' | 'warning' | 'heavy' = 'tap') {
  if (!getStore().game.settings.haptics || Platform.OS === 'web') return;
  try {
    if (kind === 'tap') Haptics.selectionAsync();
    else if (kind === 'heavy') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    else Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  } catch {}
}
