import { Page, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { formatMoney } from '../../src/game/format';
import { generateChoices, choiceSeed } from '../../src/game/choices';
import { howForValue, type How } from './choiceHow';
export { howForValue, HOW_RESULT, type How } from './choiceHow';

export const ITEMS: Record<string, { id: string; price: number; name: string; difficulty: string }> = Object.fromEntries(
  [
    ...JSON.parse(fs.readFileSync(path.join(__dirname, '../items.json'), 'utf8')),
    // catalog v3 (Daily from 2026-11-21 NY, Practice, 1v1)
    ...JSON.parse(fs.readFileSync(path.join(__dirname, '../../supabase/items-v3.json'), 'utf8')).items,
  ].map((i: any) => [i.id, i]),
);

export const NY_NOON = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 17, 0, 0);

export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  return errors;
}

export async function setClock(page: Page, ms: number) {
  await page.evaluate((t) => { localStorage.setItem('pricelife.e2e.nowMs', String(t)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); }, ms);
}

/** Opens the app with an optional fixed clock and optional settings preset (reduced motion keeps runs fast). */
export async function open(page: Page, opts: { now?: number; fast?: boolean; fresh?: boolean } = {}) {
  await page.addInitScript(([now, fresh]) => {
    if (fresh && !sessionStorage.getItem('e2e.init')) { localStorage.clear(); sessionStorage.setItem('e2e.init', '1'); }
    if (now && !localStorage.getItem('pricelife.e2e.nowMs')) { localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); }
  }, [opts.now ?? 0, opts.fresh ?? true] as const);
  await page.goto('/');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
}

/** GameText renders 8 outline copies + the real label; read only the label. */
export async function gtext(page: Page, id: string) {
  const l = page.locator(`[data-testid="${id}"]`).first();
  const a = await l.getAttribute('aria-label');
  return (a ?? (await l.innerText())).trim();
}

export const tid = (page: Page, id: string) => page.locator(`[data-testid="${id}"]`).first();
export async function click(page: Page, id: string) {
  const l = tid(page, id);
  await expect(l).toBeVisible();
  // Wait (briefly) for entrance animations to settle; pulsing buttons never become "stable", so fall back to force.
  await l.click({ trial: true, timeout: 900 }).catch(() => {});
  await l.click({ force: true });
}

/** Press a button that navigates away (has an arm delay); retries until it is gone. */
export async function press(page: Page, id: string) {
  const l = tid(page, id);
  await expect(l).toBeVisible();
  for (let i = 0; i < 25; i++) {
    await l.click({ force: true, timeout: 2000 }).catch(() => {});
    try { await expect(page.locator(`[data-testid="${id}"]`)).toHaveCount(0, { timeout: 250 }); return; } catch {}
  }
  throw new Error(`press(${id}) never navigated away`);
}

export async function onboard(page: Page, name = 'Tester', charId = 'char2') {
  // First-time Play Now starts a Guess Game; tests that need a profile seed one as a returning player.
  await expect(tid(page, 'screen-title-main')).toBeVisible();
  await page.evaluate(([id, nick]) => {
    const w = window as any;
    if (typeof w.__pricelifeOnboard !== 'function') throw new Error('no __pricelifeOnboard');
    w.__pricelifeOnboard(id, nick);
  }, [charId, name] as const);
  await expect(tid(page, 'screen-map')).toBeVisible();
}

export async function currentItemId(page: Page): Promise<string> {
  const l = page.locator('[data-testid^="item-image-"]').first();
  await expect(l).toBeAttached();
  const t = await l.getAttribute('data-testid');
  return t!.replace('item-image-', '');
}

export const parseMoney = (t: string) => Number(t.replace(/[^0-9.]/g, ''));
/**
 * Index + value of the option for `how` among the round's 6 buttons. `how` may be a preference list: the 6-choice layout
 * (v2, Nov 20 11:43 AM) guarantees some near (<=10%), some mid (10-35%) and one far option, not every band on every
 * question, so specs ask e.g. ['near', 'p80'] and read back which band they got (`how`).
 *
 * Uses the generated option amounts (via the run seed), not parseMoney(label): prices of $100+ render without cents
 * (149.99 -> "$150"), and a percent computed from the rounded label can land in a different band than the game, which
 * scores the real amount. Exact 5%/10%/20% edges also need the game's `<= maxPct + 1e-9` rule (3.80 vs $4.00 is 5%
 * and scores 80 / Spot On!, but `e > 5` can be true in float and look like Nice!).
 */
