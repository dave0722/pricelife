/** Nov 28 2026: a paused-then-resumed Ladder was refused (too_late) and the result screen hid it. */
import * as fs from 'fs';
import * as path from 'path';
import { pendingWork, ladderSaveState, ladderUnsettled } from '../../src/leaderboard/queue';

const D = '2026-11-28';
const game = { daily: { history: { [D]: { points: 1000, ladder: { attempts: [['a', 'b']] } } } }, run: null } as any;
const base = { started: { [D]: true }, submitted: {}, doubleWanted: {}, doubled: {}, profileSig: 'x' } as any;

describe('ladder save state', () => {
  test('saving until the server answers; saved on ok / already', () => {
    expect(ladderSaveState(base, D, null)).toEqual({ state: 'saving' });
    expect(ladderSaveState({ ...base, submitted: { [D]: 'ok' } }, D, null)).toEqual({ state: 'saved' });
    expect(ladderSaveState({ ...base, submitted: { [D]: 'already' } }, D, 'server')).toEqual({ state: 'saved' });
  });
  test('a refusal or a network error is a visible failure with its code, never silent', () => {
    expect(ladderSaveState({ ...base, submitted: { [D]: 'rejected:too_late' } }, D, null)).toEqual({ state: 'failed', code: 'too_late' });
    expect(ladderSaveState(base, D, 'offline')).toEqual({ state: 'failed', code: 'offline' });
    expect(ladderSaveState(base, D, 'too_fast')).toEqual({ state: 'saving' });
  });
  test('too_late is still a permanent code (the client restarts once, then shows the error)', () => {
    expect(fs.readFileSync(path.join(__dirname, '../../src/leaderboard/api.ts'), 'utf8')).toMatch(/PERMANENT = new Set\([^)]*'too_late'/);
  });
});

describe('ladder restart after too_late', () => {
  test('a restart flag sends a fresh start first, then the submit', () => {
    const w = pendingWork({ ...base, restart: { [D]: true } }, game, D);
    expect(w.start).toBe(D);
    expect(w.submit).toBeUndefined();
    const w2 = pendingWork({ ...base, restart: {} }, game, D);
    expect(w2.start).toBeUndefined();
    expect(w2.submit?.ladder).toEqual([['a', 'b']]);
  });
});

describe('server wealth must not overwrite an unsaved Ladder', () => {
  test('unsettled until ok/already, only inside the server window', () => {
    expect(ladderUnsettled(base, game, D)).toBe(true);
    expect(ladderUnsettled({ ...base, submitted: { [D]: 'rejected:too_late' } }, game, D)).toBe(true);
    expect(ladderUnsettled({ ...base, submitted: { [D]: 'ok' } }, game, D)).toBe(false);
    expect(ladderUnsettled(base, game, '2026-11-30')).toBe(false);
    expect(ladderUnsettled({ ...base, optOut: true }, game, D)).toBe(false);
    expect(ladderUnsettled(base, { daily: { history: {} } }, D)).toBe(false);
  });
});

describe('pending migration', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../../supabase/pending/20261128120000_ladder_restart_stale_start.sql'), 'utf8');
  test('only refreshes a stale start while nothing is submitted for that day', () => {
    expect(sql).toMatch(/started_at < now\(\) - interval '10 minutes'/);
    expect(sql).toMatch(/not exists \(select 1 from leaderboard\.daily/);
    expect(sql).not.toMatch(/\b(drop|delete|truncate)\b/i);
  });
});

import { pendingWork } from '../../src/leaderboard/queue';
import { LADDER_PROGRESS_READY } from '../../src/leaderboard/progressGates';

test('mid-game Ladder wealth is queued only after the start is registered (and the gate is on)', () => {
  const game = { run: { mode: 'daily', date: '2026-12-01', finished: false, ladder: { attempts: [['c', null, null, null, null, null]] } }, daily: { history: {} } };
  const base = { started: {}, submitted: {}, doubleWanted: {}, doubled: {} };
  expect(pendingWork(base as any, game, '2026-12-01').start).toBe('2026-12-01');
  const started = { ...base, started: { '2026-12-01': true as const } };
  const w = pendingWork(started as any, game, '2026-12-01');
  if (LADDER_PROGRESS_READY) {
    expect(w.ladderProgress?.day).toBe('2026-12-01');
    expect(w.submit).toBeUndefined();
  } else {
    expect(w.ladderProgress).toBeUndefined();
  }
});
