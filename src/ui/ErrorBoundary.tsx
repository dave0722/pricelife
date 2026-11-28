import React, { Component } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { go, setUi } from '../store/game';
import { t } from '../i18n';

const E2E = process.env.EXPO_PUBLIC_E2E === '1';

/** E2E builds only: localStorage "pricelife.e2e.crash" = "1" makes this throw, to test the recovery screen. */
export function CrashProbe() {
  if (E2E && typeof localStorage !== 'undefined' && localStorage.getItem('pricelife.e2e.crash') === '1') throw new Error('E2E crash probe');
  return null;
}

/** Unhandled promise rejections: never surface to the player; log once as a warning (no red console error). */
export function installGlobalErrorGuards() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || (window as any).__pricelifeGuards) return;
  (window as any).__pricelifeGuards = true;
  window.addEventListener('unhandledrejection', (e) => { (globalThis as any).__pricelifeRejections = ((globalThis as any).__pricelifeRejections || 0) + 1; console.warn('[PriceLife] unhandled rejection:', String((e as any).reason?.message ?? (e as any).reason)); e.preventDefault(); });
}

/** Last-resort crash screen (neon): never leave the player on a blank screen. Progress lives in localStorage and is untouched. */
export class ErrorBoundary extends Component<{ children: React.ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: any) { return { err: String(e?.message ?? e) }; }
  componentDidCatch(e: any) { (globalThis as any).__pricelifeCrash = String(e?.stack ?? e); console.warn('[PriceLife] recovered from a render error:', String(e?.message ?? e)); }
  render() {
    if (!this.state.err) return this.props.children;
    const btn = { borderRadius: 999, paddingHorizontal: 26, minHeight: 48, justifyContent: 'center' as const, alignItems: 'center' as const, marginTop: 12, minWidth: 220 };
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#0B0A24' }} testID="crash-screen">
        <Text style={{ color: '#FF3BC8', fontSize: 15, fontWeight: '900', letterSpacing: 3, marginBottom: 6 }}>PRICELIFE</Text>
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900', marginBottom: 8, textAlign: 'center' }}>{t('Oops! Something glitched.')}</Text>
        <Text style={{ color: '#C9C3F0', textAlign: 'center', marginBottom: 10, maxWidth: 320, lineHeight: 20 }}>{t('Your progress is saved on this device. Head back to the map, or reload the game.')}</Text>
        <Pressable testID="btn-crash-map" accessibilityRole="button" onPress={() => { this.setState({ err: null }); setUi({ history: [] }); go('map', { reset: true }); }} style={[btn, { backgroundColor: '#22E6FF' }]}>
          <Text style={{ fontWeight: '900', color: '#0B0A24', fontSize: 16 }}>{t('Back to Map')}</Text>
        </Pressable>
        {Platform.OS === 'web' ? (
          <Pressable testID="btn-crash-reload" accessibilityRole="button" onPress={() => { try { location.reload(); } catch {} }} style={[btn, { borderWidth: 2, borderColor: '#FF3BC8' }]}>
            <Text style={{ fontWeight: '900', color: '#fff', fontSize: 16 }}>{t('Reload')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
}
