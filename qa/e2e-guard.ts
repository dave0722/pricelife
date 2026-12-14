/**
 * Playwright globalSetup (David, Nov 22 2026, after an e2e run reached the live project): refuse to run unless the
 * served bundle is an E2E build with NO live Supabase reference and the base URL is local. Every spec goes through this.
 */
import * as fs from 'fs';
import * as path from 'path';
const LIVE = ['gsbijqcjykwrrwqmeevp', 'sb_publishable_zmbx9JiDjKS6rIzFv0pZ7A']; // live project ref + its public key
function walk(d: string): string[] {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
}
export default function guard() {
  const dir = path.resolve(__dirname, '../dist-e2e');
  if (!fs.existsSync(dir)) throw new Error('no dist-e2e: run npm run build:e2e');
  for (const f of walk(dir).filter((f) => /\.(js|html|json)$/.test(f))) {
    const s = fs.readFileSync(f, 'utf8');
    for (const k of LIVE) if (s.includes(k)) throw new Error(`E2E GUARD: ${path.relative(dir, f)} references the live Supabase project (${k}). Rebuild with npm run build:e2e; e2e must never reach live.`);
  }
  for (const k of ['EXPO_PUBLIC_SUPABASE_URL', 'E2E_BASE_URL', 'BASE_URL']) {
    const v = process.env[k] || '';
    if (/supabase\.co|pricelife\.app/i.test(v) && !v.startsWith('http://127.0.0.1')) throw new Error(`E2E GUARD: ${k}=${v} points at live`);
  }
}
