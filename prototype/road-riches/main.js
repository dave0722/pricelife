import { createWorld } from './scene.js';
const qs = new URLSearchParams(location.search);
let screen = +(qs.get('s') || 1); const still = qs.has('still');
const ui = document.getElementById('ui'), fxEl = document.getElementById('fx');
const A = (n) => `./assets/${n}`;
const EX = (t) => `<div class="badge-ex">EXAMPLE DATA · ${t} · prototype mockup</div>`;
const cashPill = (v = '24,500') => `<div class="cash"><img src="${A('coin.png')}">$${v}<span class="plus">+</span></div>`;

function speedo(mph, pct) {
  const R = 54, a0 = 150, a1 = 390, ang = a0 + (a1 - a0) * pct, P = (a, r) => [70 + r * Math.cos(a * Math.PI / 180), 70 + r * Math.sin(a * Math.PI / 180)];
  const arc = (from, to, r) => { const [x0, y0] = P(from, r), [x1, y1] = P(to, r); return `M${x0} ${y0} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  let ticks = ''; for (let i = 0; i <= 12; i++) { const a = a0 + (a1 - a0) * i / 12, [x0, y0] = P(a, R - 13), [x1, y1] = P(a, R - (i % 3 ? 18 : 22)); ticks += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${i / 12 <= pct ? '#fff' : 'rgba(201,184,242,.45)'}" stroke-width="${i % 3 ? 1.5 : 2.5}" stroke-linecap="round"/>`; }
  const [nx, ny] = P(ang, R - 16);
  return `<svg width="150" height="132" viewBox="0 0 140 124" style="filter:drop-shadow(0 0 10px rgba(255,63,208,.6))">
   <defs><linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#22E6FF"/><stop offset=".55" stop-color="#B07BFF"/><stop offset="1" stop-color="#FF3FD0"/></linearGradient>
   <radialGradient id="sb"><stop offset="0" stop-color="#2a0f5c" stop-opacity=".95"/><stop offset="1" stop-color="#0b0624" stop-opacity=".92"/></radialGradient></defs>
   <circle cx="70" cy="70" r="64" fill="url(#sb)" stroke="rgba(176,123,255,.9)" stroke-width="2"/>
   <path d="${arc(a0, a1, R)}" stroke="rgba(255,255,255,.1)" stroke-width="7" fill="none" stroke-linecap="round"/>
   <path d="${arc(a0, ang, R)}" stroke="url(#sg)" stroke-width="7" fill="none" stroke-linecap="round"/>
   ${ticks}<line x1="70" y1="70" x2="${nx}" y2="${ny}" stroke="#FF3FD0" stroke-width="3" stroke-linecap="round"/><circle cx="70" cy="70" r="5" fill="#fff"/>
   <text x="70" y="98" text-anchor="middle" font-family="MBI" font-size="27" fill="#fff">${mph}</text>
   <text x="70" y="112" text-anchor="middle" font-family="MXB" font-size="9" letter-spacing="2" fill="#22E6FF">MPH</text></svg>`;
}
const topHud = ({ dist = '0', streak = 4, cash = '24,500' } = {}) => `
  <div class="abs" style="top:14px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:center">
    ${cashPill(cash)}
    <div class="chip" style="height:36px;padding:0 10px;border-color:#22E6FF;box-shadow:0 0 14px rgba(34,230,255,.6)"><span class="label" style="color:#22E6FF;font-size:9.5px">DIST</span><span style="font-size:16px">${dist} m</span></div>
    <div class="chip" style="height:36px;padding:0 10px 0 6px;border-color:#FFB800;box-shadow:0 0 14px rgba(255,160,0,.65)"><img src="${A('fire.png')}" style="width:24px;height:24px"><span style="display:flex;flex-direction:column;line-height:1"><span class="label" style="font-size:7.5px;color:#FFD23F;letter-spacing:1px">STREAK</span><span class="gold-t" style="font-size:16px;-webkit-text-stroke:.5px #7A3E00">x${streak}</span></span></div>
  </div>`;
const progress = (pct, from = 'SMALL TOWN', to = 'MILLIONAIRE MILE') => `
  <div class="abs" style="top:60px;left:16px;right:16px">
    <div style="height:8px;border-radius:99px;background:rgba(10,4,30,.7);border:1px solid rgba(176,123,255,.6);overflow:hidden"><div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#22E6FF,#B07BFF,#FF3FD0);box-shadow:0 0 10px #FF3FD0"></div></div>
    <div style="display:flex;justify-content:space-between;margin-top:4px" class="label"><span style="font-size:9px">${from}</span><span style="font-size:9px;color:#FFD23F">${to}</span></div></div>`;
