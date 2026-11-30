// Canvas toolkit for NXT5 PNG images: shared theme, text fitting and wrapping,
// panels, header/footer and number formats. Also used by shared/publications,
// whose cards are rendered server-side too; pngCreateCanvas, pngLoadImage and the
// download helpers need a browser.
import { getLocale } from "../i18n/locale.js";
import { t } from "../i18n/translate.js";
export const PNG_THEME = Object.freeze({
  bg: "#070a14",
  panel: "#11172a",
  panelAlt: "#1a2340",
  reading: "#11172a",
  glassStart: "#191c38",
  glassBorder: "rgba(196,181,253,.34)",
  border: "#303b58",
  text: "#f4f6ff",
  muted: "#b8c3dc",
  subtle: "#92a0be",
  cyan: "#67e8f9",
  blue: "#93c5fd",
  green: "#6ee7b7",
  yellow: "#fcd34d",
  red: "#fda4af",
  sideBlue: "#3b82f6",
  sideBlueText: "#93c5fd",
  sideRed: "#ef4444",
  sideRedText: "#ff5757",
  purple: "#c4b5fd",
  pink: "#c4b5fd",
});

export function pngAccent(name = "cyan") {
  const key = { rose: "red", orange: "pink", amber: "yellow", emerald: "green", slate: "muted" }[name] || name;
  return PNG_THEME[key] || PNG_THEME.cyan;
}

// Every truncation removes a source character, even when the ellipsis is wider
// than the available space. This also handles very long unbroken identifiers.
function ellipsize(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text);
  while (chars.length && ctx.measureText(`${chars.join("")}…`).width > width) chars.pop();
  return ctx.measureText("…").width <= width ? `${chars.join("").trimEnd()}…` : "";
}

// Only product labels opt in. Player/team names, categories and coaching notes
// must remain untouched even when they happen to match a translation key.
export function pngFitText(ctx, text, x, y, maxWidth, { font = "600 20px Inter, Arial, sans-serif", color = PNG_THEME.text, min = 20, align = "left", localize = false } = {}) {
  const value = String(localize ? t(text ?? "") : text ?? "");
  const sizeMatch = font.match(/(\d+(?:\.\d+)?)px/);
  let size = sizeMatch ? Number(sizeMatch[1]) : 20;
  ctx.save();
  ctx.font = font;
  while (ctx.measureText(value).width > maxWidth && size > min) {
    size = Math.max(min, size - 1);
    ctx.font = font.replace(/\d+(?:\.\d+)?px/, `${size}px`);
  }
  const fitted = ellipsize(ctx, value, Math.max(0, maxWidth));
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(fitted, x, y);
  ctx.restore();
  return fitted;
}

export function pngWrapText(ctx, text, maxWidth, { font = "500 20px Inter, Arial, sans-serif", maxLines = Infinity, localize = false } = {}) {
  if (maxLines <= 0 || maxWidth <= 0) return [];
  ctx.save();
  ctx.font = font;
  const lines = [];
  for (const paragraph of String(localize ? t(text ?? "") : text ?? "").split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
      if (line) { lines.push(line); line = ""; }
      for (const char of Array.from(word)) {
        if (line && ctx.measureText(line + char).width > maxWidth) { lines.push(line); line = ""; }
        line += char;
      }
    }
    lines.push(line);
  }
  const result = lines.slice(0, maxLines);
  if (lines.length > maxLines && result.length) {
    result[result.length - 1] = ellipsize(ctx, `${result.at(-1)}…`, maxWidth);
  }
  ctx.restore();
  return result;
}

export function pngLine(ctx, x1, y1, x2, y2, color = PNG_THEME.border, width = 1) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

