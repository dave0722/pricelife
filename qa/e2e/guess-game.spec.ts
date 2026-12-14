// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * David 10:54 AM: "Still says practice when playing guess game". The mode id stays 'practice' (saves, storage, DB), but a
 * player never sees the word: round header, results, share text, home notes and accessibility labels say Guess Game.
 * 390x664 (a phone with the browser bars showing). Screenshots: screenshots/guess-game/.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, answer, NY_NOON } from './helpers';
const OUT = 'screenshots/guess-game';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));
async function noPractice(page: Page, where: string) {
  const seen = await page.evaluate(() => {
    const t = document.body.innerText;
    const labels = [...document.querySelectorAll('[aria-label],[title],[placeholder]')].map((e) => [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('placeholder')].join(' '));
    return [t, ...labels, document.title].filter((x) => /practice/i.test(x)).map((x) => x.slice(0, 120));
  });
  expect(seen, where).toEqual([]);
}

test.skip('Guess Game: header, results, share text and home say Guess Game, never Practice (390x664)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await expect(tid(page, 'btn-practice')).toContainText('Guess Game');
  await noPractice(page, 'home');
  await click(page, 'btn-practice');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(page.getByText('GUESS GAME', { exact: true }).first()).toBeVisible();
  await noPractice(page, 'round');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/01-guess-game-round-390x664.png` });
  for (let i = 0; i < 12 && !(await tid(page, 'screen-summary').isVisible()); i++) {
    if (i === 1) { await noPractice(page, 'round 2'); }
    await answer(page, i % 3 !== 2);
  }
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await expect(page.getByText('Guess Game Done!').first()).toBeVisible();
  await noPractice(page, 'results');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/02-guess-game-results-390x664.png` });
  const share = page.locator('[data-testid="btn-share"]');
  if (await share.count()) { await share.first().click(); await page.waitForTimeout(400); await noPractice(page, 'share'); }
  await ctx.close();
});
