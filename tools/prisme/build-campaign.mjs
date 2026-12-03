// Export a matched poster and silent web loop from the approved 4K Averse film.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) throw new Error('Indiquer le chemin du film original Averse 4K.');
const brand = fileURLToPath(new URL('../../public/assets/brand/prisme/', import.meta.url));
const temporary = await mkdtemp(join(dirname(brand), '.averse-'));
const outputs = [];

function encode(name, args) {
  execFileSync(process.env.FFMPEG || 'ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-i', resolve(source),
    '-map', '0:v:0', '-an', ...args, join(temporary, name),
  ], { stdio: 'inherit' });
  outputs.push(name);
}

try {
  for (const [width, rate, buffer] of [[1280, '1600k', '2400k'], [768, '680k', '900k']]) {
    encode(`lueur-douce-${width}.mp4`, [
      '-vf', `scale=${width}:-2:flags=lanczos+accurate_rnd,setsar=1`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      '-g', '90', '-keyint_min', '90', '-sc_threshold', '0', '-maxrate', rate, '-bufsize', buffer,
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
      '-fps_mode', 'passthrough', '-movflags', '+faststart',
    ]);
  }
  for (const width of [1600, 768]) {
    encode(`lueur-douce-${width}.webp`, [
      '-vf', `scale=${width}:-2:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt601`,
      '-frames:v', '1', '-c:v', 'libwebp', '-compression_level', '6', '-q:v', '84',
    ]);
  }
  for (const name of outputs) await rename(join(temporary, name), join(brand, name));
} finally {
  await rm(temporary, { recursive: true, force: true });
}
