/** Web: Latin-subset WOFF2 (~84 KB total instead of ~430 KB of TTF). Built by scripts/make-web-fonts.sh. */
import { FontDisplay } from 'expo-font';
const f = (uri: any) => ({ uri, display: FontDisplay.SWAP });
export const FONTS = {
  Inter: f(require('../assets/fonts/web/Inter-Medium.woff2')),
  InterBold: f(require('../assets/fonts/web/Inter-Bold.woff2')),
  MontserratXBI: f(require('../assets/fonts/web/Montserrat-ExtraBoldItalic.woff2')),
  MontserratBlackI: f(require('../assets/fonts/web/Montserrat-BlackItalic.woff2')),
  MontserratXB: f(require('../assets/fonts/web/Montserrat-ExtraBold.woff2')),
  MontserratB: f(require('../assets/fonts/web/Montserrat-Bold.woff2')),
};
