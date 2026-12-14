/**
 * SHOWDOWN E2E: two REAL browser contexts (390x844 host, 360x640 guest) play a full, real 2-minute match against the
 * real Supabase project. Nothing is mocked or simulated: both players are real clients of the production backend.
 * Also covers: invite link with first-launch onboarding, live opponent progress, offline banner + recovery,
 * reload/rejoin mid-match, no scrolling during play at 360x640, result + stats on both sides, match history, and a
 * third person opening a used link.
 * Run: E2E_PORT=8097 npx playwright test showdown --project=phone-390 --workers=1
 */
import { test, expect, Page, Browser } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { tid, click, trackErrors } from './helpers';

// the TEST knows every price (supabase/showdown-pool.json); the app's catalog ships none
const POOL: Record<string, { price: number }> = Object.fromEntries(
  JSON.parse(fs.readFileSync(path.join(__dirname, '../../supabase/showdown-pool.json'), 'utf8')).items.map((i: any) => [i.id, i]),
);
import { formatMoney } from '../../src/game/format';
// Disabled (David, Nov 22 2026): this spec played against the LIVE project. E2E builds can no longer reach live
// (src/showdown/config.ts, qa/e2e-guard.ts); the local equivalent is showdown-hol-local.spec.ts.
test.skip(true, 'live-backend spec: e2e never reaches live');

const DIR = process.env.SD_DIR || 'screenshots/showdown';
fs.mkdirSync(DIR, { recursive: true });
const shot = (p: Page, name: string) => p.screenshot({ path: `${DIR}/${name}.png` });
/** Drag from the left edge (same gesture as qa/e2e/nav.spec.ts). */
async function edgeSwipe(page: Page, frac = 0.8) {
  const left = await page.evaluate(() => document.querySelector('[data-testid="swipe-host"]')?.getBoundingClientRect().left ?? 0);
  const w = (await page.evaluate(() => innerWidth)) - left; const y = Math.round((await page.evaluate(() => innerHeight)) * 0.45);
  await page.mouse.move(left + 4, y); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(left + 4 + (w * frac * i) / 12, y + i * 0.5); await page.waitForTimeout(12); }
  await page.mouse.up(); await page.waitForTimeout(400);
}
const PHONE = { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', isMobile: true, hasTouch: true };

const CAP = process.env.SD_CAPTURE || ''; // e.g. marketing/showdown-capture: record both players' screens (promo footage)
async function ctx(browser: Browser, w: number, h: number) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, ...PHONE, ...(CAP ? { recordVideo: { dir: `${CAP}/raw`, size: { width: w * 2, height: h * 2 } } } : {}) });
  await c.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
  return c;
}
async function onboardHere(page: Page, name: string, char: string) {
  await page.evaluate(([id, nick]) => {
    const w = window as any;
    if (typeof w.__pricelifeOnboard !== 'function') throw new Error('no __pricelifeOnboard');
    w.__pricelifeOnboard(id, nick);
  }, [char, name] as const);
  await expect(tid(page, 'screen-map')).toBeVisible();
}
const num = async (page: Page, id: string) => Number(((await tid(page, id).innerText()).match(/\d+/) ?? ['0'])[0]);
const stats = async (page: Page, side: string) => ({ answered: await num(page, side + '-answered'), score: await num(page, side + '-score') });

