// Raw gameplay for the 15 s TikTok promo (marketing/). PROMO=1 npx playwright test promo-capture --project=phone-390 --workers=1
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave, ITEMS } from './helpers';
test.skip(!process.env.PROMO || true, 'OUT OF DATE: captures the old typed-price round for the TikTok (marketing/tiktok-15s.mp4); needs a 6-choice re-capture');
// Gameplay frames come from a CDP screencast (timestamped, ~60 fps, 412x915 CSS px; upscaled in scripts/make-tiktok.py).
// The hook frame is a crisp DPR 2.625 screenshot (1082x2402) of the first round before typing.
test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true, video: { mode: 'on', size: { width: 412, height: 915 } } });
// 2 items only (David, Nov 20 10:02 AM): slower, easier to follow: readable item, typed guess, reveal, points
const PLAN: [string, number][] = [['trex', 1.06], ['bubbletea', 1.0]];
test('promo capture', async ({ page }) => {
  test.setTimeout(180_000);
  const t0 = Date.now(); const marks: Record<string, any> = {};
  const FD = 'marketing/raw/frames'; fs.rmSync(FD, { recursive: true, force: true }); fs.mkdirSync(FD, { recursive: true });
  const frames: { f: string; t: number }[] = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame', async (e: any) => {
    const f = `${String(frames.length).padStart(5, '0')}.jpg`; frames.push({ f, t: e.metadata.timestamp - t0 / 1000 });
    fs.writeFileSync(`${FD}/${f}`, Buffer.from(e.data, 'base64'));
    try { await cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }); } catch {}
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1100, maxHeight: 2450, everyNthFrame: 1 });
  const mark = (k: string) => { marks[k] = (Date.now() - t0) / 1000; };
  await enablePatches(page);
  await open(page, { now: NY_NOON(2026, 11, 20) });
  await onboard(page, 'David', 'char1');
  await click(page, 'btn-daily');
  await expect(tid(page, 'price-input')).toBeVisible();
  await patchSave(page, `s.fortune = 2600; var P = ${JSON.stringify(PLAN.map((p) => p[0]))}; s.run.itemIds = P.concat(s.run.itemIds.filter(function (x) { return P.indexOf(x) < 0; })).slice(0, s.run.itemIds.length); s.run.index = 0; s.run.guesses = []; s.run.qStartedAt = null;`);
  await click(page, 'btn-daily');
  for (let i = 0; i < PLAN.length; i++) {
    const [id, k] = PLAN[i];
    await expect(tid(page, `item-image-${id}`)).toBeAttached();
    await page.waitForTimeout(500);
    mark(`q${i}`);
    await page.waitForTimeout(900); // let the viewer read the item
    if (i === 0) await page.screenshot({ path: 'marketing/raw/hook.png' });
    const v = ITEMS[id].price * k; const typed = String(v >= 100 ? Math.round(v / (v > 1e6 ? 1e5 : 1)) * (v > 1e6 ? 1e5 : 1) : Math.round(v * 100) / 100);
    mark(`k${i}`);
    await tid(page, 'price-input').pressSequentially(typed, { delay: 160 });
    await page.waitForTimeout(450);
    mark(`s${i}`);
    await click(page, 'btn-submit');
    await expect(tid(page, 'screen-result')).toBeVisible();
    mark(`r${i}`);
    marks[`p${i}`] = parseInt((await tid(page, 'points-pill').getAttribute('aria-label')) || '0', 10);
    marks[`g${i}`] = await tid(page, 'screen-title').getAttribute('aria-label');
    await page.waitForTimeout(2800); // full reveal: actual price, your guess, points
    await click(page, 'btn-next');
  }
  mark('end');
  await cdp.send('Page.stopScreencast');
  fs.writeFileSync('marketing/raw/frames.json', JSON.stringify(frames));
  const v = page.video()!;
  await page.close();
  fs.mkdirSync('marketing/raw', { recursive: true });
  try { fs.copyFileSync(await v.path(), 'marketing/raw/gameplay.webm'); } catch { /* the screencast frames are what the promo uses */ }
  fs.writeFileSync('marketing/raw/marks.json', JSON.stringify(marks, null, 1));
});
