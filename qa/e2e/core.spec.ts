// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, gtext, playRun, finishSummary, trackErrors, NY_NOON, answer, currentItemId, ITEMS, reducedMotion, press, pickChoice, nextFromResult, expectNoOutfitLabels, choiceFor, SEEN_OPTIONS, HOW_RESULT } from './helpers';
import { formatMoney } from '../../src/game/format';

const TIER_ORDER = ['Starter', 'Comfortable', 'Rich', 'Elite', 'Billionaire'];

test('first launch: title -> Play Now -> Home; Settings > Character still has the 5-character picker, King/Queen preview, and a required name; Settings > Character switches without resetting progress', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'nav-settings');
  await click(page, 'btn-change-character');
  await expect(tid(page, 'screen-character')).toBeVisible();
  await expect(page.getByText('Choose Your Character').first()).toBeVisible();
  const ids = ['char1', 'char2', 'char3', 'char4', 'char5'];
  for (const id of ids) await expect(tid(page, id)).toBeVisible();
  // 3 + 2 grid, no overlapping cards, every card >= 44 px and inside the viewport
  const bb = await Promise.all(ids.map(async (id) => (await tid(page, id).boundingBox())!));
  expect(Math.abs(bb[0].y - bb[2].y)).toBeLessThan(2); expect(bb[3].y).toBeGreaterThan(bb[0].y + bb[0].height - 2); expect(Math.abs(bb[3].y - bb[4].y)).toBeLessThan(2);
  const vw = page.viewportSize()!.width;
  for (let i = 0; i < bb.length; i++) {
    expect(bb[i].width).toBeGreaterThanOrEqual(44); expect(bb[i].x).toBeGreaterThanOrEqual(0); expect(bb[i].x + bb[i].width).toBeLessThanOrEqual(vw + 0.5);
    for (let j = i + 1; j < bb.length; j++) {
      const a = bb[i], b = bb[j]; const ov = a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
      expect(ov, `${ids[i]} overlaps ${ids[j]}`).toBe(false);
    }
  }
  // characters are unnamed: no character names anywhere, portraits only
  for (const n of ['Blake', 'Ruby', 'Dre', 'Mia', 'Nia']) await expect(page.getByText(n, { exact: true })).toHaveCount(0);
  await expect(page.getByText('Everyone starts in a ripped tee', { exact: false })).toHaveCount(0);
  await expectNoOutfitLabels(page, 'screen-character'); // no START / KING / QUEEN / outfit text under the portraits
  await expect(tid(page, 'char1')).toHaveAttribute('aria-checked', 'true'); // default character
  await expect(tid(page, 'char-preview-char1')).toHaveAttribute('aria-label', 'King preview');
  await click(page, 'char2');
  await expect(tid(page, 'char-preview-char2')).toHaveAttribute('aria-label', 'Queen preview');
  await expect(page.locator('[data-testid="char-preview-char1"]')).toHaveCount(0);
  await click(page, 'char5');
  await expect(tid(page, 'char-preview-char5')).toHaveAttribute('aria-label', 'Queen preview');
  await click(page, 'char2');
  // name is required: START MY CLIMB disabled until a valid name is typed; live preview of the name; profanity rejected
  await expect(tid(page, 'btn-continue')).toContainText(/start my climb/i);
  await expect(tid(page, 'btn-continue')).toHaveAttribute('aria-disabled', 'true');
  await expect.poll(() => gtext(page, 'char-preview-name')).toBe('Your name');
  await tid(page, 'input-nickname').fill('   ');
  await expect(tid(page, 'btn-continue')).toHaveAttribute('aria-disabled', 'true');
  await tid(page, 'input-nickname').fill('sh1thead');
  await expect(tid(page, 'name-hint')).toHaveText(/different name/);
  await expect(tid(page, 'btn-continue')).toHaveAttribute('aria-disabled', 'true');
  await tid(page, 'input-nickname').fill('<b>Dave!!</b> the Great Guesser');
  await expect.poll(() => gtext(page, 'char-preview-name')).toBe('bDaveb th');
  await click(page, 'btn-continue');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (globalThis as any).__pricelifeRoad?.tierName)).toBe('Broke');
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!));
  await expect.poll(async () => (await saved())?.profile?.nickname).toBe('bDaveb th'); // input maxLength 16 then sanitized
  await click(page, 'nav-leaderboard');
  await expect(tid(page, 'lb-error')).toBeVisible(); // E2E builds keep the real-player board offline unless a test opts in
  await click(page, 'nav-home');
  await expect.poll(async () => (await saved()).profile.characterId).toBe('char2');
  await page.reload();
  await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible(); // never shown again
  // Settings > Character: same picker, switch to Dre; progress untouched
  const before = await saved();
  await click(page, 'nav-settings');
  await expect.poll(() => gtext(page, 'settings-player-name')).toBe('bDaveb th');
  await expectNoOutfitLabels(page, 'screen-settings');
  await click(page, 'btn-change-character');
  await expect(tid(page, 'screen-character')).toBeVisible();
  await expect(tid(page, 'btn-continue')).toContainText(/save/i);
  await click(page, 'char3');
  await click(page, 'btn-continue');
  await expect.poll(() => gtext(page, 'settings-player-name')).toBe('bDaveb th');
  await expect.poll(async () => { try { return (await saved()).profile.characterId; } catch { return null; } }).toBe('char3');
  const after = await saved();
  expect(after.stats).toEqual(before.stats); expect(after.fortune).toBe(before.fortune); expect(after.profile.nickname).toBe(before.profile.nickname);
  // Profile: portraits + name only (no outfit names, no '21K pts' lock labels, no tier beside the face)
  await click(page, 'nav-home');
  await click(page, 'btn-menu');
  await expect(tid(page, 'screen-profile')).toBeVisible();
  await expectNoOutfitLabels(page, 'screen-profile');
  expect(errors).toEqual([]);
});