/** Keep answering while the clock runs. 'perfect' taps the real price (the TEST knows the catalog), 'mixed' taps right on every 3rd item. */
async function play(page: Page, mode: 'perfect' | 'mixed', untilMs: number, log: { n: number; seen: Map<string, string> }, maxN = 10) {
  let last = '';
  while (Date.now() < untilMs && log.n < maxN) {
    if (await tid(page, 'sd-all-done').isVisible().catch(() => false)) break;
    const img = page.locator('[data-testid^="sd-item-"]').first();
    const vis = await img.isVisible().catch(() => false);
    if (!vis) { await page.waitForTimeout(150); continue; }
    const q = await tid(page, 'sd-qnum').innerText().catch(() => '');
    const b0 = tid(page, 'sd-choice-0');
    if (q === last || (await b0.getAttribute('aria-disabled').catch(() => 'true')) === 'true') { await page.waitForTimeout(120); continue; }
    const id = (await img.getAttribute('data-testid'))!.replace('sd-item-', '');
    log.seen.set(q, id); // item number -> item shown
    const price = POOL[id].price;
    const labels = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => tid(page, `sd-choice-${i}`).getAttribute('aria-label')));
    const right = labels.indexOf(formatMoney(price));
    expect(right, `real price of ${id} is one of the 6 options`).toBeGreaterThanOrEqual(0);
    if (log.n === 0) { // David's exact prompt; no price anywhere on the item before answering
      await expect(tid(page, 'sd-prompt')).toHaveText("What's the average price of this item?");
      for (const t of ['sd-name', 'sd-prompt']) expect(await tid(page, t).innerText().catch(() => '')).not.toMatch(/\$\s?\d/);
      await expect(tid(page, 'sd-reveal-price')).toHaveCount(0);
    }
    const wrong = (right + 1) % 6;
    const choice = mode === 'perfect' || log.n % 3 === 0 ? right : wrong;
    await tid(page, `sd-choice-${choice}`).click({ force: true, timeout: 2000 }).catch(() => {});
    if (log.n === 0) await expect(tid(page, 'sd-reveal-price')).toHaveText(`Avg retail price: ${formatMoney(price)}`, { timeout: 2000 });
    last = q; log.n++;
    await page.waitForTimeout(300);
  }
}

