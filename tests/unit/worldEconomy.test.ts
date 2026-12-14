import { newLedger, credit, debit, walletOf, WORLD_DAY_POINTS, isClaimed } from '../../src/world/economy';
import { HUNTS, huntPoints, collection, huntsIn } from '../../src/world/hunts';
import { CONTRACTS, suitability, knock, jobPoints } from '../../src/world/deliveries';
import { WORLD_VEHICLES } from '../../src/world/vehicles';
import { ITEMS_V3 } from '../../src/game/itemsV3';

describe('World economy ledger (t926u)', () => {
  it('credits once per ref, never twice', () => {
    const a = credit(newLedger(), { source: 'price_hunt', ref: 'h1', points: 70, fortune: 50000, label: 'x' }); expect(a.ok).toBe(true);
    const b = credit(a.ledger, { source: 'price_hunt', ref: 'h1', points: 70, fortune: 50000, label: 'x' }); expect(b.ok).toBe(false); if (!b.ok) expect(b.reason).toBe('duplicate');
  });
  it('lifetime and balance stay consistent; debit never goes negative', () => {
    const a = credit(newLedger(), { source: 'delivery', ref: 'c1:d', points: 100, fortune: 0, label: 'x' }); if (!a.ok) throw 0;
    const w = walletOf(a.ledger, 0); expect(w.cash).toBe(a.tx.amount); expect(w.worldLifetime).toBe(a.tx.amount);
    expect(debit(a.ledger, { source: 'repair', ref: 'r', amount: w.cash + 1, cash: w.cash, label: 'r' }).ok).toBe(false);
    const d = debit(a.ledger, { source: 'repair', ref: 'r', amount: 10, cash: w.cash, label: 'r' }); if (!d.ok) throw 0;
    expect(walletOf(d.ledger, 0).cash).toBe(w.cash - 10); expect(d.ledger.lifetime).toBe(a.ledger.lifetime);
  });
  it('enforces the World day cap', () => {
    let l = newLedger(); for (let i = 0; i < 40; i++) { const r = credit(l, { source: 'price_hunt', ref: `h${i}`, points: 100, fortune: 0, label: 'x' }); if (r.ok) l = r.ledger; }
    expect(l.tx.reduce((s, t) => s + t.points, 0)).toBe(WORLD_DAY_POINTS);
  });
});
describe('Price Hunts', () => {
  it('every hunt price comes from the PriceLife item DB', () => { const byId = new Map(ITEMS_V3.map((i) => [i.id, i.price])); for (const h of HUNTS) if (byId.has(h.itemId)) expect(h.price).toBe(byId.get(h.itemId)); expect(HUNTS.length).toBe(48); });
  it('accuracy tiers', () => { const h = HUNTS[0]; expect(huntPoints(h, h.price).tier.id).toBe('legendary'); expect(huntPoints(h, h.price * 1.04).tier.id).toBe('excellent'); expect(huntPoints(h, h.price * 3).tier.id).toBe('miss'); });
  it('collection completes at 8/8', () => { const all = huntsIn('starter'); expect(collection('starter', () => true)).toEqual({ found: all.length, total: all.length, done: true }); });
});
describe('Deliveries', () => {
  it('suitability: large cargo needs a cargo vehicle', () => { const c = CONTRACTS.find((x) => x.large)!; const bike = WORLD_VEHICLES.find((v) => /bike|scooter/i.test(v.name)); if (bike) expect(suitability(c, bike).ok).toBe(false); });
  it('fragile knocks cut condition and pay', () => { const c = CONTRACTS.find((x) => x.type === 'fragile')!; const n = knock(c, 100, 3); expect(n).toBeLessThan(100);
    expect(jobPoints(c, { condition: n, bonus: 0 }, c.minSeconds + 5).points).toBeLessThan(jobPoints(c, { condition: 100, bonus: 0 }, c.minSeconds + 5).points); });
  it('ledger duplicate guard is per contract per day', () => { const r = credit(newLedger(), { source: 'delivery', ref: 'starter-1:2026-12-03', points: 50, fortune: 0, label: 'x' }); if (!r.ok) throw 0; expect(isClaimed(r.ledger, 'delivery', 'starter-1:2026-12-03')).toBe(true); });
});

test('live World money: claims come from the server, history lines never add to cash (t1010u)', () => {
  const { ledgerFromServer, serverBooked, newLedger, isClaimed, walletOf } = require('../../src/world/economy');
  let l = ledgerFromServer(newLedger(), { hunts: ['hunt-v3-video-game'], collections: ['starter'], deliveries: ['job-starter-0:2026-12-04'] });
  expect(isClaimed(l, 'price_hunt', 'hunt-v3-video-game')).toBe(true);
  expect(isClaimed(l, 'delivery', 'job-starter-0:2026-12-04')).toBe(true);
  l = serverBooked(l, { source: 'price_hunt', ref: 'hunt-v3-turkey-16-lb', amount: 5000, label: 'x' }).ledger;
  l = serverBooked(l, { source: 'repair', ref: 'kei-van:full:1', amount: -300, label: 'y', claim: false }).ledger;
  expect(isClaimed(l, 'repair', 'kei-van:full:1')).toBe(false);
  expect(walletOf(l, 12345).cash).toBe(12345); // the board wealth is the cash; the overlay stays 0
});
