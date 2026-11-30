import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const assets = new URL("../../public/assets/brand/prisme/", import.meta.url);
const docs = new URL("../../docs/assets/prisme-monolithe/", import.meta.url);
const load = name => loadImage(fileURLToPath(new URL(name, assets)));
const [horizon, sculpture] = await Promise.all([
  load("monolithe-horizon-1664.webp"), load("monolithe-cristal-1920.webp"),
]);
const width = 1920, height = 1080;
const scene = createCanvas(width, height);
const ctx = scene.getContext("2d");
ctx.imageSmoothingQuality = "high";
ctx.drawImage(horizon, 0, 0, width, height);

// Align the projected foot to the horizon in the photograph.
const markWidth = width * .91;
const markHeight = markWidth * sculpture.height / sculpture.width;
const left = (width - markWidth) * .62;
const top = height * .721 - markHeight * .885;
const sourceX = left + markWidth * .52, sourceY = top + markHeight * .58;
function haze(rx, ry, core, falloff) {
  ctx.save();
  ctx.translate(sourceX, sourceY);
  ctx.scale(rx, ry);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, core);
  light.addColorStop(.47, falloff);
  light.addColorStop(1, "rgba(173,146,244,0)");
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}
haze(markWidth * .28, markHeight * .56, "#ad92f43b", "#ad92f41c");
haze(markWidth * .055, markHeight * .075, "#d8cdffac", "#b9a0f34b");
haze(markWidth * .21, markHeight * .010, "#c4b5fd40", "#c4b5fd16");
ctx.drawImage(sculpture, left, top, markWidth, markHeight);
await writeFile(new URL("campagne-cristal.png", docs), await scene.encode("png"));
for (const size of [768, 1600]) {
  const image = createCanvas(size, Math.round(height * size / width));
  const render = image.getContext("2d");
  render.imageSmoothingQuality = "high";
  render.drawImage(scene, 0, 0, image.width, image.height);
  await writeFile(new URL(`monolithe-cristal-campagne-${size}.webp`, assets), await image.encode("webp", 88));
}
