/**
 * t947u crash effects: ONE pooled particle system (fixed-size typed arrays, no per-frame allocation) for sparks, glass
 * fragments and debris, plus a second pooled system for engine smoke. Positions are world space; gravity + drag + ground.
 */
import * as THREE from 'three';
export type FxKind = 'spark' | 'glass' | 'debris';
const COL: Record<FxKind, [number, number, number]> = { spark: [1, 0.62, 0.18], glass: [0.82, 0.92, 1], debris: [0.22, 0.22, 0.24] };
export interface CrashFx { burst(kind: FxKind, x: number, y: number, z: number, nx: number, nz: number, n: number, speed: number): void; smoke(x: number, y: number, z: number, k: number, dt: number): void; tick(dt: number, groundY: number): void; dispose(): void; active(): number }
function dotTex(soft: boolean) { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!; const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(soft ? 0.25 : 0.5, soft ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); }
export function createCrashFx(scene: THREE.Scene): CrashFx {
  const N = 192, S = 48; // particles, smoke puffs
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), col = new Float32Array(N * 3), life = new Float32Array(N), kind = new Uint8Array(N); let head = 0, live = 0;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const tex = dotTex(false); const m = new THREE.PointsMaterial({ size: 0.11, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
  const sp = new Float32Array(S * 3), sv = new Float32Array(S * 3), sl = new Float32Array(S), sc = new Float32Array(S * 3); let sh = 0, sAcc = 0;
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3).setUsage(THREE.DynamicDrawUsage));
  const stex = dotTex(true); const smat = new THREE.PointsMaterial({ size: 1.3, map: stex, vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, sizeAttenuation: true });
  const spts = new THREE.Points(sg, smat); spts.frustumCulled = false; scene.add(spts);
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -1e4; for (let i = 0; i < S; i++) sp[i * 3 + 1] = -1e4;
  let rs = 12345; const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  return {
    burst(k, x, y, z, nx, nz, n, speed) { const c = COL[k]; const kk = k === 'spark' ? 0 : k === 'glass' ? 1 : 2;
      for (let j = 0; j < n; j++) { const i = head; head = (head + 1) % N; const a = Math.atan2(nz, nx) + (rnd() - 0.5) * 2.2, s = speed * (0.35 + rnd() * 0.9);
        pos[i * 3] = x + (rnd() - 0.5) * 0.3; pos[i * 3 + 1] = y + (rnd() - 0.5) * 0.3; pos[i * 3 + 2] = z + (rnd() - 0.5) * 0.3;
        vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = (k === 'spark' ? 1.5 : 2.5) + rnd() * 3; vel[i * 3 + 2] = Math.sin(a) * s;
        life[i] = k === 'spark' ? 0.35 + rnd() * 0.35 : 1.2 + rnd() * 1.2; kind[i] = kk; col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; } },
    smoke(x, y, z, k, dt) { if (k <= 0) return; sAcc += dt * (2 + 6 * k); while (sAcc >= 1) { sAcc -= 1; const i = sh; sh = (sh + 1) % S; sp[i * 3] = x + (rnd() - 0.5) * 0.4; sp[i * 3 + 1] = y; sp[i * 3 + 2] = z + (rnd() - 0.5) * 0.4; sv[i * 3] = (rnd() - 0.5) * 0.5; sv[i * 3 + 1] = 0.9 + rnd() * 0.8; sv[i * 3 + 2] = (rnd() - 0.5) * 0.5; sl[i] = 2.2; const gk = 0.78 - 0.22 * k; sc[i * 3] = sc[i * 3 + 1] = sc[i * 3 + 2] = gk; } },
    tick(dt, gy) { live = 0;
      for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; life[i] -= dt; const ix = i * 3; if (life[i] <= 0) { pos[ix + 1] = -1e4; continue; } live++;
        const drag = kind[i] === 0 ? 1.2 : 0.4; vel[ix + 1] -= 9.8 * dt; vel[ix] *= 1 - drag * dt; vel[ix + 2] *= 1 - drag * dt; pos[ix] += vel[ix] * dt; pos[ix + 1] += vel[ix + 1] * dt; pos[ix + 2] += vel[ix + 2] * dt;
        if (pos[ix + 1] < gy + 0.03) { pos[ix + 1] = gy + 0.03; vel[ix + 1] *= -0.25; vel[ix] *= 0.5; vel[ix + 2] *= 0.5; }
        if (kind[i] === 0) { const f = Math.min(1, life[i] * 3); col[ix] = f; col[ix + 1] = 0.62 * f; col[ix + 2] = 0.18 * f; } }
      for (let i = 0; i < S; i++) { if (sl[i] <= 0) continue; sl[i] -= dt; const ix = i * 3; if (sl[i] <= 0) { sp[ix + 1] = -1e4; continue; } live++; sp[ix] += sv[ix] * dt; sp[ix + 1] += sv[ix + 1] * dt; sp[ix + 2] += sv[ix + 2] * dt; sv[ix + 1] *= 1 - 0.3 * dt; }
      (g.attributes.position as THREE.BufferAttribute).needsUpdate = true; (g.attributes.color as THREE.BufferAttribute).needsUpdate = true; (sg.attributes.position as THREE.BufferAttribute).needsUpdate = true; (sg.attributes.color as THREE.BufferAttribute).needsUpdate = true; pts.visible = spts.visible = live > 0; },
    dispose() { scene.remove(pts, spts); g.dispose(); sg.dispose(); m.dispose(); smat.dispose(); tex.dispose(); stex.dispose(); },
    active: () => live,
  };
}
