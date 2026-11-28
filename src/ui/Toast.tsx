import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/game';
import { Body } from './components';
import { C } from './theme';

export function Toast() {
  const t = useStore((s) => s.ui.toast);
  const ins = useSafeAreaInsets();
  const y = useSharedValue(-120);
  useEffect(() => { y.value = t ? withSpring(0, { damping: 14 }) : withTiming(-120); }, [t?.id]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: ins.top + 6, left: 16, right: 16, alignItems: 'center' }, a]}>
      {t ? <View style={{ backgroundColor: '#1E0847', borderColor: C.gold, borderWidth: 2, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10 }} testID="toast"><Body heavy>{t.text}</Body></View> : null}
    </Animated.View>
  );
}
