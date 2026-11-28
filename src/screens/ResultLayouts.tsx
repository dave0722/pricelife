/**
 * Guess Game result layout B — the neon result card David picked (t413u).
 * Headline, reels, guess line, and points live in one card; a smaller chest
 * sits in the card and opens on a win. The choice grid sits tight under the card.
 */
import React from 'react';
import { View, Image, Text, ScrollView } from 'react-native';
import { actions } from '../store/game';
import { AVG_LABEL } from '../game/prompt';
import { formatMoney } from '../game/format';
import { C, F } from '../ui/theme';
import { Sky, NeonButton, NeonCard, Icon, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { NEON } from '../ui/neon/assets';
import { Slam, Float, CoinBurst, web } from '../ui/neon/motion';
import { PriceReels } from '../ui/neon/PriceReels';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { t } from '../i18n';

export type ResultBits = {
  compact: boolean;
  revealed: boolean;
  nearMiss: boolean;
  grade: string;
  col: string;
  slamFs: number;
  titleH: number;
  itemPrice: number;
  itemId: string;
  pick: number | null;
  pickIndex: number;
  pickCol: string;
  accLabel: string;
  pctOff: number | null;
  raw: number;
  points: number;
  combo: number;
  ptsFs: number;
  ptsCol: string;
  sign: (n: number) => string;
  opts: number[];
  isLast: boolean;
  setRevealed: (v: boolean) => void;
  topBar: React.ReactNode;
};

const fade = (on: boolean): any => ({ opacity: on ? 1 : 0, pointerEvents: on ? 'auto' : 'none', ...(web ? { transition: 'opacity 280ms ease' } : null) });

function Headline({ bits }: { bits: ResultBits }) {
  const color = bits.nearMiss ? C.gold : bits.col;
  if (!bits.revealed) return <View testID="screen-title" style={{ height: bits.titleH }} />;
  return (
    <Slam color={color} style={{ marginTop: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }} testID="screen-title" accessible accessibilityLabel={bits.nearMiss ? t('SO CLOSE!') : t(bits.grade)}>
        <Text style={[{ fontFamily: F.black, fontSize: bits.nearMiss ? Math.min(bits.slamFs + 2, 42) : bits.slamFs, color, marginHorizontal: 2, paddingHorizontal: 8, paddingVertical: 2, textTransform: 'uppercase', flexShrink: 1, textAlign: 'center' }, textGlow(color, bits.nearMiss ? 20 : 16, 1)]}>{bits.nearMiss ? t('SO CLOSE!') : t(bits.grade)}</Text>
      </View>
    </Slam>
  );
}

function PriceBlock({ bits }: { bits: ResultBits }) {
  return (
    <View testID="price-line" style={{ alignItems: 'center', zIndex: 2 }}>
      <Text style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: C.textDim, letterSpacing: 1.4, textTransform: 'uppercase', marginBottom: 6 }}>{AVG_LABEL}: </Text>
      <PriceReels key={bits.itemId + ':' + String(bits.itemPrice)} price={bits.itemPrice} onDone={() => bits.setRevealed(true)} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', marginTop: bits.compact ? 8 : 10 }}>
        <Text style={{ fontFamily: F.bodyHeavy, fontSize: bits.compact ? 14 : 15, color: '#fff' }}>
          {t('You')} <Text testID="your-pick" style={{ fontFamily: F.display, fontSize: bits.compact ? 16 : 17, color: bits.pick == null ? C.textDim : bits.pickCol }}>{bits.pick == null ? '—' : formatMoney(bits.pick)}</Text>
        </Text>
        <Text testID="accuracy" style={{ fontFamily: F.bodyHeavy, fontSize: bits.compact ? 13 : 14, color: bits.revealed ? C.textDim : 'transparent', marginLeft: 8 }}>{bits.accLabel === 'No guess' ? t('No guess') : `·  ${bits.accLabel}`}</Text>
      </View>
    </View>
  );
}

function PointsLine({ bits, style }: { bits: ResultBits; style?: any }) {
  return (
    <View testID="points-pill" accessible accessibilityLabel={`${bits.points} points`} style={[{ alignItems: 'center', minHeight: bits.compact ? 36 : 44, justifyContent: 'center', zIndex: 2 }, fade(bits.revealed), style]}>
      <Text testID={bits.raw < 0 ? 'penalty' : 'points-value'} accessibilityLabel={t('{n} pts', { n: bits.raw })} style={[{ fontFamily: F.black, fontSize: bits.ptsFs, color: bits.ptsCol }, textGlow(bits.ptsCol, 12, 0.85)]}>{t('{n} pts', { n: bits.sign(bits.raw) })}</Text>
    </View>
  );
}

