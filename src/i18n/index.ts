/**
 * UI localization (David, Nov 26 2026 12:17 PM: "Need the languages to change based on location of users").
 *
 * No tracking, no PII: the language comes from the browser's own language list (navigator.languages). Nothing is sent
 * anywhere. A manual choice from Settings is kept only in this device's local storage ("pricelife.lang").
 *
 * Keys are the English strings themselves, so a missing translation simply shows English. Translations live in ./tr/*
 * as [es, pt-BR, fr, de, hi] tuples; tests/unit/i18n.test.ts checks every t('…') / tk('…') key in src has all of them.
 */
import { TR } from './tr';

export const LANGS = ['en', 'hi', 'es', 'pt', 'fr', 'de'] as const;
export type Lang = (typeof LANGS)[number];
export type LangPref = Lang | 'auto';
/** Column of each language in the translation tuples. */
const COL: Record<Exclude<Lang, 'en'>, number> = { es: 0, pt: 1, fr: 2, de: 3, hi: 4 };
/** Native names for the Settings picker (never translated). */
export const LANG_NAMES: Record<LangPref, string> = { auto: 'Auto', en: 'English', es: 'Español', pt: 'Português', fr: 'Français', de: 'Deutsch', hi: 'हिन्दी' };
/** BCP-47 tag per language, for <html lang> and Intl. */
export const LANG_TAG: Record<Lang, string> = { en: 'en', es: 'es', pt: 'pt-BR', fr: 'fr', de: 'de', hi: 'hi' };

/**
 * Copy David asked to keep exactly as on live (Road to Riches tile, Price Ride name). Translations exist for it but
 * stay off until he says otherwise: flip this to true to translate it too.
 */
export const TRANSLATE_LOCKED_COPY = false;

const PREF_KEY = 'pricelife.lang';

/** First supported language in a browser language list, e.g. ['es-MX', 'en'] -> 'es'. Unknown -> 'en'. */
export function pickLang(list: readonly (string | null | undefined)[] | null | undefined): Lang {
  for (const raw of list ?? []) {
    const base = String(raw ?? '').toLowerCase().split(/[-_]/)[0];
    if ((LANGS as readonly string[]).includes(base)) return base as Lang;
  }
  return 'en';
}

function browserLangs(): string[] {
  try {
    const n: any = typeof navigator !== 'undefined' ? navigator : null;
    if (!n) return [];
    if (Array.isArray(n.languages) && n.languages.length) return n.languages;
    return n.language ? [n.language] : [];
  } catch { return []; }
}

function readPref(): LangPref {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(PREF_KEY) : null;
    if (v && (v === 'auto' || (LANGS as readonly string[]).includes(v))) return v as LangPref;
  } catch {}
  return 'auto';
}

let pref: LangPref = readPref();
let cur: Lang = pref === 'auto' ? pickLang(browserLangs()) : pref;
const subs = new Set<() => void>();

/**
 * Hindi: the UI fonts (Inter, Montserrat) have no Devanagari glyphs. On web, Noto Sans Devanagari (SIL OFL, ~46 KB per
 * weight, public/fonts) is added under the SAME family names with a Devanagari unicode-range, so Latin text keeps the
 * neon fonts and Hindi letters render in Noto. Only loaded when the UI is in Hindi.
 */
const DEVA_FAMILIES: [string, number][] = [['Inter', 500], ['InterBold', 800], ['MontserratXBI', 800], ['MontserratBlackI', 800], ['MontserratXB', 800], ['MontserratB', 800]];
function ensureDevanagariFont() {
  try {
    if (typeof document === 'undefined' || document.getElementById('pl-deva-font')) return;
    const range = 'U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+25CC, U+A8E0-A8FF';
    const css = DEVA_FAMILIES.map(([fam, w]) => `@font-face{font-family:'${fam}';src:url('/fonts/NotoSansDevanagari-${w}.woff2') format('woff2');font-display:swap;unicode-range:${range};}`).join('');
    const st = document.createElement('style'); st.id = 'pl-deva-font'; st.textContent = css; document.head.appendChild(st);
  } catch {}
}
function applyDocLang() {
  try { if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = LANG_TAG[cur]; } catch {}
  if (cur === 'hi') ensureDevanagariFont();
}
applyDocLang();

export function getLang(): Lang { return cur; }
export function getLangPref(): LangPref { return pref; }
/** Settings picker: 'auto' follows the browser again. Saved on this device only. */
export function setLangPref(p: LangPref) {
  pref = p;
  try { if (typeof localStorage !== 'undefined') { if (p === 'auto') localStorage.removeItem(PREF_KEY); else localStorage.setItem(PREF_KEY, p); } } catch {}
  const next = p === 'auto' ? pickLang(browserLangs()) : p;
  if (next !== cur) { cur = next; applyDocLang(); subs.forEach((f) => f()); }
  return next;
}
/** Tests only. */
export function _setLangForTest(l: Lang) { cur = l; }
export function subscribeLang(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

type Vars = Record<string, string | number>;
function fill(s: string, vars?: Vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}
/** Translate an English UI string. `{name}` placeholders are filled from vars. Missing -> English. */
export function t(en: string, vars?: Vars): string {
  if (cur === 'en') return fill(en, vars);
  const row = TR[en];
  const s = row ? row[COL[cur]] : undefined;
  return fill(s || en, vars);
}
/** Marks an English string in a data table as a translation key; translate it where it is shown with t(). */
export function tk<S extends string>(en: S): S { return en; }
/** Copy kept as on live unless TRANSLATE_LOCKED_COPY (Road to Riches tile, Price Ride name). */
export function tl(en: string, vars?: Vars): string { return TRANSLATE_LOCKED_COPY ? t(en, vars) : fill(en, vars); }

/** Whole-number formatting with the current language's separators (display only; game math never sees it). */
export function fmtInt(n: number): string {
  try { return Math.round(n).toLocaleString(LANG_TAG[cur]); } catch { return String(Math.round(n)); }
}
