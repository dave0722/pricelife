/**
 * First-result name prompt (David, t430u). Preview shots at /workspace/screenshots/name-prompt/.
 * No live Supabase (including the service worker). Rank / percentile are labeled example data.
 */
import { test, expect, Page, Route } from '@playwright/test';
import * as fs from 'fs';
import {
  open, onboard, tid, click, setClock, NY_NOON, enablePatches, patchSave,
  playRun, press,
} from './helpers';

const OUT = '/workspace/screenshots/name-prompt';
fs.mkdirSync(OUT, { recursive: true });
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const DAY = (n: number) => {
  const t = Date.UTC(+START.slice(0, 4), +START.slice(5, 7) - 1, +START.slice(8, 10) + n);
  return new Date(t).toISOString().slice(0, 10);
};
const LADDER_DAY = DAY(0);
const LADDER_T0 = NY_NOON(+LADDER_DAY.slice(0, 4), +LADDER_DAY.slice(5, 7), +LADDER_DAY.slice(8, 10));
const DAILY_DAY = '2026-11-21'; // last Daily Run day before the Ladder launch
const DAILY_T0 = NY_NOON(2026, 11, 21);

test.use({ deviceScaleFactor: 2 });

function exampleBoard(day: string, nowMs: number) {
  // EXAMPLE DATA: #3 of 24, 87th percentile. Not live players. No public name yet.
  return {
    period: 'today', day, week: day, server_now: new Date(nowMs).toISOString(), count: 24,
    top: [{ rank: 3, name: 'Player000003', character: 'char2', points: 750, me: true }],
    me: { points: 750, rank: 3, listed: true, today_submitted: true },
    profile: { nickname: null, tag: null, character: 'char2', hidden: false },
  };
}

async function blockLive(page: Page, day: string, nowMs: number, allowClaim: { on: boolean }) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route: Route) => {
    const url = route.request().url();
    if (/\/rpc\/lb_board/i.test(url)) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(exampleBoard(day, nowMs)) });
      return;
    }
    if (/\/rpc\/lb_check_name/i.test(url)) {
      if (!allowClaim.on) { await route.abort(); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true, suggestion: null }) });
      return;
    }
    if (/\/rpc\/lb_claim_name|\/rpc\/lb_profile/i.test(url)) {
      if (!allowClaim.on) { await route.abort(); return; }
      let name = 'Tester';
      try { const body = route.request().postDataJSON() as { p_name?: string }; if (body?.p_name) name = body.p_name; } catch {}
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ nickname: name, tag: null, character: 'char2', hidden: false, name_status: 'ok' }),
      });
      return;
    }
    await route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('pricelife.lb.net', '1');
    (globalThis as any).__pricelifeNoWebShare = true;
  });
}

async function S(page: Page) {
  await page.waitForFunction(() => typeof (globalThis as any).__pricelifeLadder === 'function');
  return page.evaluate(() => (globalThis as any).__pricelifeLadder());
}
async function dragTo(page: Page, from: string, to: string) {
  const a = (await tid(page, from).boundingBox())!;
  const b = (await tid(page, to).boundingBox())!;
  const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = b.x + b.width / 2, by = b.y + b.height * 0.75;
  await page.mouse.move(ax, ay); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(ax + (bx - ax) * k / 8, ay + (by - ay) * k / 8); await page.waitForTimeout(12); }
  await page.mouse.up();
}
async function place(page: Page, order: (string | null)[]) {
  for (let i = 0; i < 6; i++) {
    const s = await S(page);
    if (order[i] == null || s.slots[i] === order[i]) continue;
    await dragTo(page, s.tray.includes(order[i]) ? `ladder-tray-${order[i]}` : `ladder-on-${s.slots.indexOf(order[i])}`, `ladder-step-${i}`);
  }
  await expect.poll(async () => (await S(page)).slots.map((x: string | null, i: number) => (order[i] == null ? '-' : x)).join('|')).toBe(order.map((x) => x ?? '-').join('|'));
}

