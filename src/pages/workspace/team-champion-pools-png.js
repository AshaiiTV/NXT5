import { BRAND_WORDMARK_PNG } from "../../../shared/brand-assets.js";
import { t } from "../../i18n/translate.js";
import { getLocale } from "../../i18n/locale.js";
import { rosterStatusMeta } from "../../utils/roster.js";
import {
  PNG_THEME, pngAccent, pngBackground, pngCreateCanvas, pngDownloadPages, pngFitText,
  pngFooter, pngImageContain, pngImageCover, pngLine, pngLoadImage, pngNumber,
  pngPanel, pngWrapText,
} from "../../utils/png-report.js";
import { roleLabel } from "./shell-shared.jsx";
import {
  CHAMPION_TIERS, POOL_TIER_LABELS, championAssetId, championDisplayName,
  championPoolRowsByTier, loadPoolPortrait, safeExportFilename,
} from "./workspace-shared.jsx";

const WIDTH = 1440;
const MARGIN = 64;
const INNER_WIDTH = WIDTH - MARGIN * 2;
const PLAYER_WIDTH = 260;
const GRID_X = MARGIN + PLAYER_WIDTH;
const CELL_WIDTH = (INNER_WIDTH - PLAYER_WIDTH) / CHAMPION_TIERS.length;
const NAME_WIDTH = CELL_WIDTH - 76;
const TEAM_FONT = "700 44px Inter, Arial, sans-serif";
const PLAYER_FONT = "700 28px Inter, Arial, sans-serif";
const PICK_FONT = "600 23px Inter, Arial, sans-serif";
const META_FONT = "500 22px Inter, Arial, sans-serif";

