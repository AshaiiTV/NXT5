import { BRAND_WORDMARK_PNG } from "../../../shared/brand-assets.js";
import { t } from "../../i18n/translate.js";
import { positionIconPath, rosterStatusMeta } from "../../utils/roster.js";
import {
  PNG_THEME, pngAccent, pngBackground, pngCreateCanvas, pngDownloadPages, pngFitText,
  pngFooter, pngImageContain, pngImageCover, pngLine, pngLoadImage,
  pngWrapText,
} from "../../utils/png-report.js";
import { roleLabel } from "./shell-shared.jsx";
import {
  CHAMPION_TIERS, POOL_TIER_LABELS, championAssetId, championDisplayName,
  championPoolRowsByTier, loadPoolPortrait, safeExportFilename,
} from "./workspace-shared.jsx";

const WIDTH = 1440;
const MARGIN = 44;
const PLAYER_WIDTH = 170;
const COLUMN_GAP = 24;
const TILE_GAP = 8;
const PORTRAIT_BORDER = 4;
const PICK_SLOTS = 8;
const GRID_X = MARGIN + PLAYER_WIDTH + COLUMN_GAP;
const GRID_WIDTH = WIDTH - MARGIN - GRID_X;
const TEAM_FONT = "750 68px Inter, Arial, sans-serif";
const PLAYER_FONT = "700 38px Inter, Arial, sans-serif";
const META_FONT = "500 25px Inter, Arial, sans-serif";
const TIER_FONT = "650 32px Inter, Arial, sans-serif";
const CAPTION_FONT = "600 28px Inter, Arial, sans-serif";
const CAPTION_STEP = 31;

function drawLines(ctx, lines, x, baseline, step, width, font, color = PNG_THEME.text) {
  lines.forEach((line, i) => pngFitText(ctx, line, x, baseline + i * step, width, { font, color }));
}

async function loadPortraits(pools) {
  const portraits = new Map();
  for (const { rows } of pools) {
    for (const row of rows) {
      const id = championAssetId(row.champion);
      if (id && !portraits.has(id)) portraits.set(id, loadPoolPortrait(row));
    }
  }
  return new Map(await Promise.all(Array.from(portraits, async ([id, image]) => [id, await image])));
}

// Allocate portrait slots to the busiest tiers, keeping the column boundaries
// fixed across the roster so two players' pools can be compared at a glance.
function tierColumns(roster) {
  const columns = CHAMPION_TIERS.map(tier => ({
    tier,
    peak: roster.reduce((max, pool) => Math.max(max, pool.groups[tier.id].length), 0),
    slots: 1,
  })).filter(column => column.peak);
  if (!columns.length) return [];
  for (let count = columns.length; count < PICK_SLOTS; count++) {
    const busiest = columns.reduce((a, b) => b.peak / b.slots > a.peak / a.slots ? b : a);
    busiest.slots++;
  }
  const slotWidth = (GRID_WIDTH - (columns.length - 1) * COLUMN_GAP - (PICK_SLOTS - columns.length) * TILE_GAP) / PICK_SLOTS;
  let x = GRID_X;
  return columns.map(({ tier, peak, slots }) => {
    const width = slots * slotWidth + (slots - 1) * TILE_GAP;
    const perLine = Math.min(peak, slots);
    const tile = Math.min(176, (width - (perLine - 1) * TILE_GAP) / perLine);
    const column = { tier, color: pngAccent(tier.tone), x, width, perLine, tile };
    x += width + COLUMN_GAP;
    return column;
  });
}