async function playFiveOfSix(page: Page) {
  await enablePatches(page);
  await open(page, { now: LADDER_T0, fresh: true, fast: true });
  await onboard(page, 'Tester');
  await patchSave(page, `s.settings = Object.assign({}, s.settings, { reducedMotion: true });`);
  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible({ timeout: 10_000 });
  const s = await S(page);
  const A: string[] = s.ids;
  await place(page, [A[0], A[1], A[2], A[3], A[4], null]);
  await click(page, 'ladder-submit');
  await expect.poll(async () => (await S(page)).locked.filter(Boolean).length, { timeout: 8000 }).toBe(5);
  await setClock(page, LADDER_T0 + 200_000);
  // A first-game fortune bump can open the upgrade celebration before results.
  for (let i = 0; i < 6; i++) {
    const up = tid(page, 'screen-upgrade');
    const sum = tid(page, 'screen-summary');
    await expect(up.or(sum)).toBeVisible({ timeout: 10_000 });
    if (await up.isVisible()) { await press(page, 'btn-upgrade-continue'); continue; }
    break;
  }
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'summary-ladder-score')).toHaveText('5/6');
}

function inView(page: Page, id: string) {
  return (async () => {
    const box = (await tid(page, id).boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.y, id).toBeGreaterThanOrEqual(-1);
    expect(box.y + box.height, id).toBeLessThanOrEqual(vp.height + 2);
  })();
}

test('01 Daily result with first-name prompt and percentile, then after save', async ({ page }) => {
  const allowClaim = { on: false };
  await page.setViewportSize({ width: 390, height: 844 });
  await enablePatches(page);
  await blockLive(page, DAILY_DAY, DAILY_T0, allowClaim);
  await open(page, { now: DAILY_T0, fresh: true, fast: true });
  await onboard(page, 'Tester');
  await patchSave(page, `s.settings = Object.assign({}, s.settings, { reducedMotion: true });`);
  await playRun(page, 'daily', true);
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'first-name-prompt-headline')).toContainText('You beat 87% today');
  await expect(tid(page, 'btn-first-name-claim')).toBeVisible();
  await expect(tid(page, 'btn-first-name-skip')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/01-daily-guess-prompt.png` });

  allowClaim.on = true;
  await expect(tid(page, 'input-first-name')).toHaveValue('Tester');
  await click(page, 'btn-first-name-claim');
  await expect(tid(page, 'first-name-prompt')).toHaveCount(0, { timeout: 8_000 });
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/04-after-save.png` });
});

test('02 Ladder 390x844 with first-name prompt', async ({ page }) => {
  const allowClaim = { on: false };
  await page.setViewportSize({ width: 390, height: 844 });
  await blockLive(page, LADDER_DAY, LADDER_T0, allowClaim);
  await playFiveOfSix(page);
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'first-name-prompt-headline')).toContainText('You beat 87% today');
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  for (const id of ['summary-ladder-score', 'first-name-prompt', 'btn-share', 'btn-summary-continue']) await inView(page, id);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/02-ladder-390x844.png` });
});

test('03 Ladder 360x640 with first-name prompt still fits', async ({ page }) => {
  const allowClaim = { on: false };
  await page.setViewportSize({ width: 360, height: 640 });
  await blockLive(page, LADDER_DAY, LADDER_T0, allowClaim);
  await playFiveOfSix(page);
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  for (const id of ['summary-ladder-score', 'first-name-prompt', 'btn-share', 'btn-summary-continue']) await inView(page, id);
  const scroll = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="screen-summary"]');
    if (!el) return { sh: 0, ch: 0 };
    return { sh: (el as HTMLElement).scrollHeight, ch: (el as HTMLElement).clientHeight };
  });
  expect(scroll.sh, 'ladder result should not need to scroll').toBeLessThanOrEqual(scroll.ch + 2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/03-ladder-360x640.png` });
});

test.afterAll(() => {
  fs.writeFileSync(`${OUT}/EXAMPLE-DATA.txt`,
    'Preview only. Rank (#3 today) and the percentile in “You beat 87% today” come from a mocked leaderboard (24 finishes, rank 3), not live players. The name claim in 04-after-save.png is also mocked.\n');
});