test('perfect daily run: 700/700, Billionaire Energy, no tier jump on day one, streak 1, locked until tomorrow', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await reducedMotion(page);
  const ups: string[] = [];
  const ids = await playRun(page, 'daily', true, (s) => ups.push(s));
  expect(new Set(ids).size).toBe(7);
  await expect(tid(page, 'summary-run-score')).toHaveText('7/7');
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await expect(tid(page, 'summary-wealth-earned')).toHaveText(/^\+\$[\d.,]+[KMBT]?$/);
  for (const gone of ['summary-milestone', 'summary-streak', 'summary-penalty', 'summary-distance', 'summary-earned', 'outfit-progress']) await expect(page.locator(`[data-testid="${gone}"]`)).toHaveCount(0);
  await expect(tid(page, 'screen-summary')).not.toContainText(/Riding|Level|Misses cost|Next outfit|fortune/i);
  await expectNoOutfitLabels(page, 'screen-summary');
  expect(ups).toEqual([]); // a perfect first daily from $0 earns ~$5.8K: still Broke (now on a skateboard). Tiers take real time.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!).stats.dailyPoints)).toBe(700);
  await click(page, 'btn-share');
  await expect(tid(page, 'share-text')).toContainText('700/700');
  await finishSummary(page);
  await expect(tid(page, 'btn-daily')).toContainText('Next in');
  await expect(tid(page, 'btn-daily')).toHaveAttribute('aria-disabled', 'true');
  await expect(tid(page, 'daily-done-note')).toBeVisible();
  expect(errors).toEqual([]);
});