function playerHeading(ctx, player, roleIcon) {
  const status = rosterStatusMeta(player);
  const roleText = roleIcon ? "" : t(roleLabel(player.role));
  const statusText = status.id === "MAIN" ? "" : t(status.label);
  const meta = [...new Set([roleText, statusText].filter(Boolean))]
    .flatMap(value => pngWrapText(ctx, value, PLAYER_WIDTH, { font: META_FONT }));
  const name = pngWrapText(ctx, player.name || t("Joueur"), PLAYER_WIDTH, { font: PLAYER_FONT });
  const nameTop = roleIcon ? 49 : 0;
  return {
    height: nameTop + name.length * 42 + meta.length * 29,
    draw(ctx, y) {
      if (roleIcon) pngImageContain(ctx, roleIcon, MARGIN, y, 40, 40);
      drawLines(ctx, name, MARGIN, y + nameTop + 31, 42, PLAYER_WIDTH, PLAYER_FONT);
      drawLines(ctx, meta, MARGIN, y + nameTop + name.length * 42 + 23, 29, PLAYER_WIDTH, META_FONT, PNG_THEME.muted);
    },
  };
}

function portraitTile(ctx, row, width, images, tierColor) {
  const champion = championDisplayName(row.champion) || t("Champion inconnu");
  const image = images.get(championAssetId(row.champion));
  // Keep single-word names such as Cassiopeia together when they fit at 20px.
  ctx.font = CAPTION_FONT;
  const longest = Math.max(1, ...champion.split(/\s+/).map(word => ctx.measureText(word).width));
  const size = Math.max(20, Math.min(28, Math.floor(28 * (width - 1) / longest)));
  const font = `600 ${size}px Inter, Arial, sans-serif`;
  const lines = pngWrapText(ctx, champion, width, { font });
  return {
    height: width + lines.length * CAPTION_STEP,
    draw(ctx, x, y) {
      if (!pngImageCover(ctx, image, x, y, width, width, 2)) {
        ctx.fillStyle = PNG_THEME.panelAlt;
        ctx.fillRect(x, y, width, width);
        pngFitText(ctx, Array.from(champion).slice(0, 2).join("").toUpperCase(),
          x + width / 2, y + width / 2 + 13, width - 12, { font: PLAYER_FONT, color: PNG_THEME.subtle, align: "center" });
      }
      ctx.save();
      ctx.lineWidth = PORTRAIT_BORDER;
      ctx.strokeStyle = tierColor;
      ctx.strokeRect(x + PORTRAIT_BORDER / 2, y + PORTRAIT_BORDER / 2, width - PORTRAIT_BORDER, width - PORTRAIT_BORDER);
      ctx.restore();
      drawLines(ctx, lines, x, y + width + 26, CAPTION_STEP, width, font);
    },
  };
}

function poolBlocks(ctx, { teamName, pools, logo, images, roleIcons }) {
  const blocks = [];
  function place(top, height, draw) {
    blocks.push({ top, height, draw });
  }
  const roster = pools.map(({ player, rows }) => ({ player, groups: championPoolRowsByTier(rows) }));
  const columns = tierColumns(roster);
  const titleWidth = WIDTH - MARGIN * 2 - 240;
  const title = pngWrapText(ctx, teamName || t("Équipe"), titleWidth, { font: TEAM_FONT });
  let top = 40 + title.length * 76;
  place(0, top, (ctx, y) => {
    drawLines(ctx, title, MARGIN, y + 82, 76, titleWidth, TEAM_FONT);
    pngImageContain(ctx, logo, WIDTH - MARGIN - 202, y + 25, 202, 72);
  });
  const headings = columns.map(column => pngWrapText(ctx, t(POOL_TIER_LABELS[column.tier.id]), column.width, { font: TIER_FONT }));
  if (columns.length) {
    const height = 20 + Math.max(...headings.map(lines => lines.length)) * 36;
    place(top, height, (ctx, y) => columns.forEach((column, i) => {
      drawLines(ctx, headings[i], column.x, y + 31, 36, column.width, TIER_FONT, column.color);
      pngLine(ctx, column.x, y + height - 2, column.x + column.width, y + height - 2, column.color, 3);
    }));
    top += height;
  }
  for (const { player, groups } of roster) {
    const start = top + 21;
    const heading = playerHeading(ctx, player, roleIcons.get(player.role));
    place(start, heading.height, heading.draw);
    let bottom = start + heading.height;
    let hasPicks = false;
    for (const { tier, color, x, perLine, tile } of columns) {
      const rows = groups[tier.id];
      if (!rows.length) continue;
      hasPicks = true;
      let lineTop = start;
      for (let i = 0; i < rows.length; i += perLine) {
        const line = rows.slice(i, i + perLine).map(row => portraitTile(ctx, row, tile, images, color));
        const height = Math.ceil(Math.max(...line.map(pick => pick.height)));
        place(lineTop, height, (ctx, y) => line.forEach((pick, j) => pick.draw(ctx, x + j * (tile + TILE_GAP), y)));
        bottom = Math.max(bottom, lineTop + height);
        lineTop += height + 10;
      }
    }
    if (!hasPicks) {
      place(start, 40, (ctx, y) => pngFitText(ctx, t("Aucun champion déclaré"), GRID_X, y + 31, GRID_WIDTH, { font: META_FONT, color: PNG_THEME.muted }));
    }
    top = bottom + 17;
    place(top, 2, (ctx, y) => pngLine(ctx, MARGIN, y + 1, WIDTH - MARGIN, y + 1, PNG_THEME.border, 2));
    top += 2;
  }
  place(top, 84, (ctx, y) => pngFooter(ctx, { width: WIDTH, height: y + 84, label: "Pool déclaré", margin: MARGIN }));
  return { blocks, height: top + 84 };
}

