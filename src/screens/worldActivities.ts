/**
 * PRICELIFE WORLD activities controller (t926u): Price Hunts + High-Value Deliveries on top of the central economy
 * (src/world/economy.ts). Owns the local ledger, the active job (both persisted on this device), the city points the
 * scene shows, and the cash-reward pop. Preview / ?unlockAll: local ledger only, never a live DB write.
 * Live (WORLD_MONEY_LIVE, David t1010u): every reward and spend goes through the server (World money counts on the board);
 * the server recomputes each reward, the client never sends a gain, and the shown cash is the board wealth.
 */

/** Call a World RPC; a device with no board row yet gets its Player###### first (World play counts as play), then one retry. */
async function liveCall<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    if (e instanceof LbError && e.code === 'not_registered') { await ensureBoardPlaceholder(); return await f(); }
    throw e;
  }
}
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WorldScene, WorldPoi } from '../world/scene';
import { WORLD_RACE_SERVER } from '../world/raceConfig';
import { loadLedger, saveLedger, credit, debit, walletOf, isClaimed, ledgerFromServer, serverBooked, legacyHuntReplays, legacyLeft, markLegacyMigrated, WORLD_MONEY_LIVE, type Ledger, type Tx } from '../world/economy';
import { lbApi, LbError } from '../leaderboard/api';
import { applyServerWealth, ensureBoardPlaceholder, wealthSyncNow } from '../leaderboard/wealthSync';
import { HUNTS, HUNT_BY_ID, RARITY, huntPoints, collection, COLLECTION_BONUS_POINTS, type HuntItem, type HuntTier } from '../world/hunts';
import { CONTRACTS, CONTRACT_BY_ID, JOB_TYPE, suitability, knock, jobPoints, loadJob, saveJob, jobDroppedByUpdate, type ActiveJob, type Contract } from '../world/deliveries';
import { BOARD_SPOT } from '../world/spots';
import { DISTRICTS, DISTRICT_BY_ID, type DistrictId } from '../world/districts';
import { WORLD_VEHICLE_BY_ID } from '../world/vehicles';
import { nyDateKey } from '../game/time';

export interface Reveal { hunt: HuntItem; guess: number; pct: number; tier: HuntTier; points: number; earned: number; status: 'paid' | 'duplicate' | 'day_cap' | 'practice'; found: number; total: number; collectionEarned: number }
export interface CashPop { id: string; amount: number; label: string }

