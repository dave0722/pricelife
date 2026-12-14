// Home map: tags and dots stay one layer while scrolling or when the toolbar resizes (David, Nov 20 7:30 PM).
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, NY_NOON } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/map-scroll');
const T = NY_NOON(2026, 11, 20);
const VIEWS = [
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'phone-360x740', width: 360, height: 740 },
] as const;

type Mark = { id: string; node: { cx: number; cy: number; y: number; h: number }; tag: { x: number; y: number; w: number; h: number } };

async function marks(page: Page): Promise<Mark[]> {
  return page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[data-testid^="node-"]')] as HTMLElement[];
    return nodes.map((n) => {
      const id = n.getAttribute('data-testid')!.replace(/^node-/, '');
      const tag = document.querySelector(`[data-testid="milestone-${id}"]`) as HTMLElement | null;
      const nr = n.getBoundingClientRect();
      const tr = tag?.getBoundingClientRect();
      return {
        id,
        node: { cx: nr.x + nr.width / 2, cy: nr.y + nr.height / 2, y: nr.y, h: nr.height },
        tag: tr ? { x: tr.x, y: tr.y, w: tr.width, h: tr.height } : null,
      };
    }).filter((m) => m.tag) as Mark[];
  });
}

function offsets(rows: Mark[]) {
  return Object.fromEntries(rows.map((m) => [m.id, { dx: m.tag.x - m.node.cx, dy: m.tag.y - m.node.cy }]));
}

async function scrollMap(page: Page, dy: number) {
  await page.evaluate((delta) => {
    const host = document.querySelector('[data-testid="map-scroll"]') as HTMLElement | null;
    if (!host) return;
    const all = [host, ...host.querySelectorAll('*')] as HTMLElement[];
    const el = all.find((n) => {
      const s = getComputedStyle(n);
      return (s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowY === 'overlay') && n.scrollHeight > n.clientHeight + 2;
    }) ?? host;
    el.scrollTop += delta;
  }, dy);
}

async function runViewport(page: Page, vp: typeof VIEWS[number]) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await open(page, { now: T });
  await onboard(page);
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect(tid(page, 'map-neon')).toBeVisible();
  await page.waitForTimeout(200);

  const ids = async () => page.evaluate(() => ({
    nodes: [...document.querySelectorAll('[data-testid^="node-"]')].map((n) => n.getAttribute('data-testid')),
    tags: [...document.querySelectorAll('[data-testid^="milestone-"]')].map((n) => n.getAttribute('data-testid')),
    faces: document.querySelectorAll('[data-testid="map-character"]').length,
  }));

  const beforeCounts = await ids();
  expect(new Set(beforeCounts.nodes).size).toBe(7);
  expect(beforeCounts.nodes).toHaveLength(7);
  expect(new Set(beforeCounts.tags).size).toBe(7);
  expect(beforeCounts.tags).toHaveLength(7);
  expect(beforeCounts.faces).toBe(0);
  await expect(tid(page, 'map-vehicle')).toBeVisible();

  const before = await marks(page);
  expect(before).toHaveLength(7);
  const off0 = offsets(before);
  for (const m of before) {
    // tag sits beside or just below its dot, not far across the map
    expect(Math.abs(off0[m.id].dx), `${m.id} dx`).toBeLessThan(180);
    expect(Math.abs(off0[m.id].dy), `${m.id} dy`).toBeLessThan(80);
  }
  await page.screenshot({ path: path.join(OUT, `${vp.name}-before.png`) });

  await scrollMap(page, 140);
  await page.waitForTimeout(200);
  await scrollMap(page, -80);
  await page.waitForTimeout(200);

  const midCounts = await ids();
  expect(midCounts.nodes).toHaveLength(7);
  expect(midCounts.tags).toHaveLength(7);
  expect(new Set(midCounts.tags).size).toBe(7);
  expect(midCounts.faces).toBe(0);

  const mid = await marks(page);
  const off1 = offsets(mid);
  for (const id of Object.keys(off0)) {
    expect(off1[id].dx, `${id} dx after scroll`).toBeCloseTo(off0[id].dx, 0);
    expect(off1[id].dy, `${id} dy after scroll`).toBeCloseTo(off0[id].dy, 0);
  }

  // Toolbar-sized height change should not desync tags from dots (map scale is width-based).
  await page.setViewportSize({ width: vp.width, height: vp.height - 84 });
  await page.waitForTimeout(250);
  const afterHide = await marks(page);
  const off2 = offsets(afterHide);
  expect(afterHide).toHaveLength(7);
  for (const id of Object.keys(off0)) {
    expect(off2[id].dx, `${id} dx after toolbar`).toBeCloseTo(off0[id].dx, 0);
    expect(off2[id].dy, `${id} dy after toolbar`).toBeCloseTo(off0[id].dy, 0);
  }
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.waitForTimeout(150);

  const afterCounts = await ids();
  expect(afterCounts.tags).toHaveLength(7);
  expect(afterCounts.faces).toBe(0);
  await page.screenshot({ path: path.join(OUT, `${vp.name}-after.png`) });
}

for (const vp of VIEWS) {
  test(`home map stays aligned and has no duplicate tags or face badge on ${vp.name}`, async ({ page }) => {
    await runViewport(page, vp);
  });
}
