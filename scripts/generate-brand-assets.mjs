import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const assetsDir = path.resolve(process.cwd(), 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const backgroundSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1D4ED8" />
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bgGrad)" />
</svg>
`;

// Kept strictly inside the 66% Android Adaptive Icon safe zone (~676px centered)
const foregroundSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <path
    d="M240 536H342L414 344L510 680L582 476L630 536H784"
    stroke="#FFFFFF"
    stroke-width="64"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
`;

const iconOnlySvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <linearGradient id="iconGrad" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1D4ED8" />
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#iconGrad)" />
  <path
    d="M210 542H334L422 308L540 716L628 468L684 542H814"
    stroke="#FFFFFF"
    stroke-width="74"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
`;

const splashSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732" fill="none">
  <defs>
    <linearGradient id="badgeGrad" x1="1126" y1="1126" x2="1606" y2="1606" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1D4ED8" />
    </linearGradient>
  </defs>
  <rect width="2732" height="2732" fill="#F6F8FA" />
  <rect x="1126" y="1126" width="480" height="480" rx="112" fill="url(#badgeGrad)" />
  <path
    d="M1216 1384H1280L1324 1264L1384 1468L1429 1346L1458 1384H1516"
    stroke="#FFFFFF"
    stroke-width="36"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
`;

async function main() {
  await Promise.all([
    sharp(Buffer.from(backgroundSvg)).png().toFile(path.join(assetsDir, 'icon-background.png')),
    sharp(Buffer.from(foregroundSvg)).png().toFile(path.join(assetsDir, 'icon-foreground.png')),
    sharp(Buffer.from(iconOnlySvg)).png().toFile(path.join(assetsDir, 'icon-only.png')),
    sharp(Buffer.from(splashSvg)).png().toFile(path.join(assetsDir, 'splash.png')),
  ]);

  console.log('Generated brand PNG assets in', assetsDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
