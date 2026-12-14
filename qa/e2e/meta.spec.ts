// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, playRun, finishSummary, trackErrors, NY_NOON, reducedMotion, press, pickChoice, nextFromResult, gtext, answer } from './helpers';
import { challengesForDate } from '../../src/game/challenges';

test.skip('challenges: progress, badge, claim once, persisted', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'nav-challenges');
  await expect(tid(page, 'btn-claim')).toHaveAttribute('aria-disabled', 'true');
  await click(page, 'btn-back');
  await playRun(page, 'practice', true);
  await finishSummary(page);
  await expect(tid(page, 'nav-challenges-badge')).toBeVisible();
  const before = await tid(page, 'fortune').innerText();
  await click(page, 'nav-challenges');
  // Nov 19 set: Finish a Practice Run (now 'Finish a Guess Game') / Play 20 Rounds / Score 800+ in One Run
  await expect(tid(page, 'challenge-practice1-progress')).toContainText('1/1');
  await expect(tid(page, 'challenge-rounds20-progress')).toContainText('10/20');
  await tid(page, 'btn-claim').click({ force: true });
  await expect(tid(page, 'toast')).toBeVisible();
  await page.waitForTimeout(1500);
  if (await tid(page, 'screen-upgrade').isVisible()) await press(page, 'btn-upgrade-continue');
  await expect(tid(page, 'btn-claim')).toHaveAttribute('aria-disabled', 'true');
  expect(await tid(page, 'fortune').innerText()).not.toBe(before);
  await page.reload();
  await click(page, 'btn-play');
  await expect(page.locator('[data-testid="nav-challenges-badge"]')).toHaveCount(0);
  await click(page, 'nav-challenges');
  await expect(tid(page, 'btn-claim')).toHaveAttribute('aria-disabled', 'true');
  expect(errors).toEqual([]);
});

test.skip('leaderboard: profile name + avatar auto-populate (mocked API): no join step, register -> start -> submit once, own rank, offline state', async ({ page }) => {
  const calls: { fn: string; body: any }[] = [];
  let profile: any = null;
  let me: any = null;
  let online = true;
  await page.route('**/rest/v1/rpc/lb_*', async (route) => {
    const fn = route.request().url().split('/').pop()!; const body = JSON.parse(route.request().postData() || '{}');
    calls.push({ fn, body });
    if (!online) return route.abort();
    const ok = (d: any) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
    const top = () => (me?.points != null && profile ? [{ rank: 1, name: 'RealPlayer', tag: null, character: 'char1', outfit: 2, points: 900, me: false }, { rank: 2, name: profile.nickname, tag: null, character: profile.character, outfit: profile.outfit, points: me.points, me: true }] : []);
    if (fn === 'lb_board') return ok({ period: body.p_period, day: '2026-11-19', week: '2026-11-16', server_now: new Date().toISOString(), count: top().length, top: top(), me, profile });
    if (fn === 'lb_check_name') return ok({ available: true, reason: null, name: body.p_name });
    if (fn === 'lb_claim_name' || fn === 'lb_profile') { profile = { nickname: body.p_name, tag: null, character: body.p_character, outfit: body.p_outfit, hidden: false, use_profile: true, name_status: 'ok', suggestion: null }; me = me ?? { points: null, rank: null, listed: false, today_submitted: false }; return ok(profile); }
    if (fn === 'lb_start') return ok({ day: body.p_day, started_at: new Date().toISOString() });
    if (fn === 'lb_submit') { const pts = body.p_points.reduce((t: number, p: number) => (p < 0 ? Math.max(0, t - 25) : t + p), 0); me = { points: pts, rank: 2, listed: true, today_submitted: true }; return ok({ status: 'ok', day: body.p_day, points: pts, doubled: false }); }
    return ok({});
  });
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await page.evaluate(() => localStorage.setItem('pricelife.lb.net', '1')); // opt this E2E build into the (mocked) network
  await onboard(page, 'Ranker');
  await reducedMotion(page);
  await click(page, 'nav-leaderboard');
  await click(page, 'metric-points'); await click(page, 'tab-today'); // the Daily Run (points) board; Wealth is the default
  await expect(tid(page, 'lb-empty')).toContainText("Be the first on today's board");
  await expect(page.locator('[data-testid="lb-row"]')).toHaveCount(0); // no generated players, ever
  await expect(page.locator('[data-testid="lb-join"], [data-testid="lb-edit"]')).toHaveCount(0); // no join step
  expect(calls.some((c) => c.fn === 'lb_claim_name' || c.fn === 'lb_profile')).toBe(true); // name is registered as soon as it is picked
  await click(page, 'nav-home');
  await playRun(page, 'daily', true);
  await finishSummary(page);
  await expect.poll(() => calls.filter((c) => c.fn === 'lb_submit').length).toBe(1);
  const order = calls.map((c) => c.fn).filter((f) => f !== 'lb_board' && !/^lb_(wealth|run_|match_|challenge_)/.test(f));
  const first = order.filter((f) => f === 'lb_claim_name' || f === 'lb_profile' || f === 'lb_start' || f === 'lb_submit');
  expect(first[0] === 'lb_claim_name' || first[0] === 'lb_profile').toBe(true);
  expect(first).toContain('lb_start');
  expect(first).toContain('lb_submit');
  const prof = calls.find((c) => c.fn === 'lb_claim_name' || c.fn === 'lb_profile')!.body;
  expect(prof).toMatchObject({ p_name: 'Ranker', p_character: 'char2' });
  expect(prof.p_outfit).toBeGreaterThanOrEqual(0);
  const sub = calls.find((c) => c.fn === 'lb_submit')!;
  expect(sub.body.p_day).toBe('2026-11-19');
  expect(sub.body.p_points).toHaveLength(7);
  expect(sub.body.p_secret.length).toBeGreaterThanOrEqual(32);
  await click(page, 'nav-leaderboard');
  await click(page, 'metric-points'); await click(page, 'tab-today');
  await expect(tid(page, 'lb-me')).toContainText('Ranker');
  await expect(page.locator('[data-testid="lb-row"]')).toHaveCount(1);
  await expect(tid(page, 'lb-me-status')).toContainText('Rank 2 of 2');
  for (const t of ['week', 'all']) { await click(page, `tab-${t}`); await expect(tid(page, 'lb-me')).toContainText('Ranker'); }
  online = false;
  await page.reload();
  await click(page, 'btn-play').catch(() => {});
  await click(page, 'nav-leaderboard');
  await expect(tid(page, 'lb-error')).toBeVisible();
  expect(calls.filter((c) => c.fn === 'lb_submit').length).toBe(1); // never resubmitted
});

