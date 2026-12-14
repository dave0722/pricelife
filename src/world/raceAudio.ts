/** Speedway sound effects, synthesised with WebAudio (no files, no licences): start-light beeps, GO, wall thud, tyre screech, finish jingle. */
import { getStore } from '../store/game';
let ctx: AudioContext | null = null;
const on = () => { try { return !!getStore().game.settings.sound; } catch { return true; } };
function ac(): AudioContext | null {
  const AC: typeof AudioContext | undefined = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext; if (!AC) return null;
  if (!ctx) { try { ctx = new AC(); } catch { return null; } } if (ctx.state === 'suspended') void ctx.resume(); return ctx;
}
function tone(f: number, dur: number, gain = 0.18, type: OscillatorType = 'square', delay = 0, slideTo?: number) {
  if (!on()) return; const c = ac(); if (!c) return; const t0 = c.currentTime + delay; const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.03);
}
function noise(dur: number, gain: number, f0: number, f1: number) {
  if (!on()) return; const c = ac(); if (!c) return; const n = Math.floor(c.sampleRate * dur); const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); s.buffer = b; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(f0, c.currentTime); bp.frequency.linearRampToValueAtTime(f1, c.currentTime + dur); bp.Q.value = 2; const g = c.createGain(); g.gain.value = gain; s.connect(bp); bp.connect(g); g.connect(c.destination); s.start();
}
export const raceSound = {
  light: () => tone(520, 0.2, 0.2),
  go: () => { tone(1040, 0.55, 0.24); tone(1560, 0.55, 0.1, 'sine'); },
  thud: (level = 1) => { noise(0.22, 0.25 + level * 0.12, 220, 90); tone(90, 0.18, 0.2, 'sine', 0, 45); },
  screech: () => noise(0.45, 0.07, 2600, 1700),
  gate: () => tone(880, 0.09, 0.1, 'triangle'),
  lap: () => { tone(660, 0.12, 0.14, 'triangle'); tone(990, 0.2, 0.14, 'triangle', 0.1); },
  warn: () => tone(220, 0.25, 0.14, 'sawtooth'),
  fanfare: (win: boolean) => { const n = win ? [523, 659, 784, 1046] : [392, 494, 587]; n.forEach((f, i) => tone(f, 0.28, 0.16, 'triangle', i * 0.13)); },
};
