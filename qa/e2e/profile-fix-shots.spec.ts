import { test, expect, Browser } from '@playwright/test';
import * as path from 'path';
import { open, onboard, tid, click } from './helpers';

const OUT = path.join(__dirname, '../../screenshots/profile-fix');

test('390x844: Settings save code, restore modal, and title restore link', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL ?? baseURL });
  const page = await ctx.newPage();
  await open(page, { fresh: true });
  await page.screenshot({ path: path.join(OUT, '01-title-restore.png') });
  await expect(tid(page, 'btn-title-restore')).toBeVisible();

  await onboard(page, 'Dana', 'char2');
  await click(page, 'nav-settings');
  await expect(tid(page, 'screen-settings')).toBeVisible();
  await expect(tid(page, 'save-code-panel')).toBeVisible();
  await tid(page, 'save-code-panel').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, '02-settings-get-code.png') });

  await page.evaluate(() => localStorage.setItem('pricelife.save.code.v1', 'AB2DEFGH3J'));
  await click(page, 'nav-home');
  await click(page, 'nav-settings');
  await expect(tid(page, 'save-code-value')).toBeVisible();
  await tid(page, 'save-code-panel').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, '03-settings-your-code.png') });

  await click(page, 'btn-restore-open');
  await expect(tid(page, 'restore-sheet')).toBeVisible();
  await tid(page, 'input-save-code').fill('AB2DE-FGH3J');
  await page.screenshot({ path: path.join(OUT, '04-restore-modal.png') });
  await ctx.close();
});
