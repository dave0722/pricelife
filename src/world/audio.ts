/**
 * PRICELIFE WORLD ambient sound (procedural WebAudio, no files, no network): a soft city bed (filtered brown noise), a
 * speed-following engine tone for ground vehicles, rotor / wind for aircraft, footsteps-free on foot. Starts on the first
 * user gesture (browser rule) and respects the app's Sound setting (`enabled()`).
 */
export interface WorldAudio { /** one-shot crash: 1 minor .. 4 severe (+ breaking glass) */ impact(level: number, glass?: boolean): void; /** one-shot water splash (0.2 light .. 1.0 dive) */ splash(intensity?: number): void; update(s: { speed: number; top: number; mode: 'drive' | 'foot'; fly: boolean; boat?: boolean; underwater?: boolean; boosting: boolean; city: number }): void; dispose(): void; /** emergency siren on (police wail / ambulance fast wail / fire air-horn hi-lo) or off (null) */ siren(kind: 'police' | 'fire' | 'ambulance' | null): void }
export function createWorldAudio(enabled: () => boolean): WorldAudio {
  const AC: typeof AudioContext | undefined = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
  if (!AC) return { impact() {}, splash() {}, update() {}, dispose() {}, siren() {} };
  let sirenG: GainNode | null = null, sirenWant = false; let sirO: OscillatorNode, sirL: OscillatorNode, sirD: GainNode, sirKind = '';
  let ctx: AudioContext | null = null; let master: GainNode, cityG: GainNode, engG: GainNode, windG: GainNode, osc: OscillatorNode, osc2: OscillatorNode, lp: BiquadFilterNode;
  const start = () => {
    if (ctx) { void ctx.resume(); return; }
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const len = 2 * ctx.sampleRate; const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    const mkNoise = (freq: number, q: number, g: number) => { const s = ctx!.createBufferSource(); s.buffer = buf; s.loop = true; const f = ctx!.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const gn = ctx!.createGain(); gn.gain.value = g; s.connect(f); f.connect(gn); gn.connect(master); s.start(); return gn; };
    cityG = mkNoise(260, 0.5, 0.0); windG = mkNoise(900, 0.4, 0.0);
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; engG = ctx.createGain(); engG.gain.value = 0;
    osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 50; osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 25;
    const g2 = ctx.createGain(); g2.gain.value = 0.5; osc.connect(lp); osc2.connect(g2); g2.connect(lp); lp.connect(engG); engG.connect(master); osc.start(); osc2.start();
  };
  const onGesture = () => { start(); };
  globalThis.addEventListener?.('pointerdown', onGesture); globalThis.addEventListener?.('keydown', onGesture);
  let noiseBuf: AudioBuffer | null = null;
  return {
    impact(level, glass = false) {
      if (!ctx || ctx.state !== 'running' || !enabled()) return; const t = ctx.currentTime;
      if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.5); }
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + level * 900; const g = ctx.createGain(); g.gain.value = Math.min(0.9, 0.12 + level * 0.18);
      src.playbackRate.value = 1.25 - level * 0.12; src.connect(f); f.connect(g); g.connect(master); src.start(t);
      const th = ctx.createOscillator(); th.type = 'sine'; th.frequency.setValueAtTime(90 - level * 10, t); th.frequency.exponentialRampToValueAtTime(38, t + 0.25); const tg = ctx.createGain(); tg.gain.setValueAtTime(0.15 + level * 0.12, t); tg.gain.exponentialRampToValueAtTime(0.001, t + 0.3); th.connect(tg); tg.connect(master); th.start(t); th.stop(t + 0.32);
      if (glass) { const gs = ctx.createBufferSource(); gs.buffer = noiseBuf; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200; const gg = ctx.createGain(); gg.gain.setValueAtTime(0.35, t); gg.gain.exponentialRampToValueAtTime(0.001, t + 0.45); gs.playbackRate.value = 1.6; gs.connect(hp); hp.connect(gg); gg.connect(master); gs.start(t + 0.02);
        for (let i = 0; i < 7; i++) { const tt = t + 0.03 + Math.random() * 0.35; const p = ctx.createOscillator(); p.type = 'sine'; p.frequency.value = 2400 + Math.random() * 3800; const pg = ctx.createGain(); pg.gain.setValueAtTime(0.06, tt); pg.gain.exponentialRampToValueAtTime(0.001, tt + 0.08); p.connect(pg); pg.connect(master); p.start(tt); p.stop(tt + 0.1); } }
    },
    splash(intensity = 0.5) {
      if (!ctx || !enabled() || ctx.state !== 'running') return;
      const t = ctx.currentTime; const k = Math.max(0.15, Math.min(1, intensity));
      const len = Math.floor((0.18 + k * 0.24) * ctx.sampleRate);
      const b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / ((0.05 + k * 0.08) * ctx.sampleRate));
      const n = ctx.createBufferSource(); n.buffer = b;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(650 + k * 700, t); bp.Q.value = 0.9;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.16 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22 + k * 0.2);
      n.connect(bp); bp.connect(g); g.connect(master); n.start(t);
    },
    update(s) {
      if (!ctx || ctx.state !== 'running') return; const on = enabled(); const t = ctx.currentTime; master.gain.setTargetAtTime(on ? 0.5 : 0, t, 0.2); if (sirenG) sirenG.gain.setTargetAtTime(sirenWant && on ? 0.07 : 0, t, 0.08);
      const k = Math.min(1, Math.abs(s.speed) / Math.max(1, s.top));
      cityG.gain.setTargetAtTime(0.05 + 0.12 * s.city, t, 0.4);
      if (s.mode === 'foot') { engG.gain.setTargetAtTime(0, t, 0.1); windG.gain.setTargetAtTime(0.01, t, 0.3); return; }
      if (s.fly) { osc.frequency.setTargetAtTime(38 + 40 * k, t, 0.1); osc2.frequency.setTargetAtTime(19 + 20 * k, t, 0.1); lp.frequency.setTargetAtTime(380 + 500 * k, t, 0.1); engG.gain.setTargetAtTime(0.1 + 0.08 * k, t, 0.1); windG.gain.setTargetAtTime(0.02 + 0.16 * k, t, 0.2); return; }
      osc.frequency.setTargetAtTime(48 + 130 * k + (s.boosting ? 22 : 0), t, 0.06); osc2.frequency.setTargetAtTime(24 + 65 * k, t, 0.06); lp.frequency.setTargetAtTime(300 + 900 * k, t, 0.1);
      engG.gain.setTargetAtTime(0.05 + 0.1 * k + (Math.abs(s.speed) > 0.5 ? 0.02 : 0), t, 0.08); windG.gain.setTargetAtTime(0.01 + 0.07 * k * k, t, 0.2);
    },
    siren(kind) { const on = !!kind; sirenWant = on; if (!ctx) return; if (!sirenG) { sirenG = ctx.createGain(); sirenG.gain.value = 0; sirO = ctx.createOscillator(); sirL = ctx.createOscillator(); sirD = ctx.createGain(); sirL.connect(sirD); sirD.connect(sirO.frequency); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; sirO.connect(f); f.connect(sirenG); sirenG.connect(master); sirO.start(); sirL.start(); }
      if (kind && kind !== sirKind) { sirKind = kind; // police: slow wail; ambulance: fast wail; fire: low brassy hi-lo blasts (air-horn style)
        if (kind === 'police') { sirO.type = 'square'; sirO.frequency.value = 900; sirL.type = 'sine'; sirL.frequency.value = 0.32; sirD.gain.value = 380; }
        else if (kind === 'ambulance') { sirO.type = 'square'; sirO.frequency.value = 1000; sirL.type = 'sine'; sirL.frequency.value = 1.7; sirD.gain.value = 320; }
        else { sirO.type = 'sawtooth'; sirO.frequency.value = 280; sirL.type = 'square'; sirL.frequency.value = 0.9; sirD.gain.value = 60; } }
      sirenG.gain.setTargetAtTime(on && enabled() ? (kind === 'fire' ? 0.11 : 0.07) : 0, ctx.currentTime, 0.08); },
    dispose() { globalThis.removeEventListener?.('pointerdown', onGesture); globalThis.removeEventListener?.('keydown', onGesture); try { void ctx?.close(); } catch {} },
  };
}
