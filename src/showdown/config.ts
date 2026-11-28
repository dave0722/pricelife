/**
 * Showdown backend: Supabase project "pricelife" (us-east-1, free plan). Only the PUBLIC publishable key is shipped;
 * every table is private and every write goes through server-side functions (supabase/migrations).
 * Override at build time with EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY.
 *
 * E2E builds (EXPO_PUBLIC_E2E=1, npm run build:e2e) NEVER talk to the live project (David, Nov 22 2026): they point at the
 * local test server (qa/serve.mjs answers with an empty 200), which the local-backend specs intercept (qa/e2e/showdown-hol-local.spec.ts), and the app throws if an
 * E2E build is ever given a real *.supabase.co host. qa/e2e-guard.ts also refuses to run Playwright on such a bundle.
 */
const E2E = process.env.EXPO_PUBLIC_E2E === '1';
/** E2E: the local test server itself (qa/serve.mjs answers /supabase.co/* with an empty 200; specs can intercept it). */
export const E2E_LOCAL_SUPABASE = (typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : 'http://127.0.0.1') + '/supabase.co';
export const SUPABASE_URL = E2E
  ? process.env.EXPO_PUBLIC_SUPABASE_URL || E2E_LOCAL_SUPABASE
  : process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://gsbijqcjykwrrwqmeevp.supabase.co';
export const SUPABASE_KEY = E2E
  ? 'e2e-local'
  : process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_zmbx9JiDjKS6rIzFv0pZ7A_Mui38Pnt';
if (E2E && /^https?:\/\/[^/]*\.supabase\.co(\/|$)/i.test(SUPABASE_URL)) throw new Error('E2E build must never reach a live Supabase project: ' + SUPABASE_URL);
/** Public site used in invite links when the app isn't running on the web (native builds). */
export const PUBLIC_SITE = 'https://pricelife.app/';
