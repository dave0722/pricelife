/**
 * Server gates for Road to Riches (no imports, so pure game code and tests can read them).
 * ROAD_ECONOMY_READY flips on only after supabase/migrations/20261125190000_road_economy.sql is applied (NOT applied:
 * David approves first). Until then the server books a road run as a plain practice run, so the client must too
 * (the server overwrites wealth): the faster road pay, wealth-bought upgrades and wealth bonuses wait on it.
 */
export const ROAD_ECONOMY_READY = true;
/** Flip to true after supabase/pending/20261126230500_road_coin_wealth.sql is applied. Applied 20261127054216 (road_coin_wealth) on gsbijqcjykwrrwqmeevp. */
export const ROAD_COIN_WEALTH_READY = true;
/**
 * Per-question Road wealth (David, Dec 1 2026, t888u: "I need any question to add points even if they dont finish").
 * Flip to true only after supabase/pending/20261201120000_road_progress.sql is applied (NOT applied: David approves first).
 * On: every answer's wealth is booked on the server right away (lb_road_progress), so an unfinished run still counts.
 */
export const ROAD_PROGRESS_READY = true; // applied 20261201 road_progress on gsbijqcjykwrrwqmeevp (David approved, Dec 1).
