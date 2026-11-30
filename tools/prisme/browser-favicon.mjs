import { writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { SOUDE_FIVE, SOUDE_FIVE_BOUNDS, SOUDE_FIVE_INNER } from './soude-geometry.mjs';

// Express the cuts in the coordinate system of the official front face.
// The inset clips them, so the notches and outside silhouette stay intact.
function browserFaviconSvg(pixels, small = false) {
  const { x0, x1, y0, y1 } = SOUDE_FIVE_BOUNDS;
  const scale = 56 / (x1 - x0);
  const transform = `translate(32 32) scale(${scale}) translate(${-(x0 + x1) / 2} ${-(y0 + y1) / 2})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${pixels}" height="${pixels}">
  <title>NXT5</title>
  <defs>
    <linearGradient id="night" x2=".75" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#17203B"/><stop offset=".58" stop-color="#0C1022"/><stop offset="1" stop-color="#070A14"/>
    </linearGradient>
    <linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="1080" y1="130" x2="1470" y2="480">
      <stop stop-color="#A9EEFF"/><stop offset=".49" stop-color="#BCC3FF"/><stop offset="1" stop-color="#CA98F3"/>
    </linearGradient>
    <linearGradient id="glass" gradientUnits="userSpaceOnUse" x1="1150" y1="150" x2="1420" y2="550">
      <stop stop-color="#7183D8"/><stop offset=".48" stop-color="#443F9C"/><stop offset="1" stop-color="#2A2389"/>
    </linearGradient>
    <linearGradient id="crown" gradientUnits="userSpaceOnUse" x1="1190" y1="90" x2="1540" y2="182">
      <stop stop-color="#9AACF1"/><stop offset=".57" stop-color="#7885DB"/><stop offset="1" stop-color="#5257A9"/>
    </linearGradient>
    <linearGradient id="foot" gradientUnits="userSpaceOnUse" x1="1050" y1="518" x2="1445" y2="437">
      <stop stop-color="#4C55A3"/><stop offset=".60" stop-color="#706DC0"/><stop offset="1" stop-color="#A695D9"/>
    </linearGradient>
    <clipPath id="cut"><path d="${SOUDE_FIVE_INNER}"/></clipPath>
  </defs>
  <rect width="64" height="64" rx="12" fill="url(#night)"/>
  <g transform="${transform}">
    <path d="${SOUDE_FIVE}" fill="url(#rim)"/>
    <g clip-path="url(#cut)">
      <path d="${SOUDE_FIVE_INNER}" fill="url(#glass)"/>
      <path d="M1189 85 1557 84 1262 199Z" fill="url(#crown)"/>
      <path d="M1189 85 1262 199 1108 333Z" fill="#637BCD"/>
      <path d="M1108 333 1262 199 1508 302Z" fill="#5557AE"/>
      <path d="M1108 333 1508 302 1368 345Z" fill="#9A8CD8"/>
      <path d="M1508 302 1452 481 1343 418Z" fill="#50479F"/>
      <path d="M1046 515 1343 418 1452 481Z" fill="url(#foot)"/>
      <path d="M1046 515 1452 481 1405 517Z" fill="#49459B"/>${small ? `
      <path d="${SOUDE_FIVE_INNER}" fill="none" stroke="url(#rim)" stroke-width="13"/>` : ''}
    </g>
  </g>
</svg>\n`;
}

export async function writeBrowserFavicons(publicDirectory, windowsIcon) {
  await writeFile(new URL('favicon.svg', publicDirectory), browserFaviconSvg(64));
  const entries = [];
  for (const size of [16, 32, 48, 64, 128, 256]) {
    const image = await loadImage(Buffer.from(browserFaviconSvg(size * 4, size <= 32)));
    const canvas = createCanvas(size, size);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, size, size);
    const png = await canvas.encode('png');
    entries.push({ size, png });
    if (size <= 32) await writeFile(new URL(`favicon-${size}x${size}.png`, publicDirectory), png);
  }
  await writeFile(new URL('favicon.ico', publicDirectory), windowsIcon(entries));
}
