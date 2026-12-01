import { newDriveWall, tickDriveWall, driveWallDue, driveWallMs, DRIVE_GRACE_MS, DRIVE_WALL_SLACK_MS, DRIVE_PHASE_MS, BOOST_DRIVE_MS } from '../../src/road/coins';

// the scene's wall-clock failsafe must never end a drive before its real length, at any frame rate
const run = (fps: number, phaseMs: (t: number) => number, t0 = 5000, pausedAt?: [number, number]) => {
  const w = newDriveWall(); const step = 1000 / fps;
  for (let t = 0; t < 60000; t += step) {
    const paused = !!pausedAt && t >= pausedAt[0] && t < pausedAt[1];
    tickDriveWall(w, t0 + t, paused);
    if (driveWallDue(w, phaseMs(driveWallMs(w)))) return t;
  }
  return Infinity;
};

test('never fires before drive + grace + 2.5 s (10 s drive), at 60, 10, 2 and 1 fps', () => {
  const min = DRIVE_PHASE_MS + DRIVE_GRACE_MS + DRIVE_WALL_SLACK_MS;
  for (const fps of [60, 10, 2, 1]) { const t = run(fps, () => DRIVE_PHASE_MS); expect(t).toBeGreaterThan(min); expect(t).toBeLessThan(min + 1000 / fps + 1); }
});
test('the boost coin stretches the failsafe to the 20 s drive', () => {
  const t = run(1, (ms) => (ms > 3000 ? BOOST_DRIVE_MS : DRIVE_PHASE_MS));
  expect(BOOST_DRIVE_MS).toBe(20000); expect(t).toBeGreaterThan(BOOST_DRIVE_MS + DRIVE_GRACE_MS + DRIVE_WALL_SLACK_MS);
});
test('starts on the first drive frame, not when created; pauses and stalls do not count', () => {
  const w = newDriveWall(); expect(driveWallMs(w)).toBe(0);
  tickDriveWall(w, 100000, false); expect(driveWallMs(w)).toBe(0); // first frame stamps the start
  tickDriveWall(w, 130000, false); // a 30 s gap (tab hidden): only 1 s counts
  expect(driveWallMs(w)).toBe(1000); expect(driveWallDue(w, DRIVE_PHASE_MS)).toBe(false);
  const paused = run(60, () => DRIVE_PHASE_MS, 0, [1000, 6000]);
  expect(paused).toBeGreaterThan(DRIVE_PHASE_MS + DRIVE_GRACE_MS + DRIVE_WALL_SLACK_MS + 5000 - 20);
});
