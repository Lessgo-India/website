import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createElement } from 'react';
import { ImageResponse } from 'next/og.js';

const width = 1200;
const height = 630;
const output = new URL('../workers/app-link/assets/social/app-invite-v3.png', import.meta.url);
const colors = {
  bg: '#121110',
  ink: '#F5F2EC',
  muted: '#B4AEA4',
  lime: '#C7F04A',
  orange: '#FF9F45',
  mint: '#4ADE80',
  coral: '#FF7A7A',
  purple: '#C9A7FF',
};

async function publicAsset(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Preview asset download failed (${response.status}): ${url}`);
  return response.arrayBuffer();
}

const [outfit, inter, logo, appStoreBadge, playStoreBadge, favicon] = await Promise.all([
  publicAsset('https://fonts.gstatic.com/s/outfit/v15/QGYyz_MVcBeNP4NjuGObqx1XmO1I4bCyC4E.ttf'),
  publicAsset('https://fonts.gstatic.com/s/inter/v20/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuLyfMZg.ttf'),
  publicAsset('https://lessgo-asset.s3.ap-south-1.amazonaws.com/images/logo.png'),
  readFile(new URL('../public/store-badges/app-store.svg', import.meta.url)),
  readFile(new URL('../public/store-badges/play-store-badge.png', import.meta.url)),
  publicAsset('https://lessgo-asset.s3.ap-south-1.amazonaws.com/images/logo.ico'),
]);
const faviconBytes = Buffer.from(favicon);
if (faviconBytes.readUInt16LE(0) !== 0 || faviconBytes.readUInt16LE(2) !== 1 || faviconBytes.readUInt16LE(4) < 1) {
  throw new Error('The website favicon did not return a valid ICO asset');
}

const div = (style, ...children) => createElement('div', { style: { display: 'flex', ...style } }, ...children);
const at = (left, top, style, ...children) => div({ position: 'absolute', left, top, ...style }, ...children);
const text = (value, style = {}) => div({ fontFamily: 'Outfit', fontWeight: 800, ...style }, value);
const svg = (left, top, size, children) => createElement('svg', {
  width: size, height: size, viewBox: '0 0 50 50',
  style: { position: 'absolute', left, top },
}, ...children);
const star = (left, top, size, color) => svg(left, top, size, [
  createElement('path', { d: 'M25 2L31 19L48 25L31 31L25 48L19 31L2 25L19 19Z', fill: color }),
]);
const check = div({
  width: 19, height: 10, marginTop: -4,
  borderLeft: '3px solid #052E16', borderBottom: '3px solid #052E16',
  transform: 'rotate(-45deg)',
});

const confetti = [
  [734, 45, colors.coral, -24], [1148, 40, colors.mint, 30],
  [785, 118, colors.lime, 35], [1170, 260, colors.orange, -22],
  [754, 440, colors.purple, 18], [1094, 547, colors.coral, 30],
  [1163, 553, colors.lime, -35], [811, 577, colors.mint, 20],
].map(([left, top, color, rotation]) => at(left, top, {
  width: 9, height: 24, borderRadius: 3, background: color, transform: `rotate(${rotation}deg)`,
}));

const artwork = div({
  width, height, position: 'relative', overflow: 'hidden',
  background: colors.bg, color: colors.ink, fontFamily: 'Outfit', fontWeight: 800,
},
  at(16, 16, { width: 1168, height: 598, border: '1px solid rgba(255,255,255,.09)', borderRadius: 36 }),
  at(797, 85, {
    width: 363, height: 363, borderRadius: 182, opacity: 0.3,
    backgroundImage: 'linear-gradient(110deg, #22D3C5 0%, #4776E6 32%, #8E54E9 64%, #EC008C 100%)',
  }),
  at(837, 106, {
    width: 295, height: 427, border: '2px solid rgba(201,167,255,.35)', borderRadius: 44,
    transform: 'rotate(-5deg)',
  }),
  at(60, 49, { alignItems: 'center', gap: 14 },
    createElement('img', { src: `data:image/png;base64,${Buffer.from(logo).toString('base64')}`, width: 64, height: 64, style: { borderRadius: 18 } }),
    text('Lessgo', { fontSize: 48, letterSpacing: -2 }),
  ),
  at(63, 133, { fontFamily: 'Inter', fontWeight: 400, fontSize: 15, letterSpacing: 3.5, color: colors.muted }, 'YOUR CREW. YOUR PLANS.'),
  at(58, 176, {}, text('Fun is on you.', { fontSize: 87, letterSpacing: -3.5, lineHeight: 1.08 })),
  at(59, 279, {}, text('Managing is on us.', { fontSize: 76, letterSpacing: -3.1, lineHeight: 1.08, color: colors.lime })),
  at(63, 401, {}, text('Hangouts made easy.', { fontSize: 40, letterSpacing: -1.1 })),
  at(64, 461, { fontFamily: 'Inter', fontWeight: 400, fontSize: 24, color: colors.muted }, 'Plan it. Split it. Relive it.'),
  at(63, 522, { gap: 16, alignItems: 'center' },
    createElement('img', { src: `data:image/svg+xml;base64,${appStoreBadge.toString('base64')}`, width: 168, height: 56 }),
    createElement('img', { src: `data:image/png;base64,${playStoreBadge.toString('base64')}`, width: 188, height: 56 }),
  ),
  at(63, 585, { fontFamily: 'Inter', fontWeight: 400, fontSize: 12, color: colors.muted }, 'iOS coming soon'),
  at(463, 543, {}, text('go.lessgo.in/invite', { fontSize: 21, letterSpacing: -0.5 })),
  at(898, 58, {
    width: 233, height: 60, alignItems: 'center', justifyContent: 'center',
    background: colors.orange, color: '#1A1206', borderRadius: 18, transform: 'rotate(8deg)',
  }, text('GOOD TIMES AHEAD', { fontSize: 16, letterSpacing: 1.5 })),
  at(859, 155, {
    width: 282, height: 239, padding: 22, flexDirection: 'column', gap: 10,
    borderRadius: 28, background: colors.lime, color: '#141210',
    border: '2px solid #141210', transform: 'rotate(8deg)', boxShadow: '0 20px 35px rgba(0,0,0,.35)',
  },
    div({ justifyContent: 'space-between', alignItems: 'center' },
      text('THE PLAN', { fontSize: 13, letterSpacing: 2 }),
      div({ width: 48, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, background: '#141210', color: colors.lime },
        text('4 IN', { fontSize: 12 })),
    ),
    div({ flexDirection: 'column' },
      text('The crew', { fontSize: 39, letterSpacing: -1.5, lineHeight: 1.05 }),
      text('is in.', { fontSize: 39, letterSpacing: -1.5, lineHeight: 1.05 }),
    ),
    div({ fontFamily: 'Inter', fontWeight: 400, fontSize: 12 }, 'FRIDAY / 7:30 PM'),
    div({ alignItems: 'center', marginTop: 3 },
      ...['YOU', 'A', 'B', '+'].map((label, index) => div({
        width: 35, height: 35, marginLeft: index ? -7 : 0, borderRadius: 18,
        background: [colors.ink, colors.orange, colors.purple, colors.coral][index],
        border: '2px solid #141210', alignItems: 'center', justifyContent: 'center',
      }, text(label, { fontSize: label === 'YOU' ? 8 : 14 }))),
    ),
  ),
  at(1024, 352, {
    width: 141, height: 59, alignItems: 'center', justifyContent: 'center',
    borderRadius: 22, background: colors.purple, color: '#17101F',
    border: '2px solid #17101F', transform: 'rotate(9deg)',
  }, text('I\'m in!', { fontSize: 25, letterSpacing: -0.7 })),
  at(809, 431, {
    width: 330, height: 108, padding: 18, gap: 14, alignItems: 'center',
    borderRadius: 24, background: colors.ink, color: '#141210',
    border: '2px solid #141210', transform: 'rotate(-8deg)', boxShadow: '0 16px 30px rgba(0,0,0,.3)',
  },
    div({ width: 47, height: 47, borderRadius: 24, background: colors.mint, alignItems: 'center', justifyContent: 'center' }, check),
    div({ flexDirection: 'column', gap: 5 },
      text('Split? Sorted.', { fontSize: 26, letterSpacing: -0.7 }),
      div({ fontFamily: 'Inter', fontWeight: 400, fontSize: 12, color: '#55555F' }, 'Less math. More memories.'),
    ),
  ),
  createElement('svg', {
    width: 160, height: 124, viewBox: '0 0 160 124', style: { position: 'absolute', left: 677, top: 387 },
  }, createElement('path', {
    d: 'M5 20C75 3 10 110 92 106C116 105 121 75 143 73M126 63L145 73L132 91',
    fill: 'none', stroke: colors.lime, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round', strokeDasharray: '7 9',
  })),
  star(761, 230, 30, colors.purple),
  star(1125, 129, 36, colors.coral),
  star(737, 529, 36, colors.lime),
  ...confetti,
);

const response = new ImageResponse(artwork, {
  width, height,
  fonts: [
    { name: 'Outfit', data: outfit, weight: 800, style: 'normal' },
    { name: 'Inter', data: inter, weight: 400, style: 'normal' },
  ],
});
const png = Buffer.from(await response.arrayBuffer());
if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height || png.length > 500_000) {
  throw new Error('Preview image did not meet the required dimensions or size budget');
}
await mkdir(new URL('../workers/app-link/assets/social/', import.meta.url), { recursive: true });
await mkdir(new URL('../workers/app-link/assets/store-badges/', import.meta.url), { recursive: true });
await Promise.all([
  writeFile(output, png),
  writeFile(new URL('../workers/app-link/assets/store-badges/app-store.svg', import.meta.url), appStoreBadge),
  writeFile(new URL('../workers/app-link/assets/store-badges/play-store-badge.png', import.meta.url), playStoreBadge),
  writeFile(new URL('../workers/app-link/assets/favicon.ico', import.meta.url), faviconBytes),
]);
console.log(`Generated ${width}x${height} invitation banner (${png.length} bytes): ${output.pathname}`);
