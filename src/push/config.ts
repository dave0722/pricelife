/**
 * Web Push VAPID public key only. The matching private key is in .vapid-private.json (gitignored)
 * and must be set as the Edge Function secret VAPID_PRIVATE_KEY — never shipped to the client.
 * Override at build time with EXPO_PUBLIC_VAPID_PUBLIC_KEY if you rotate keys.
 */
export const VAPID_PUBLIC_KEY =
  process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ||
  'BLxrVnZ60XRnvm3APCF9PNmYUwihTJL9TJ-O-myN5QpQrM3uVhqc9crYHgv-wIuV08ZLL2crsVqIgedav7pM3DQ';

export const PUSH_PLAY_LADDER_URL = './?play=ladder';

export const PUSH_MORNING = {
  title: 'PriceLife',
  body: "Today's Daily Ladder is ready. Rank the prices before time runs out.",
  url: PUSH_PLAY_LADDER_URL,
};
export const PUSH_EVENING = {
  title: 'PriceLife',
  body: "Today's Daily Ladder is still open — don't lose your streak.",
  url: PUSH_PLAY_LADDER_URL,
};