export function useWorldActivities(scene: WorldScene | null, fortune: number, unlocked: ReadonlySet<string>, toast: (m: string) => void) {
  const [ledger, setLedgerS] = useState<Ledger>(loadLedger);
  const [job, setJobS] = useState<ActiveJob | null>(loadJob);
  const [hunt, setHuntS] = useState<HuntItem | null>(null);
  const pendingPop = useRef<Tx | null>(null); // a hunt's cash pop plays once its reveal sheet closes (no overlap)
  const setHunt = (h: HuntItem | null) => { setHuntS(h); if (!h && pendingPop.current) { const t = pendingPop.current; pendingPop.current = null; setTimeout(() => showPop(t), 120); } };
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [board, setBoard] = useState<DistrictId | null>(null);
  const [pop, setPop] = useState<CashPop | null>(null);
  const [jobMsg, setJobMsg] = useState<string | null>(jobDroppedByUpdate ? 'Delivery routes were updated, so your open job was cancelled. Nothing was lost: pick a new contract at the job board.' : null);
  const [serverVehicles, setServerVehicles] = useState<string[]>([]); // live: dealership vehicles the server says you own
  const L = useRef(ledger); L.current = ledger; const J = useRef(job); J.current = job;
  const setLedger = (l: Ledger) => { L.current = l; setLedgerS(l); saveLedger(l); };
  const setJob = (j: ActiveJob | null) => { J.current = j; setJobS(j); saveJob(j); };
  const wallet = useMemo(() => walletOf(ledger, fortune), [ledger, fortune]);
  const open = (d: DistrictId) => DISTRICT_BY_ID[d].ord === 0 || unlocked.has(d);
  const cashNow = () => walletOf(L.current, fortune).cash;
  const showPop = (tx: Tx) => { if (tx.amount > 0) { setPop({ id: tx.id, amount: tx.amount, label: tx.label }); setTimeout(() => setPop((p) => (p?.id === tx.id ? null : p)), 2600); } };

  // the points the city shows: unclaimed hunts in open districts, one job board per open district, the active job's target
  const pois = useMemo<WorldPoi[]>(() => {
    const out: WorldPoi[] = [];
    for (const h of HUNTS) if (open(h.district) && !isClaimed(ledger, 'price_hunt', h.id)) out.push({ id: h.id, kind: 'hunt', x: h.spot.x, z: h.spot.z, y: h.spot.y, color: RARITY[h.rarity].color, label: 'PRICE HUNT', r: 3.2 });
    for (const d of DISTRICTS) if (open(d.id)) { const b = BOARD_SPOT(d.id); out.push({ id: `board-${d.id}`, kind: 'board', x: b.x, z: b.z, y: b.y, color: '#FFD23F', label: 'DELIVERY JOBS', r: 3.5, beam: 18 }); }
    if (job) { const c = CONTRACT_BY_ID[job.id]; const t = job.stage === 'pickup' ? c.pickup : c.stops[job.stop];
      out.push({ id: `job-${job.stage}`, kind: job.stage === 'pickup' ? 'pickup' : 'drop', x: t.x, z: t.z, y: t.y, color: job.stage === 'pickup' ? '#4CD07D' : '#FF3FD0', label: job.stage === 'pickup' ? 'LOAD CARGO' : 'DELIVER', r: 5, beam: 34 }); }
    return out; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledger, job, unlocked]);
  useEffect(() => { scene?.setPois(pois); }, [scene, pois]);
  useEffect(() => { scene?.setCargo(!!job && job.stage === 'drop'); }, [scene, job]);
  // live: the server's claims are the truth; then the one-time replay of device-only Price Hunts (see legacyHuntReplays)
  useEffect(() => { if (!WORLD_MONEY_LIVE) return; let off = false;
    (async () => {
      try { const w = await lbApi.worldWallet(); if (off) return; if (w.registered) { setLedger(ledgerFromServer(L.current, w)); setServerVehicles(w.vehicles ?? []); } } catch { /* offline: cached claims */ }
      const todo = legacyLeft() ?? legacyHuntReplays(); if (!todo.length) return;
      const left = [...todo];
      while (left.length && !off) { const it = left[0];
        try { const r = await liveCall(() => lbApi.worldHuntClaim(it.hunt, it.guess));
          if (r.status === 'day_cap') break;
          if (r.status === 'ok' && HUNT_BY_ID[it.hunt]) { const b = serverBooked(L.current, { source: 'price_hunt', ref: it.hunt, amount: (r.earned ?? 0) + (r.collection_earned ?? 0), points: r.points, label: `Price Hunt (moved from this device): ${HUNT_BY_ID[it.hunt].name}` }); setLedger(b.ledger); }
          await applyServerWealth(r); left.shift();
        } catch (e) { if (e instanceof LbError && (e.code === 'bad_hunt' || e.code === 'bad_input')) { left.shift(); continue; } break; }
      }
      markLegacyMigrated(left); void wealthSyncNow();
    })();
    return () => { off = true; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guess = useCallback((h: HuntItem, g: number) => {
    const r = huntPoints(h, g); const before = collection(h.district, (id) => isClaimed(L.current, 'price_hunt', id));
    if (isClaimed(L.current, 'price_hunt', h.id)) { setReveal({ hunt: h, guess: g, pct: r.pct, tier: r.tier, points: r.points, earned: 0, status: 'duplicate', found: before.found, total: before.total, collectionEarned: 0 }); return; }
    if (WORLD_MONEY_LIVE) { void (async () => {
      try { const s = await liveCall(() => lbApi.worldHuntClaim(h.id, g)); void applyServerWealth(s);
        if (s.status === 'locked') { toast('Unlock this district first.'); return; }
        const found = s.found ?? before.found, total = s.total ?? before.total, ce = s.collection_earned ?? 0, e = s.earned ?? 0;
        if (s.status !== 'ok') { if (s.status === 'duplicate') setLedger(serverBooked(L.current, { source: 'price_hunt', ref: h.id, amount: 0, label: `Price Hunt: ${h.name}` }).ledger);
          setReveal({ hunt: h, guess: g, pct: r.pct, tier: r.tier, points: r.points, earned: 0, status: s.status === 'duplicate' ? 'duplicate' : 'day_cap', found, total, collectionEarned: ce }); return; }
        let b = serverBooked(L.current, { source: 'price_hunt', ref: h.id, amount: e, points: s.points ?? r.points, label: `Price Hunt: ${h.name}`, detail: { guess: g, price: h.price, pct: Math.round(r.pct * 100) / 100, tier: r.tier.id } });
        const tx0 = b.tx;
        if (ce > 0) b = serverBooked(b.ledger, { source: 'hunt_collection', ref: h.district, amount: ce, label: `${DISTRICT_BY_ID[h.district].name} collection complete` });
        setLedger(b.ledger); pendingPop.current = { ...tx0, amount: e + ce, label: ce ? `${tx0.label} + collection bonus` : tx0.label };
        setReveal({ hunt: h, guess: g, pct: r.pct, tier: r.tier, points: s.points ?? r.points, earned: e, status: 'paid', found, total, collectionEarned: ce });
      } catch (err) { toast(err instanceof LbError && err.code === 'rate_limited' ? 'Slow down a little, then try again.' : 'Could not reach the server. Try again.'); }
    })(); return; }
    const c = credit(L.current, { source: 'price_hunt', ref: h.id, points: r.points, fortune: cashNow(), label: `Price Hunt: ${h.name}`, detail: { guess: g, price: h.price, pct: Math.round(r.pct * 100) / 100, tier: r.tier.id } });
    if (!c.ok) { setReveal({ hunt: h, guess: g, pct: r.pct, tier: r.tier, points: r.points, earned: 0, status: c.reason === 'duplicate' ? 'duplicate' : 'day_cap', found: before.found, total: before.total, collectionEarned: 0 }); return; }
    let l = c.ledger; const after = collection(h.district, (id) => isClaimed(l, 'price_hunt', id)); let ce = 0;
    if (after.done) { const cc = credit(l, { source: 'hunt_collection', ref: h.district, points: COLLECTION_BONUS_POINTS(DISTRICT_BY_ID[h.district].ord), fortune: walletOf(l, fortune).cash, label: `${DISTRICT_BY_ID[h.district].name} collection complete` }); if (cc.ok) { l = cc.ledger; ce = cc.tx.amount; } }
    setLedger(l); pendingPop.current = { ...c.tx, amount: c.tx.amount + ce, label: ce ? `${c.tx.label} + collection bonus` : c.tx.label };
    setReveal({ hunt: h, guess: g, pct: r.pct, tier: r.tier, points: r.points, earned: c.tx.amount, status: 'paid', found: after.found, total: after.total, collectionEarned: ce });
  }, [fortune]);

  const accept = useCallback((c: Contract) => {
    if (J.current) { toast('Finish or cancel your current job first.'); return false; }
    const day = nyDateKey(Date.now()); if (isClaimed(L.current, 'delivery', `${c.id}:${day}`)) { toast('Already delivered today. New contracts tomorrow.'); return false; }
    setJob({ id: c.id, day, stage: 'pickup', stop: 0, startedAt: Date.now(), loadedAt: null, condition: 100, paidStops: 0, bonus: 0 }); setBoard(null); setJobMsg(`Pick up: ${c.cargo}`);
    if (WORLD_MONEY_LIVE) void liveCall(() => lbApi.worldDeliveryStart(c.id)).then((r) => { // the server stamps the start (its timer is the one that counts)
      if (r.status === 'done_today') { setJob(null); toast('Already delivered today. New contracts tomorrow.'); } else if (r.status === 'locked') { setJob(null); toast('Unlock this district first.'); }
    }).catch(() => { /* offline: finish will answer not_started */ });
    return true;
  }, []);
  const cancel = useCallback(() => { setJob(null); setJobMsg('Job cancelled'); }, []);
  const load = useCallback(() => {
    const j = J.current; if (!j || j.stage !== 'pickup' || !scene) return; const c = CONTRACT_BY_ID[j.id]; const v = WORLD_VEHICLE_BY_ID[scene.vehicleId()];
    const s = suitability(c, v); const onFoot = scene.pose().mode === 'foot';
    if (!s.ok) { toast(s.reason ?? 'Wrong vehicle'); return; }
    if (onFoot && v && !v.foot) { /* loading into your parked car is fine: you walked up to it */ }
    setJob({ ...j, stage: 'drop', loadedAt: Date.now(), bonus: s.bonus }); setJobMsg(`Loaded ${c.cargo}. Deliver to stop 1 of ${c.stops.length}`);
  }, [scene]);
  const deliver = useCallback(() => {
    const j = J.current; if (!j || j.stage !== 'drop') return; const c = CONTRACT_BY_ID[j.id]; const secs = (Date.now() - j.startedAt) / 1000;
    if (secs < c.minSeconds) { toast('Too fast to be real: drive the route.'); return; }
    const last = j.stop >= c.stops.length - 1;
    if (WORLD_MONEY_LIVE) { // live: a route pays once, at its last stop, through the server
      if (!last) { setJob({ ...j, stop: j.stop + 1, paidStops: j.paidStops + 1 }); setJobMsg(`Stop ${j.stop + 1} done. Next: stop ${j.stop + 2} of ${c.stops.length}`); return; }
      const r = jobPoints(c, j, secs); setJob(null);
      void (async () => { try { const s = await liveCall(() => lbApi.worldDeliveryFinish(c.id, j.condition, j.bonus)); void applyServerWealth(s);
        if (s.status === 'ok') { const b = serverBooked(L.current, { source: 'delivery', ref: `${c.id}:${j.day}`, amount: s.earned ?? 0, points: s.points, label: `Delivery: ${c.title}`, detail: { contract: c.id, seconds: Math.round(secs), condition: Math.round(j.condition) } }); setLedger(b.ledger); showPop(b.tx); setJobMsg(`Delivered! ${r.note}`.trim()); }
        else toast(s.status === 'duplicate' ? 'Already paid for this delivery today.' : s.status === 'day_cap' ? 'Daily World earnings limit reached.' : s.status === 'too_fast' ? 'Too fast to be real: drive the route.' : 'Job timer lost: take the job again.');
      } catch { toast('Could not reach the server. Try again.'); } })();
      return; }
    if (c.type === 'multi') { // each stop pays (more than the last), booked once per stop per day
      const cr = credit(L.current, { source: 'delivery', ref: `${c.id}:${j.day}:${j.stop}`, points: c.stopPoints[j.stop], fortune: cashNow(), label: `${c.title}: stop ${j.stop + 1}/${c.stops.length}`, detail: { contract: c.id, stop: j.stop } });
      let l = cr.ok ? cr.ledger : L.current; if (cr.ok) showPop(cr.tx);
      if (last) { const fin = credit(l, { source: 'delivery', ref: `${c.id}:${j.day}`, points: 0, fortune: walletOf(l, fortune).cash, label: `${c.title}: route complete` }); if (fin.ok) l = fin.ledger; setLedger(l); setJob(null); setJobMsg(`Route complete: ${c.title}`); }
      else { setLedger(l); setJob({ ...j, stop: j.stop + 1, paidStops: j.paidStops + 1 }); setJobMsg(`Stop ${j.stop + 1} done. Next: stop ${j.stop + 2} of ${c.stops.length}`); }
      return; }
    const r = jobPoints(c, j, secs);
    const cr = credit(L.current, { source: 'delivery', ref: `${c.id}:${j.day}`, points: r.points, fortune: cashNow(), label: `Delivery: ${c.title}`, detail: { contract: c.id, seconds: Math.round(secs), condition: Math.round(j.condition), note: r.note } });
    if (cr.ok) { setLedger(cr.ledger); showPop(cr.tx); setJobMsg(`Delivered! ${r.note}`.trim()); } else toast(cr.reason === 'duplicate' ? 'Already paid for this delivery today.' : 'Daily World earnings limit reached.');
    setJob(null);
  }, [fortune]);
  const impact = useCallback((level: number) => {
    const j = J.current; if (!j || j.stage !== 'drop') return; const c = CONTRACT_BY_ID[j.id]; const n = knock(c, j.condition, level); if (n === j.condition) return;
    if (n <= 0) { setJob(null); setJobMsg(`Cargo broken: ${c.cargo}. Job failed.`); toast('Cargo broken! Job failed.'); return; }
    setJob({ ...j, condition: n }); setJobMsg(`Careful! Cargo at ${Math.round(n)}%`);
  }, []);
  const onInteract = useCallback((kind: string, id?: string) => {
    if (kind === 'hunt' && id && HUNT_BY_ID[id]) { setReveal(null); setHunt(HUNT_BY_ID[id]); return true; }
    if (kind === 'board' && id) { setBoard(id.replace('board-', '') as DistrictId); return true; }
    if (kind === 'pickup') { load(); return true; } if (kind === 'drop') { deliver(); return true; }
    return false;
  }, [load, deliver]);
  /** spend World cash (repairs); never below zero */
  const spend = useCallback(async (amount: number, ref: string, label: string): Promise<boolean> => {
    if (WORLD_MONEY_LIVE) { // spending lowers the board cash, never lifetime earned
      try { const s = await liveCall(() => lbApi.worldSpendRepair(ref.toLowerCase().replace(/[^a-z0-9:+._-]/g, '-').slice(0, 100), amount)); void applyServerWealth(s);
        if (s.status === 'insufficient') { toast('Not enough cash.'); return false; }
        setLedger(serverBooked(L.current, { source: 'repair', ref, amount: -(s.spent || amount), label, claim: false }).ledger); return true;
      } catch { toast('Could not reach the server. Try again.'); return false; } }
    const r = debit(L.current, { source: 'repair', ref, amount, cash: cashNow(), label }); if (!r.ok) { toast(r.reason === 'insufficient' ? 'Not enough cash.' : 'Could not pay.'); return false; } setLedger(r.ledger); return true;
  }, [fortune]);
  /** buy a dealership vehicle: live = the server checks the level and charges its own price */
  const buyVehicle = useCallback(async (id: string, price: number, label: string): Promise<'ok' | 'cash' | 'level' | 'error'> => {
    if (!WORLD_MONEY_LIVE) return (await spend(price, `extra:${id}`, label)) ? 'ok' : 'cash';
    try { const s = await liveCall(() => lbApi.worldBuyVehicle(id)); void applyServerWealth(s);
      if (s.status === 'ok') { setLedger(serverBooked(L.current, { source: 'repair', ref: `extra:${id}`, amount: -(s.price ?? price), label, claim: false }).ledger); return 'ok'; }
      return s.status === 'owned' ? 'ok' : s.status === 'level' ? 'level' : 'cash';
    } catch { return 'error'; }
  }, [spend]);
  /** t1025u speedway prize: preview / ?unlockAll = the local ledger; live = ONLY through lb_world_race_claim once WORLD_RACE_SERVER is on
   *  (before the migration the live app pays nothing from the client: reason 'soon'). Never pays one race id twice. */
  const bookRace = useCallback(async (a: { ref: string; points: number; label: string; detail?: Tx['detail']; claim: { format: string; difficulty?: string; place: number; seconds: number; bestLap: number | null; expectPoints?: number } }): Promise<{ ok: boolean; paid: number; reason?: 'soon' | 'duplicate' | 'offline' | 'rejected' | 'stale' | 'bad'; capped?: boolean }> => {
    if (WORLD_MONEY_LIVE) {
      if (!WORLD_RACE_SERVER) return { ok: false, paid: 0, reason: 'soon' };
      try { const s = await liveCall(() => lbApi.worldRaceClaim({ race: a.ref, ...a.claim })); void applyServerWealth(s);
        if (s.status === 'ok') { const paid = s.earned ?? 0; const capped = !!s.capped;
          const b = serverBooked(L.current, { source: 'race', ref: a.ref, amount: paid, points: s.points, label: a.label, detail: a.detail }); setLedger(b.ledger); showPop(b.tx); return { ok: true, paid, capped }; }
        return { ok: false, paid: 0, reason: s.status === 'duplicate' ? 'duplicate' : s.status === 'stale' ? 'stale' : 'rejected' };
      } catch { return { ok: false, paid: 0, reason: 'offline' }; } }
    // preview / ?unlockAll: race points go through the same credit() as hunts and deliveries (fortune-based rate, 600 points/day cap)
    const r = credit(L.current, { source: 'race', ref: a.ref, points: a.points, fortune: cashNow(), label: a.label, detail: a.detail });
    if (!r.ok) return r.reason === 'day_cap' ? { ok: true, paid: 0, capped: true } : { ok: false, paid: 0, reason: r.reason === 'duplicate' ? 'duplicate' : 'bad' };
    setLedger(r.ledger); showPop(r.tx); return { ok: true, paid: r.tx.amount, capped: r.tx.points < Math.round(a.points) };
  }, [fortune]);
  const contract = job ? CONTRACT_BY_ID[job.id] : null;
  const target = job && contract ? (job.stage === 'pickup' ? contract.pickup : contract.stops[job.stop]) : null;
  const xTag = contract?.crossDistrict && contract.destDistrict ? ` [${DISTRICT_BY_ID[contract.district].name} → ${DISTRICT_BY_ID[contract.destDistrict].name} · ${contract.difficultyLabel ?? 'HARD'}]` : '';
  const objective = job && contract ? `${JOB_TYPE[contract.type].icon} ${job.stage === 'pickup' ? `Pick up ${contract.cargo} on ${contract.pickup.street}` : `Deliver ${contract.cargo}${contract.stops.length > 1 ? ` (stop ${job.stop + 1}/${contract.stops.length})` : ''}`}${xTag}` : null;
  return { ledger, wallet, job, contract, target, objective, jobMsg, setJobMsg, hunt, setHunt, reveal, setReveal, board, setBoard, pop, guess, accept, cancel, impact, onInteract, spend, buyVehicle, bookRace, serverVehicles, contracts: CONTRACTS };
}