test('daily is identical for different players on the same NY date', async ({ browser }) => {
  const seqs: string[][] = []; const opts: string[][] = [];
  for (let k = 0; k < 2; k++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await open(page, { now: NY_NOON(2026, 11, 21) /* the last classic Daily Run day; ladders: tests/unit/ladder.test.ts */ });
    await onboard(page, 'P' + k, k ? 'char3' : 'char4');
    await reducedMotion(page);
    SEEN_OPTIONS.length = 0;
    seqs.push(await playRun(page, 'daily', k ? (i) => i % 2 === 0 : true));
    opts.push([...SEEN_OPTIONS]);
    await ctx.close();
  }
  expect(seqs[0]).toEqual(seqs[1]);
  expect(opts[0]).toEqual(opts[1]); // same 6 options, same order, for every player on the daily
});

test.skip('mid-run reload resumes the same question; no retry; practice locked while daily in progress', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'btn-daily');
  const first = await answer(page, false);
  const second = await currentItemId(page);
  expect(first).not.toBe(second);
  await expect(tid(page, 'round-counter')).toContainText('2');
  await page.reload();
  await click(page, 'btn-play');
  await expect(tid(page, 'btn-daily')).toContainText('Resume');
  await expect(tid(page, 'btn-practice')).toHaveAttribute('aria-disabled', 'true');
  await click(page, 'btn-daily');
  expect(await currentItemId(page)).toBe(second);
  await click(page, 'btn-back');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'btn-daily');
  expect(await currentItemId(page)).toBe(second);
  await page.reload();
  await click(page, 'btn-play');
  await click(page, 'btn-daily');
  expect(await currentItemId(page)).toBe(second); // same item after a reload
  await pickChoice(page, true);
  const scored = await gtext(page, 'run-points');
  expect(scored).toBe('100 pts'); // an exact guess is always 100 (no speed bonus)
  await page.reload();
  await click(page, 'btn-play');
  await click(page, 'btn-daily');
  await expect(tid(page, 'screen-result')).toBeVisible(); // answered pick is locked in
  await expect.poll(() => gtext(page, 'run-points')).toBe(scored);
  expect(errors).toEqual([]);
});

test.skip('round: 6 price choices in a 2x3 grid (one exact price, 5 distractors), big tap targets; no typing', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'btn-practice');
  await expect(tid(page, 'round-counter')).toContainText(/Q1 OF 10/i); // practice uses the same 6 choices, 10 questions
  for (const gone of ['price-input', 'btn-submit', 'btn-plus', 'btn-minus']) await expect(page.locator(`[data-testid="${gone}"]`)).toHaveCount(0);
  await expect(page.locator('[data-testid^="choice-"]')).toHaveCount(6);
  const id = await currentItemId(page);
  const vals = (await page.locator('[data-testid^="choice-"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''))).map((t) => Number(t.replace(/[^0-9.]/g, '')));
  expect(vals.filter((v) => v === ITEMS[id].price)).toHaveLength(1);
  expect(new Set(vals).size).toBe(6);
  // coverage (v2 layout): exactly one far (>50% off) option and at least one within 10%; the real price may be the cheapest or dearest
  const offs = vals.map((v) => (Math.abs(v - ITEMS[id].price) / ITEMS[id].price) * 100);
  expect(offs.filter((e) => e > 50)).toHaveLength(1); expect(offs.some((e) => e > 0 && e <= 10)).toBe(true);
  // 2 columns x 3 rows, >= 48 px tall, all on screen, no overlap
  const bb = await Promise.all([0, 1, 2, 3, 4, 5].map(async (i) => (await tid(page, `choice-${i}`).boundingBox())!));
  const xs = new Set(bb.map((b) => Math.round(b.x))); const ys = new Set(bb.map((b) => Math.round(b.y)));
  expect(xs.size).toBe(2); expect(ys.size).toBe(3);
  for (const b of bb) { expect(b.height).toBeGreaterThanOrEqual(48); expect(b.width).toBeGreaterThanOrEqual(120); }
  for (let i = 0; i < 6; i++) await expect(tid(page, `choice-${i}`)).toBeInViewport({ ratio: 1 });
  await expect(tid(page, 'item-desc')).toHaveCount(0); // David, Nov 20: no second line repeating the item
  await expect(tid(page, 'item-prompt')).toHaveText("What's the average price of this item?"); // David, Nov 20: exact prompt, no price shown
  for (let q = 0; q < 3; q++) await answer(page, q !== 1);
  expect(errors).toEqual([]);
});

