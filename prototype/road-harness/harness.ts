import { createRoadScene } from '../../src/road/scene';
const q = new URLSearchParams(location.search);
if (q.get("yaw")) (globalThis as any).__roadYaw = Number(q.get("yaw"));
if (q.get("cam")) (globalThis as any).__roadCam = JSON.parse(q.get("cam")!);
if (q.get("pose")) (globalThis as any).__poseOverride = JSON.parse(q.get("pose")!);
(async () => {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const still = q.has('still');
  const thumb = q.has('thumb');
  const s = await createRoadScene({ canvas, base: '/public/road/', still, thumb, fpsCap: Number(q.get('cap') || 60), hd: q.has('hd'), maxDpr: Number(q.get('dpr') || 2) });
  (window as any).road = s;
  if (q.get('band')) { const [t, b] = q.get('band')!.split(',').map(Number); s.setBand(t, b); }
  else if (thumb) s.setBand(0.08, 0.92);
  if (!thumb) await s.setZone(q.get('zone') || 'road-town', true);
  await s.setVehicle((q.get('mode') || 'sports') as any, { gold: q.has('gold') });
  s.setView((q.get('view') || (thumb ? 'garage' : 'chase')) as any);
  const sp = Number(q.get('speed') || 0); s.setSpeedNow(sp); s.setBoost(Number(q.get('boost') || 0));
  if (q.get('rush')) s.setRush(Number(q.get('rush')));
  if (still) s.step(Number(q.get('steps') || 20));
  console.error("STATS " + JSON.stringify(s.stats()));
  (window as any).__ready = true;
})().catch((e) => { console.error(e); (window as any).__err = String(e && e.stack || e); });
