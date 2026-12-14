// Home sky ambience (David, Nov 21): character hover, star + city-light twinkle, plane / helicopter crossing at random
// times, one at a time. Screenshots -> screenshots/home-ambient/, a short recording -> /workspace/home-ambient.webm.
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, NY_NOON } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/home-ambient');
const T = NY_NOON(2026, 11, 21);

async function toTop(page: Page) {
  await page.waitForTimeout(700);
  await page.evaluate(() => (document.querySelector('[data-testid="map-scroll"]') as any).scrollTo({ top: 0 }));
  await page.waitForTimeout(200);
}
const crossers = (page: Page) => page.locator('[data-testid="amb-plane"], [data-testid="amb-heli"]');

/** Wait for a NEW pass (started after the map was scrolled) and until it is mid-screen, clear of the tier cards. */
async function waitMid(page: Page, kind: 'plane' | 'heli') {
  const startPasses = await page.evaluate(() => (globalThis as any).__pricelifeAmbient?.passes ?? 0);
  const el = tid(page, `amb-${kind}`);
  await expect.poll(() => page.evaluate((n) => ((globalThis as any).__pricelifeAmbient?.passes ?? 0) > n && !!document.querySelector('[data-testid^="amb-"][data-dir]'), startPasses), { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => {
    const b = await el.boundingBox();
    if (!b) return false;
    const covered = await page.evaluate((p) => [...document.querySelectorAll('[data-testid^="milestone-"]')].some((c) => {
      const r = c.getBoundingClientRect();
      return p.x < r.right && p.x + p.w > r.left && p.y < r.bottom && p.y + p.h > r.top;
    }), { x: b.x, y: b.y, w: b.width, h: b.height });
    return b.x > 150 && b.x < 290 && !covered;
  }, { timeout: 30_000, intervals: [60] }).toBe(true);
}

async function setup(page: Page, flag: string) {
  await open(page, { now: T, fresh: true });
  await page.evaluate((f) => localStorage.setItem('pricelife.ambient', f), flag);
  await onboard(page, 'David', 'char1');
  await toTop(page);
}

test('home: character hovers like Challenges; stars and city lights twinkle; one crosser at a time', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-390', 'visual check is on the phone-390 project');
  test.setTimeout(180_000);
  fs.mkdirSync(OUT, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await setup(page, 'fast');

  // hover = the Challenges keyframes (2.3 s ease-in-out alternate, infinite)
  const bob = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('[data-testid="map-vehicle-bob"]')!); return { n: cs.animationName, d: cs.animationDuration, e: cs.animationTimingFunction, i: cs.animationIterationCount }; });
  expect(bob).toEqual({ n: 'pl-challenges-bob', d: '2.3s', e: 'ease-in-out', i: 'infinite' });

  // twinkles are staggered (different durations / phases), decorative and untouchable
  const tw = await page.evaluate(() => {
    const dots = [...document.querySelectorAll('[data-testid="amb-header-stars"] > div, [data-testid="amb-city"] > div')] as HTMLElement[];
    const cs = dots.map((d) => getComputedStyle(d));
    return { n: dots.length, names: [...new Set(cs.map((c) => c.animationName))], durs: new Set(cs.map((c) => c.animationDuration)).size, delays: new Set(cs.map((c) => c.animationDelay)).size };
  });
  expect(tw.n).toBeGreaterThan(80);
  expect(tw.names).toEqual(expect.arrayContaining(['pl-amb-tw-a', 'pl-amb-win-off', 'pl-amb-win-on', 'pl-amb-blink']));
  expect(tw.durs).toBeGreaterThan(40);
  expect(tw.delays).toBeGreaterThan(40);
  for (const id of ['amb-header-stars', 'amb-city', 'amb-traffic']) {
    expect(await tid(page, id).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  }

  // never two crossers at once, across a couple of passes
  let seen = new Set<string>();
  for (let i = 0; i < 90; i++) {
    const n = await crossers(page).count();
    expect(n).toBeLessThanOrEqual(1);
    if (n) seen.add((await crossers(page).first().getAttribute('data-testid'))!);
    await page.waitForTimeout(150);
  }
  expect(seen.size).toBeGreaterThanOrEqual(1);
  const dbg = await page.evaluate(() => (globalThis as any).__pricelifeAmbient);
  expect(dbg.passes).toBeGreaterThanOrEqual(1);

  // the buttons still work with ambience on (pointer-events none)
  await expect(tid(page, 'btn-daily')).toBeEnabled();

  // tab hidden -> paused
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(tid(page, 'amb-city')).toHaveAttribute('data-amb-paused', '1');
  expect(await tid(page, 'amb-city').locator('div').first().evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('paused');
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(tid(page, 'amb-city')).toHaveAttribute('data-amb-paused', '0');

  // prefers-reduced-motion -> static sky, no crossers, no hover
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(tid(page, 'amb-traffic')).toHaveCount(0);
  const still = await page.evaluate(() => [...document.querySelectorAll('[data-testid="amb-city"] > div, [data-testid="map-vehicle-bob"]')].every((d) => getComputedStyle(d).animationName === 'none'));
  expect(still).toBe(true);
  expect(errors).toEqual([]);
});