const laurel = (flip) => `<svg width="62" height="120" viewBox="0 0 62 120" style="${flip ? 'transform:scaleX(-1)' : ''};filter:drop-shadow(0 0 8px rgba(255,190,40,.7))"><defs><linearGradient id="lg${flip ? 1 : 0}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3B0"/><stop offset=".5" stop-color="#FFC21A"/><stop offset="1" stop-color="#C77600"/></linearGradient></defs>
  <path d="M52 116 C20 98 8 66 16 22" stroke="url(#lg${flip ? 1 : 0})" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => { const y = 108 - i * 13.5, x = 46 - i * 4.6 - (i > 3 ? (i - 3) * 2 : 0); return `<ellipse cx="${x - 9}" cy="${y - 4}" rx="10" ry="4.6" transform="rotate(${-35 - i * 6} ${x - 9} ${y - 4})" fill="url(#lg${flip ? 1 : 0})" stroke="#7A3E00" stroke-width=".8"/><ellipse cx="${x + 5}" cy="${y - 9}" rx="9" ry="4.2" transform="rotate(${-80 - i * 4} ${x + 5} ${y - 9})" fill="url(#lg${flip ? 1 : 0})" stroke="#7A3E00" stroke-width=".8"/>`; }).join('')}</svg>`;

