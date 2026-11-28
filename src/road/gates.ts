/**
 * Server gates for Road to Riches (no imports, so pure game code and tests can read them).
 * ROAD_ECONOMY_READY flips on only after supabase/migrations/20261125190000_road_economy.sql is applied (NOT applied:
 * David approves first). Until then the server books a road run as a plain practice run, so the client must too
 * (the server overwrites wealth): the faster road pay, wealth-bought upgrades and wealth bonuses wait on it.
 */
export const ROAD_ECONOMY_READY = true;
/** Flip to true after supabase/pending/20261126230500_road_coin_wealth.sql is applied. Applied 20261127054216 (road_coin_wealth) on gsbijqcjykwrrwqmeevp. */
export const ROAD_COIN_WEALTH_READY = true;
