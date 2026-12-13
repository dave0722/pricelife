/* Static asset registry (Metro needs literal require() calls). */
export const IMG = {
  titleHero: require('../../assets/img/title_hero.png'),
  meadow: require('../../assets/img/bg_meadow.png'),
  mansion: require('../../assets/img/bg_mansion.png'),
  journey: require('../../assets/img/bg_journey.png'),
  logoCoin: require('../../assets/ui/logo_coin.png'),
};

export const CHAR_IMG: Record<string, any> = {
  max: require('../../assets/chars/max.png'),
  jade: require('../../assets/chars/jade.png'),
  leo: require('../../assets/chars/leo.png'),
  sky: require('../../assets/chars/sky.png'),
  kai: require('../../assets/chars/kai.png'),
  rose: require('../../assets/chars/rose.png'),
};

export const UI: Record<string, any> = {
  coin: require('../../assets/ui/coin.png'),
  moneybag: require('../../assets/ui/moneybag.png'),
  trophy: require('../../assets/ui/trophy.png'),
  crown: require('../../assets/ui/crown.png'),
  gem: require('../../assets/ui/gem.png'),
  fire: require('../../assets/ui/fire.png'),
  gift: require('../../assets/ui/gift.png'),
  star: require('../../assets/ui/star.png'),
  sparkles: require('../../assets/ui/sparkles.png'),
  medal1: require('../../assets/ui/medal1.png'),
  medal2: require('../../assets/ui/medal2.png'),
  medal3: require('../../assets/ui/medal3.png'),
  calendar: require('../../assets/ui/calendar.png'),
  target: require('../../assets/ui/target.png'),
  chart: require('../../assets/ui/chart.png'),
  gear: require('../../assets/ui/gear.png'),
  lock: require('../../assets/ui/lock.png'),
  moneywings: require('../../assets/ui/moneywings.png'),
  banknote: require('../../assets/ui/banknote.png'),
  partypopper: require('../../assets/ui/partypopper.png'),
  hundred: require('../../assets/ui/hundred.png'),
  footprints: require('../../assets/ui/footprints.png'),
  house: require('../../assets/ui/house.png'),
  camping: require('../../assets/ui/camping.png'),
  castle: require('../../assets/ui/castle.png'),
  bank: require('../../assets/ui/bank.png'),
  cityscape: require('../../assets/ui/cityscape.png'),
  yacht: require('../../assets/ui/yacht.png'),
  jet: require('../../assets/ui/jet.png'),
  bicycle: require('../../assets/ui/bicycle.png'),
  car: require('../../assets/ui/car.png'),
  sportscar: require('../../assets/ui/sportscar.png'),
  hourglass: require('../../assets/ui/hourglass.png'),
  speaker: require('../../assets/ui/speaker.png'),
  mute: require('../../assets/ui/mute.png'),
  vibration: require('../../assets/ui/vibration.png'),
  shield: require('../../assets/ui/shield.png'),
  scroll: require('../../assets/ui/scroll.png'),
};

export const TIER_ICON = ['footprints', 'bicycle', 'car', 'sportscar', 'yacht', 'jet'];
export const TIER_HOME_ICON = ['camping', 'house', 'house', 'bank', 'castle', 'crown'];

export const SFX: Record<string, any> = {
  tap: require('../../assets/sfx/tap.wav'),
  coin: require('../../assets/sfx/coin.wav'),
  good: require('../../assets/sfx/good.wav'),
  great: require('../../assets/sfx/great.wav'),
  perfect: require('../../assets/sfx/perfect.wav'),
  miss: require('../../assets/sfx/miss.wav'),
  whoosh: require('../../assets/sfx/whoosh.wav'),
  fanfare: require('../../assets/sfx/fanfare.wav'),
  claim: require('../../assets/sfx/claim.wav'),
  tick: require('../../assets/sfx/tick.wav'),
  engine: require('../../assets/sfx/road-engine.wav'),
  turbo: require('../../assets/sfx/road-turbo.wav'),
};