const SCREENS = {
  1: { world: async (w) => { await w.setPlate('mansion-menu'); w.chase({ h: 2.5, d: 15, hy: 0.47, fov: 40, carYaw: Math.PI + 0.5, carX: 0 }); [...w.heads, ...w.headStreaks].forEach((s) => (s.visible = true)); [...w.tails, ...w.tailStreaks].forEach((s) => (s.visible = false)); },
    html: () => `
      <div class="abs" style="top:14px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:center">${cashPill()}<div class="chip"><img src="${A('gem.png')}" style="width:22px">120</div></div>
      <div class="abs" style="top:58px;left:0;right:0;text-align:center">
        <div style="position:relative;display:inline-block"><img src="${A('crown.png')}" style="position:absolute;left:50%;top:-20px;transform:translateX(-50%);width:30px;filter:drop-shadow(0 0 8px rgba(255,200,40,.8))"><div class="wordmark">PRICELIFE</div></div>
        <div class="tag" style="margin-top:6px">TYPE THE PRICE. THE RARER, THE FARTHER.</div>
        <div class="hl" style="font-size:40px;margin-top:2px">ROAD TO RICHES</div>
      </div>
      <div class="abs" style="left:12px;top:206px;display:flex;flex-direction:column;gap:10px">
        ${[['gear.png', 'UPGRADES'], ['car.png', 'GARAGE'], ['trophy.png', 'RANKS']].map(([i, t]) => `<div class="panel" style="width:66px;height:66px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px"><img src="${A(i)}" style="width:30px"><span style="font-family:MXB;font-size:9.5px;letter-spacing:.8px">${t}</span></div>`).join('')}
      </div>
      <div class="abs" style="right:12px;top:206px" ><div class="panel pink" style="width:92px;padding:8px 6px;text-align:center;border-radius:16px"><div class="label" style="font-size:8.5px">GOAL</div><img src="${A('castle.png')}" style="width:40px"><div class="gold-t" style="font-size:12.5px;white-space:nowrap">$1,000,000</div><div style="font-family:Inter;font-weight:700;font-size:9px;color:#C9B8F2">The Riches</div></div></div>
      <div class="abs" style="left:24px;right:24px;bottom:58px">
        <div class="btn-play"><svg width="22" height="24" viewBox="0 0 22 24"><path d="M3 2 L20 12 L3 22 Z" fill="#fff"/></svg>PLAY</div>
        <div style="text-align:center;margin-top:12px;font-family:Inter;font-weight:500;font-size:12.5px;color:#C9B8F2">10 questions per run · Free to play · Virtual money only</div>
      </div>${EX('menu')}` },
  2: { world: async (w) => { await w.setPlate('road-town'); w.chase({ h: 1.7, d: 14, hy: 0.555, fov: 44, carYaw: 0.04, carX: 0.7 }); w.setCoins([[0.7, 0.42, -5, 0.2], [0.7, 0.42, -8.5, 0.7], [0.7, 0.42, -12, 1.2], [0.7, 0.42, -15.5, 1.7]]); },
    html: () => `${topHud({ dist: '0' })}${progress(2)}
      <div class="abs" style="top:96px;left:0;right:0;display:flex;justify-content:center"><div class="panel" style="display:flex;align-items:center;gap:10px;padding:8px 16px 8px 10px;border-radius:999px">
        <svg width="26" height="32" viewBox="0 0 26 32"><path d="M13 31 C13 31 2 18 2 11 A11 11 0 0 1 24 11 C24 18 13 31 13 31Z" fill="#FF3FD0" stroke="#fff" stroke-width="2"/><circle cx="13" cy="11" r="4.2" fill="#fff"/></svg>
        <div><div style="font-family:MBI;font-size:17px;line-height:1.05">SMALL TOWN</div><div class="gold-t" style="font-size:14px;-webkit-text-stroke:.5px #7A3E00">$10,000</div></div></div></div>
      <div class="abs" style="top:170px;left:0;right:0;text-align:center"><div class="hl" style="font-size:42px">DRIVE BEGINS!</div><div style="font-family:MXB;font-size:13px;color:#fff;opacity:.9;margin-top:4px">Answer to keep the engine running</div></div>
      <div class="abs" style="bottom:34px;right:8px;transform:scale(.78);transform-origin:100% 100%">${speedo(142, 0.55)}</div>${EX('drive')}` },
  3: { world: async (w) => { await w.setPlate('road-town-blur'); w.chase({ h: 1.7, d: 14, hy: 0.555, fov: 44, carYaw: 0.04, carX: 0.7 }); },
    html: () => questionPanel(false) },
  4: { world: async (w) => { await w.setPlate('road-town-blur'); w.chase({ h: 1.7, d: 14, hy: 0.555, fov: 44, carYaw: 0.04, carX: 0.7 }); },
    html: () => questionPanel(true) },
  5: { world: async (w) => { await w.setPlate('road-town-blur'); w.chase({ h: 1.7, d: 14, hy: 0.555, fov: 44, carYaw: 0.04, carX: 0.7 }); },
    html: () => `<div class="abs" style="inset:0;background:radial-gradient(70% 50% at 50% 40%,rgba(90,20,170,.55),rgba(10,3,30,.82))"></div>
      <div class="abs" style="top:60px;left:0;right:0;text-align:center"><div style="font-family:MXB;letter-spacing:3px;font-size:14px;color:#C9B8F2">YOUR ANSWER RARITY</div></div>
      <div class="abs" style="top:92px;left:0;right:0;display:flex;justify-content:center;align-items:center;gap:0">
        ${laurel(false)}<div style="text-align:center;width:210px"><img src="${A('crown.png')}" style="width:72px;filter:drop-shadow(0 0 18px rgba(255,200,40,.9))">
        <div style="font-family:MBI;font-size:76px;line-height:.95;background:linear-gradient(180deg,#FFFFFF,#F5B8FF 40%,#C04BFF 75%,#8C2BFF);-webkit-background-clip:text;color:transparent;-webkit-text-stroke:1.5px #3d0a7a;filter:drop-shadow(0 4px 0 #2a0560) drop-shadow(0 0 22px rgba(255,63,208,.9))">EPIC</div></div>${laurel(true)}</div>
      <div class="abs panel pink" style="top:268px;left:22px;right:22px;padding:16px 14px;text-align:center">
        <div style="font-family:MBI;font-size:22px">Only <span style="color:#FF7AE6;text-shadow:0 0 12px #FF3FD0">4.2%</span> of players</div><div style="font-family:MBI;font-size:22px">guessed this close!</div>
        <div style="margin-top:10px;display:flex;justify-content:center;gap:10px;font-family:Inter;font-weight:700;font-size:13px">
          <span style="background:rgba(0,0,0,.3);border-radius:10px;padding:6px 10px">You: <b style="color:#22E6FF">$520</b></span><span style="background:rgba(0,0,0,.3);border-radius:10px;padding:6px 10px">Real price: <b style="color:#39FF6A">$550</b></span></div>
        <div style="margin-top:9px;font-family:Inter;font-weight:500;font-size:10.5px;color:#C9B8F2;line-height:1.35">Rarity = how close you were vs. real players' guesses for this item. A % only appears once 50+ real people have answered it.</div>
      </div>
      <div class="abs" style="top:478px;left:0;right:0;text-align:center"><div class="label" style="font-size:12px;color:#C9B8F2;letter-spacing:2.5px">DISTANCE REWARD</div><div class="gold-t" style="font-size:54px;line-height:1.05">+1,000 m</div></div>
      <div class="abs" style="top:574px;left:18px;right:18px;display:flex;gap:6px;justify-content:center">
        ${[['COMMON', '#9AA7C7', '+100'], ['RARE', '#22E6FF', '+400'], ['EPIC', '#FF3FD0', '+1,000'], ['LEGEND', '#FFD23F', '+2,500']].map(([t, c, m]) => `<div style="flex:1;border-radius:12px;padding:6px 2px;text-align:center;background:rgba(10,4,30,.75);border:1.5px solid ${c};${t === 'EPIC' ? `box-shadow:0 0 16px ${c};transform:scale(1.08)` : 'opacity:.7'}"><div style="font-family:MBI;font-size:12px;color:${c}">${t}</div><div style="font-family:MXB;font-size:10px">${m} m</div></div>`).join('')}</div>
      <div class="abs" style="left:28px;right:28px;bottom:58px"><div class="btn-gold" style="height:62px;font-size:24px">DRIVE! <svg width="22" height="22" viewBox="0 0 22 22"><path d="M5 3 L17 11 L5 19Z" fill="#3B1C00"/></svg></div></div>${EX('rarity % shown is a sample value')}` },
  6: { world: async (w) => { await w.setPlate('road-city'); w.chase({ h: 1.3, d: 10.5, hy: 0.555, fov: 50, carYaw: -0.03, carX: 0.4 }); w.trails.visible = true; w.setSpeed(30); },
    html: () => `${topHud({ dist: '4,250', streak: 5, cash: '26,900' })}${progress(43)}
      <div class="abs" style="top:118px;left:0;right:0;text-align:center"><div class="gold-t" style="font-size:66px;transform:rotate(-4deg)">+1,000 m</div><div style="font-family:MBI;font-size:20px;color:#FF7AE6;text-shadow:0 0 12px #FF3FD0;margin-top:2px">EPIC BOOST!</div></div>
      <div class="abs" style="top:236px;right:16px" class="cash">${cashPill('2,400')}</div>
      <div class="abs" style="bottom:40px;left:0;right:0;display:flex;justify-content:center">${speedo(198, 0.86)}</div>${EX('drive reward')}`,
    fx: () => speedLines() },
  7: { world: async (w) => { await w.setPlate('road-city-blur'); w.chase({ h: 1.4, d: 11, hy: 0.16, fov: 40, carYaw: Math.PI - 0.65, carX: 0.45 }); w.turntable.visible = true; },
    html: () => `<div class="abs" style="inset:0;background:linear-gradient(180deg,rgba(10,3,30,0),rgba(10,3,30,0) 36%,rgba(10,3,30,.85) 54%)"></div>
      <div class="abs" style="top:14px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:center">${cashPill('26,900')}<div class="chip" style="height:36px"><img src="${A('gear.png')}" style="width:22px">GARAGE</div></div>
      <div class="abs" style="top:356px;left:0;right:0;text-align:center"><div class="hl" style="font-size:31px;white-space:nowrap">UPGRADE YOUR CAR</div><div style="font-family:MXB;font-size:12.5px;color:#C9B8F2;margin-top:2px">Spend run cash to go farther every run</div></div>
      <div class="abs" style="top:438px;left:14px;right:14px;display:grid;grid-template-columns:1fr 1fr;gap:12px">
        ${[['ENGINE', 4, '+25% distance', '5,000', 'car.png', '#FF3FD0', true], ['FUEL', 3, '+20% run time', '3,500', 'hourglass.png', '#22E6FF', true], ['PROFIT', 5, '+50% cash', '7,500', 'moneybag.png', '#39FF6A', false], ['TURBO', 2, '+Epic & Legend bonus', '4,000', 'sparkles.png', '#FFD23F', true]].map(([n, l, d, c, i, col, ok]) => `
        <div class="panel" style="padding:10px 10px 12px;border-color:${col};box-shadow:0 0 16px ${col}88,inset 0 1px 0 rgba(255,255,255,.18)">
          <div style="display:flex;align-items:center;gap:8px"><div style="width:44px;height:44px;border-radius:12px;background:${col}22;border:1.5px solid ${col};display:grid;place-items:center"><img src="${A(i)}" style="width:32px"></div>
          <div><div style="font-family:MBI;font-size:17px;line-height:1">${n}</div><div style="font-family:MXB;font-size:11px;color:${col}">Lv.${l}</div></div></div>
          <div style="display:flex;gap:3px;margin:8px 0 6px">${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `<div style="flex:1;height:5px;border-radius:3px;background:${k < l ? col : 'rgba(255,255,255,.14)'}"></div>`).join('')}</div>
          <div style="font-family:Inter;font-weight:700;font-size:12px;color:#fff;margin-bottom:8px">${d}</div>
          <div class="${ok ? 'btn-green' : ''}" style="height:36px;border-radius:12px;font-size:16px;${ok ? 'gap:6px' : 'display:flex;align-items:center;justify-content:center;gap:6px;background:rgba(255,255,255,.08);border:1.5px solid rgba(255,255,255,.2);font-family:MBI;color:#C9B8F2'}"><img src="${A('coin.png')}" style="width:18px">$${c}</div>
        </div>`).join('')}
      </div>
      <div class="abs" style="left:28px;right:28px;bottom:42px"><div class="btn-gold" style="height:56px;font-size:21px">NEXT RUN</div></div>${EX('upgrades')}` },
  8: { world: async (w) => { await w.setPlate('checkpoint'); w.chase({ h: 1.7, d: 17, hy: 0.55, fov: 44, carYaw: 0.0, carX: 0.3 }); w.setCoins([[0.3, 0.42, -5, 0.4], [0.3, 0.42, -9, 1.2], [0.3, 0.42, -13, 1.9]]); },
    html: () => `${topHud({ dist: '25,000', streak: 7, cash: '41,300' })}
      <div class="abs" style="top:62px;left:0;right:0;text-align:center"><div class="hl" style="font-size:40px">CHECKPOINT!</div></div>
      <div class="abs" style="left:99px;width:194px;top:291px;height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1"><div style="font-family:MXB;font-size:10.5px;letter-spacing:3px;color:#22E6FF;text-shadow:0 0 8px #22E6FF">CHECKPOINT</div><div class="gold-t" style="font-size:19px;margin-top:3px;white-space:nowrap">BILLIONAIRE BLVD</div></div>
      <div class="abs panel" style="left:18px;right:18px;bottom:104px;padding:10px 12px 10px">
        <div class="label" style="text-align:center;margin-bottom:7px;color:#FFD23F;font-size:11px">REWARDS</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        ${[['moneybag.png', '+$50,000', 'Cash bonus', '#39FF6A'], ['car.png', 'NEW CAR', 'Unlocked', '#FF3FD0'], ['star.png', '2x', 'Multiplier', '#FFD23F'], ['castle.png', 'NEW AREA', 'Unlocked', '#22E6FF']].map(([i, t, s, c]) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:14px;background:rgba(0,0,0,.28);border:1.5px solid ${c}99"><img src="${A(i)}" style="width:28px"><div><div style="font-family:MBI;font-size:14px;color:${c};line-height:1.05;white-space:nowrap">${t}</div><div style="font-family:Inter;font-weight:700;font-size:11px;color:#C9B8F2">${s}</div></div></div>`).join('')}</div></div>
      <div class="abs" style="left:28px;right:28px;bottom:40px"><div class="btn-gold" style="height:56px;font-size:21px">KEEP DRIVING</div></div>${EX('checkpoint')}`,
  },
  9: { world: async (w) => { await w.setPlate('riches'); w.chase({ h: 2.3, d: 16, hy: 0.55, fov: 44, carYaw: 0.3, carX: -0.6 }); },
    html: () => `${topHud({ dist: '100 k', streak: 10, cash: '1M' })}
      <div class="abs" style="top:64px;left:0;right:0;text-align:center"><img src="${A('crown.png')}" style="width:58px;filter:drop-shadow(0 0 16px rgba(255,200,40,.9))"><div style="font-family:MXB;letter-spacing:3px;font-size:14px;color:#fff;text-shadow:0 0 10px #FF3FD0">YOU REACHED</div>
        <div class="hl" style="font-size:50px;line-height:1">THE RICHES</div><div style="font-family:MBI;font-size:44px;color:#39FF6A;text-shadow:0 0 18px rgba(57,255,106,.8),0 3px 0 #0B6B2E">$1,000,000</div></div>
      <div class="abs panel" style="left:22px;right:22px;bottom:118px;padding:12px;display:flex;justify-content:space-around;text-align:center">
        ${[['10/10', 'Answered'], ['3', 'Epic+'], ['100 km', 'Driven']].map(([v, l]) => `<div><div style="font-family:MBI;font-size:22px">${v}</div><div class="label" style="font-size:9.5px">${l}</div></div>`).join('')}</div>
      <div class="abs" style="left:28px;right:28px;bottom:40px;display:flex;gap:10px"><div class="btn-gold" style="flex:1;height:56px;font-size:19px">PLAY AGAIN</div><div class="btn-green" style="width:120px;height:56px;border-radius:16px;font-size:18px">SHARE</div></div>${EX('goal')}`,
  },
};
function questionPanel(locked) {
  return `<div class="abs" style="inset:0;background:linear-gradient(180deg,rgba(10,3,30,.82) 0%,rgba(14,4,40,.7) 62%,rgba(10,3,30,.15) 82%,rgba(10,3,30,0) 100%)"></div>
    <div class="abs" style="top:14px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:center">${cashPill()}
      <div style="position:relative;width:56px;height:56px"><svg width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="24" stroke="rgba(255,255,255,.12)" stroke-width="5" fill="rgba(10,4,30,.8)"/><circle cx="28" cy="28" r="24" stroke="#22E6FF" stroke-width="5" fill="none" stroke-dasharray="${locked ? 60 : 150.8} 150.8" transform="rotate(-90 28 28)" stroke-linecap="round" style="filter:drop-shadow(0 0 4px #22E6FF)"/></svg><div style="position:absolute;inset:0;display:grid;place-items:center;font-family:MBI;font-size:15px">${locked ? '0:06' : '0:15'}</div></div></div>
    <div class="abs" style="top:76px;left:0;right:0;text-align:center"><div style="font-family:MXB;font-size:12.5px;letter-spacing:1.5px;color:#C9B8F2">QUESTION <span style="color:#fff">4</span> OF 10</div>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:7px">${[...Array(10)].map((_, i) => `<div style="width:${i === 3 ? 22 : 9}px;height:9px;border-radius:9px;background:${i < 3 ? '#39FF6A' : i === 3 ? '#FFD23F' : 'rgba(255,255,255,.2)'};${i === 3 ? 'box-shadow:0 0 8px #FFD23F' : ''}"></div>`).join('')}</div></div>
    <div class="abs" style="top:124px;left:0;right:0;display:flex;justify-content:center">
      <div style="position:relative;width:196px;height:178px;display:grid;place-items:center">
        <div style="position:absolute;bottom:4px;width:190px;height:40px;border-radius:50%;border:3px solid #FF3FD0;box-shadow:0 0 20px #FF3FD0,inset 0 0 16px #FF3FD0;background:radial-gradient(rgba(255,63,208,.35),transparent 70%)"></div>
        <img src="${A('console.webp')}" style="width:160px;position:relative;top:-10px;filter:drop-shadow(0 12px 18px rgba(0,0,0,.6)) drop-shadow(0 0 18px rgba(176,123,255,.6))"></div></div>
    <div class="abs" style="top:312px;left:18px;right:18px;text-align:center"><div style="font-family:MBI;font-size:20px;color:#22E6FF;text-shadow:0 0 10px rgba(34,230,255,.7)">Gaming Console</div><div style="font-family:Inter;font-weight:700;font-size:16.5px;margin-top:3px">What's the average price of this item?</div></div>
    ${locked ? `
    <div class="abs panel" style="top:388px;left:30px;right:30px;padding:18px 14px 16px;text-align:center;border-color:#39FF6A;box-shadow:0 0 24px rgba(57,255,106,.6),inset 0 1px 0 rgba(255,255,255,.2)">
      <div style="width:66px;height:66px;margin:0 auto;border-radius:50%;background:linear-gradient(180deg,#7DFFA6,#16A34A);border:3px solid #D2FFE0;box-shadow:0 0 24px rgba(57,255,106,.8);display:grid;place-items:center"><svg width="36" height="30" viewBox="0 0 36 30"><path d="M4 16 L13 25 L32 5" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <div style="font-family:MBI;font-size:24px;margin-top:10px">ANSWER LOCKED IN!</div><div style="font-family:MBI;font-size:46px;color:#39FF6A;text-shadow:0 0 16px rgba(57,255,106,.7),0 3px 0 #0B6B2E;line-height:1.1">$520</div>
      <div style="font-family:Inter;font-weight:500;font-size:12px;color:#C9B8F2;margin-top:2px">Comparing with real players' guesses…</div></div>` : `
    <div class="abs" style="top:378px;left:22px;right:22px">
      <div style="height:66px;border-radius:18px;background:rgba(8,3,26,.85);border:2.5px solid #22E6FF;box-shadow:0 0 18px rgba(34,230,255,.65),inset 0 0 18px rgba(34,230,255,.18);display:flex;align-items:center;padding:0 18px;font-family:MBI;font-size:38px"><span style="color:#39FF6A">$</span>520<span style="width:3px;height:38px;background:#22E6FF;margin-left:4px;box-shadow:0 0 6px #22E6FF"></span><span style="margin-left:auto;font-family:MXB;font-size:11px;color:#C9B8F2;letter-spacing:1px">TYPE YOUR GUESS</span></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:10px">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'].map((k) => `<div style="height:44px;border-radius:12px;background:linear-gradient(180deg,rgba(80,36,170,.9),rgba(40,14,100,.92));border:1.5px solid rgba(176,123,255,.75);box-shadow:0 3px 0 #1a0640;display:grid;place-items:center;font-family:MBI;font-size:21px">${k}</div>`).join('')}</div>
      <div class="btn-gold" style="height:58px;font-size:24px;margin-top:12px">SUBMIT</div></div>`}${EX(locked ? 'answer locked' : 'question · real PriceLife item')}`;
}
function speedLines() { let s = ''; for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + (i % 3) * 0.05, r0 = 150 + (i * 37) % 90, len = 120 + (i * 53) % 160; const x = 195 + Math.cos(a) * r0, y = 470 + Math.sin(a) * r0 * 1.35; s += `<div style="position:absolute;left:${x}px;top:${y}px;width:${len}px;height:${i % 4 ? 1.5 : 2.5}px;transform-origin:0 50%;transform:rotate(${a}rad);background:linear-gradient(90deg,rgba(255,255,255,.0),rgba(255,${i % 2 ? 120 : 255},${i % 2 ? 230 : 255},.55))"></div>`; } return s; }
function confetti() { const cols = ['#FFD23F', '#FF3FD0', '#22E6FF', '#39FF6A', '#fff']; let s = ''; for (let i = 0; i < 34; i++) { const x = (i * 97) % 390, y = (i * 131) % 300 + 110; if (x > 70 && x < 320 && y < 260) continue; s += `<div style="position:absolute;left:${x}px;top:${y}px;width:${6 + (i % 3) * 2}px;height:${10 + (i % 4) * 2}px;border-radius:2px;background:${cols[i % 5]};transform:rotate(${i * 37}deg);opacity:.9;box-shadow:0 0 6px ${cols[i % 5]}"></div>`; } return s; }

const world = await createWorld(document.getElementById('gl'), { still });
async function show(n) {
  screen = n; const S = SCREENS[n];
  world.trails.visible = false; world.turntable.visible = false; world.setSpeed(0); world.setCoins([]); [...world.heads, ...world.headStreaks].forEach((h) => (h.visible = false)); [...world.tails, ...world.tailStreaks].forEach((h) => (h.visible = true));
  await S.world(world); ui.innerHTML = S.html(); fxEl.innerHTML = (S.fx ? S.fx() : '') + '<div class="vignette"></div>';
}
await show(screen);

window.__show = show;
let last = performance.now();
function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; world.frame(still ? 0 : dt); requestAnimationFrame(loop); }
if (still) { world.frame(0); world.frame(0); await Promise.all([...document.images].map((i) => i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))); world.frame(0); window.__ready = true; }
else { requestAnimationFrame(loop); window.__ready = true; document.addEventListener('keydown', (e) => { const k = +e.key; if (k >= 1 && k <= 9) show(k); }); ui.addEventListener('click', () => show(screen % 9 + 1)); }
