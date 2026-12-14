// Home, Profile and Journey must show the same fortune, milestone and ride (David, Nov 20 4:39 PM).
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, gtext, enablePatches, patchSave, NY_NOON } from './helpers';
import { TRAVEL_MODES } from '../../src/game/tiers';
import { formatShort } from '../../src/game/format';
const rideAt = (mode: string) => formatShort(TRAVEL_MODES.find((m) => m.mode === mode)!.threshold);

const T = NY_NOON(2026, 11, 26);
const DIR = 'screenshots/status-match';

const CASES = [
  {
    id: 'fresh',
    patch: null as string | null,
    fortune: 0,
    coins: '0',
    coinsLabel: '$0',
    tier: 'Broke',
    ride: 'On foot',
    nextRide: new RegExp(`Skateboard at ${rideAt('skate').replace('$', '\\$')}`),
  },
  {
    id: 'mid',
    // 21,850 = David's live-save fortune; highestTierSeen left at 0 so hydrate must lift it.
    patch: `s.fortune = 21850; s.stats.dailyPoints = 12000; s.stats.outfitFloor = 1; s.highestTierSeen = 0; s.pendingUpgrade = null; s.run = null; s.daily.streak = 2; s.daily.lastDate = '2026-11-26'; s.daily.bestStreak = 2;`,
    fortune: 21850,
    coins: '21,850',
    coinsLabel: '$21,850',
    tier: 'Starter',
    ride: 'Bicycle',
    nextRide: new RegExp(`Moped scooter at ${rideAt('moped').replace('$', '\\$')}`),
  },
  {
    id: 'high',
    patch: `s.fortune = 2400000000; s.stats.dailyPoints = 90000; s.stats.outfitFloor = 3; s.highestTierSeen = 5; s.pendingUpgrade = null; s.run = null;`,
    fortune: 2_400_000_000,
    coins: '2.4B',
    coinsLabel: '$2.4B',
    tier: 'Billionaire',
    ride: 'Private jet',
    nextRide: new RegExp(`Rocket ship at ${rideAt('rocket').replace('$', '\\$')}`),
  },
];

test('Home, Profile and Journey share one status for a fresh, mid and high player', async ({ page }, info) => {
  test.setTimeout(180_000);
  await enablePatches(page);
  await open(page, { now: T, fresh: true });
  await onboard(page, 'David', 'char1');

  for (const c of CASES) {
    if (c.patch) await patchSave(page, c.patch);
    await expect(tid(page, 'screen-map')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (globalThis as any).__pricelifeRoad?.fortune)).toBe(c.fortune);
    const road = await page.evaluate(() => (globalThis as any).__pricelifeRoad);
    expect(road.tierName).toBe(c.tier);
    expect(road.ride).toBe(c.ride);
    expect(road.coins).toBe(c.coins);
    expect((await tid(page, 'fortune').innerText()).trim()).toBe(c.coinsLabel); // header shows $ (David, Nov 21 8:02 PM)
    await expect(tid(page, 'map-vehicle')).toHaveAttribute('aria-label', c.ride);
    await expect(page.locator('[data-testid="map-character"]')).toHaveCount(0);
    if (c.id === 'fresh') {
      expect(road.mode).toBe('walk');
      expect(await tid(page, 'map-vehicle').getAttribute('aria-label')).not.toMatch(/bicycle/i);
    }
    if (info.project.name === 'phone-390') {
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${DIR}/${c.id}-home.png` });
    }

    await click(page, 'btn-menu');
    await expect(tid(page, 'screen-profile')).toBeVisible();
    expect(await gtext(page, 'profile-fortune')).toBe(c.coinsLabel);
    expect(await gtext(page, 'profile-ride-name')).toBe(c.ride);
    await expect(tid(page, 'profile-next-ride')).toHaveText(c.nextRide);
    expect(await gtext(page, 'record-top-tier')).toMatch(new RegExp(c.tier));
    if (info.project.name === 'phone-390') {
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${DIR}/${c.id}-profile.png` });
    }
    await click(page, 'btn-back');
    await expect(tid(page, 'screen-map')).toBeVisible();

    await click(page, 'nav-journey');
    await expect(tid(page, 'screen-journey')).toBeVisible();
    const jf = (await gtext(page, 'journey-fortune')).replace(/[$,]/g, '');
    expect(Number(jf)).toBe(c.fortune);
    await expect(tid(page, 'journey-ride')).toContainText(`Riding: ${c.ride}`);
    await expect(tid(page, `journey-tier-${c.tier.toLowerCase()}`)).toBeVisible();
    await click(page, 'nav-home');
    await expect(tid(page, 'screen-map')).toBeVisible();
  }
});
