import fs from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { makeFineRimFive } from './five-fine-rim.mjs';

const publicDirectory = new URL('../../public/', import.meta.url);
const brand = new URL('assets/brand/prisme/', publicDirectory);
const importer = new URL('../../importer-app/assets/', import.meta.url);
const loadMaster = async name => loadImage(await fs.readFile(new URL(name, brand)));
const writeBrand = (name, bytes) => fs.writeFile(new URL(name, brand), bytes);
const night = '#070A14';

function resize(image, width, height) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

// Carry existing coloured highlights inward. The alpha and every opening of
// the master stay intact; only the neighbouring glass receives more rim light.
function opticalRim(canvas, radius) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const image = context.getImageData(0, 0, width, height);
  const source = image.data;
  const output = context.createImageData(width, height);
  output.data.set(source);
  const strongest = new Float32Array(width * height);
  const luminance = i => source[i] * .2126 + source[i + 1] * .7152 + source[i + 2] * .0722;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = 4 * (y * width + x);
      const light = luminance(start);
      if (source[start + 3] < 180 || light < 165) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const distance = Math.hypot(dx, dy);
          const tx = x + dx, ty = y + dy;
          if (distance > radius || tx < 0 || tx >= width || ty < 0 || ty >= height) continue;
          const pixel = ty * width + tx;
          const target = 4 * pixel;
          if (source[target + 3] < 64) continue;
          const amount = .93 * (1 - distance / (radius + 1));
          const gain = (light - luminance(target)) * amount;
          if (gain <= strongest[pixel]) continue;
          strongest[pixel] = gain;
          for (let channel = 0; channel < 3; channel++) {
            output.data[target + channel] = source[target + channel]
              + amount * (source[start + channel] - source[target + channel]);
          }
        }
      }
    }
  }
  context.putImageData(output, 0, 0);
  return canvas;
}

function artworkSvg(bytes, width, height, options = {}) {
  // Self-contained SVGs also work when detached from the kit, in email, and
  // in renderers that disable external image references.
  const data = 'data:image/png;base64,' + bytes.toString('base64');
  const keyline = options.onLight
    ? '<defs><filter id="lisere" x="-3%" y="-5%" width="106%" height="110%"><feMorphology in="SourceAlpha" operator="dilate" radius="1.4" result="expanded"/><feFlood flood-color="#192037" result="colour"/><feComposite in="colour" in2="expanded" operator="in" result="outline"/><feMerge><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>NXT5</title>${keyline}<image width="${width}" height="${height}" xlink:href="${data}"${options.onLight ? ' filter="url(#lisere)"' : ''}/></svg>\n`;
}

function artworkBounds(canvas) {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] < 12) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error('La capture du 5 est vide.');
  const centerX = (left + right + 1) / 2, centerY = (top + bottom + 1) / 2;
  let radius = 0;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (pixels[(y * width + x) * 4 + 3] >= 12) {
        radius = Math.max(radius, Math.hypot(x + .5 - centerX, y + .5 - centerY));
      }
    }
  }
  return { width: right - left + 1, height: bottom - top + 1, centerX, centerY, radius };
}

function tile(artwork, bounds, size, { maskable = false, opaque = false } = {}) {
  const result = createCanvas(size, size);
  const context = result.getContext('2d');
  context.fillStyle = night;
  if (maskable || opaque) context.fillRect(0, 0, size, size);
  else {
    context.beginPath();
    context.roundRect(0, 0, size, size, size * .185);
    context.fill();
  }
  const scale = maskable ? size * .386 / bounds.radius
    : size * (size <= 64 ? .88 : .82) / Math.max(bounds.width, bounds.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(artwork, size / 2 - bounds.centerX * scale, size / 2 - bounds.centerY * scale,
    artwork.width * scale, artwork.height * scale);
  return result;
}

function windowsIcon(entries) {
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ size, png }, i) => {
    const entry = 6 + i * 16;
    header[entry] = header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...entries.map(entry => entry.png)]);
}

function macIcon(icons) {
  const chunks = [];
  for (const [code, size] of [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]]) {
    const png = icons.get(size);
    const header = Buffer.alloc(8);
    header.write(code);
    header.writeUInt32BE(png.length + header.length, 4);
    chunks.push(header, png);
  }
  const header = Buffer.alloc(8);
  header.write('icns');
  header.writeUInt32BE(8 + chunks.reduce((sum, buffer) => sum + buffer.length, 0), 4);
  return Buffer.concat([header, ...chunks]);
}

