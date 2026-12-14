/**
 * Daily Ladder item names cut off (David t442u / AYE-55).
 * Uses scheduled Daily Ladder #28 (2026-12-19), which includes the pool's longest name
 * ("Marilyn's 'Happy Birthday' Dress"). All Supabase calls and the service worker are blocked.
 * Shots land in /workspace/screenshots/ladder-names/. Set LADDER_NAMES_PHASE=before|after.
 */
import { test, expect, Page, Route, Browser } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { open, onboard, tid, click, press, NY_NOON, enablePatches, patchSave } from './helpers';

const OUT = '/workspace/screenshots/ladder-names';
fs.mkdirSync(OUT, { recursive: true });

const PHASE = (process.env.LADDER_NAMES_PHASE === 'before' ? 'before' : 'after') as 'before' | 'after';
/** Scheduled day with the longest frozen-ladder name (32 chars). */
const DATE = '2026-12-19';
const T0 = NY_NOON(2026, 12, 19);
const LONG_NAME = "Marilyn's 'Happy Birthday' Dress";
const DAY_NAMES = [
  'Real Castle',
  'Record Tuna',
  "Marilyn's 'Happy Birthday' Dress",
  'Shakespeare First Folio',
  'Record License Plate',
  'Shredded Banksy Painting',
];
const CAPTION = `EXAMPLE DATA · Daily Ladder #28 (2026-12-19 schedule)`;

test.use({ deviceScaleFactor: 2 });

async function blockLive(page: Page) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route: Route) => { await route.abort(); });
  await page.addInitScript(() => {
    localStorage.setItem('pricelife.lb.net', '1');
    (globalThis as any).__pricelifeNoWebShare = true;
  });
}

async function boot(page: Page) {
  await blockLive(page);
  await enablePatches(page);
  await open(page, { now: T0, fresh: true, fast: true });
  await onboard(page, 'Tester');
  await patchSave(page, `s.settings = Object.assign({}, s.settings, { reducedMotion: true });`);
}

async function dragTo(page: Page, from: string, to: string) {
  const a = (await tid(page, from).boundingBox())!;
  const b = (await tid(page, to).boundingBox())!;
  const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = b.x + b.width / 2, by = b.y + b.height * 0.75;
  await page.mouse.move(ax, ay); await page.mouse.down();
  for (let k = 1; k <= 10; k++) { await page.mouse.move(ax + (bx - ax) * k / 10, ay + (by - ay) * k / 10); await page.waitForTimeout(16); }
  await page.mouse.up();
}

async function S(page: Page) {
  await page.waitForFunction(() => typeof (globalThis as any).__pricelifeLadder === 'function');
  return page.evaluate(() => (globalThis as any).__pricelifeLadder());
}


async function throughUpgrade(page: Page) {
  for (let i = 0; i < 8; i++) {
    const up = tid(page, 'screen-upgrade');
    const sum = tid(page, 'screen-summary');
    await expect(up.or(sum)).toBeVisible({ timeout: 15_000 });
    if (await up.isVisible()) { await press(page, 'btn-upgrade-continue'); continue; }
    break;
  }
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
}
async function placeAll(page: Page, order: string[]) {
  for (let i = 0; i < 6; i++) {
    const s = await S(page);
    if (s.slots[i] === order[i]) continue;
    await dragTo(page, s.tray.includes(order[i]) ? `ladder-tray-${order[i]}` : `ladder-on-${s.slots.indexOf(order[i])}`, `ladder-step-${i}`);
  }
  await expect.poll(async () => (await S(page)).slots.join('|')).toBe(order.join('|'));
}

type NameMeasure = {
  name: string;
  found: boolean;
  fontSize?: string;
  lineClamp?: string;
  textOverflow?: string;
  whiteSpace?: string;
  clientWidth?: number;
  scrollWidth?: number;
  clientHeight?: number;
  scrollHeight?: number;
  truncated?: boolean;
};

