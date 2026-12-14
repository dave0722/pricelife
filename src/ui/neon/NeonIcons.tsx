/**
 * Crisp vector neon icons for the Road to Riches side buttons (David, Nov 25 2026 4:33 PM: the GARAGE / HOME / GAMES
 * emoji bitmaps looked blurry and pixelated). Drawn with react-native-svg at any resolution: a soft wide glow stroke
 * under a bright line, in the same neon style as the rest of the HUD.
 */
import React from 'react';
import Svg, { Path, Circle, G } from 'react-native-svg';

export type NeonIconName = 'garage' | 'home' | 'games' | 'world';

const gearPath = (() => {
  const cx = 12, cy = 12, ro = 9.2, ri = 7.0, teeth = 8; let d = '';
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2, w = (Math.PI * 2) / teeth;
    const pts = [[ri, a0], [ro, a0 + w * 0.12], [ro, a0 + w * 0.42], [ri, a0 + w * 0.54]];
    for (const [r, a] of pts) { const x = (cx + r * Math.cos(a)).toFixed(2), y = (cy + r * Math.sin(a)).toFixed(2); d += (d ? ' L' : 'M') + x + ' ' + y; }
  }
  return d + ' Z';
})();

const PATHS: Record<NeonIconName, (c: string, w: number) => React.ReactNode> = {
  garage: (c, w) => (<G><Path d={gearPath} stroke={c} strokeWidth={w} fill="none" strokeLinejoin="round" /><Circle cx={12} cy={12} r={3} stroke={c} strokeWidth={w} fill="none" /></G>),
  home: (c, w) => (<G><Path d="M3.2 11.2 L12 3.6 L20.8 11.2" stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" /><Path d="M5.6 9.4 V20.2 H10 V14.6 H14 V20.2 H18.4 V9.4" stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" /></G>),
  world: (c, w) => (<G><Circle cx={12} cy={12} r={9} stroke={c} strokeWidth={w} fill="none" /><Path d="M3 12 H21 M12 3 C8.4 6.4 8.4 17.6 12 21 M12 3 C15.6 6.4 15.6 17.6 12 21 M4.6 7.4 H19.4 M4.6 16.6 H19.4" stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" /></G>),
  games: (c, w) => (<G>
    <Path d="M7 7.5 H17 C20 7.5 21.6 10 21.9 13.4 C22.2 16.6 20.2 18.4 18.3 17.4 C17 16.7 16.4 15.2 15.2 15.2 H8.8 C7.6 15.2 7 16.7 5.7 17.4 C3.8 18.4 1.8 16.6 2.1 13.4 C2.4 10 4 7.5 7 7.5 Z" stroke={c} strokeWidth={w} fill="none" strokeLinejoin="round" />
    <Path d="M7.6 9.9 V13.5 M5.8 11.7 H9.4" stroke={c} strokeWidth={w} strokeLinecap="round" />
    <Circle cx={15.6} cy={10.9} r={1} fill={c} /><Circle cx={17.8} cy={12.8} r={1} fill={c} />
  </G>),
};

export function NeonIcon({ name, color, size = 28 }: { name: NeonIconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`neon-icon-${name}`}>
      <G opacity={0.35}>{PATHS[name](color, 4.2)}</G>
      {PATHS[name](color, 1.9)}
      <G opacity={0.9}>{PATHS[name]('#FFFFFF', 0.7)}</G>
    </Svg>
  );
}
