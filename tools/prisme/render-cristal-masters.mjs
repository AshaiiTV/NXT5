import fs from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const destination = new URL('../../public/assets/brand/prisme/', import.meta.url);
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;

async function capture(variant, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    await page.route('**/__prisme_export', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>html,body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
    }));
    await page.goto(new URL('__prisme_export', server.resolvedUrls.local[0]).href);
    const base64 = await page.evaluate(async ({ variant, width, height }) => {
      const { createWordmarkScene } = await import('/src/pages/home/wordmark-scene.js');
      const canvas = document.querySelector('canvas');
      const { promise, resolve, reject } = Promise.withResolvers();
      const controller = createWordmarkScene({
        canvas, variant, water: false, maxPixels: width * height, onError: reject,
        onReady() {
          if (canvas.width !== width || canvas.height !== height) {
            reject(new Error('Le tampon WebGL ne correspond pas à la résolution du master.'));
            return;
          }
          resolve(canvas.toDataURL('image/png').split(',')[1]);
        },
      });
      controller.setActive(true);
      try { return await promise; }
      finally { controller.dispose(); }
    }, { variant, width, height });
    return Buffer.from(base64, 'base64');
  } finally { await page.close(); }
}

try {
  await server.listen();
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const signature = await capture('wordmark', 1600, 600);
  const five = await loadImage(await capture('five', 2187, 1995));

  // Posters preserve the renderer’s complete 729:665 viewport. The square
  // master centres the same frame for loaders and native applications.
  const files = [['nxt5-cristal-source.png', signature]];
  for (const scale of [1, 2, 3]) {
    const poster = createCanvas(729 * scale, 665 * scale);
    const context = poster.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(five, 0, 0, poster.width, poster.height);
    files.push([`cristal-cinq-${poster.width}.webp`, await poster.encode('webp', 90)]);
  }
  const square = createCanvas(2048, 2048);
  const context = square.getContext('2d');
  const height = square.width * five.height / five.width;
  context.imageSmoothingQuality = 'high';
  context.drawImage(five, 0, (square.height - height) / 2, square.width, height);
  files.push(['cristal-cinq-2048.png', await square.encode('png')]);
  for (const [name, bytes] of files) await fs.writeFile(new URL(name, destination), bytes);
} finally {
  await browser?.close();
  await server.close();
}
