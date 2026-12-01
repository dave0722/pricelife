/**
 * Journey list thumbnails: transparent stills of each level's current main
 * Road to Riches model (Chinook, fighter, Electric GT, spaceplane, …).
 * Rendered by qa/journey-thumbs.mjs from the same Three.js rides the garage uses.
 */
import type { TravelMode } from '../../game/tiers';
import { TRAVEL_ORDER } from '../../game/tiers';
import { levelRide, type RideId } from '../../road/road';

const SRC: Partial<Record<RideId, any>> = {
  walk: require('../../../assets/road/journey/walk.webp'),
  skate: require('../../../assets/road/journey/skate.webp'),
  bike: require('../../../assets/road/journey/bike.webp'),
  moped: require('../../../assets/road/journey/moped.webp'),
  suv: require('../../../assets/road/journey/suv.webp'),
  egt: require('../../../assets/road/journey/egt.webp'),
  limo: require('../../../assets/road/journey/limo.webp'),
  heli: require('../../../assets/road/journey/heli.webp'),
  fighter: require('../../../assets/road/journey/fighter.webp'),
  spaceplane: require('../../../assets/road/journey/spaceplane.webp'),
};

/** Natural aspect (w/h) of each main-ride still (assets/road/journey, height 180). */
const ASPECT: Partial<Record<RideId, number>> = {
  walk: 65 / 180,
  skate: 70 / 180,
  bike: 110 / 180,
  moped: 127 / 180,
  suv: 359 / 180,
  egt: 418 / 180,
  limo: 505 / 180,
  heli: 332 / 180,
  fighter: 530 / 180,
  spaceplane: 384 / 180,
};

export const JOURNEY_THUMB = Object.fromEntries(TRAVEL_ORDER.map((m) => [m, SRC[levelRide(m)]])) as Record<TravelMode, any>;
export const JOURNEY_ASPECT = Object.fromEntries(TRAVEL_ORDER.map((m) => [m, ASPECT[levelRide(m)]])) as Record<TravelMode, number>;
