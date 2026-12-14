/**
 * Price items move like the characters and the Trillionaire rocket (David, Nov 21 3:45 PM: "Make the items the same
 * animation style as the houses/characters"): the shared gentle hover (hover.ts: 2.3 s ease-in-out, a few px, transform
 * only) with the same breathing ground shadow under it, instead of the old 3D sway float. Reduced motion: still.
 */
import React, { useEffect } from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import { hoverAnim, hoverShadowAnim, ensureHoverCss } from './hover';
import { useReduced, web } from './motion';

export function HoverItem({ size, children, shadowGap = 0, style }: { size: number; children: React.ReactNode; shadowGap?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReduced();
  useEffect(() => { ensureHoverCss(); }, []);
  const sw = size * 0.6, sh = Math.max(9, size * 0.12);
  return (
    <View style={[{ width: size, alignItems: 'center' }, style]}>
      <View testID="item-hover" style={reduced ? null : (hoverAnim as any)}>{children}</View>
      <View testID="item-shadow" pointerEvents="none"
        style={[{ width: sw, height: sh, marginTop: shadowGap - sh * 0.5, borderRadius: 999, backgroundColor: 'rgba(4,6,24,0.62)' },
          web ? { boxShadow: '0 0 8px 3px rgba(4,6,24,0.35)' } as any : null, reduced ? { opacity: 0.35 } : (hoverShadowAnim as any)]} />
    </View>
  );
}
