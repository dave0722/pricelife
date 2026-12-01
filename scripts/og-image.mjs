// Builds public/og-challenge.png (1200x630 link preview for /challenge links) with headless Chromium + the app's fonts.
// Static artwork, no player data. Run: node scripts/og-image.mjs
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'assets/fonts/web', f)).toString('base64');
const html = `<!doctype html><html><head><style>
@font-face{font-family:MBI;src:url(${font('Montserrat-BlackItalic.woff2')})}
@font-face{font-family:MXB;src:url(${font('Montserrat-ExtraBold.woff2')})}
html,body{margin:0;background:#05060F}</style></head><body><canvas id=c width=1200 height=630></canvas><script>
(async()=>{await document.fonts.load('900 100px MBI');await document.fonts.load('800 40px MXB');
const c=document.getElementById('c'),x=c.getContext('2d'),W=1200,H=630;
const bg=x.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#05060F');bg.addColorStop(1,'#0B0A24');x.fillStyle=bg;x.fillRect(0,0,W,H);
const g=x.createRadialGradient(W/2,H*0.52,0,W/2,H*0.52,560);g.addColorStop(0,'rgba(255,63,208,0.30)');g.addColorStop(1,'rgba(255,63,208,0)');x.fillStyle=g;x.fillRect(0,0,W,H);
const glow=(t,X,Y,col,b)=>{x.save();x.fillStyle=col;x.shadowColor=col;x.shadowBlur=b;x.fillText(t,X,Y);x.shadowBlur=b/3;x.fillText(t,X,Y);x.restore();};
x.textBaseline='alphabetic';x.font='900 58px MBI';const wp=x.measureText('PRICE').width,wl=x.measureText('LIFE').width;let lx=W/2-(wp+wl)/2;x.textAlign='left';
glow('PRICE',lx,120,'#fff',16);glow('LIFE',lx+wp,120,'#22E6FF',20);x.textAlign='center';
x.font='900 150px MBI';glow('BEAT MY',W/2,330,'#FF3FD0',50);glow('SCORE',W/2,470,'#FFD23F',50);
x.font='800 36px MXB';x.fillStyle='#fff';x.fillText('pricelife.app',W/2,575);
document.title='done';})();</script></body></html>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html); await p.waitForFunction(() => document.title === 'done');
await (await p.$('#c')).screenshot({ path: path.join(root, 'public/og-challenge.png') });
await b.close(); console.log('wrote public/og-challenge.png');
