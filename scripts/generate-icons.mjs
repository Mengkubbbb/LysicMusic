// Generates PWA icons from inline SVG.
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public/icons');
await mkdir(outDir, { recursive: true });

const icon = (inset = 0) => `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="25%" cy="15%" r="110%">
      <stop offset="0%" stop-color="#241a4d"/>
      <stop offset="55%" stop-color="#10131d"/>
      <stop offset="100%" stop-color="#080a0f"/>
    </radialGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#a78bfa"/>
      <stop offset="50%" stop-color="#22d3ee"/>
      <stop offset="100%" stop-color="#f472b6"/>
    </linearGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="100%" stop-color="#a78bfa"/>
    </linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="12" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="120" cy="90" r="150" fill="#8b5cf6" opacity="0.18"/>
  <circle cx="420" cy="430" r="160" fill="#22d3ee" opacity="0.12"/>
  <g transform="translate(${inset} ${inset}) scale(${(512 - inset * 2) / 512})" filter="url(#glow)">
    <rect x="150" y="232" width="38" height="92" rx="19" fill="url(#bar)"/>
    <rect x="203" y="174" width="38" height="208" rx="19" fill="url(#bar)"/>
    <rect x="256" y="120" width="38" height="316" rx="19" fill="url(#bar)"/>
    <rect x="309" y="196" width="38" height="164" rx="19" fill="url(#bar)"/>
    <rect x="362" y="248" width="30" height="60" rx="15" fill="url(#bar)" opacity="0.8"/>
  </g>
  <rect x="140" y="416" width="232" height="17" rx="8.5" fill="url(#line)" filter="url(#glow)"/>
  <circle cx="372" cy="424.5" r="15" fill="#ffffff"/>
</svg>`;

const files = [
  ['icon-512.png', 512, icon(0)],
  ['icon-192.png', 192, icon(0)],
  ['icon-maskable-512.png', 512, icon(64)]
];

for (const [name, size, svg] of files) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(outDir, name));
  console.log(`[icons] wrote ${name}`);
}

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0b0d12"/>
  <g fill="url(#g)">
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#a78bfa"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#f472b6"/></linearGradient>
    <rect x="138" y="224" width="40" height="96" rx="20"/>
    <rect x="196" y="164" width="40" height="216" rx="20"/>
    <rect x="254" y="104" width="40" height="336" rx="20"/>
    <rect x="312" y="188" width="40" height="168" rx="20"/>
  </g>
</svg>`;
await sharp(Buffer.from(favicon)).resize(64, 64).png().toFile(join(root, 'public/favicon.png'));
await import('node:fs/promises').then((fs) => fs.writeFile(join(root, 'public/favicon.svg'), favicon));
console.log('[icons] wrote favicon.svg');
