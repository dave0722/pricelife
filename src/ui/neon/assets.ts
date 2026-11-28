/** Painted neon art (scripts/make-neon-assets.py; every file >= 3x its CSS display size, WebP q88-90). */
import type { TravelMode } from '../../game/tiers';
export const NEON = {
  map: require('../../../assets/neon/map-bg.webp'),
  footer: require('../../../assets/neon/footer.webp'),
  chest: require('../../../assets/neon/chest.webp'),
  chestClosed: require('../../../assets/neon/chest-closed.webp'), // generated to match chest.webp (lid shut, no coins) for 0 / -25 results
  /** alpha mask of the painted neon road edges (light pulses follow it) */
  mapNeon: require('../../../assets/neon/map-neon.webp'),
};
export const MODE_IMG: Record<TravelMode, any> = {
  walk: require('../../../assets/neon/mode-walk.webp'),
  skate: require('../../../assets/neon/mode-skate.webp'),
  bike: require('../../../assets/neon/mode-bike.webp'),
  moped: require('../../../assets/neon/mode-moped.webp'),
  suv: require('../../../assets/neon/mode-suv.webp'), // SUV for Rich (Nov 22 10:38 PM), generated to match mode-car.webp (assets-src/suv)
  sports: require('../../../assets/neon/mode-sports.webp'),
  limo: require('../../../assets/neon/mode-limo.webp'),
  heli: require('../../../assets/neon/mode-heli.webp'),
  jet: require('../../../assets/neon/mode-jet.webp'),
  rocket: require('../../../assets/neon/mode-rocket.webp'),
};
/** natural aspect (w/h) of each travel-mode sprite */
export const MODE_ASPECT: Record<TravelMode, number> = { walk: 179 / 330, skate: 206 / 330, bike: 256 / 330, moped: 253 / 330, suv: 480 / 258, sports: 480 / 230, limo: 480 / 209, heli: 480 / 265, jet: 480 / 201, rocket: 155 / 330 };
/** Character outfit portraits (scripts/make-neon-assets.py chars): per character, ripped white tee -> collared -> suit -> king/queen. */
export const CHAR_OUTFITS: Record<string, any[]> = {
  char1: [require('../../../assets/neon/chars/char1-1.webp'), require('../../../assets/neon/chars/char1-2.webp'), require('../../../assets/neon/chars/char1-3.webp'), require('../../../assets/neon/chars/char1-4.webp')],
  char2: [require('../../../assets/neon/chars/char2-1.webp'), require('../../../assets/neon/chars/char2-2.webp'), require('../../../assets/neon/chars/char2-3.webp'), require('../../../assets/neon/chars/char2-4.webp')],
  char3: [require('../../../assets/neon/chars/char3-1.webp'), require('../../../assets/neon/chars/char3-2.webp'), require('../../../assets/neon/chars/char3-3.webp'), require('../../../assets/neon/chars/char3-4.webp')],
  char4: [require('../../../assets/neon/chars/char4-1.webp'), require('../../../assets/neon/chars/char4-2.webp'), require('../../../assets/neon/chars/char4-3.webp'), require('../../../assets/neon/chars/char4-4.webp')],
  char5: [require('../../../assets/neon/chars/char5-1.webp'), require('../../../assets/neon/chars/char5-2.webp'), require('../../../assets/neon/chars/char5-3.webp'), require('../../../assets/neon/chars/char5-4.webp')],
};
/** Default character's outfits (kept for callers that do not know the character). */
export const OUTFITS = CHAR_OUTFITS.char1;
export const OUTFIT_ASPECT = 420 / 594; // character panels (297 x 419 source px)
