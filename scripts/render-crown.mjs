// Renders assets-src/brand/crown.svg (the in-app wordmark crown) to a crisp transparent PNG for the TikTok end card.
// node scripts/render-crown.mjs  ->  marketing/raw/crown.png (600 px wide)
import { chromium } from '@playwright/test';
import fs from 'fs';
const svg = fs.readFileSync('assets-src/brand/crown.svg', 'utf8').replace('width="50" height="31"', 'width="600" height="372"');
const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome' });
const p = await b.newPage({ viewport: { width: 620, height: 392 } });
await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await p.locator('svg').screenshot({ path: 'marketing/raw/crown.png', omitBackground: true });
await b.close();
console.log('wrote marketing/raw/crown.png');