function AnswerGrid({ options, actual, pickIndex, pickCol, compact }: { options: number[]; actual: number; pickIndex: number; pickCol: string; compact: boolean }) {
  return (
    <View testID="answer-grid" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: compact ? 6 : 8, rowGap: compact ? 5 : 6, marginTop: compact ? 6 : 8 }}>
      {options.map((o, i) => {
        const right = o === actual; const mine = i === pickIndex; const hi = right || mine;
        const col = right ? C.win : mine ? pickCol : 'rgba(185,192,224,0.28)';
        return (
          <View key={i} testID={`answer-${i}`} accessible accessibilityLabel={`${formatMoney(o)}${right ? ', ' + t('correct price') : ''}${mine ? ', ' + t('your pick') : ''}`}
            {...({ dataSet: { correct: right ? 'true' : 'false', picked: mine ? 'true' : 'false' } } as any)}
            style={[{ width: compact ? '30%' : '30%', maxWidth: 118, height: hi ? (compact ? 30 : 32) : (compact ? 26 : 28), borderRadius: 9, borderWidth: hi ? 2 : 1, borderColor: col, backgroundColor: right ? hexA(C.win, 0.16) : mine ? hexA(pickCol, 0.12) : 'rgba(10,14,42,0.55)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', paddingHorizontal: 3, opacity: hi ? 1 : 0.42, alignSelf: 'center' }, hi ? boxGlow(col, 7, 0.65) : null]}>
            {right ? <Icon name="check" size={11} color={C.win} stroke={3} /> : null}
            <Text numberOfLines={1} style={{ fontFamily: F.hud, fontSize: (formatMoney(o).length >= 14 ? 8 : formatMoney(o).length >= 11 ? 9 : hi ? (o >= 1e6 ? 11 : 13) : (o >= 1e6 ? 10 : 11)), color: right ? C.win : mine ? pickCol : C.textDim, marginLeft: right ? 3 : 0, flexShrink: 1 }}>{formatMoney(o)}</Text>
          </View>
        );
      })}
    </View>
  );
}

function ChestBurst({ bits, chestH, chestW, boxW, boxH }: { bits: ResultBits; chestH: number; chestW: number; boxW: number; boxH: number }) {
  const open = bits.revealed && bits.raw > 0;
  const burst = bits.revealed && (bits.nearMiss || bits.raw > 0);
  return (
    <View style={{ width: boxW, height: boxH, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' } as any}>
      <Float amp={3} ms={2400} sway={3}>
        <Image testID={open ? 'chest-open' : 'chest-closed'} source={open ? NEON.chest : NEON.chestClosed} style={[{ width: chestW, height: chestH }, open ? null : { opacity: 0.55 }, open || !web ? null : { filter: 'saturate(0.45) brightness(0.8)' } as any]} resizeMode="contain" />
      </Float>
      {burst ? <CoinBurst count={bits.nearMiss ? 22 : bits.combo >= 3 ? 20 : bits.raw >= 60 ? 16 : 12} originY={0.48} delay={bits.nearMiss ? 40 : 180} spread={0.32} testID="fx-confetti" /> : null}
    </View>
  );
}

/** Neon result card: headline, reels, guess, points, and a corner chest that opens on a win. */
export function LayoutResultCard({ bits }: { bits: ResultBits }) {
  const chestH = bits.compact ? 84 : 100;
  const chestW = Math.round(chestH * 1.22);
  const boxH = chestH + (bits.compact ? 32 : 40);
  const colW = bits.compact ? 100 : 124;
  const cardColor = bits.nearMiss ? C.gold : bits.col;
  const btnSize = bits.compact ? 'md' as const : 'lg' as const;
  const btnH = btnSize === 'lg' ? 58 : 48;
  const bottom = useBottomInset();
  return (
    <View style={{ flex: 1 }} testID="screen-result">
      <Sky />
      {bits.topBar}
      <ScrollView bounces={false} alwaysBounceVertical={false} overScrollMode="never" style={{ overscrollBehavior: 'none', flex: 1, zIndex: 2 } as any} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Math.max(16, bottom + BOTTOM_MARGIN), paddingTop: 4, flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexGrow: 1, justifyContent: 'center' }}>
          <NeonCard testID="result-card" color={cardColor} pad={bits.compact ? 10 : 14} radius={18} style={{ marginTop: 6, overflow: 'visible' } as any}>
            <View style={{ height: bits.compact ? 44 : 52, justifyContent: 'center', overflow: 'visible', width: '100%' } as any}>
              <Headline bits={bits} />
            </View>
            <PriceBlock bits={bits} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: bits.compact ? 2 : 4 }}>
              <PointsLine bits={bits} style={{ marginRight: 6 }} />
              <View style={{ width: colW, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <ChestBurst bits={bits} chestH={chestH} chestW={chestW} boxW={colW} boxH={boxH} />
              </View>
            </View>
          </NeonCard>
          {bits.opts.length ? (
            <View style={[{ zIndex: 2 }, fade(bits.revealed)]}>
              <AnswerGrid options={bits.opts} actual={bits.itemPrice} pickIndex={bits.pickIndex} pickCol={bits.pickCol} compact={bits.compact} />
            </View>
          ) : null}
          <View style={[{ marginTop: bits.compact ? 8 : 10, minHeight: btnH, justifyContent: 'flex-end', zIndex: 3, backgroundColor: 'transparent' }, fade(bits.revealed)]}>
            <NeonButton armDelay={200} size={btnSize} testID="btn-next" title={bits.isLast ? t('See Results') : t('Next Question')} iconRight="chevron" variant="magenta" pulse onPress={() => actions.next()} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
