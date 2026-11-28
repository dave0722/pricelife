/**
 * David, Nov 21 2026 9:38 PM: "All the cars have to be accurate and different. No repeating items for different prices."
 * Whole live pool (v3 catalog + Higher-or-Lower exotics): one picture per item, no name twice, no same sale twice.
 */
import * as fs from 'fs';
import * as path from 'path';
import { ITEMS_V3 } from '../../src/game/itemsV3';
import { EXOTIC_ITEMS, RETIRED_EXOTIC_ITEMS, holItem, HOL_POOL } from '../../src/game/holPool';
import { ITEM_IMG } from '../../src/ui/itemImages';

const ALL = [...ITEMS_V3, ...EXOTIC_ITEMS];

test('0 shared images across the whole pool, and every image exists', () => {
  const by = new Map<string, string[]>();
  for (const it of ALL) { expect(ITEM_IMG[it.image]).toBeTruthy(); by.set(it.image, [...(by.get(it.image) ?? []), it.name]); }
  const shared = [...by].filter(([, names]) => names.length > 1);
  expect(shared).toEqual([]);
  // and no two image keys point at the same file either (read from the registries' source: jest stubs the files)
  const src = ['itemImages.ts', 'itemImagesV3.ts'].map((f) => fs.readFileSync(path.join(__dirname, '../../src/ui', f), 'utf8')).join('\n');
  const fileOf = new Map([...src.matchAll(/^\s*([a-z0-9_]+):\s*require\('([^']+)'\)/gm)].map((m) => [m[1], m[2]]));
  const used = ALL.map((i) => fileOf.get(i.image) ?? i.image);
  expect(used.filter((f, i) => used.indexOf(f) !== i)).toEqual([]);
});

test('0 duplicate items: unique ids, unique names, no sale listed twice at different prices', () => {
  expect(new Set(ALL.map((i) => i.id)).size).toBe(ALL.length);
  const names = ALL.map((i) => i.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  // the six merged sales exist once each
  for (const re of [/salvator|da vinci/i, /uhlenhaut|1955 mercedes/i, /pink (star|diamond)/i, /ferrari/i, /stegosaurus/i, /trip to space station|iss seat/i]) {
    expect(ALL.filter((i) => re.test(i.name)).length).toBe(1);
  }
  // same kind of thing at two prices (parent review, Nov 21 10:05 PM): at most one of each
  for (const re of [/t\. ?rex (skeleton|"stan")/i, /t\. ?rex tooth/i, /arcade/i, /jersey.*(record)|record.*jersey/i, /team sale/i, /\b(nes|n64|mario)\b|record video game/i, /island/i, /ounce of (gold|silver)/i, /baseball card/i, /space (flight )?seat|seat on a space/i]) {
    expect([re.source, ALL.filter((i) => re.test(i.name)).map((i) => i.name)]).toEqual([re.source, expect.any(Array)]);
    expect(ALL.filter((i) => re.test(i.name)).length).toBeLessThanOrEqual(1);
  }
});

test('merged-away exotic ids still resolve (saved runs, old 1v1 rounds) to the one remaining item', () => {
  expect(holItem('hol-salvator-mundi')?.id).toBe('v3-record-painting');
  expect(holItem('hol-ferrari-gto')?.name).toBe('1962 Ferrari Race Car');
  expect(holItem('hol-iss-seat')?.id).toBe('v3-trip-to-space-station');
});

test('exotics taken out of the draw still resolve for old rounds but are never drawn', () => {
  expect(RETIRED_EXOTIC_ITEMS.map((i) => i.id).sort()).toEqual(['hol-first-space-seat', 'hol-hawaiian-island', 'hol-honus-wagner', 'hol-sue-trex']);
  for (const it of RETIRED_EXOTIC_ITEMS) { expect(holItem(it.id)?.name).toBe(it.name); expect(HOL_POOL.some((i) => i.id === it.id)).toBe(false); }
});
