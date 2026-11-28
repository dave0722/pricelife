/**
 * Trillionaire "home" visual (David, Nov 21 2:39 PM: "Just stick with a bigger, hovering rocket instead of moon"): the
 * game's own rocket ride art (mode-rocket.webp), drawn big in the top-right sky beside the Trillionaire card, hovering
 * with the same gentle hover as the character (hover.ts) and a flickering flame. Lives in map units so it scrolls with
 * the painted map, after the sky traffic so crossers pass behind it. Before Trillionaire it is the goal (always shown,
 * like the painted houses; the card is dimmed until reached); once reached it IS the player's marker (testID
 * map-vehicle) so there is never a second rocket. Reduced motion: no hover, steady flame.
 */
import React from 'react';
import { View, Image, Pressable } from 'react-native';
import { TOP_ROCKET } from './road';
import { MODE_IMG, MODE_ASPECT } from './assets';
import { loopSine, web } from './motion';
import { hoverAnim, ensureHoverCss } from './hover';
import { TRAVEL_LABEL } from '../../game/tiers';

export function TopRocket({ k, reduced, player, onPlayerPress }: { k: number; reduced: boolean; player: boolean; onPlayerPress?: () => void }) {
  ensureHoverCss();
  const h = TOP_ROCKET.h * k, w = h * MODE_ASPECT.rocket;
  const left = TOP_ROCKET.cx * k - w / 2, top = TOP_ROCKET.cy * k - h / 2;
  const flame = reduced ? null : loopSine({ '0%': { transform: [{ scaleY: 0.78 }, { scaleX: 0.92 }], opacity: 0.8 }, '100%': { transform: [{ scaleY: 1.18 }, { scaleX: 1.04 }], opacity: 1 } }, 130);
  return (
    <View pointerEvents={player ? 'auto' : 'none'} testID={player ? 'map-vehicle' : 'top-rocket'} accessibilityLabel={player ? `${TRAVEL_LABEL.rocket}. Open profile` : 'Rocket ship, the Trillionaire goal'}
      {...({ dataSet: { topRocket: player ? 'player' : 'goal' } } as any)}
      style={{ position: 'absolute', left, top, width: w, height: h }}>
      {player ? <Pressable accessibilityRole="button" accessibilityLabel={`${TRAVEL_LABEL.rocket}. Open profile`} onPress={onPlayerPress} hitSlop={16} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 2 }} /> : null}
      {/* soft pink/orange glow behind the hull */}
      <View style={[{ position: 'absolute', left: -w * 0.9, top: -h * 0.05, width: w * 2.8, height: h * 1.4, borderRadius: w * 2 },
        web ? { backgroundImage: 'radial-gradient(ellipse at 50% 55%, rgba(255,63,208,0.22) 0%, rgba(255,140,60,0.12) 40%, rgba(255,140,60,0) 70%)' } as any : null]} />
      <View testID="top-rocket-hover" style={reduced ? null : (hoverAnim as any)}>
        {/* exhaust flame (flickers) */}
        <View style={[{ position: 'absolute', left: w * 0.3, width: w * 0.4, top: h * 0.86, height: h * 0.45, borderRadius: 999, transformOrigin: 'top' } as any,
          web ? { backgroundImage: 'radial-gradient(ellipse at 50% 15%, #fff 0%, #FFE38A 25%, #FF8A1F 55%, rgba(255,63,208,0) 80%)', filter: 'blur(1.5px)' } as any : { backgroundColor: '#FF9A1F' }, flame]} />
        <Image source={MODE_IMG.rocket} style={{ width: w, height: h }} resizeMode="contain" />
      </View>
    </View>
  );
}