export function pngPanel(ctx, x, y, w, h, { fill = PNG_THEME.panel, stroke = PNG_THEME.border, radius = 16, accent, material = "reading" } = {}) {
  if (w <= 0 || h <= 0) return;
  // Custom fills encode results, sides, and charts. Only the shared surface
  // receives glass; a measured state must never inherit the brand gradient.
  const glass = material === "glass" && fill === PNG_THEME.panel && h >= 48;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  if (glass) {
    const body = ctx.createLinearGradient(x, y, x + w, y + h * .7);
    body.addColorStop(0, PNG_THEME.glassStart);
    body.addColorStop(.62, PNG_THEME.panel);
    body.addColorStop(1, PNG_THEME.panelAlt);
    ctx.fillStyle = body;
  } else ctx.fillStyle = material === "reading" && fill === PNG_THEME.panel ? PNG_THEME.reading : fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = glass && stroke === PNG_THEME.border ? PNG_THEME.glassBorder : stroke; ctx.lineWidth = 1; ctx.stroke(); }
  if (glass) {
    ctx.save();
    ctx.clip();
    const reflection = ctx.createLinearGradient(x, y, x, y + Math.min(h, 250));
    reflection.addColorStop(0, "rgba(196,181,253,.09)");
    reflection.addColorStop(.45, "rgba(139,92,246,.035)");
    reflection.addColorStop(1, "rgba(139,92,246,0)");
    ctx.fillStyle = reflection;
    ctx.fillRect(x, y, w, Math.min(h, 250));
    const edge = ctx.createLinearGradient(x, y, x + w, y);
    edge.addColorStop(0, "rgba(103,232,249,.72)");
    edge.addColorStop(.55, "rgba(196,181,253,.48)");
    edge.addColorStop(1, "rgba(232,121,249,.3)");
    pngLine(ctx, x + radius, y + 1, x + w - radius, y + 1, edge, 1.5);
    ctx.restore();
  }
  if (accent) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
    ctx.fillStyle = pngAccent(accent);
    ctx.fillRect(x, y, 4, h);
  }
  ctx.restore();
}

export function pngBackground(ctx, width, height, { variant = "report" } = {}) {
  ctx.save();
  ctx.fillStyle = PNG_THEME.bg;
  ctx.fillRect(0, 0, width, height);
  const lightHeight = Math.min(height, width * .9);
  const light = ctx.createLinearGradient(0, 0, width, lightHeight);
  light.addColorStop(0, "#20374b");
  light.addColorStop(.46, "#292244");
  light.addColorStop(.74, "#211d3b");
  light.addColorStop(1, PNG_THEME.bg);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, lightHeight);
  const fade = ctx.createLinearGradient(0, lightHeight * .35, 0, lightHeight);
  fade.addColorStop(0, "rgba(17,24,39,0)");
  fade.addColorStop(1, PNG_THEME.bg);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, lightHeight);

  // Facets sit at the edges, behind the report. They are deterministic and
  // need no raster texture, preserving sharp exports and the Discord budget.
  const direction = ["profile", "pool"].includes(variant) ? -1 : 1;
  const center = direction === 1 ? width * .84 : width * .16;
  const depth = Math.min(lightHeight, 740);
  const facet = ctx.createLinearGradient(center, 0, center - direction * width * .28, depth);
  facet.addColorStop(0, "rgba(196,181,253,.13)");
  facet.addColorStop(.58, "rgba(139,92,246,.025)");
  facet.addColorStop(1, "rgba(139,92,246,0)");
  ctx.beginPath();
  ctx.moveTo(center, 0);
  ctx.lineTo(center + direction * width * .13, 0);
  ctx.lineTo(center - direction * width * .18, depth);
  ctx.lineTo(center - direction * width * .27, depth);
  ctx.closePath();
  ctx.fillStyle = facet;
  ctx.fill();
  const rim = ctx.createLinearGradient(center, 0, center - direction * width * .27, depth);
  rim.addColorStop(0, "rgba(196,181,253,.36)");
  rim.addColorStop(1, "rgba(196,181,253,0)");
  pngLine(ctx, center, 0, center - direction * width * .27, depth, rim, 1.5);
  ctx.restore();
}

export function pngMetricStrip(ctx, { x = 64, y = 200, width, items = [] }) {
  if (!items.length) return;
  pngPanel(ctx, x, y, width, 120);
  const cellWidth = width / items.length;
  items.forEach((item, index) => {
    const cellX = x + index * cellWidth;
    if (index) pngLine(ctx, cellX, y + 20, cellX, y + 100);
    pngFitText(ctx, item.label, cellX + 24, y + 30, cellWidth - 48, { font: "600 20px Inter, Arial, sans-serif", color: PNG_THEME.muted, localize: true });
    pngFitText(ctx, item.value, cellX + 24, y + 73, cellWidth - 48, { font: "700 38px Inter, Arial, sans-serif", color: item.accent ? pngAccent(item.accent) : PNG_THEME.text, min: 28 });
    pngFitText(ctx, item.detail, cellX + 24, y + 101, cellWidth - 48 - (item.marker ? 110 : 0), { font: "500 20px Inter, Arial, sans-serif", color: PNG_THEME.muted, localize: true });
    if (item.marker) pngFitText(ctx, item.marker, cellX + cellWidth - 24, y + 101, 102, { font: "600 20px Inter, Arial, sans-serif", color: pngAccent(item.markerAccent), align: "right", localize: true });
  });
}

