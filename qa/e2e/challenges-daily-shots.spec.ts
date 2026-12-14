// Daily Challenges rotate every New York day (David, Nov 21 12:06 AM). Today vs tomorrow at 390 wide.
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, setClock, reducedMotion } from './helpers';
import { challengesForDate } from '../../src/game/challenges';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/challenges-daily');
const TODAY = Date.UTC(2026, 10, 21, 17, 0); // Sat Nov 21 12:00 PM EST
const TOMORROW = Date.UTC(2026, 10, 22, 17, 0); // Sun Nov 22 12:00 PM EST

test('challenges change between today and tomorrow (390 wide screenshots)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-390', 'screenshots on phone-390');
  test.setTimeout(120_000);
  fs.mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { now: TODAY });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'nav-challenges');
  const a = challengesForDate('2026-11-21');
  for (let i = 0; i < 3; i++) await expect(tid(page, `challenge-slot-${i}`)).toHaveAttribute('data-challenge', a[i].id);
  await expect(tid(page, 'challenge-reset')).toHaveAttribute('aria-label', /New challenges in (11h 5\dm|12h 0\dm)/);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, '01-today-2026-11-21-390.png') });

  await setClock(page, TOMORROW);
  await page.reload();
  await click(page, 'btn-play').catch(() => {});
  if (!(await tid(page, 'screen-challenges').isVisible().catch(() => false))) await click(page, 'nav-challenges');
  const b = challengesForDate('2026-11-22');
  for (let i = 0; i < 3; i++) await expect(tid(page, `challenge-slot-${i}`)).toHaveAttribute('data-challenge', b[i].id);
  expect(a.map((c) => c.id).some((id) => b.some((c) => c.id === id))).toBe(false);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, '02-tomorrow-2026-11-22-390.png') });
});