test.skip('result screen: actual + your pick, % off, band points (+100 / near / mid / ... / -25 pink), picked + correct highlighted, combo', async ({ page }) => {
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'btn-practice');
  const grid = async (r: { index: number }, correctIdx: number) => {
    await expect(tid(page, `answer-${r.index}`)).toHaveAttribute('data-picked', 'true');
    await expect(tid(page, `answer-${correctIdx}`)).toHaveAttribute('data-correct', 'true');
    await expect(page.locator('[data-testid^="answer-"][data-correct="true"]')).toHaveCount(1);
    await expect(page.locator('[data-testid^="answer-"][data-picked="true"]')).toHaveCount(1);
  };
  const correctIndex = async (id: string) => { const c = await choiceFor(page, ITEMS[id].price, true); return c.index; };
  let id = await currentItemId(page); let ci = await correctIndex(id);
  let r = await pickChoice(page, true);
  await expect(tid(page, 'screen-title')).toHaveAttribute('aria-label', 'Perfect!');
  await expect.poll(() => gtext(page, 'your-pick')).toBe(formatMoney(ITEMS[r.id].price));
  await expect.poll(() => gtext(page, 'actual-price')).toBe(formatMoney(ITEMS[r.id].price));
  await expect(tid(page, 'price-line')).toContainText('Avg retail price: ');
  await expect.poll(() => gtext(page, 'points-pill')).toBe('100 points');
  await expect(tid(page, 'accuracy')).toHaveText('0% off');
  await grid(r, ci);
  await expect.poll(() => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('pricelife.save.v1')!).run.guesses[0].earned; } catch { return null; } })).toBe(Math.round(100 * 1000 * 0.0027 * 0.5)); // points only on screen; fortune still paid
  for (const gone of ['earned', 'band-ladder', 'price-basis', 'outfit-progress', 'result-line', 'bonus-line']) await expect(page.locator(`[data-testid="${gone}"]`)).toHaveCount(0); // decluttered
  await nextFromResult(page);
  id = await currentItemId(page); ci = await correctIndex(id);
  // the 6-choice layout guarantees some near (<=10%) and some mid (10-35%) option, not every band each question
  const check = async (rr: { how: any }) => {
    const want = HOW_RESULT[String(rr.how)];
    await expect(tid(page, 'screen-title')).toHaveAttribute('aria-label', want.title);
    await expect.poll(() => gtext(page, 'points-pill')).toBe(`${want.pts} points`);
    return want.pts;
  };
  let total = 100;
  r = await pickChoice(page, ['near', 'p80']); // within 10%: +60 / +80, still a hit
  total += await check(r);
  await expect(tid(page, 'accuracy')).toHaveText(/^([1-9]|10)% off$/);
  await grid(r, ci);
  await nextFromResult(page);
  await expect(tid(page, 'combo-chip')).toContainText('2 IN A ROW');
  const seen = new Set<string>([String(r.how)]);
  r = await pickChoice(page, ['close', 'p40']); // 10-35% off: +20 / +40, combo resets
  total += await check(r); seen.add(String(r.how));
  for (let k = 0; k < 2; k++) {
    await nextFromResult(page);
    const rest = (['p40', 'p80', 'near', 'close'] as const).filter((h) => !seen.has(h));
    r = await pickChoice(page, [...rest, 'p40', 'p80', 'near', 'close']); // the bands not seen yet first
    total += await check(r); seen.add(String(r.how));
  }
  expect(seen.size).toBeGreaterThanOrEqual(3);
  await nextFromResult(page);
  id = await currentItemId(page); ci = await correctIndex(id);
  r = await pickChoice(page, false); // >50% off: -25 in pink
  await expect(tid(page, 'screen-title')).toHaveAttribute('aria-label', 'Way Off');
  await expect.poll(() => gtext(page, 'your-pick')).toBe(r.label);
  await expect.poll(() => gtext(page, 'penalty')).toBe('-25 points');
  await expect(tid(page, 'penalty')).toHaveCSS('color', 'rgb(255, 59, 122)');
  await grid(r, ci);
  const off = Math.round((Math.abs(r.value - ITEMS[r.id].price) / ITEMS[r.id].price) * 100);
  expect(off).toBeGreaterThan(50);
  await expect(tid(page, 'accuracy')).toHaveText(`${off}% off`);
  await expect(page.locator('[data-testid="fx-confetti"]')).toHaveCount(0);
  await expect.poll(() => gtext(page, 'run-points')).toBe(`${total - 25} pts`);
  await nextFromResult(page);
  await expect(page.locator('[data-testid="combo-chip"]')).toHaveCount(0);
});