export function pngHeader(ctx, { width, title, subtitle = "", eyebrow = "", logo, meta, margin = 64 }) {
  pngPanel(ctx, margin, 28, width - margin * 2, 150, { radius: 16 });
  const textWidth = width - margin * 2 - 326;
  if (eyebrow) pngFitText(ctx, eyebrow, margin + 28, 62, textWidth, { font: "600 20px Inter, Arial, sans-serif", color: PNG_THEME.cyan, localize: true });
  pngFitText(ctx, title, margin + 28, 117, textWidth, { font: "700 44px Inter, Arial, sans-serif", min: 28 });
  pngFitText(ctx, subtitle, margin + 28, 156, width - margin * 2 - 56, { font: "500 22px Inter, Arial, sans-serif", color: PNG_THEME.muted });
  pngImageContain(ctx, logo, width - margin - 232, 46, 204, 65);
  if (meta) pngFitText(ctx, meta, width - margin - 28, 129, 240, { font: "500 20px Inter, Arial, sans-serif", color: PNG_THEME.muted, align: "right", localize: true });
  return 200;
}

export function pngFooter(ctx, { width, height, label = "", margin = 64 }) {
  const edge = ctx.createLinearGradient(margin, 0, width - margin, 0);
  edge.addColorStop(0, PNG_THEME.cyan);
  edge.addColorStop(.5, PNG_THEME.purple);
  edge.addColorStop(1, PNG_THEME.pink);
  pngLine(ctx, margin, height - 67, width - margin, height - 67, edge);
  pngFitText(ctx, label, margin, height - 33, width - margin * 2 - 290, { font: "500 20px Inter, Arial, sans-serif", color: PNG_THEME.muted, localize: true });
  pngFitText(ctx, t("Exporté le {0}", [new Date().toLocaleDateString(getLocale())]), width - margin, height - 33, 280, { font: "500 20px Inter, Arial, sans-serif", color: PNG_THEME.muted, align: "right" });
}

// An absent metric remains absent; a recorded zero remains a number.
export function pngNumeric(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const number = Number(typeof value === "string" ? value.trim().replace(/\s/g, "").replace(",", ".").replace(/%$/, "") : value);
  return Number.isFinite(number) ? number : null;
}

export function pngNumber(value, digits = 0) {
  const number = pngNumeric(value);
  return number === null ? "—" : number.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function pngPercent(value, digits = 0) {
  return pngNumeric(value) === null ? "—" : `${pngNumber(value, digits)} %`;
}

export function pngMean(values = []) {
  const known = values.map(pngNumeric).filter((value) => value !== null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
}

export function pngSum(values = []) {
  const known = values.map(pngNumeric).filter((value) => value !== null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
}

export function pngDateRange(matches = []) {
  const dates = matches.flatMap((match) => {
    let raw = match.raw;
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = null; } }
    const candidates = [raw?.info?.gameStartTimestamp, raw?.info?.gameCreation, match.game_date, match.played_at, match.game_creation, match.date];
    for (let value of candidates) {
      if (value === null || value === undefined || value === "") continue;
      if (typeof value === "number" || /^\d{10,13}$/.test(String(value))) {
        value = Number(value);
        if (value <= 0) continue;
        if (value < 1e12) value *= 1000;
      }
      const date = new Date(value);
      if (Number.isFinite(date.getTime())) return [date];
    }
    return [];
  }).sort((a, b) => a - b);
  if (!dates.length) return "Date indisponible";
  const format = (date) => date.toLocaleDateString(getLocale());
  const first = format(dates[0]);
  const last = format(dates.at(-1));
  return first === last ? first : `${first} – ${last}`;
}

export function pngCreateCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Le navigateur ne peut pas créer l’export PNG.");
  return { canvas, ctx };
}

const imageCache = new Map();

export function pngLoadImage(url) {
  if (!url) return Promise.resolve(null);
  if (imageCache.has(url)) return imageCache.get(url);
  const pending = new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      resolve(value);
    };
    const timeout = setTimeout(() => { finish(null); image.src = ""; }, 8000);
    image.crossOrigin = "anonymous";
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  });
  imageCache.set(url, pending);
  pending.then((image) => { if (!image) imageCache.delete(url); });
  return pending;
}

