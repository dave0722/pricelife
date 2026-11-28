/** pure placement for the 3D mile markers (markers.ts), kept three-free so it unit-tests */
export interface MarkerStop { at: number; label: string; goal?: boolean }

/** where the stops go: `n` evenly spaced labels from `fromMi` to `toMi`, the last one (the goal) `ahead` metres away */
export function markerLayout(start: number, ahead: number, fromMi: number, toMi: number, fmt: (mi: number) => string, n = 3): MarkerStop[] {
  const out: MarkerStop[] = [];
  for (let i = 1; i <= n; i++) out.push({ at: start + (ahead * i) / n, label: fmt(fromMi + ((toMi - fromMi) * i) / n), goal: i === n });
  return out;
}
