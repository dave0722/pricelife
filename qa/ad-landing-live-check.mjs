// Read-only live check: first visit with fbclid lands in a round; a returning player (save present) with fbclid sees the Title.
// Every *.supabase.co request is aborted and service workers are blocked: nothing is written to live data.
import { chromium } from 'playwright';
const b = await chromium.launch();
for (const [label, save] of [['first visit', null], ['returning player', JSON.stringify({ version: 2, createdAt: Date.now() - 86400000, profile: { characterId: 'char1', nickname: '', onboarded: true }, fortune: 5000, highestTierSeen: 0, rideFloor: 0, rideRev: 3, tierRev: 2, settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true } })]]) {
  for (const host of ['https://pricelife.app', 'https://www.pricelife.app']) {
    const ctx = await b.newContext({ viewport: { width: 393, height: 780 }, isMobile: true, serviceWorkers: 'block' });
    await ctx.route(/supabase\.co/, (r) => r.abort());
    if (save) await ctx.addInitScript((js) => { try { if (!localStorage.getItem('pricelife.save.v1')) localStorage.setItem('pricelife.save.v1', js); } catch {} }, save);
    const p = await ctx.newPage();
    await p.goto(`${host}/?fbclid=TEST_check&utm_source=facebook`);
    const r = await Promise.race([
      p.waitForSelector('[data-testid="road-item-name"]', { timeout: 60000 }).then(() => 'first question'),
      p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }).then(async () => { await p.waitForTimeout(2500); return (await p.$('[data-testid="road-item-name"]')) ? 'first question' : 'Title screen'; }),
    ]);
    console.log(`${label} @ ${host}: ${r} (url now ${p.url()})`);
    await ctx.close();
  }
}
await b.close();