async function prepareTeamPoolPages({ teamName, pools = [] }) {
  await document.fonts?.ready;
  const roles = [...new Set(pools.map(pool => pool.player.role))];
  const [logo, images, roleEntries] = await Promise.all([
    pngLoadImage(BRAND_WORDMARK_PNG),
    loadPortraits(pools),
    Promise.all(roles.map(async role => [role, await pngLoadImage(positionIconPath(role))])),
  ]);
  const roleIcons = new Map(roleEntries);
  const { ctx: measure } = pngCreateCanvas(1, 1);
  const { blocks, height } = poolBlocks(measure, { teamName, pools, logo, images, roleIcons });
  const pages = [];
  // Adjacent canvases share document coordinates. Even a player row taller
  // than a canvas continues in place in the encoded image.
  for (let top = 0; top < height; top += 2048) {
    const pageHeight = Math.min(2048, height - top);
    const visible = blocks.filter(block => block.top < top + pageHeight && block.top + block.height > top);
    pages.push({
      width: WIDTH,
      height: pageHeight,
      renderCanvas() {
        const { canvas, ctx } = pngCreateCanvas(WIDTH, pageHeight);
        ctx.translate(0, -top);
        pngBackground(ctx, WIDTH, height, { variant: "pool" });
        visible.forEach(block => block.draw?.(ctx, block.top));
        return canvas;
      },
    });
  }
  return pages;
}

export async function renderTeamChampionPoolsPng(options) {
  const pages = await prepareTeamPoolPages(options);
  return pages.map(page => page.renderCanvas());
}

export async function exportTeamChampionPoolsPng({ teamName, pools = [], pushToast }) {
  if (!pools.length) {
    pushToast?.({ type: "yellow", title: t("Export vide"), text: t("Aucun champion déclaré.") });
    return false;
  }
  try {
    const pages = await prepareTeamPoolPages({ teamName, pools });
    const filename = `nxt5-pools-${safeExportFilename(teamName, "equipe")}-${new Date().toISOString().slice(0, 10)}.png`;
    await pngDownloadPages(pages, filename);
    pushToast?.({ type: "cyan", title: t("PNG exporté"), text: t("Pools de champions de l’équipe") });
    return true;
  } catch (error) {
    pushToast?.({ type: "red", title: t("Export impossible"), text: t(error?.message || "Le navigateur n'a pas pu générer le PNG.") });
    return false;
  }
}
