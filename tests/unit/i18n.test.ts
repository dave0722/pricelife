import * as fs from 'fs';
import * as path from 'path';
import { TR, TR_CONFLICTS } from '../../src/i18n/tr';
import { t, pickLang, _setLangForTest } from '../../src/i18n';

/** Every English key used in src (t / tx / tk / tl with a literal first argument). */
function keysInSrc(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) { if (f !== 'i18n') walk(p); continue; }
      if (!/\.tsx?$/.test(f)) continue;
      const src = fs.readFileSync(p, 'utf8');
      const re = /\b(?:t|tx|tk|tl)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) out.set((m[1] ?? m[2]).replace(/\\(.)/g, '$1'), path.relative(process.cwd(), p));
    }
  };
  walk(path.join(__dirname, '../../src'));
  return out;
}
const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

test('every locale has every key, with the same {placeholders}', () => {
  const missing: string[] = [];
  const bad: string[] = [];
  const keys = keysInSrc();
  expect(keys.size).toBeGreaterThan(300);
  for (const [k, file] of keys) {
    const row = TR[k];
    if (!row || row.length !== 5 || row.some((s) => !s || !s.trim())) { missing.push(`${file}: ${k}`); continue; }
    for (const s of row) if (vars(s) !== vars(k)) bad.push(`${k} -> ${s}`);
  }
  expect(missing).toEqual([]);
  expect(bad).toEqual([]);
  expect(TR_CONFLICTS).toEqual([]);
});

test('detection and fallback', () => {
  expect(pickLang(['es-MX', 'en'])).toBe('es');
  expect(pickLang(['en-IN', 'hi'])).toBe('en'); // an English browser in India stays English
  expect(pickLang(['hi-IN'])).toBe('hi');
  expect(pickLang(['pt-BR'])).toBe('pt');
  expect(pickLang(['ja', 'zz'])).toBe('en');
  _setLangForTest('es');
  expect(t('Delete')).toBe('Borrar');
  expect(t('No such key {n}', { n: 3 })).toBe('No such key 3');
  _setLangForTest('en');
  expect(t('QUESTION {n}', { n: 2 })).toBe('QUESTION 2');
});
