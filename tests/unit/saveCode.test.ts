import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { formatSaveCode, isValidSaveCode, normalizeSaveCode, SAVE_ALPHABET, SAVE_CODE_LEN } from '../../src/leaderboard/saveCode';
import { SITE_URL } from '../../src/game/share';
import { PUBLIC_SITE } from '../../src/showdown/config';
import * as G from '../../src/game/state';
import { nicknameProblem } from '../../src/leaderboard/nickname';
import { validName } from '../../src/game/characters';

const SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123010000_save_codes.sql'), 'utf8');

test('save codes are 10 chars from a no-lookalike alphabet and display as XXXXX-XXXXX', () => {
  expect(SAVE_ALPHABET).toBe('23456789ABCDEFGHJKLMNPQRSTUVWXYZ');
  expect(SAVE_ALPHABET).toHaveLength(32);
  expect(SAVE_CODE_LEN).toBe(10);
  for (const ch of '01IO') expect(SAVE_ALPHABET.includes(ch)).toBe(false);
  expect(normalizeSaveCode('ab2de-fgh3j')).toBe('AB2DEFGH3J');
  expect(isValidSaveCode('AB2DE-FGH3J')).toBe(true);
  expect(formatSaveCode('ab2defgh3j')).toBe('AB2DE-FGH3J');
  expect(isValidSaveCode('AB2DE-FGH3')).toBe(false); // too short
  expect(isValidSaveCode('AB2DE-FGH3I')).toBe(false); // I is not in the alphabet
  expect(isValidSaveCode('AAAAAAAAAA')).toBe(true);
});

test('share and invite links use the apex site, not the leftover Netlify host', () => {
  expect(SITE_URL).toBe('https://pricelife.app');
  expect(PUBLIC_SITE).toBe('https://pricelife.app/');
});

test('restore adopts official server wealth and never the snapshot fortune', () => {
  const now = Date.UTC(2026, 10, 22, 17);
  const base = G.newSave(now);
  const snap = {
    ...base,
    profile: { ...base.profile, nickname: 'Kay', characterId: 'char2', onboarded: true },
    fortune: 9_999_999,
    daily: { ...base.daily, streak: 4, bestStreak: 4, lastDate: '2026-11-21' },
    run: { mode: 'practice', date: '2026-11-22', itemIds: ['x'], index: 0, guesses: [], startedAt: now, finished: false },
  };
  const s = G.applySaveSnapshot(snap, 1_200, now);
  expect(s.fortune).toBe(1_200);
  expect(s.profile.nickname).toBe('Kay');
  expect(s.profile.characterId).toBe('char2');
  expect(s.profile.onboarded).toBe(true);
  expect(s.daily.streak).toBe(4);
  expect(s.run).toBeNull();
  const unseeded = G.applySaveSnapshot(snap, 0, now);
  expect(unseeded.fortune).toBe(0);
});

test('first-run names follow the leaderboard (min 2, a letter, not reserved)', () => {
  expect(validName('Kay')).toBe('Kay');
  expect(validName('A')).toBeNull();
  expect(validName('You')).toBeNull();
  expect(validName('99')).toBeNull();
  expect(nicknameProblem('A')).toBe('short');
  expect(nicknameProblem('You')).toBe('reserved');
  expect(nicknameProblem('99')).toBe('letters');
});

test('save-code migration is a file only: hashed codes, device keys, rate limits, wealth clamp', () => {
  expect(SQL).toMatch(/Do NOT apply/);
  expect(SQL).toMatch(/leaderboard\.device_keys/);
  expect(SQL).toMatch(/leaderboard\.save_codes/);
  expect(SQL).toMatch(/leaderboard\.restore_rate/);
  expect(SQL).toMatch(/code_hash bytea not null unique/);
  expect(SQL).toMatch(/23456789ABCDEFGHJKLMNPQRSTUVWXYZ/);
  expect(SQL).toMatch(/\^\[23456789ABCDEFGHJKLMNPQRSTUVWXYZ\]\{10\}\$/);
  expect(SQL).toMatch(/check_restore_rate\('secret_fail'/);
  expect(SQL).toMatch(/check_restore_rate\('code_fail'/);
  expect(SQL).toMatch(/plausible_wealth/);
  expect(SQL).toMatch(/seeded is not true/);
  expect(SQL).toMatch(/public\.lb_whoami/);
  expect(SQL).toMatch(/public\.lb_save_code_issue/);
  expect(SQL).toMatch(/public\.lb_save_restore/);
  expect(SQL).not.toMatch(/email/i);
  expect(SQL).not.toMatch(/\bgoogle\b/i);
  // Fail counters run only after a bad code, not on the way into a successful restore.
  const failAt = SQL.indexOf("perform leaderboard.check_restore_rate('secret_fail'");
  const missAt = SQL.indexOf('if target is null then');
  const okAt = SQL.indexOf("perform leaderboard.check_restore_rate('secret_ok'");
  expect(failAt).toBeGreaterThan(0);
  expect(missAt).toBeGreaterThan(0);
  expect(okAt).toBeGreaterThan(missAt);
  expect(failAt).toBeLessThan(okAt);
});

test('PWA export redirects www.pricelife.app to the apex host and keeps the SPA fallback', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-www-'));
  fs.writeFileSync(path.join(tmp, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
  execFileSync('node', [path.join(__dirname, '../../scripts/pwa-postexport.cjs'), tmp], { stdio: 'pipe' });
  const html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
  expect(html).toContain('www.pricelife.app');
  expect(html).toContain('location.replace("https://pricelife.app"');
  const redirects = fs.readFileSync(path.join(tmp, '_redirects'), 'utf8');
  expect(redirects).toMatch(/https:\/\/www\.pricelife\.app\/\* +https:\/\/pricelife\.app\/:splat +301/);
  expect(redirects).toMatch(/\/\* +\/index\.html +200/);
  fs.rmSync(tmp, { recursive: true, force: true });
});
