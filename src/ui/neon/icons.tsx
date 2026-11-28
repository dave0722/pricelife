/** Vector icon set for the neon UI (react-native-svg: razor sharp at any DPR). */
import React, { useRef } from 'react';
let _gid = 0;
/** Unique gradient ids per SVG instance (shared ids break when an earlier instance is unmounted/hidden). */
export function useGid(prefix: string) { return useRef(`${prefix}${++_gid}`).current; }
import Svg, { Path, Circle, Rect, Defs, LinearGradient, Stop, RadialGradient, G } from 'react-native-svg';

export type IconName = 'menu' | 'home' | 'chart' | 'calendar' | 'trophy' | 'gear' | 'play' | 'check' | 'cross' | 'target' | 'link' | 'crosshair' | 'chevron' | 'back' | 'share' | 'archive' | 'user' | 'dice' | 'lock' | 'bolt' | 'star' | 'up' | 'down' | 'updown' | 'heart' | 'bell';
export function Icon({ name, size = 24, color = '#fff', stroke = 2 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  const p = { stroke: color, strokeWidth: stroke, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const body: Record<IconName, React.ReactNode> = {
    menu: <G {...p}><Path d="M4 7h16M4 12h16M4 17h16" /></G>,
    home: <G {...p}><Path d="M3.5 11.2 12 4l8.5 7.2" /><Path d="M6 10v9.5h4.5V14h3v5.5H18V10" /></G>,
    chart: <G {...p}><Path d="M5 20V12M10 20V7M15 20v-6M20 20V4" /><Path d="M3 20.5h18" /></G>,
    calendar: <G {...p}><Rect x={3.5} y={5.5} width={17} height={15} rx={3} /><Path d="M3.5 10h17M8 3.5v4M16 3.5v4" /><Path d="M8 14h2M14 14h2M8 17h2" /></G>,
    trophy: <G {...p}><Path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" /><Path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3.5M8 20.5h8M9.5 17.5h5" /></G>,
    gear: <G {...p}><Circle cx={12} cy={12} r={3.2} /><Path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /><Circle cx={12} cy={12} r={6.6} /></G>,
    play: <Path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2Z" fill={color} />,
    check: <G {...p}><Path d="M5 12.5l4.5 4.5L19 7.5" /></G>,
    cross: <G {...p}><Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></G>,
    target: <G {...p}><Circle cx={12} cy={12} r={8.5} /><Circle cx={12} cy={12} r={5} /><Circle cx={12} cy={12} r={1.6} fill={color} /></G>,
    link: <G {...p}><Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><Path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></G>,
    crosshair: <G {...p}><Circle cx={12} cy={12} r={7.5} /><Path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" /></G>,
    chevron: <G {...p}><Path d="M9 5l7 7-7 7" /></G>,
    back: <G {...p}><Path d="M15 5l-7 7 7 7" /></G>,
    share: <G {...p}><Path d="M12 3.5v11M7.5 8 12 3.5 16.5 8" /><Path d="M5 12.5v6.5a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" /></G>,
    archive: <G {...p}><Rect x={3.5} y={4} width={17} height={5} rx={1.5} /><Path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4" /></G>,
    user: <G {...p}><Circle cx={12} cy={8.5} r={4} /><Path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></G>,
    dice: <G {...p}><Rect x={4} y={4} width={16} height={16} rx={4} /><Circle cx={9} cy={9} r={1} fill={color} /><Circle cx={15} cy={15} r={1} fill={color} /><Circle cx={15} cy={9} r={1} fill={color} /><Circle cx={9} cy={15} r={1} fill={color} /></G>,
    lock: <G {...p}><Rect x={5} y={10.5} width={14} height={10} rx={2.5} /><Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></G>,
    up: <G {...p}><Path d="M12 19V5.5" /><Path d="M5.5 12 12 5.5l6.5 6.5" /></G>,
    down: <G {...p}><Path d="M12 5v13.5" /><Path d="M5.5 12 12 18.5l6.5-6.5" /></G>,
    updown: <G {...p}><Path d="M8 20V5" /><Path d="M4 9l4-4 4 4" /><Path d="M16 4v15" /><Path d="M12 15l4 4 4-4" /></G>,
    heart: <Path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 4 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.7 1.1-1.6 2.7-2.7 4.7-2.7 3.3 0 5.7 3.1 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z" fill={color} />,
    bolt: <Path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6l1-8Z" fill={color} />,
    star: <Path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" fill={color} />,
    bell: <G {...p}><Path d="M6.2 9.2a5.8 5.8 0 0 1 11.6 0c0 5 2.2 6.6 2.2 6.6H4s2.2-1.6 2.2-6.6Z" /><Path d="M10 19.2a2 2 0 0 0 4 0" /></G>,
  };
  return <Svg width={size} height={size} viewBox="0 0 24 24">{body[name]}</Svg>;
}

/** Gold coin (vector). */
export function Coin({ size = 18 }: { size?: number }) {
  const cg = useGid('cg');
  const cg2 = useGid('cg2');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={cg} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#FFE58A" /><Stop offset="0.5" stopColor="#FFC53D" /><Stop offset="1" stopColor="#FF9A1F" /></LinearGradient>
        <LinearGradient id={cg2} x1="1" y1="1" x2="0" y2="0"><Stop offset="0" stopColor="#FFE58A" /><Stop offset="1" stopColor="#E08A12" /></LinearGradient>
      </Defs>
      <Circle cx={12} cy={12} r={10.5} fill={`url(#${cg})`} stroke="#B86A0A" strokeWidth={1} />
      <Circle cx={12} cy={12} r={7.4} fill={`url(#${cg2})`} />
      <Path d="M12 7.2v9.6M14.6 9.3c-.5-.8-1.5-1.2-2.6-1.2-1.4 0-2.5.7-2.5 1.8 0 2.6 5.3 1.3 5.3 4 0 1.1-1.1 1.9-2.7 1.9-1.2 0-2.3-.5-2.8-1.3" stroke="#9A5300" strokeWidth={1.4} fill="none" strokeLinecap="round" />
    </Svg>
  );
}
/** Streak flame (vector). */
export function Flame({ size = 18 }: { size?: number }) {
  const fg = useGid('fg');
  const fg2 = useGid('fg2');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={fg} x1="0" y1="1" x2="0" y2="0"><Stop offset="0" stopColor="#FF3B2F" /><Stop offset="0.55" stopColor="#FF8A1F" /><Stop offset="1" stopColor="#FFD84A" /></LinearGradient>
        <LinearGradient id={fg2} x1="0" y1="1" x2="0" y2="0"><Stop offset="0" stopColor="#FFC53D" /><Stop offset="1" stopColor="#FFF4B0" /></LinearGradient>
      </Defs>
      <Path d="M12.4 2.2c.6 3.1 4.9 5.2 5.9 9.4 1.1 4.6-2 9.2-6.3 9.2-4.2 0-7.2-3.4-6.6-7.6.4-2.6 2.1-4 2.7-6 .7 1.7 1.1 2.6 2.3 3.2-.4-3.6 1-6.2 2-8.2Z" fill={`url(#${fg})`} />
      <Path d="M12.3 12.2c.3 1.6 2.7 2.7 2.7 5 0 1.8-1.4 3.1-3 3.1s-3.1-1.2-2.9-3.1c.1-1.2 1-2 1.3-3 .5.9.8 1.2 1.4 1.5-.2-1.4.1-2.6.5-3.5Z" fill={`url(#${fg2})`} />
    </Svg>
  );
}
/** Gold five-point crown for the wordmark. */
export function Crown({ width = 34 }: { width?: number }) {
  const crg = useGid('crg');
  const crj = useGid('crj');
  const h = width * 0.62;
  return (
    <Svg width={width} height={h} viewBox="0 0 50 31">
      <Defs>
        <LinearGradient id={crg} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFF1A8" /><Stop offset="0.45" stopColor="#FFC53D" /><Stop offset="1" stopColor="#E07A0E" /></LinearGradient>
        <RadialGradient id={crj} cx="0.5" cy="0.4" r="0.6"><Stop offset="0" stopColor="#FFB3F0" /><Stop offset="1" stopColor="#C21FA8" /></RadialGradient>
      </Defs>
      <Path d="M4 27.5 2 8.5l11 8L25 2l12 14.5 11-8-2 19Z" fill={`url(#${crg})`} stroke="#A85A06" strokeWidth={1.2} strokeLinejoin="round" />
      <Rect x={4} y={24.5} width={42} height={5} rx={1.5} fill="#E8950F" stroke="#A85A06" strokeWidth={1} />
      <Circle cx={2.2} cy={7.6} r={2.2} fill="#FFE58A" /><Circle cx={25} cy={2.4} r={2.4} fill="#FFE58A" /><Circle cx={47.8} cy={7.6} r={2.2} fill="#FFE58A" />
      <Circle cx={25} cy={18} r={3} fill={`url(#${crj})`} /><Circle cx={13.5} cy={20} r={2} fill="#22E6FF" /><Circle cx={36.5} cy={20} r={2} fill="#22E6FF" />
    </Svg>
  );
}
