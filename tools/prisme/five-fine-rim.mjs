import { createCanvas } from '@napi-rs/canvas';

// Distance inside the existing photographic cutout. Diagonal steps keep the
// edge correction perpendicular to each face of the 5, including its notches.
function edgeDepth(rgba, width, height) {
  const depth = new Float32Array(width * height);
  for (let i = 0; i < depth.length; i++) {
    depth[i] = rgba[4 * i + 3] / 255 < .5 ? 0 : Infinity;
  }
  for (let i = width + 1; i < depth.length - width - 1; i++) {
    if (depth[i]) depth[i] = Math.min(
      depth[i - 1] + 1, depth[i - width] + 1,
      depth[i - width - 1] + Math.SQRT2, depth[i - width + 1] + Math.SQRT2,
    );
  }
  for (let i = depth.length - width - 2; i > width; i--) {
    if (depth[i]) depth[i] = Math.min(depth[i],
      depth[i + 1] + 1, depth[i + width] + 1,
      depth[i + width - 1] + Math.SQRT2, depth[i + width + 1] + Math.SQRT2,
    );
  }
  return depth;
}

export function makeFineRimFive(five) {
  const { width, height } = five;
  const surface = createCanvas(width, height);
  const ctx = surface.getContext('2d');
  // The transparent Discord cutout approved on 3 December uses this exact inset.
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(five, width / 8, height / 8, width * .75, height * .75);
  const pixels = ctx.getImageData(0, 0, width, height);
  const source = pixels.data.slice();
  const depth = edgeDepth(source, width, height);
  const bevel = width * .75 * .028;
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i];
    if (!d || d >= bevel) continue;
    // Compress the native bevel toward its outer edge and ease back to the
    // original photograph inside the face. The silhouette alpha never changes.
    const shift = .95 * d * (1 - d / bevel) ** 2;
    const x = i % width + shift * (depth[i + 1] - depth[i - 1]) / 2;
    const y = Math.floor(i / width) + shift * (depth[i + width] - depth[i - width]) / 2;
    const ix = Math.floor(x), iy = Math.floor(y);
    const start = 4 * (iy * width + ix);
    const fx = x - ix, fy = y - iy;
    for (let c = 0; c < 3; c++) {
      const top = (1 - fx) * source[start + c] + fx * source[start + 4 + c];
      const bottom = (1 - fx) * source[start + 4 * width + c] + fx * source[start + 4 * width + 4 + c];
      pixels.data[4 * i + c] = (1 - fy) * top + fy * bottom;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return surface;
}