test.skip('practice: quit mid-run keeps earnings; before the daily, practice never deals today\'s daily items', async ({ page }) => {
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await reducedMotion(page);
  const prac = await playRun(page, 'practice', true);
  await finishSummary(page);
  await click(page, 'btn-practice');
  prac.push(await answer(page, true));
  await click(page, 'btn-back');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!).fortune)).toBeGreaterThan(0); // practice earnings kept
  const daily = await playRun(page, 'daily', true);
  expect(prac.filter((x) => daily.includes(x))).toEqual([]);
});

test('a brand-new player starts broke: $0, 0 points, Broke, walking, starting outfit (home, profile, first summary)', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 20) });
  await onboard(page, 'Newbie', 'char1');
  await reducedMotion(page);
  const save = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('pricelife.save.v1') || 'null') || {}; } catch { return {}; } });
  await expect.poll(async () => (await save()).fortune).toBe(0);
  const s0 = await save();
  expect(s0.stats.dailyPoints).toBe(0); expect(s0.stats.totalPoints).toBe(0); expect(s0.highestTierSeen).toBe(0);
  // home
  await expect.poll(() => page.evaluate(() => (globalThis as any).__pricelifeRoad?.tierName)).toBe('Broke');
  await expect(tid(page, 'fortune')).toHaveAttribute('aria-label', 'Wealth $0');
  // profile: #Brokie at $0, walking, only the first outfit unlocked
  await click(page, 'btn-menu');
  await expect(tid(page, 'screen-profile')).toBeVisible();
  await expect(tid(page, 'profile-tag')).toHaveText('#Brokie');
  await expect(tid(page, 'profile-tag-progress')).toHaveText('$0 / $5K to #Thrifty');
  for (const [i, got] of [[1, 'true'], [2, 'false'], [3, 'false'], [4, 'false']] as const) await expect(tid(page, `outfit-${i}`)).toHaveAttribute('data-got', got);
  await expect(tid(page, 'screen-profile')).toContainText('$0');
  await expect(tid(page, 'profile-ride')).toContainText('On foot'); // walking
  await expect(tid(page, 'record-best-daily')).toHaveAttribute('aria-label', 'Best daily: 0 pts');
  await expect(tid(page, 'record-top-tier')).toHaveAttribute('aria-label', 'Top milestone: Broke');
  await click(page, 'btn-back');
  // a first daily with every pick far off: totals never go below 0, still Broke on the summary
  await playRun(page, 'daily', false);
  await expect(tid(page, 'summary-run-score')).toHaveText('0/10');
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await expect(page.locator('[data-testid="summary-wealth-earned"]')).toHaveCount(0);
  await expect(tid(page, 'screen-summary')).toContainText('Broke');
  await expect.poll(async () => (await save()).fortune).toBe(0);
  expect(errors).toEqual([]);
});