export function pngImageCover(ctx, image, x, y, w, h, radius = 10) {
  if (!image || !image.width || !image.height) return false;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  const scale = Math.max(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
  return true;
}

export function pngImageContain(ctx, image, x, y, w, h) {
  if (!image || !image.width || !image.height) return false;
  const scale = Math.min(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  return true;
}

export function pngBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((image) => image ? resolve(image) : reject(new Error("Impossible de générer le PNG.")), "image/png"));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function pngDownload(canvas, filename) {
  downloadBlob(await pngBlob(canvas), filename);
}

const pngCrcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});

function pngChunk(type, data = new Uint8Array()) {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index++) chunk[index + 4] = type.charCodeAt(index);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (let index = 4; index < chunk.length - 4; index++) crc = (crc >>> 8) ^ pngCrcTable[(crc ^ chunk[index]) & 255];
  view.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return chunk;
}

// Stack every section at its original resolution in ONE PNG. Encode small
// strips into one zlib stream instead of allocating a report-sized canvas:
// long histories can exceed the browser's canvas height or pixel limits.
// A section may also declare { width, height, renderCanvas }. Its canvas is
// created only when encoding reaches it and released as soon as it is read.
// Canvases supplied directly remain owned by the caller.
export async function pngPagesBlob(canvases) {
  if (!canvases.length) throw new Error("Aucune page à exporter.");
  let width = 0;
  let height = 0;
  for (const canvas of canvases) {
    if (!Number.isInteger(canvas.width) || !Number.isInteger(canvas.height) || canvas.width <= 0 || canvas.height <= 0) {
      throw new Error("Les dimensions de l’export PNG sont invalides.");
    }
    width = Math.max(width, canvas.width);
    height += canvas.height;
  }
  if (width > 0x7fffffff || height > 0x7fffffff) throw new Error("L’export PNG est trop grand. Réduis la sélection.");
  if (canvases.length === 1) {
    const page = canvases[0];
    if (!page.renderCanvas) return pngBlob(page);
    const source = page.renderCanvas();
    try { return await pngBlob(source); }
    finally { source.width = 0; source.height = 0; }
  }
  if (typeof CompressionStream === "undefined") throw new Error("Cet export PNG nécessite un navigateur à jour.");

  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header[8] = 8; // Eight bits per RGBA channel, no interlacing.
  header[9] = 6;
  const chunks = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header)];
  const stripHeight = 128;
  const { canvas: strip, ctx } = pngCreateCanvas(width, stripHeight);
  let pageIndex = 0;
  let sourceY = 0;
  let source = null;
  function releasePage() {
    if (source && canvases[pageIndex]?.renderCanvas) {
      source.width = 0;
      source.height = 0;
    }
    source = null;
  }
  const pixels = new ReadableStream({
    pull(controller) {
      if (pageIndex === canvases.length) { controller.close(); return; }
      const page = canvases[pageIndex];
      source ??= page.renderCanvas ? page.renderCanvas() : page;
      const rows = Math.min(stripHeight, source.height - sourceY);
      ctx.fillStyle = PNG_THEME.bg;
      ctx.fillRect(0, 0, width, rows);
      ctx.drawImage(source, 0, sourceY, source.width, rows, 0, 0, source.width, rows);
      const rgba = ctx.getImageData(0, 0, width, rows).data;
      const stride = width * 4;
      const scanlines = new Uint8Array((stride + 1) * rows);
      for (let row = 0; row < rows; row++) {
        // Each row starts with PNG filter 0; preserve every original pixel.
        scanlines.set(rgba.subarray(row * stride, (row + 1) * stride), row * (stride + 1) + 1);
      }
      controller.enqueue(scanlines);
      sourceY += rows;
      if (sourceY === source.height) { releasePage(); pageIndex++; sourceY = 0; }
    },
  });
  const reader = pixels.pipeThrough(new CompressionStream("deflate")).getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(pngChunk("IDAT", value));
    }
    chunks.push(pngChunk("IEND"));
    return new Blob(chunks, { type: "image/png" });
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
    releasePage();
    strip.width = 0;
    strip.height = 0;
  }
}

export async function pngDownloadPages(canvases, filename) {
  downloadBlob(await pngPagesBlob(canvases), filename);
}
