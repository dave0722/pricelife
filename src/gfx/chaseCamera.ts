/** Shared third-person chase framing for Open World vehicles and Road to Riches aircraft. */
export function chaseCameraOffsets(carW: number, carD: number, carH0: number, carR: number, speed: number, far = false) {
  const bigV = Math.max(1, carR / 1.2);
  const isLarge = carD > 5.8 || carW > 2.8 || carH0 > 2.6;
  const baseBack = isLarge
    ? Math.min(62, Math.max(6.2 * Math.min(1.85, bigV), carD * 1.28 + 4.5, carW * 1.45 + 4.5))
    : 6.2 * Math.min(1.85, bigV);
  const baseCamH = isLarge
    ? Math.min(24, Math.max(2.55 * Math.min(1.65, bigV), carH0 * 1.55 + 2.2, baseBack * 0.34))
    : 2.55 * Math.min(1.65, bigV);
  const v = Math.abs(speed);
  const back = (baseBack + Math.min(2.4, v * 0.05)) * (far ? (isLarge ? 1.55 : 2.0) : 1);
  const height = (baseCamH + Math.min(0.95, v * 0.02)) * (far ? (isLarge ? 1.55 : 2.2) : 1);
  const lookAhead = (isLarge ? Math.max(8, carD * 0.55) : 7.5) + Math.min(5, v * 0.14);
  const lookHeight = isLarge ? Math.max(1.15, carH0 * 0.48) : 1.15;
  return { back, height, lookAhead, lookHeight };
}

export const chaseBaseFov = (aspect: number) => aspect < 0.75 ? 68 : 58;