test.skip('settings persist; effects off -> static neon map (no pulses); legal pages; reset progress deletes everything', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await click(page, 'nav-settings');
  await click(page, 'toggle-sound');
  await click(page, 'quality-off');
  await expect(tid(page, 'toggle-sound')).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await click(page, 'btn-play');
  await expect(tid(page, 'map-neon')).toBeVisible();
  await expect(page.locator('[data-testid="road-pulses"]')).toHaveCount(0);
  await click(page, 'nav-settings');
  await expect(tid(page, 'toggle-sound')).toHaveAttribute('aria-checked', 'false');
  await expect(tid(page, 'app-version')).toBeVisible();
  for (const b of ['btn-privacy', 'btn-terms', 'btn-credits']) {
    await click(page, b);
    await expect(tid(page, 'legal-text')).toBeVisible();
    expect((await tid(page, 'legal-text').innerText()).length).toBeGreaterThan(200);
    await click(page, 'btn-back');
  }
  await click(page, 'quality-low');
  await click(page, 'btn-back');
  await expect(tid(page, 'map-neon')).toBeVisible();
  await expect(tid(page, 'road-pulses')).toHaveCount(1);
  await click(page, 'nav-settings');
  await click(page, 'toggle-motion');
  await click(page, 'btn-back');
  await playRun(page, 'practice', true);
  await finishSummary(page);
  await click(page, 'nav-settings');
  await click(page, 'btn-reset');
  await click(page, 'btn-reset-cancel');
  await expect(tid(page, 'screen-settings')).toBeVisible();
  await click(page, 'btn-reset');
  await click(page, 'btn-reset-confirm');
  await expect(tid(page, 'screen-title-main')).toBeVisible();
  await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await page.waitForTimeout(600);
  const saved = await page.evaluate(() => localStorage.getItem('pricelife.save.v1'));
  if (saved) expect(JSON.parse(saved).fortune ?? 0).toBe(0);
  expect(errors).toEqual([]);
});