test('home ambience screenshots + recording', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'visual check is on the phone-390 project');
  test.setTimeout(240_000);
  fs.mkdirSync(OUT, { recursive: true });
  for (const kind of ['plane', 'heli'] as const) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
    const page = await ctx.newPage();
    await setup(page, kind);
    await waitMid(page, kind);
    await page.screenshot({ path: path.join(OUT, `01-home-${kind}.png`.replace('01-home-heli', '02-home-heli')) });
    await ctx.close();
  }
  // close-up: header stars + skyline window lights + beacons (3x)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark', baseURL: info.project.use.baseURL });
    const page = await ctx.newPage();
    await setup(page, '');
    await page.waitForTimeout(1500);
    const city = await tid(page, 'amb-city').boundingBox();
    await page.screenshot({ path: path.join(OUT, '03-closeup-lights-stars.png'), clip: { x: 0, y: 0, width: 390, height: Math.min(844, city!.y + city!.height + 10) } });
    await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(OUT, '04-closeup-lights-stars-later.png'), clip: { x: 0, y: 0, width: 390, height: Math.min(844, city!.y + city!.height + 10) } });
    await ctx.close();
  }
  // ~15 s recording with the debug flag (crossers come sooner and cross quicker)
  {
    const dir = path.join(__dirname, '../../test-results/home-ambient-video');
    fs.rmSync(dir, { recursive: true, force: true });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', baseURL: info.project.use.baseURL, recordVideo: { dir, size: { width: 390, height: 844 } } });
    const page = await ctx.newPage();
    // default Home view first (character hovering, header stars, a crosser under the header), then scroll up to the city
    await open(page, { now: T, fresh: true });
    await page.evaluate(() => localStorage.setItem('pricelife.ambient', 'fast'));
    await onboard(page, 'David', 'char1');
    await page.waitForTimeout(7_500);
    await page.evaluate(() => (document.querySelector('[data-testid="map-scroll"]') as any).scrollTo({ top: 0, behavior: 'smooth' }));
    await page.waitForTimeout(10_000);
    const video = page.video();
    await ctx.close();
    const src = await video!.path();
    fs.copyFileSync(src, '/workspace/home-ambient-raw.webm');
  }
});

test('helicopter close-up: longer main rotor, centred on the mast', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'visual check is on the phone-390 project');
  test.setTimeout(120_000);
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 4, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await setup(page, 'heli');
  await waitMid(page, 'heli');
  // freeze the scene with the rotor at full span (scaleX 1) so its length is clear
  const geo = await page.evaluate(() => {
    for (const a of document.getAnimations()) { a.pause(); if ((a as any).animationName === 'pl-amb-rotor') a.currentTime = 0; }
    const heli = document.querySelector('[data-testid="amb-heli"]')!;
    const rotor = [...heli.querySelectorAll('div')].find((d) => getComputedStyle(d).animationName === 'pl-amb-rotor')!;
    const r = rotor.getBoundingClientRect(), h = heli.getBoundingClientRect();
    return { rotorW: r.width, rotorMid: r.left + r.width / 2, heli: { x: h.x, y: h.y, w: h.width, h: h.height }, dir: heli.getAttribute('data-dir') };
  });
  expect(geo.rotorW).toBeGreaterThanOrEqual(39);
  // mast sits at x=23 of the 36px art (mirrored when flying right-to-left)
  const mast = geo.dir === 'rtl' ? geo.heli.x + geo.heli.w - 23 : geo.heli.x + 23;
  expect(Math.abs(geo.rotorMid - mast)).toBeLessThan(1);
  await page.screenshot({ path: path.join(OUT, '05-heli-rotor-longer.png'), clip: { x: geo.heli.x - 34, y: geo.heli.y - 18, width: geo.heli.w + 68, height: geo.heli.h + 34 } });
  await ctx.close();
});