test('real 1v1 Showdown between two browsers: invite -> lobby -> live 10-item match -> result -> history', async ({ browser }) => {
  test.setTimeout(480_000);
  const hc = await ctx(browser, 390, 844), gc = await ctx(browser, 360, 640);
  const host = await hc.newPage(), guest = await gc.newPage();
  const hErr = trackErrors(host), gErr = trackErrors(guest);

  // HOST: onboard, home -> Showdown -> Challenge a Friend
  await host.goto('/');
  await click(host, 'btn-play');
  await onboardHere(host, 'Dave', 'char1');
  await expect(tid(host, 'screen-map')).toBeVisible();
  await click(host, 'nav-showdown');
  await expect(tid(host, 'screen-showdown')).toBeVisible();
  await expect(tid(host, 'sd-history-empty')).toBeVisible({ timeout: 20_000 });
  await click(host, 'sd-create');
  await expect(tid(host, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  const code = (await tid(host, 'sd-code').getAttribute('aria-label'))!;
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await expect(tid(host, 'sd-link')).toContainText(`?vs=${code}`);
  await expect(tid(host, 'sd-seat-waiting')).toBeVisible();
  // copy button puts the full invite link on the clipboard
  await hc.grantPermissions(['clipboard-read', 'clipboard-write']);
  await click(host, 'sd-copy');
  expect(await host.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`^http://localhost:\\d+/\\?vs=${code}$`));
  await shot(host, '01-lobby-invite-390');

  // GUEST: opens the invite link on a fresh phone -> first-launch character + name -> invite card
  await guest.goto(`/?vs=${code.toLowerCase()}`);
  await onboardHere(guest, 'Sam', 'char5');
  await expect(tid(guest, 'screen-sd-invite')).toBeVisible({ timeout: 20_000 });
  await expect(tid(guest, 'sd-invite-headline')).toHaveText('Dave challenges you!', { timeout: 20_000 });
  expect(await guest.evaluate(() => location.search)).toBe(''); // query stripped so a reload doesn't re-trigger
  await shot(guest, '02-invite-360');
  await click(guest, 'sd-accept');
  await expect(tid(guest, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  await expect(tid(guest, 'sd-seat-opp')).toContainText('Dave');
  // host sees the guest arrive in real time
  await expect(tid(host, 'sd-seat-opp')).toContainText('Sam', { timeout: 10_000 });
  await expect(tid(host, 'sd-seat-opp-portrait-online')).toHaveAttribute('aria-label', 'online', { timeout: 15_000 });
  await click(host, 'sd-ready');
  await expect(tid(guest, 'sd-seat-opp-ready')).toHaveText('✓ READY', { timeout: 10_000 });
  await shot(guest, '03-lobby-opponent-ready-360');
  await shot(host, '03-lobby-waiting-ready-390');

  // a THIRD person opening the used link is turned away
  const xc = await ctx(browser, 390, 844); const x = await xc.newPage();
  await x.goto(`/?vs=${code}`);
  await onboardHere(x, 'Lurker', 'char3');
  await expect(tid(x, 'sd-invite-error')).toHaveText(/already has two players/, { timeout: 20_000 });
  await shot(x, '09-used-link-third-person-390');
  await xc.close();

  // both ready -> shared 5 s countdown -> live
  await click(guest, 'sd-ready');
  await expect(tid(host, 'screen-sd-play')).toBeVisible({ timeout: 15_000 });
  await expect(tid(guest, 'screen-sd-play')).toBeVisible({ timeout: 15_000 });
  await expect(tid(guest, 'sd-countdown')).toBeVisible();
  await shot(guest, '04-countdown-360');
  // both see the same first item
  await expect(host.locator('[data-testid^="sd-item-"]').first()).toBeVisible({ timeout: 15_000 });
  await expect(guest.locator('[data-testid^="sd-item-"]').first()).toBeVisible({ timeout: 15_000 });
  const firstH = await host.locator('[data-testid^="sd-item-"]').first().getAttribute('data-testid');
  const firstG = await guest.locator('[data-testid^="sd-item-"]').first().getAttribute('data-testid');
  expect(firstH).toBe(firstG);
  const optsH = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => tid(host, `sd-choice-${i}`).getAttribute('aria-label')));
  const optsG = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => tid(guest, `sd-choice-${i}`).getAttribute('aria-label')));
  expect(optsH).toEqual(optsG);
  const t0 = Date.now();
  // no scrolling during play at 360x640; all 6 buttons fully on screen and >= 44 px tall
  const fit = await guest.evaluate(() => ({ sh: document.scrollingElement!.scrollHeight, ih: innerHeight }));
  expect(fit.sh).toBeLessThanOrEqual(fit.ih + 1);
  for (let i = 0; i < 6; i++) { const b = (await tid(guest, `sd-choice-${i}`).boundingBox())!; expect(b.y + b.height).toBeLessThanOrEqual(640); expect(b.height).toBeGreaterThanOrEqual(44); }

  const hl = { n: 0, seen: new Map<string, string>() }, gl = { n: 0, seen: new Map<string, string>() };
  // phase 1: 3 items each
  await Promise.all([play(host, 'perfect', t0 + 40_000, hl, 3), play(guest, 'mixed', t0 + 40_000, gl, 3)]);
  // live opponent progress: each side shows the other's numbers as "n/10"
  await expect.poll(async () => (await stats(host, 'sd-opp')).answered, { timeout: 8000 }).toBe(3);
  await expect.poll(async () => (await stats(guest, 'sd-opp')).answered, { timeout: 8000 }).toBe(3);
  await expect(tid(host, 'sd-me-answered')).toHaveText('3/10');
  await expect(tid(host, 'sd-qnum')).toHaveText('ITEM 4/10');
  await shot(host, '05-midmatch-390');
  await shot(guest, '05-midmatch-360');
  // offline blip on the guest: banner shows, then recovers
  await gc.setOffline(true);
  await expect(tid(guest, 'sd-offline')).toBeVisible({ timeout: 10_000 });
  await shot(guest, '06-offline-360');
  await gc.setOffline(false);
  await expect(tid(guest, 'sd-offline')).toHaveCount(0, { timeout: 15_000 });
  // guest reloads mid-match and rejoins from Showdown > history (the clock kept running server-side)
  const before = await num(guest, 'sd-me-score');
  const beforeAns = (await stats(guest, 'sd-me')).answered;
  await guest.reload();
  await expect(tid(guest, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
  await click(guest, 'btn-play');
  await click(guest, 'nav-showdown');
  await click(guest, `sd-hist-${code}`);
  await expect(tid(guest, 'screen-sd-play')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => num(guest, 'sd-me-score'), { timeout: 10_000 }).toBe(before);
  expect((await stats(guest, 'sd-me')).answered).toBe(beforeAns);
  // no way out of a live match: no on-screen back, edge swipe and browser back are blocked
  await expect(tid(host, 'sd-play-back')).toHaveCount(0);
  const itemBefore = await host.locator('[data-testid^="sd-item-"]').first().getAttribute('data-testid');
  await edgeSwipe(host);
  await expect(tid(host, 'screen-sd-play')).toBeVisible();
  await host.evaluate(() => history.back());
  await host.waitForTimeout(600);
  await expect(tid(host, 'screen-sd-play')).toBeVisible();
  expect(await host.locator('[data-testid^="sd-item-"]').first().getAttribute('data-testid')).toBe(itemBefore);
  // phase 2: the host finishes all 10 -> done for them, waiting on the guest (the match isn't over yet)
  const endsAt = t0 + 120_000;
  await expect(tid(host, 'sd-clock-normal')).toBeVisible();
  await play(host, 'perfect', endsAt - 20_000, hl, 10);
  await expect(tid(host, 'sd-all-done')).toBeVisible({ timeout: 10_000 });
  await expect(tid(host, 'sd-me-answered')).toHaveText('10/10');
  await expect(tid(host, 'sd-done-score')).toHaveText('1000 pts');
  await expect(tid(guest, 'sd-opp-answered')).toHaveText('10/10', { timeout: 10_000 });
  await expect(tid(guest, 'screen-sd-play')).toBeVisible();
  await shot(host, '12-host-done-waiting-390');
  // the guest dawdles until 9 s are left -> both big clocks turn neon red
  await guest.waitForTimeout(Math.max(0, endsAt - 9_000 - Date.now()));
  await expect(tid(host, 'sd-clock-urgent')).toBeVisible({ timeout: 5000 });
  await expect(tid(guest, 'sd-clock-urgent')).toBeVisible({ timeout: 5000 });
  expect(await tid(guest, 'sd-clock').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 45, 85)');
  const ck = (await tid(guest, 'sd-clock').boundingBox())!;
  expect(ck.height).toBeGreaterThanOrEqual(36); // bigger than the Daily Run timer digits
  expect(ck.x + ck.width).toBeLessThanOrEqual(360);
  // header lines (points / "n/10") fit on the 360-wide phone, including the host's 4-digit score
  for (const side of ['sd-opp', 'sd-me']) for (const part of ['-answered', '-score']) {
    const fits = await tid(guest, side + part).evaluate((e) => { const line = e.parentElement!; return line.scrollWidth <= line.clientWidth + 1; });
    expect(fits, side + part + ' line fits').toBe(true);
  }
  await shot(host, '11-red-timer-390');
  await shot(guest, '11-red-timer-360');
  // the guest answers what it can in the last seconds; whatever is left counts as timeouts
  await play(guest, 'mixed', endsAt + 500, gl, 10);
  await expect(tid(host, 'screen-sd-result')).toBeVisible({ timeout: 25_000 });
  await expect(tid(guest, 'screen-sd-result')).toBeVisible({ timeout: 25_000 });
  await expect(tid(host, 'sd-outcome')).toHaveText('You Win!');
  await expect(tid(guest, 'sd-outcome')).toHaveText('You Lose');
  await expect(tid(guest, 'sd-winner')).toHaveText('Winner: Dave');
  // both screens agree on every stat
  for (const s of ['score', 'correct', 'answered', 'timeouts', 'accuracy']) {
    expect(await tid(host, `sd-stat-${s}-me`).innerText()).toBe(await tid(guest, `sd-stat-${s}-opp`).innerText());
    expect(await tid(host, `sd-stat-${s}-opp`).innerText()).toBe(await tid(guest, `sd-stat-${s}-me`).innerText());
  }
  expect(await tid(host, 'sd-stat-score-me').innerText()).toBe('1000');
  expect(await tid(host, 'sd-stat-correct-me').innerText()).toBe('10/10');
  expect(await tid(host, 'sd-stat-accuracy-me').innerText()).toBe('100%');
  const gAns = await num(guest, 'sd-stat-answered-me');
  expect(gAns).toBeLessThan(10);
  expect(await num(guest, 'sd-stat-timeouts-me')).toBe(10 - gAns); // unanswered = timeouts
  // NO repeats: the host's 10 items were all different, and both players saw the same item at the same number
  expect(hl.seen.size).toBe(10);
  for (const l of [hl, gl]) { const ids = [...l.seen.values()]; expect(new Set(ids).size).toBe(ids.length); }
  for (const [q, id] of gl.seen) if (hl.seen.has(q)) expect(hl.seen.get(q)).toBe(id);
  await shot(host, '07-result-390');
  await shot(guest, '07-result-360');
  // match history on both
  await click(host, 'sd-to-history');
  await click(guest, 'sd-to-history');
  await expect(tid(host, `sd-hist-${code}`)).toContainText('vs Sam', { timeout: 15_000 });
  await expect(tid(host, `sd-hist-${code}`)).toContainText('WIN');
  await expect(tid(guest, `sd-hist-${code}`)).toContainText('LOSS', { timeout: 15_000 });
  await shot(host, '08-history-390');
  await shot(guest, '08-history-360');
  const bad = [...hErr, ...gErr].filter((e) => !/Failed to load resource|net::ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|WebSocket/i.test(e));
  expect(bad).toEqual([]);
  await hc.close(); await gc.close();
  if (CAP) { await host.video()?.saveAs(`${CAP}/host-390x844.webm`); await guest.video()?.saveAs(`${CAP}/guest-360x640.webm`); }
});

test('join by typed code, then the host cancels: the guest sees it closed live', async ({ browser }) => {
  test.setTimeout(120_000);
  const hc = await ctx(browser, 360, 640), gc = await ctx(browser, 360, 640);
  const host = await hc.newPage(), guest = await gc.newPage();
  for (const [p, n, c] of [[host, 'Hosty', 'char2'], [guest, 'Coder', 'char4']] as const) {
    await p.goto('/'); await click(p, 'btn-play'); await onboardHere(p, n, c); await click(p, 'nav-showdown');
  }
  await click(host, 'sd-create');
  await expect(tid(host, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  const code = (await tid(host, 'sd-code').getAttribute('aria-label'))!;
  await tid(guest, 'sd-code-input').fill(code.toLowerCase());
  const jb = (await tid(guest, 'sd-join-code').boundingBox())!;
  expect(jb.x + jb.width).toBeLessThanOrEqual(360); // fully on screen at 360 wide
  await shot(guest, '10-hub-code-360');
  await click(guest, 'sd-join-code');
  await expect(tid(guest, 'sd-invite-headline')).toHaveText('Hosty challenges you!', { timeout: 20_000 });
  await click(guest, 'sd-accept');
  await expect(tid(guest, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  await expect(tid(host, 'sd-seat-opp')).toContainText('Coder', { timeout: 10_000 });
  await click(host, 'sd-leave');
  await expect(tid(host, 'screen-showdown')).toBeVisible();
  await expect(tid(guest, 'sd-lobby-closed')).toHaveText(/cancelled/, { timeout: 10_000 });
  await hc.close(); await gc.close();
});