for (const [name, bad] of [['invalid json', '{not json'], ['future version', JSON.stringify({ version: 99 })], ['wrong types', JSON.stringify({ version: 1, fortune: 'lots', run: { itemIds: ['ghost'] } })], ['null', 'null']] as const) {
  test.skip(`corrupted save (${name}) never crashes`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript((v) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', v); sessionStorage.setItem('seeded', '1'); } }, bad);
    await page.goto('/');
    await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
    await click(page, 'btn-play');
    await expect(page.locator('[data-testid="screen-map"], [data-testid="screen-character"]').first()).toBeVisible();
    await expect(page.locator('[data-testid="crash-screen"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test.skip('confetti on right picks with motion on; none with reduced motion', async ({ page }) => {
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await click(page, 'btn-practice');
  await pickChoice(page, true);
  await expect(tid(page, 'fx-confetti')).toBeAttached();
  await page.goto('/');
  await click(page, 'btn-play');
  await reducedMotion(page);
  await click(page, 'btn-practice');
  if (await tid(page, 'screen-result').isVisible()) await nextFromResult(page);
  await pickChoice(page, true);
  await expect(page.locator('[data-testid="fx-confetti"]')).toHaveCount(0);
});

test.skip('wrong picks never fire confetti or coins', async ({ page }) => {
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await click(page, 'btn-practice');
  await pickChoice(page, false);
  await page.waitForTimeout(600);
  await expect(page.locator('[data-testid="fx-confetti"], [data-testid="coins-3d"]')).toHaveCount(0);
});

test.skip('pick-based daily challenges: right-in-a-row + right-count progress, claimable', async ({ page }) => {
  let day = 1;
  const has = (d: string, id: string) => challengesForDate(d).some((c) => c.id === id);
  const want = (d: string) => has(d, 'streak3') && (has(d, 'right3') || has(d, 'rounds5') || has(d, 'easy3') || has(d, 'everyday3'));
  while (!want(`2026-12-${String(day).padStart(2, '0')}`) && day < 31) day++;
  const date = `2026-12-${String(day).padStart(2, '0')}`;
  const ids = challengesForDate(date).map((c) => c.id);
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 12, day) });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'btn-practice');
  for (const right of [true, true, false, true, true]) await answer(page, right);
  await click(page, 'btn-back');
  await click(page, 'nav-challenges');
  expect(ids).toContain('streak3');
  await expect(tid(page, 'challenge-streak3-progress')).toContainText('2/3');
  if (ids.includes('rounds5')) await expect(tid(page, 'challenge-rounds5-progress')).toContainText('5/5');
  if (ids.includes('right3')) await expect(tid(page, 'challenge-right3-progress')).toContainText('3/3');
  if (ids.includes('rounds5') || ids.includes('right3')) await expect(tid(page, 'btn-claim')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(tid(page, 'screen-challenges')).not.toContainText('Perfect'); // typed mode: "right" = within 10%
  expect(errors).toEqual([]);
});

for (const vp of [{ width: 320, height: 568 }, { width: 1024, height: 768 }]) {
  test.skip(`layout fits ${vp.width}x${vp.height}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    const errors = trackErrors(page);
    await open(page, { now: NY_NOON(2026, 11, 19) });
    await onboard(page);
    await expect(tid(page, 'btn-daily')).toBeInViewport();
    await click(page, 'btn-practice');
    for (let i = 0; i < 6; i++) await expect(tid(page, `choice-${i}`)).toBeInViewport({ ratio: 1 });
    await expect(tid(page, 'item-name')).toBeInViewport();
    await pickChoice(page, false);
    await expect(tid(page, 'btn-next')).toBeInViewport();
    await page.waitForTimeout(2500);
    for (const id of ['your-pick', 'actual-price', 'points-pill', 'accuracy', 'btn-next']) await expect(tid(page, id)).toBeInViewport();
    await page.screenshot({ path: `qa/results/layout-${vp.width}x${vp.height}.png` });
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test('tap targets: every visible button is at least 44x44 css px (master prompt)', async ({ page }) => {
  await open(page, { now: NY_NOON(2026, 11, 20) });
  await onboard(page);
  await reducedMotion(page);
  const small: string[] = [];
  const scan = async (where: string) => {
    const boxes = await page.evaluate(() => [...document.querySelectorAll('[role="button"],button,[role="switch"],[role="tab"],a[href]')].map((el) => {
      const r = (el as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(el as HTMLElement);
      return { id: (el as HTMLElement).dataset.testid || (el as HTMLElement).getAttribute('aria-label') || (el as HTMLElement).innerText.slice(0, 20), w: r.width, h: r.height, vis: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0' && r.bottom > 0 && r.top < innerHeight };
    }));
    for (const b of boxes) if (b.vis && (b.w < 43.5 || b.h < 43.5)) small.push(`${where}:${b.id} ${Math.round(b.w)}x${Math.round(b.h)}`);
  };
  await scan('home');
  await click(page, 'btn-daily'); await expect(tid(page, 'screen-round')).toBeVisible(); await scan('round');
  await pickChoice(page, true); await scan('result');
  await page.goto(page.url().split('#')[0]);
  for (const nav of ['nav-challenges', 'nav-leaderboard', 'nav-settings']) {
    const n = page.locator(`[data-testid="${nav}"]`);
    if (await n.count()) { await n.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(400); await scan(nav); }
  }
  expect(small).toEqual([]);
});

test('360x640 (small Android) and iPhone SE: the 6 price buttons, question and timer fit without scrolling', async ({ browser }) => {
  for (const vp of [{ width: 360, height: 640 }, { width: 375, height: 667 }]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await open(page, { now: NY_NOON(2026, 11, 20) });
    await onboard(page);
    await click(page, 'btn-daily');
    await expect(tid(page, 'choice-5')).toBeVisible();
    await page.waitForTimeout(600);
    for (const id of ['item-name', 'timer-ring', 'choice-0', 'choice-1', 'choice-2', 'choice-3', 'choice-4', 'choice-5']) await expect(tid(page, id)).toBeInViewport({ ratio: 1 });
    const q = (await tid(page, 'item-prompt').boundingBox())!; const g = (await tid(page, 'choices').boundingBox())!;
    expect(q.y + q.height).toBeLessThanOrEqual(g.y + 1);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= innerHeight + 1)).toBe(true);
    await ctx.close();
  }
});