const five = await loadMaster('lueur-douce-cinq-2048.png');
const fineRim = makeFineRimFive(five);
for (const size of [256, 512]) {
  await writeBrand(`lueur-douce-cinq-lisere-fin-${size}.webp`, await resize(fineRim, size, size).encode('webp', 94));
}

// Match the square texture inside the 729:665 view used by the motion component.
for (const scale of [1, 2, 3]) {
  const width = 729 * scale, height = 665 * scale;
  const poster = createCanvas(width, height);
  const context = poster.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(fineRim, (width - height) / 2, 0, height, height);
  await writeBrand(`lueur-douce-cinq-lisere-fin-${width}.webp`, await poster.encode('webp', 92));
}

if (process.argv.includes('--five-only')) process.exit(0);

const signature = await loadMaster('nxt5-lueur-douce-source.png');
const fullPng = await fs.readFile(new URL('nxt5-lueur-douce-source.png', brand));
await writeBrand('nxt5-lueur-douce.svg', artworkSvg(fullPng, signature.width, signature.height));
for (const width of [320, 640, 1280]) {
  const canvas = resize(signature, width, width * 3 / 8);
  await writeBrand(`nxt5-lueur-douce-${width}.webp`, await canvas.encode('webp', 92));
}
const compact = opticalRim(resize(signature, 640, 240), 5);
const compactPng = await compact.encode('png');
await writeBrand('nxt5-lueur-douce-interface-640.png', compactPng);
await fs.writeFile(new URL('prisme/nxt5-lueur-douce-interface-640.png', importer), compactPng);
await writeBrand('nxt5-lueur-douce-interface.svg', artworkSvg(compactPng, 640, 240));
await writeBrand('nxt5-lueur-douce-clair.svg', artworkSvg(compactPng, 640, 240, { onLight: true }));
const silhouette = await fs.readFile(new URL('./lueur-douce-mot.svg', import.meta.url), 'utf8');
for (const [name, color] of [['blanc', '#F4F6FF'], ['nuit', '#111827']]) {
  await writeBrand(`nxt5-lueur-douce-mono-${name}.svg`, silhouette.replaceAll('currentColor', color));
}
for (const width of [320, 640]) {
  const canvas = width === 640 ? compact : resize(compact, width, width * 3 / 8);
  await writeBrand(`nxt5-lueur-douce-interface-${width}.webp`, await canvas.encode('webp', 94));
}
const master = resize(five, 1024, 1024);
const small = opticalRim(resize(five, 256, 256), 7);
const tiny = opticalRim(resize(five, 256, 256), 12);
const nativeBounds = artworkBounds(master);
const smallBounds = artworkBounds(small);
const icons = new Map();
for (const size of [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024]) {
  const artwork = size <= 16 ? tiny : size <= 64 ? small : master;
  const png = await tile(artwork, size <= 64 ? smallBounds : nativeBounds, size).encode('png');
  icons.set(size, png);
  await writeBrand(`lueur-douce-icon-${size}.png`, png);
}
const maskable = await tile(master, nativeBounds, 512, { maskable: true }).encode('png');
await writeBrand('lueur-douce-icon-maskable-512.png', maskable);
await fs.writeFile(new URL('android-chrome-maskable-512x512.png', publicDirectory), maskable);
const ico = windowsIcon([16, 32, 48, 64, 128, 256].map(size => ({ size, png: icons.get(size) })));
await fs.writeFile(new URL('favicon.svg', publicDirectory), artworkSvg(icons.get(128), 128, 128));
for (const size of [16, 32]) {
  await fs.writeFile(new URL(`favicon-${size}x${size}.png`, publicDirectory), icons.get(size));
}
await fs.writeFile(new URL('favicon.ico', publicDirectory), ico);
await fs.writeFile(new URL('icon.ico', importer), ico);
await fs.writeFile(new URL('icon.icns', importer), macIcon(icons));
await fs.writeFile(new URL('prisme/lueur-douce-icon-512.png', importer), icons.get(512));
await fs.writeFile(new URL('apple-touch-icon.png', publicDirectory), await tile(master, nativeBounds, 180, { opaque: true }).encode('png'));
for (const size of [192, 512]) await fs.writeFile(new URL(`android-chrome-${size}x${size}.png`, publicDirectory), icons.get(size));