function drawLines(ctx, lines, x, y, lineHeight, width, font) {
  lines.forEach((line, i) => pngFitText(ctx, line, x, y + i * lineHeight, width, { font }));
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

function poolBlocks(ctx, { teamName, pools, logo, images }) {
  const blocks = [];
  let top = 0;
  const add = (height, draw) => {
    blocks.push({ top, height, draw });
    top += height;
  };
  const teamWidth = INNER_WIDTH - 320;
  const titleLines = pngWrapText(ctx, teamName || t("Équipe"), teamWidth, { font: TEAM_FONT });
  const headerHeight = 142 + (titleLines.length - 1) * 52;
  const singular = new Intl.PluralRules(getLocale()).select(pools.length) === "one";
  const playerCount = `${pngNumber(pools.length)} ${t(singular ? "joueur" : "joueurs")}`;
  add(headerHeight + 48, (ctx, y) => {
    pngPanel(ctx, MARGIN, y + 24, INNER_WIDTH, headerHeight);
    pngFitText(ctx, t("Pools de champions de l’équipe"), MARGIN + 28, y + 60, teamWidth, { font: META_FONT, color: PNG_THEME.cyan });
    drawLines(ctx, titleLines, MARGIN + 28, y + 108, 52, teamWidth, TEAM_FONT);
    pngFitText(ctx, playerCount, MARGIN + 28, y + headerHeight + 2, teamWidth, { font: META_FONT, color: PNG_THEME.muted });
    pngImageContain(ctx, logo, WIDTH - MARGIN - 234, y + 50, 204, 76);
  });

  add(62, (ctx, y) => {
    pngPanel(ctx, MARGIN, y, INNER_WIDTH, 62, { fill: PNG_THEME.panelAlt, radius: 8 });
    pngFitText(ctx, t("Joueur"), MARGIN + 20, y + 40, PLAYER_WIDTH - 40, { font: PICK_FONT });
    CHAMPION_TIERS.forEach((tier, index) => {
      const x = GRID_X + index * CELL_WIDTH;
      const color = pngAccent(tier.tone);
      pngLine(ctx, x + 12, y + 2, x + CELL_WIDTH - 12, y + 2, color, 3);
      pngFitText(ctx, t(POOL_TIER_LABELS[tier.id]), x + 14, y + 40, CELL_WIDTH - 28, { font: PICK_FONT, color });
    });
  });

  for (const { player, rows } of pools) {
    const grouped = championPoolRowsByTier(rows);
    const nameLines = pngWrapText(ctx, player.name || t("Joueur"), PLAYER_WIDTH - 40, { font: PLAYER_FONT });
    const role = t(roleLabel(player.role));
    const status = t(rosterStatusMeta(player).label);
    const meta = role === status ? role : `${role} · ${status}`;
    const metaLines = pngWrapText(ctx, meta, PLAYER_WIDTH - 40, { font: META_FONT });
    const columns = CHAMPION_TIERS.map(tier => grouped[tier.id].map(row => {
      const name = championDisplayName(row.champion) || t("Champion inconnu");
      const lines = pngWrapText(ctx, name, NAME_WIDTH, { font: PICK_FONT });
      return { name, image: images.get(championAssetId(row.champion)), lines, height: Math.max(48, lines.length * 28 + 8) };
    }));
    const height = 28 + Math.max(
      nameLines.length * 34 + metaLines.length * 27 + 6,
      ...columns.map(picks => picks.reduce((sum, pick) => sum + pick.height, 0)),
    );
    add(height, (ctx, y) => {
      ctx.fillStyle = PNG_THEME.reading;
      ctx.fillRect(MARGIN, y, INNER_WIDTH, height);
      pngLine(ctx, MARGIN, y, WIDTH - MARGIN, y);
      drawLines(ctx, nameLines, MARGIN + 20, y + 42, 34, PLAYER_WIDTH - 40, PLAYER_FONT);
      metaLines.forEach((line, i) => pngFitText(ctx, line, MARGIN + 20, y + 42 + nameLines.length * 34 - 2 + i * 27, PLAYER_WIDTH - 40, { font: META_FONT, color: PNG_THEME.muted }));
      if (!rows.length) {
        pngFitText(ctx, t("Aucun champion déclaré"), GRID_X + 14, y + 44, INNER_WIDTH - PLAYER_WIDTH - 28, { font: META_FONT, color: PNG_THEME.muted });
        return;
      }
      columns.forEach((picks, index) => {
        const x = GRID_X + index * CELL_WIDTH + 14;
        if (!picks.length) pngFitText(ctx, "—", x, y + 44, CELL_WIDTH - 28, { font: META_FONT, color: PNG_THEME.subtle });
        let pickY = y + 12;
        for (const pick of picks) {
          const iconY = pickY + (pick.height - 40) / 2;
          if (!pngImageCover(ctx, pick.image, x, iconY, 40, 40, 6)) {
            pngPanel(ctx, x, iconY, 40, 40, { fill: PNG_THEME.panelAlt, radius: 6 });
            pngFitText(ctx, Array.from(pick.name).slice(0, 2).join("").toUpperCase(), x + 20, iconY + 27, 36, { color: PNG_THEME.muted, align: "center" });
          }
          drawLines(ctx, pick.lines, x + 50, pickY + (pick.height - pick.lines.length * 28) / 2 + 22, 28, NAME_WIDTH, PICK_FONT);
          pickY += pick.height;
        }
      });
    });
  }
  add(16);
  add(78, (ctx, y) => pngFooter(ctx, { width: WIDTH, height: y + 78, label: "Pool déclaré" }));
  return blocks;
}

async function prepareTeamPoolPages({ teamName, pools = [] }) {
  await document.fonts?.ready;
  const [logo, images] = await Promise.all([pngLoadImage(BRAND_WORDMARK_PNG), loadPortraits(pools)]);
  const { ctx: measure } = pngCreateCanvas(1, 1);
  const blocks = poolBlocks(measure, { teamName, pools, logo, images });
  const height = blocks.reduce((sum, block) => sum + block.height, 0);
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