export async function choiceFor(page: Page, price: number, how: How | How[]) {
  const labels = await page.locator('[data-testid^="choice-"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''));
  const id = await currentItemId(page);
  const itemPrice = ITEMS[id]?.price ?? price;
  const run = await page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('pricelife.save.v1')!).run; } catch { return null; }
  }) as { mode: string; date: string; startedAt: number; index: number } | null;
  let vals = labels.map(parseMoney);
  if (run && ITEMS[id]) {
    const generated = generateChoices(itemPrice, choiceSeed(run, id));
    if (generated.options.length === labels.length && generated.options.every((o, i) => formatMoney(o) === labels[i])) {
      vals = generated.options.slice();
    } else {
      vals = labels.map((lab, i) => generated.options.find((o) => formatMoney(o) === lab) ?? vals[i]);
    }
  }
  for (const h of Array.isArray(how) ? how : [how]) {
    const i = vals.findIndex((v) => howForValue(v, itemPrice) === h);
    if (i >= 0) return { index: i, value: vals[i], label: labels[i], how: h };
  }
  throw new Error(`no option for ${JSON.stringify(how)} among ${labels.join(', ')} (price ${itemPrice})`);
}
/** Legacy helper name kept for specs: the option value for `how` (computed from the round's buttons at pick time). */
export function guessFor(price: number, how: How) {
  const k = how === true ? 1 : how === 'p80' ? 1.03 : how === 'near' ? 1.08 : how === 'p40' ? 1.15 : how === 'close' ? 1.3 : 3;
  return Math.round(price * k * 100) / 100;
}

/** Every question's options as shown ("itemId: $a $b ..."), in order, for determinism checks. */
export const SEEN_OPTIONS: string[] = [];
/** Taps the option for `how` on the current question and waits for the result screen. */
export async function pickChoice(page: Page, right: How | How[]) {
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(tid(page, 'choice-5')).toBeVisible();
  const id = await currentItemId(page);
  const c = await choiceFor(page, ITEMS[id].price, right);
  SEEN_OPTIONS.push(id + ':' + (await page.locator('[data-testid^="choice-"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')).join(' '))));
  for (let k = 0; k < 20; k++) {
    await tid(page, `choice-${c.index}`).click({ force: true, timeout: 2000 }).catch(() => {});
    try { await expect(tid(page, 'screen-result')).toBeVisible({ timeout: 1200 }); break; } catch {}
  }
  await expect(tid(page, 'screen-result')).toBeVisible();
  return { id, value: c.value, label: c.label, index: c.index, how: c.how };
}

/** Result -> next question / summary, passing through any upgrade interstitials. */
export async function nextFromResult(page: Page, onUpgrade?: (status: string) => void) {
  await press(page, 'btn-next');
  for (;;) {
    const up = tid(page, 'screen-upgrade');
    const next = page.locator('[data-testid="screen-round"], [data-testid="screen-summary"]').first();
    await expect(up.or(next)).toBeVisible();
    if (await up.isVisible()) {
      onUpgrade?.(await gtext(page, 'new-status'));
      await press(page, 'btn-upgrade-continue');
      continue;
    }
    break;
  }
}

/** Answers the current question right or wrong; returns the item id. */
export async function answer(page: Page, right: How = true, onUpgrade?: (status: string) => void) {
  const r = await pickChoice(page, right);
  await nextFromResult(page, onUpgrade);
  return r.id;
}

export async function playRun(page: Page, mode: 'daily' | 'practice', right: How | ((i: number) => How) = true, onUpgrade?: (s: string) => void) {
  await click(page, mode === 'daily' ? 'btn-daily' : 'btn-practice');
  const ids: string[] = [];
  // 10 questions (7 on a pre-2026-11-20 legacy daily): answer until the summary shows
  for (let i = 0; i < 12; i++) {
    ids.push(await answer(page, typeof right === 'function' ? right(i) : right, onUpgrade));
    if (await tid(page, 'screen-summary').isVisible()) break;
  }
  await expect(tid(page, 'screen-summary')).toBeVisible();
  return ids;
}

export async function finishSummary(page: Page) {
  await press(page, 'btn-summary-continue');
  await expect(tid(page, 'screen-map')).toBeVisible();
}

export async function reducedMotion(page: Page) {
  await click(page, 'nav-settings');
  await click(page, 'toggle-motion');
  await click(page, 'btn-back');
  await expect(tid(page, 'screen-map')).toBeVisible();
}

/** Save patching (E2E builds): enablePatches before open(), then patchSave runs `fn(s)` on the stored save and reloads to the map. */
export async function enablePatches(page: Page) {
  await page.addInitScript(() => {
    const src = sessionStorage.getItem('e2e.patch'); if (!src) return;
    sessionStorage.removeItem('e2e.patch');
    const k = 'pricelife.save.v1'; const s = JSON.parse(localStorage.getItem(k)!); (new Function('s', src))(s); localStorage.setItem(k, JSON.stringify(s));
  });
}
export async function patchSave(page: Page, fn: string) {
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('pricelife.save.v1'))).toBe(true);
  await page.evaluate((src) => sessionStorage.setItem('e2e.patch', src), fn);
  await page.reload();
  await expect(tid(page, 'screen-title-main').or(tid(page, 'screen-map'))).toBeVisible({ timeout: 30_000 });
  if (await tid(page, 'screen-title-main').isVisible()) await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
}

/** No outfit / tier labels shown near character portraits (David, Nov 20 10:01 AM): portraits + the player's name only. */
export const OUTFIT_LABEL = /\b(Ripped White Tee|Collared Shirt|Collared Blouse|Suit|King|Queen)\b|^START$|\b(7K|21K|63K|9K|27K|82K) pts\b/m;
export async function expectNoOutfitLabels(page: Page, screenId: string) {
  const txt = await page.locator(`[data-testid="${screenId}"]`).innerText();
  expect(txt, `${screenId} shows an outfit/tier label`).not.toMatch(OUTFIT_LABEL);
}