async function measureTrayNames(page: Page): Promise<NameMeasure[]> {
  return page.evaluate((names: string[]) => {
    const tray = document.querySelector('[data-testid="ladder-tray"]');
    const all = tray ? Array.from(tray.querySelectorAll('*')) : [];
    return names.map((name) => {
      const el = all.find((e) => (e.textContent || '').trim() === name && e.childElementCount === 0) as HTMLElement | undefined;
      if (!el) return { name, found: false };
      const cs = getComputedStyle(el);
      const clamp = (cs as any).webkitLineClamp ? String((cs as any).webkitLineClamp) : '';
      const truncated = el.scrollWidth > el.clientWidth + 1
        || el.scrollHeight > el.clientHeight + 1
        || (cs.textOverflow || '').includes('ellipsis') && el.scrollWidth > el.clientWidth + 0.5;
      return {
        name,
        found: true,
        fontSize: cs.fontSize,
        lineClamp: clamp,
        textOverflow: cs.textOverflow,
        whiteSpace: cs.whiteSpace,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        truncated,
      };
    });
  }, DAY_NAMES);
}

function captionShot(src: string, caption: string) {
  const tmp = src + '.raw.png';
  fs.renameSync(src, tmp);
  const escaped = caption.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const py = `
from PIL import Image, ImageDraw, ImageFont
im = Image.open(${JSON.stringify(tmp)}).convert("RGBA")
h = 44
out = Image.new("RGBA", (im.width, im.height + h), (10, 6, 30, 255))
out.paste(im, (0, 0))
d = ImageDraw.Draw(out)
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
except Exception:
    font = ImageFont.load_default()
label = ${JSON.stringify(caption)}
d.rectangle((0, im.height, im.width, im.height + h), fill=(10, 6, 30, 255))
d.text((16, im.height + 10), label, fill=(255, 228, 107, 255), font=font)
out.save(${JSON.stringify(src)})
`;
  const script = src + '.label.py';
  fs.writeFileSync(script, py);
  execSync(`python3 ${JSON.stringify(script)}`, { stdio: 'inherit' });
  fs.unlinkSync(tmp);
  fs.unlinkSync(script);
}

async function shot(page: Page, file: string) {
  const dest = path.join(OUT, file);
  await page.screenshot({ path: dest, animations: 'disabled' });
  captionShot(dest, CAPTION);
}

function inViewport(box: { y: number; height: number }, h: number, id: string) {
  expect(box.y, id).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, id).toBeLessThanOrEqual(h + 2);
}

test(`ladder long names ${PHASE} at 390 and 360`, async ({ browser }: { browser: Browser }) => {
  const report: any = { phase: PHASE, viewports: {} };
  for (const vp of [{ w: 390, h: 844, tag: '390x844' }, { w: 360, h: 640, tag: '360x640' }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await boot(page);
    await click(page, 'btn-ladder');
    await expect(tid(page, 'screen-ladder')).toBeVisible();
    await expect(tid(page, 'ladder-number')).toHaveText('DAILY LADDER #28');
    await expect(tid(page, 'ladder-tray')).toContainText(LONG_NAME);
    const measures = await measureTrayNames(page);
    const sub = (await tid(page, 'ladder-submit').boundingBox())!;
    inViewport(sub, vp.h, 'ladder-submit');
    const prefix = PHASE === 'before' ? '01' : '05';
    const playFile = PHASE === 'before'
      ? (vp.w === 390 ? '01-before-gameplay-390x844.png' : '02-before-gameplay-360x640.png')
      : (vp.w === 390 ? '05-after-gameplay-390x844.png' : '06-after-gameplay-360x640.png');
    await shot(page, playFile);

    const s = await S(page);
    await placeAll(page, s.ids);
    await click(page, 'ladder-submit');
    await throughUpgrade(page);
    const resultFile = PHASE === 'before'
      ? (vp.w === 390 ? '03-before-result-390x844.png' : '04-before-result-360x640.png')
      : (vp.w === 390 ? '07-after-result-390x844.png' : '08-after-result-360x640.png');
    await shot(page, resultFile);
    const share = (await tid(page, 'btn-share').boundingBox())!;
    const home = (await tid(page, 'btn-summary-continue').boundingBox())!;
    inViewport(share, vp.h, 'btn-share');
    inViewport(home, vp.h, 'btn-summary-continue');

    report.viewports[vp.tag] = {
      measures,
      anyTruncated: measures.some((m) => m.truncated),
      submitBottom: sub.y + sub.height,
      viewportH: vp.h,
    };
    await ctx.close();
  }
  const dump = path.join(OUT, `${PHASE}-measures.json`);
  fs.writeFileSync(dump, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (PHASE === 'after') {
    for (const tag of Object.keys(report.viewports)) {
      const v = report.viewports[tag];
      for (const m of v.measures) {
        expect(m.found, `${tag} missing ${m.name}`).toBe(true);
        expect(m.truncated, `${tag} truncated ${m.name}`).toBe(false);
      }
    }
  }
});
