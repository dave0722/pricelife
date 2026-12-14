/** Delivery-route rules for the rebuilt map (David t1040u). Shared by scripts/gen-delivery-routes.ts and the unit tests. */
export const ROUTE_RULES = {
  /** a route leg (board to pickup, pickup to stop, stop to stop) is at least this long on the road (m) */
  minLeg: 250,
  /** ... and its two ends are at least this far apart in a straight line (m): no stop on the other side of the same street */
  minStraight: 150,
  /** a spot is at most this far (straight) from the road node route() joins it to (m): spots are mid-block, up to half a 150 m block away */
  maxOffRoad: 160,
  /** road length / straight line at most this (no 10 km detours) */
  maxDetour: 1.5,
  /** any two points of one route stay this far apart (m) */
  minApartInRoute: 200,
  /** points of different contracts in a district stay this far apart (m) */
  minApartContracts: 150,
  /** world.contracts has `check (points between 0 and 400)`: no contract pays more than this (x1.25 on-time stays under the 600/day cap) */
  maxPoints: 400,
  /** urgent timer pace, as in the original contracts: limit = distance / 11 + 25 s */
  urgentMps: 11, urgentBase: 25,
  /** anti-cheat floor, as in the original contracts: max(8, floor(1.25 x straight total / 70)) */
  maxMps: 70, minSecondsFloor: 8,
} as const;
/** bump when contract routes change: a job saved under an older version is cancelled (nothing is lost, nothing was paid) */
export const ROUTES_VERSION = 2;
