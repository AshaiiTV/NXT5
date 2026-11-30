import { BRAND_WORDMARK_PNG } from "../../../shared/brand-assets.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import { importedGameSide } from "../../utils/imported-games.js";
import { resultSummary, resultLabel, winrateLabel, sideLabel, sideResults, comparableSides, matchSideLabel } from "../../utils/statistics.js";
import { MILESTONE_TOLERANCE_MS } from '../../../shared/timeline-milestones.js';
import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, ArrowLeft, BarChart3, Compass, Crown, Eye, Flame, Gauge, Image as ImageIcon, RefreshCw, Shield, Target, Trophy, Upload } from "lucide-react";
import { openAppPath } from "../../app/routing.js";
import { Button, EmptyState, SkeletonRows, Surface, PageHeader, SelectInput } from "../../components/ui/Core.jsx";
import { matchDisplayName, matchHasCategory } from "../../utils/matches.js";
import { csAtMinute } from "../../utils/match-timeline.js";
import { championAssetId, championPortraitSources, championDisplayName, compositionIdentity, championStyleTags, championStyleTone, tagLabel, sortPlayersByRole, ROSTER_ROLE_ORDER, isGameplayRole, formatPoints, formatGoldDiff, buildStaffAlerts, formatCountdown, normalizeProfileRole, playerIntegratedRows, parsePercent, statValue, teamRows, sumRows, shareOfTeam, objectiveEventType, objectiveEvents, objectiveTeamSummary, diffTone, lazyNamed, loadNextPhase } from "./workspace-shared.jsx";
import { roleLabel } from "./shell-shared.jsx";
import { hasTrendTimeline, sortTrendMatches } from "../../utils/trends.js";
import { TrendEvolution, TrendPeriodFilter } from "../../components/trends/TrendEvolution.jsx";
import { PlaystyleAnalysis } from "../../components/trends/PlaystyleAnalysis.jsx";
import { PlayerComparison } from "../../components/trends/PlayerComparison.jsx";
import { TrendNavigation, TrendsOverview } from "../../components/trends/TrendsOverview.jsx";
import { TrendSourcesDialog, TrendContractsDialog } from "../../components/trends/TrendsDialogs.jsx";
import "../../components/trends/trends-page.css";
import { PNG_THEME, pngAccent, pngFitText, pngLine, pngPanel, pngBackground, pngHeader, pngMetricStrip, pngFooter, pngLoadImage, pngImageCover, pngImageContain, pngDownload, pngNumber, pngPercent, pngMean, pngDateRange, pngCreateCanvas } from "../../utils/png-report.js";

import { useTrendsNavigation } from "../../hooks/useTrendsNavigation.js";
import { DraftTrendDetails } from "../../components/trends/DraftTrendDetails.jsx";
import { buildDraftTrendModel, DRAFT_DETAIL_SECTIONS, DraftTrendsModule } from "../../components/trends/DraftTrends.jsx";
import DrafterAnalysis from "../../components/trends/DrafterAnalysis.jsx";

const BlockComparisonPanel = lazyNamed(loadNextPhase, "BlockComparisonPanel");

export function trendsExportFilename(category) {
  return `nxt5-tendances-${String(category || "global").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
}

export function buildTrendsPngData(matches = []) {
  const number = (value) => {
    if (value == null || typeof value === "boolean" || !["number", "string"].includes(typeof value) || String(value).trim() === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const stat = (row, key) => {
    const riotKey = { gold: "goldEarned" }[key] || key;
    for (const value of [row?.[key], row?.raw?.[key], row?.[riotKey], row?.raw?.[riotKey]]) {
      const parsed = number(value);
      if (parsed !== null) return parsed;
    }
    return null;
  };
  const results = resultSummary;
  const total = (match, side, key) => {
    const rows = teamRows(match, side);
    if (rows.length !== 5) return null;
    const values = rows.map((row) => stat(row, key));
    return values.every((value) => value !== null) ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  const mean = (values) => ({ value: pngMean(values), count: values.filter((value) => value !== null && Number.isFinite(value)).length });
  const gold = mean(matches.map((match) => {
    const allyGold = total(match, "ALLY", "gold");
    const enemyGold = total(match, "ENEMY", "gold");
    return allyGold !== null && enemyGold !== null ? allyGold - enemyGold : null;
  }));
  const deaths = mean(matches.map((match) => total(match, "ALLY", "deaths")));
  const kills = mean(matches.map((match) => total(match, "ALLY", "kills")));
  const side = (match) => ({ blue: "Blue", red: "Red" }[importedGameSide(match)] || "unknown");
  const sides = ["Blue", "Red", "unknown"].map((key) => ({ key, ...results(matches.filter((match) => side(match) === key)) })).filter((entry) => entry.key !== "unknown" || entry.games);
  const cs10 = (row) => {
    const value = csAtMinute(row, 10);
    if (!Number.isFinite(value)) return null;
    const participantId = Number(row?.raw?.participantId || row?.participantId || 0);
    const raw = row.match?.raw;
    const frames = raw?.timeline?.info?.frames || raw?.metadata?.timeline?.info?.frames || raw?.timeline?.frames || [];
    if (!frames.length) return number(raw?.nxt5?.timelineSummary?.csMilestones?.[String(participantId)]?.cs10);
    const frame = frames.find((entry) => Number(entry.timestamp) >= 600000 && Number(entry.timestamp) <= 600000 + MILESTONE_TOLERANCE_MS);
    const participant = frame?.participantFrames?.[String(participantId)];
    return number(participant?.minionsKilled) !== null && number(participant?.jungleMinionsKilled) !== null ? value : null;
  };
  const roles = ROSTER_ROLE_ORDER.map((role) => {
    const rows = matches.flatMap((match) => {
      const matching = teamRows(match).filter((row) => normalizeProfileRole(row?.role || row?.raw?.teamPosition || row?.raw?.individualPosition || row?.raw?.lane) === role);
      return matching.length === 1 ? [{ ...matching[0], match }] : [];
    });
    const kdaRows = rows.filter((row) => ["kills", "deaths", "assists"].every((key) => stat(row, key) !== null));
    const kp = mean(rows.map((row) => {
      const teamKills = total(row.match, "ALLY", "kills");
      const playerKills = stat(row, "kills");
      const assists = stat(row, "assists");
      if (teamKills !== null && playerKills !== null && assists !== null) {
        const participation = teamKills > 0 ? (playerKills + assists) / teamKills * 100 : null;
        return participation !== null && participation <= 100 ? participation : null;
      }
      for (const value of [row.kill_participation, row.kp]) {
        const percent = typeof value === "string" && value.includes("%");
        const parsed = number(percent ? value.replace("%", "").trim() : value);
        if (parsed !== null) {
          const normalized = percent ? parsed : parsed <= 1 ? parsed * 100 : parsed;
          if (normalized <= 100) return normalized;
        }
      }
      return null;
    }));
    return { role, games: rows.length, kdaCount: kdaRows.length, kills: pngMean(kdaRows.map((row) => stat(row, "kills"))), deaths: pngMean(kdaRows.map((row) => stat(row, "deaths"))), assists: pngMean(kdaRows.map((row) => stat(row, "assists"))), cs10: mean(rows.map(cs10)), kp };
  });
  const champions = new Map();
  matches.forEach((match) => {
    const seen = new Set();
    teamRows(match).forEach((row) => {
      const key = championAssetId(row.champion);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const current = champions.get(key) || { champion: row.champion, matches: [] };
      current.matches.push(match);
      champions.set(key, current);
    });
  });
  return { ...results(matches), gold, deaths, kills, sides, roles, champions: [...champions.values()].map((entry) => ({ champion: entry.champion, ...results(entry.matches) })).sort((a, b) => b.games - a.games || championDisplayName(a.champion).localeCompare(championDisplayName(b.champion), "fr")) };
}

export async function renderTrendsPng({ matches = [], teamName = "Notre équipe", categoryName = "Toutes les games", periodLabel = "Historique complet" }) {
  await document.fonts?.ready;
  const report = buildTrendsPngData(matches);
  const champions = report.champions.slice(0, 6);
  const W = 1600;
  const margin = 64;
  const contentWidth = W - margin * 2;
  const roleY = 584;
  const championY = roleY + 120 + report.roles.length * 76 + 46;
  const H = championY + 116 + Math.max(1, champions.length) * 64 + 148;
  const { canvas, ctx } = pngCreateCanvas(W, H);
  const fit = (text, x, y, width, options = {}) => pngFitText(ctx, text, x, y, width, { font: "500 24px Inter, Arial, sans-serif", min: 20, ...options });
  const label = (text, x, y, width, options = {}) => fit(text, x, y, width, { font: "500 20px Inter, Arial, sans-serif", color: PNG_THEME.muted, ...options });
  const coverage = (count, games = report.games) => `${pngNumber(count)} / ${pngNumber(games)} games`;
  const signedGold = report.gold.value === null ? "—" : `${report.gold.value > 0 ? "+" : ""}${pngNumber(report.gold.value)}`;
  const imageCache = new Map();
  const imageUrls = new Set([BRAND_WORDMARK_PNG]);
  const roleAssets = { TOP: "top", JGL: "jungle", MID: "middle", ADC: "bottom", SUP: "utility" };
  report.roles.forEach(({ role }) => { if (roleAssets[role]) imageUrls.add(`/assets/roles/position-${roleAssets[role]}.svg`); });
  champions.forEach((entry) => championPortraitSources(entry.champion, entry.champion).forEach((url) => imageUrls.add(url)));
  await Promise.all([...imageUrls].filter(Boolean).map(async (url) => imageCache.set(url, await pngLoadImage(url))));

  pngBackground(ctx, W, H, { variant: "trends" });
  pngHeader(ctx, {
    width: W,
    title: teamName,
    subtitle: `${categoryName} · ${periodLabel} · ${pngDateRange(matches)}`,
    eyebrow: "Tendances d’équipe",
    logo: imageCache.get(BRAND_WORDMARK_PNG),
    meta: `${pngNumber(report.games)} games`,
  });
  pngMetricStrip(ctx, { x: margin, y: 200, width: contentWidth, items: [
    { label: "Taux de victoire", value: pngPercent(report.winrate), detail: `${pngNumber(report.wins)} V · ${pngNumber(report.losses)} D${report.unknown ? ` · ${pngNumber(report.unknown)} sans résultat` : ""}`, accent: "cyan" },
    { label: "Écart d’or / game", value: signedGold, detail: coverage(report.gold.count), accent: "cyan" },
    { label: "Morts / game", value: pngNumber(report.deaths.value, 1), detail: coverage(report.deaths.count) },
    { label: "Kills / game", value: pngNumber(report.kills.value, 1), detail: coverage(report.kills.count) },
  ] });
  label(t("Écart d’or : équipe − adversaire · Taux de victoire : résultats connus uniquement"), margin, 370, contentWidth);

  fit(t("Résultats par côté"), margin, 416, contentWidth, { font: "700 28px Inter, Arial, sans-serif" });
  const sideWidth = contentWidth / report.sides.length;
  report.sides.forEach((entry, index) => {
    const panelX = margin + index * sideWidth;
    const x = panelX + 22;
    const accent = entry.key === "Blue" ? "sideBlueText" : entry.key === "Red" ? "sideRedText" : "muted";
    pngPanel(ctx, panelX, 434, sideWidth - 16, 114, { accent, radius: 14 });
    label(t(entry.key === "Blue" ? "Côté bleu" : entry.key === "Red" ? "Côté rouge" : "Côté inconnu"), x, 461, sideWidth - 60, { color: pngAccent(accent) });
    fit(pngPercent(entry.winrate), x, 500, sideWidth - 48, { font: "700 36px Inter, Arial, sans-serif" });
    label(`${pngNumber(entry.games)} games · ${pngNumber(entry.wins)} V / ${pngNumber(entry.losses)} D${entry.unknown ? ` · ${pngNumber(entry.unknown)} sans résultat` : ""}`, x, 532, sideWidth - 48);
  });
  pngLine(ctx, margin, 558, W - margin, 558);

  pngPanel(ctx, margin - 20, roleY - 6, contentWidth + 40, 126 + report.roles.length * 76, { material: "reading" });
  pngPanel(ctx, margin - 19, roleY - 5, contentWidth + 38, 50, { stroke: null, radius: 17 });
  fit(t("Statistiques par rôle"), margin, roleY + 26, contentWidth, { font: "700 28px Inter, Arial, sans-serif" });
  label(t("Moyennes par game · CS : sbires et monstres tués · Participation aux kills : (kills + assists) / kills d’équipe"), margin, roleY + 61, contentWidth);
  const roleColumns = [margin, margin + 210, margin + 390, margin + 790, margin + 1100];
  ["Rôle", "Games", "Kills / morts / assists", "CS à 10 min", "Participation aux kills"].forEach((text, index) => label(t(text), roleColumns[index], roleY + 104, (roleColumns[index + 1] || W - margin) - roleColumns[index] - 28));
  pngLine(ctx, margin, roleY + 120, W - margin, roleY + 120);
  report.roles.forEach((entry, index) => {
    const y = roleY + 154 + index * 76;
    if (index % 2 === 0) pngPanel(ctx, margin - 10, y - 26, contentWidth + 20, 69, { fill: "rgba(196,181,253,0.035)", stroke: null, radius: 8 });
    pngPanel(ctx, roleColumns[0], y - 24, 44, 44, { stroke: "rgba(196,181,253,0.35)", radius: 10 });
    pngImageContain(ctx, imageCache.get(`/assets/roles/position-${roleAssets[entry.role]}.svg`), roleColumns[0] + 7, y - 17, 30, 30);
    fit(roleLabel(entry.role), roleColumns[0] + 58, y + 3, 128, { font: "700 26px Inter, Arial, sans-serif", color: PNG_THEME.purple });
    fit(pngNumber(entry.games), roleColumns[1], y, 145);
    fit([entry.kills, entry.deaths, entry.assists].map((value) => pngNumber(value, 1)).join(" / "), roleColumns[2], y, 364);
    label(coverage(entry.kdaCount), roleColumns[2], y + 27, 364);
    fit(pngNumber(entry.cs10.value, 1), roleColumns[3], y, 275);
    label(coverage(entry.cs10.count), roleColumns[3], y + 27, 275);
    fit(pngPercent(entry.kp.value), roleColumns[4], y, 344);
    label(coverage(entry.kp.count), roleColumns[4], y + 27, 344);
    pngLine(ctx, margin, y + 42, W - margin, y + 42);
  });

  pngPanel(ctx, margin - 20, championY - 6, contentWidth + 40, 124 + Math.max(1, champions.length) * 64, { material: "reading" });
  pngPanel(ctx, margin - 19, championY - 5, contentWidth + 38, 50, { stroke: null, radius: 17 });
  fit(t("Champions les plus joués"), margin, championY + 26, contentWidth, { font: "700 28px Inter, Arial, sans-serif" });
  label(`${pngNumber(champions.length)} / ${pngNumber(report.champions.length)} champions · Tri par nombre de games`, margin, championY + 61, contentWidth);
  const championColumns = [margin, margin + 600, margin + 840, margin + 1130];
  ["Champion", "Games", "Victoires / défaites", "Taux de victoire"].forEach((text, index) => label(t(text), championColumns[index], championY + 103, (championColumns[index + 1] || W - margin) - championColumns[index] - 28));
  pngLine(ctx, margin, championY + 119, W - margin, championY + 119);
  champions.forEach((entry, index) => {
    const y = championY + 158 + index * 64;
    const portrait = championPortraitSources(entry.champion, entry.champion).map((url) => imageCache.get(url)).find(Boolean);
    if (index % 2 === 0) pngPanel(ctx, margin - 10, y - 34, contentWidth + 20, 58, { fill: "rgba(196,181,253,0.035)", stroke: null, radius: 8 });
    pngPanel(ctx, margin - 3, y - 34, 50, 50, { stroke: "rgba(196,181,253,0.55)", radius: 11 });
    pngImageCover(ctx, portrait, margin, y - 31, 44, 44, 8);
    fit(championDisplayName(entry.champion), margin + 62, y, 490, { font: "600 26px Inter, Arial, sans-serif" });
    fit(pngNumber(entry.games), championColumns[1], y, 200);
    fit(`${pngNumber(entry.wins)} V / ${pngNumber(entry.losses)} D`, championColumns[2], y, 260);
    fit(pngPercent(entry.winrate), championColumns[3], y, 160, { color: PNG_THEME.cyan });
    label(`${pngNumber(entry.known)} / ${pngNumber(entry.games)} résultats`, W - margin, y, 175, { align: "right" });
    pngLine(ctx, margin, y + 25, W - margin, y + 25);
  });
  if (!champions.length) label(t("Aucun champion renseigné"), margin, championY + 160, contentWidth);
  label(t("— : donnée indisponible · Les comptes sous les moyennes indiquent les games mesurées dans la sélection."), margin, H - 97, contentWidth);
  pngFooter(ctx, { width: W, height: H, label: "Tendances d’équipe" });
  return canvas;
}

export async function exportTrendsPng(options) {
  const canvas = await renderTrendsPng(options);
  await pngDownload(canvas, options.filename || "nxt5-tendances.png");
  return canvas;
}

function TrendsPage({ data, selectedTeamId }) {
  useLanguage();
  const baseMatches = useMemo(() => (data.matches || []).filter((match) => match.team_id === selectedTeamId), [data.matches, selectedTeamId]);
  const matchCategories = useMemo(() => (data.matchCategories || []).filter((category) => category.team_id === selectedTeamId), [data.matchCategories, selectedTeamId]);
  const navigation = useTrendsNavigation(selectedTeamId);
  const { category: selectedCategoryId, setCategory: setSelectedCategoryId, period: trendPeriod, setPeriod: setTrendPeriod, panel: trendPanel, setPanel: setTrendPanel, detail: draftDetail } = navigation;
  const detailSection = DRAFT_DETAIL_SECTIONS.find((section) => section.id === draftDetail);
  const previousDetail = useRef(draftDetail);
  const detailHeading = useRef(null);
  const restoreNavigationFocus = useRef(false);
  const changeTrendPanel = (id) => {
    restoreNavigationFocus.current = trendPanel !== id && (id === "drafts" || trendPanel === "drafts");
    setTrendPanel(id);
  };
  useEffect(() => {
    if (!restoreNavigationFocus.current) return;
    restoreNavigationFocus.current = false;
    const picker = document.getElementById("trend-section-picker");
    const target = picker?.getClientRects().length ? picker : document.getElementById(`trend-tab-${trendPanel}`);
    target?.focus();
  }, [trendPanel]);
  const [trendSourceModal, setTrendSourceModal] = useState(null);

  const focusPlaystyle = useRef(false);
  const [profileContractsOpen, setProfileContractsOpen] = useState(false);
  const [exportState, setExportState] = useState("");
  const categoryMatches = useMemo(() => sortTrendMatches(selectedCategoryId ? baseMatches.filter((match) => matchHasCategory(match, selectedCategoryId)) : baseMatches), [baseMatches, selectedCategoryId]);
  const matches = useMemo(() => trendPeriod === "all" ? categoryMatches : categoryMatches.slice(0, Number(trendPeriod)), [categoryMatches, trendPeriod]);
  const draftTrendModel = useMemo(() => trendPanel === "draft" ? buildDraftTrendModel(matches) : null, [matches, trendPanel]);
  useEffect(() => {
    setTrendSourceModal(null);
    setProfileContractsOpen(false);
  }, [selectedTeamId]);
  // Background refreshes rebuild the array: only a different selection of games resets dialogs and export status.
  const matchesSignature = matches.map((match) => String(match.id ?? "")).join("|");
  useEffect(() => { setTrendSourceModal(null); setProfileContractsOpen(false); setExportState(""); }, [matchesSignature, draftDetail]);
  useEffect(() => {
    const returningFrom = previousDetail.current;
    previousDetail.current = draftDetail;
    if (draftDetail === returningFrom) return;
    const target = draftDetail ? detailHeading.current : returningFrom ? document.getElementById(`draft-detail-${returningFrom}`) : null;
    // Annex links live in disclosures; reveal the return target before focusing it.
    for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === "DETAILS") parent.open = true;
    }
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: draftDetail ? "start" : "center", behavior: "instant" });
  }, [draftDetail]);
  useEffect(() => {
    if (trendPanel === "playstyle" && focusPlaystyle.current) {
      document.getElementById("trend-panel-playstyle")?.focus();
      focusPlaystyle.current = false;
    }
  }, [trendPanel]);
  const activeTrendCategory = matchCategories.find((category) => String(category.id || "") === String(selectedCategoryId || ""));
  const rows = useMemo(() => matches.flatMap((match) => (match.participants || []).map((row) => ({ ...row, match }))), [matches]);
  const ally = useMemo(() => rows.filter((row) => row.team_key === "ALLY"), [rows]);
  const enemy = useMemo(() => rows.filter((row) => row.team_key === "ENEMY"), [rows]);
  const results = resultSummary(matches);
  const winrate = results.winrate;
  const roleFromRow = (row) => normalizeProfileRole(row?.role || row?.raw?.teamPosition || row?.raw?.individualPosition || row?.raw?.lane);
  const minuteFromTimestamp = (timestamp) => {
    const value = Number(timestamp || 0);
    return value > 0 ? value / 60000 : null;
  };
  const formatMinute = (value) => Number.isFinite(value) ? formatCountdown(Math.round(value * 60)) : "—";
  const averageValues = (values) => {
    const valid = values.filter((value) => Number.isFinite(value));
    return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
  };
  const matchInsights = useMemo(() => matches.map((match) => {
    const allyRows = teamRows(match, "ALLY");
    const enemyRows = teamRows(match, "ENEMY");
    const totalGold = Math.max(1, sumRows(allyRows, "gold"));
    const totalDamage = Math.max(1, sumRows(allyRows, "damage"));
    const roleStats = ROSTER_ROLE_ORDER.map((role) => {
      const row = allyRows.find((item) => roleFromRow(item) === role);
      const enemyRow = enemyRows.find((item) => roleFromRow(item) === role);
      const gold = statValue(row, "gold");
      const damage = statValue(row, "damage");
      const goldShare = (gold / totalGold) * 100;
      const damageShare = (damage / totalDamage) * 100;
      const kp = parsePercent(row?.kill_participation || row?.kp || 0);
      const cs10 = row ? csAtMinute({ ...row, match }, 10) : null;
      const cs20 = row ? csAtMinute({ ...row, match }, 20) : null;
      const enemyCs10 = enemyRow ? csAtMinute({ ...enemyRow, match }, 10) : null;
      const enemyCs20 = enemyRow ? csAtMinute({ ...enemyRow, match }, 20) : null;
      return {
        role,
        row,
        champion: row?.champion || "",
        tags: championStyleTags(row?.champion),
        goldShare,
        damageShare,
        kp,
        score: goldShare + damageShare * 1.1 + kp * 0.16,
        cs10Diff: Number.isFinite(cs10) && Number.isFinite(enemyCs10) ? cs10 - enemyCs10 : null,
        cs20Diff: Number.isFinite(cs20) && Number.isFinite(enemyCs20) ? cs20 - enemyCs20 : null,
      };
    }).filter((stat) => stat.row);
    const sortedRoles = roleStats.slice().sort((a, b) => b.score - a.score);
    const events = objectiveEvents(match);
    const allyEvents = events.filter((event) => event.teamKey === "ALLY" && objectiveEventType(event) !== "other");
    const firstByType = (type) => minuteFromTimestamp(allyEvents.find((event) => objectiveEventType(event) === type)?.timestamp);
    return {
      match,
      win: match.result === "Victoire",
      roleStats,
      sortedRoles,
      topRoles: sortedRoles.slice(0, 2).map((stat) => stat.role),
      firstObjectiveMinute: minuteFromTimestamp(allyEvents[0]?.timestamp),
      firstDragonMinute: firstByType("dragon"),
      firstGrubMinute: firstByType("grub"),
      firstHeraldMinute: firstByType("herald"),
      firstBaronMinute: firstByType("baron"),
      allyObjectiveCount: allyEvents.length,
    };
  }), [matches]);
  const detailHeader = detailSection && <>
    <nav aria-label={t("Retour aux analyses")} className="trends-detail-breadcrumb"><a className="trends-text-action" href={navigation.detailHref("")} onClick={(event) => navigation.onNavigate(event)}><ArrowLeft aria-hidden="true" />{t(" Retour aux choix des champions")}</a></nav>
    <div ref={detailHeading} tabIndex={-1} className="trends-detail-heading" role="group" aria-label={t(detailSection.title)}><PageHeader eyebrow={t("Analyses · Choix des champions")} title={t(detailSection.title)} subtitle={detailSection.description} /></div>
  </>;

  const trendPanelOptions = [
    ["coach", "Synthèse", Gauge, "Préparer le débrief"],
    ["evolution", "Évolution", Activity, "Suivre partie après partie"],
    ["comparison", "Comparer", RefreshCw, "Voir ce qui a changé"],
    ["statistics", "Statistiques", BarChart3, "Comparer les joueurs"],
    ["draft", "Champions", Crown, "Choix et compositions"],
    ["drafts", "Drafts & bans", Shield, "Priorités et ordre de sélection"],
    ["playstyle", "Style de jeu", Compass, "Habitudes et pistes de travail"],
  ];

  if (trendPanel === "drafts") return <div className="nxt5-data-dense nxt5-trends-page">
    <PageHeader className="trends-drafts-header" eyebrow={t("Analyses de l’équipe")} title={t("Drafts & bans")}>
      <TrendNavigation compact items={trendPanelOptions} activeId={trendPanel} onChange={changeTrendPanel} />
    </PageHeader>
    <DrafterAnalysis key={selectedTeamId} teamId={selectedTeamId} matches={baseMatches} players={data.players || []} championPool={data.championPool || []} />
  </div>;

  if (!matches.length && (trendPanel !== "comparison" || !baseMatches.length)) return <div className="nxt5-data-dense nxt5-trends-page">
    {detailHeader || <PageHeader eyebrow={t("Comprendre l’équipe")} title={t("Analyses de l’équipe")} subtitle={t("Compare les parties et repère les tendances.")} />}
    <TrendNavigation items={trendPanelOptions} activeId={trendPanel} onChange={changeTrendPanel} />
    {baseMatches.length > 0 && <div className="trends-filters"><div className="trends-filter-controls"><SelectInput label={t("Catégorie")} value={selectedCategoryId} onChange={setSelectedCategoryId}><option value="">{t("Toutes les parties")}</option>{matchCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</SelectInput><TrendPeriodFilter value={trendPeriod} onChange={setTrendPeriod} /></div></div>}
    <div id={`trend-panel-${trendPanel}`} role="tabpanel" aria-labelledby={`trend-tab-${trendPanel}`} tabIndex={0}><Surface><EmptyState icon={Activity} title={baseMatches.length ? t("Aucune partie dans cette sélection") : t("Vos analyses commencent ici")} text={baseMatches.length ? t("Choisis une autre période ou catégorie pour retrouver les analyses de l’équipe.") : t("Importe tes premières parties pour suivre les résultats et repérer les points à travailler.")} /><div className="mt-4 flex justify-center"><Button type="button" icon={baseMatches.length ? RefreshCw : Upload} onClick={() => { if (baseMatches.length) { navigation.resetFilters(); } else openAppPath("/games?import=1"); }}>{baseMatches.length ? t("Voir toutes les parties") : t("Importer une partie")}</Button></div></Surface></div>
    {trendPanelOptions.filter(([id]) => id !== trendPanel).map(([id]) => <div key={id} id={`trend-panel-${id}`} role="tabpanel" aria-labelledby={`trend-tab-${id}`} hidden />)}
  </div>;

  const avg = (value) => value / Math.max(1, matches.length);
  const avgInt = (value) => Math.round(avg(value));
  const signedAvg = (value) => `${value >= 0 ? "+" : ""}${formatPoints(avgInt(value))}`;
  const goldDiff = sumRows(ally, "gold") - sumRows(enemy, "gold");
  const damageDiff = sumRows(ally, "damage") - sumRows(enemy, "damage");
  const visionDiff = sumRows(ally, "vision") - sumRows(enemy, "vision");
  const deathsDiff = sumRows(ally, "deaths") - sumRows(enemy, "deaths");
  const identity = compositionIdentity(ally);
  const objectiveTotals = matches.reduce((total, match) => {
    const summary = objectiveTeamSummary(match, "ALLY");
    total.dragons += summary.dragonCount || 0;
    total.grubs += summary.grubs || 0;
    total.heralds += summary.heralds || 0;
    total.barons += summary.barons || 0;
    total.towers += summary.towers || 0;
    return total;
  }, { dragons: 0, grubs: 0, heralds: 0, barons: 0, towers: 0 });
  const championCounts = Array.from(ally.reduce((map, row) => {
    const key = championAssetId(row.champion);
    const current = map.get(key) || { champion: row.champion, games: 0, wins: 0, tags: championStyleTags(row.champion) };
    current.games += 1;
    current.wins += row.match?.result === "Victoire" ? 1 : 0;
    map.set(key, current);
    return map;
  }, new Map()).values()).sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, 8);
  const roleFocus = ROSTER_ROLE_ORDER.map((role) => {
    const roleRows = ally.filter((row) => normalizeProfileRole(row.role) === role);
    const games = roleRows.length;
    return { role, games, gold: sumRows(roleRows, "gold"), damage: sumRows(roleRows, "damage"), kills: sumRows(roleRows, "kills"), deaths: sumRows(roleRows, "deaths") };
  }).filter((stat) => stat.games).sort((a, b) => (b.gold + b.damage / 3) - (a.gold + a.damage / 3));
  const focusRole = roleFocus[0];
  const commonTags = (sourceRows) => Array.from(sourceRows.reduce((map, row) => {
    championStyleTags(row.champion).forEach((tag) => map.set(tag, (map.get(tag) || 0) + 1));
    return map;
  }, new Map()).entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const winRows = ally.filter((row) => row.match?.result === "Victoire");
  const lossRows = ally.filter((row) => row.match?.result === "Défaite");
  const winTags = commonTags(winRows);
  const lossTags = commonTags(lossRows);
  const objectiveRatio = (value, gamesCount) => {
    const ratio = Number(value || 0) / Math.max(1, gamesCount);
    return Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(1);
  };
  const sideStats = sideResults(matches);
  const matchKey = (match) => String(match?.id || match?.game_id || match?.match_id || matchDisplayName(match, "Game"));
  const sourceGameFromInsight = (entry) => {
    const match = entry.match;
    const allyRows = teamRows(match, "ALLY");
    const enemyRows = teamRows(match, "ENEMY");
    const topRole = entry.sortedRoles?.[0];
    const matchId = match.id || match.game_id || match.match_id || "";
    return {
      id: matchId,
      match,
      title: matchDisplayName(match, "Game"),
      result: match.result || "Analyse",
      side: matchSideLabel(match),
      patch: match.patch || "Patch ?",
      duration: match.duration || "--:--",
      goldDiff: sumRows(allyRows, "gold") - sumRows(enemyRows, "gold"),
      damageDiff: sumRows(allyRows, "damage") - sumRows(enemyRows, "damage"),
      visionDiff: sumRows(allyRows, "vision") - sumRows(enemyRows, "vision"),
      deaths: sumRows(allyRows, "deaths"),
      enemyDeaths: sumRows(enemyRows, "deaths"),
      firstObjective: formatMinute(entry.firstObjectiveMinute),
      objectiveCount: entry.allyObjectiveCount || 0,
      topRoles: entry.topRoles || [],
      topRole: topRole?.role || "",
      topChampion: topRole?.champion || "",
      topRoleLabel: topRole ? `${roleLabel(topRole.role)} · ${championDisplayName(topRole.champion)}` : "Rôle non isolé",
      topRoleDetail: topRole ? `${Math.round(topRole.goldShare)}% or · ${Math.round(topRole.damageShare)}% dégâts · KP ${Math.round(topRole.kp)}%` : "Pas assez de données rôle",
    };
  };
  const sourceGames = matchInsights.map(sourceGameFromInsight);
  const sourceGamesForMatches = (sourceMatches) => {
    const keys = new Set(sourceMatches.map(matchKey));
    return sourceGames.filter((game) => keys.has(matchKey(game.match)));
  };
  const sourceGamesForInsights = (entries) => sourceGamesForMatches(entries.map((entry) => entry.match));
  const sourceGamesForRole = (role) => sourceGamesForInsights(matchInsights.filter((entry) => entry.roleStats.some((stat) => stat.role === role)));
  const summarizeMatchSet = (targetMatches) => {
    const keys = new Set(targetMatches.map(matchKey));
    const targetInsights = matchInsights.filter((entry) => keys.has(matchKey(entry.match)));
    const targetRows = targetMatches.flatMap((match) => (match.participants || []).map((row) => ({ ...row, match })));
    const targetAlly = targetRows.filter((row) => row.team_key === "ALLY");
    const targetEnemy = targetRows.filter((row) => row.team_key === "ENEMY");
    const games = targetMatches.length;
    const firstObjectives = targetInsights.map((entry) => entry.firstObjectiveMinute).filter((value) => Number.isFinite(value));
    const objectives = targetMatches.reduce((total, match) => {
      const summary = objectiveTeamSummary(match, "ALLY");
      total.dragons += summary.dragonCount || 0;
      total.grubs += summary.grubs || 0;
      total.heralds += summary.heralds || 0;
      total.barons += summary.barons || 0;
      total.towers += summary.towers || 0;
      return total;
    }, { dragons: 0, grubs: 0, heralds: 0, barons: 0, towers: 0 });
    return {
      games,
      sourceGames: sourceGamesForMatches(targetMatches),
      goldDiff: Math.round((sumRows(targetAlly, "gold") - sumRows(targetEnemy, "gold")) / Math.max(1, games)),
      damageDiff: Math.round((sumRows(targetAlly, "damage") - sumRows(targetEnemy, "damage")) / Math.max(1, games)),
      visionDiff: Math.round((sumRows(targetAlly, "vision") - sumRows(targetEnemy, "vision")) / Math.max(1, games)),
      deaths: Number((sumRows(targetAlly, "deaths") / Math.max(1, games)).toFixed(1)),
      firstObjective: averageValues(firstObjectives),
      earlyObjectiveRate: Math.round((firstObjectives.filter((value) => value <= 9.5).length / Math.max(1, firstObjectives.length)) * 100),
      objectiveRate: Number(((objectives.dragons + objectives.grubs + objectives.heralds + objectives.barons) / Math.max(1, games)).toFixed(1)),
      tags: commonTags(targetAlly),
    };
  };
  const summarizePattern = (id, label, predicate, options = {}) => {
    const patternInsights = matchInsights.filter(predicate);
    const patternMatches = patternInsights.map((entry) => entry.match);
    const patternRows = patternMatches.flatMap((match) => (match.participants || []).map((row) => ({ ...row, match })));
    const patternAlly = patternRows.filter((row) => row.team_key === "ALLY");
    const patternEnemy = patternRows.filter((row) => row.team_key === "ENEMY");
    const games = patternInsights.length;
    const patternResults = resultSummary(patternMatches);
    const patternWins = patternResults.wins;
    const wr = patternResults.winrate;
    const verdict = patternResults.known < 5 ? "à confirmer" : wr >= 58 ? "signal favorable" : wr >= 48 ? "rendement neutre" : "rendement défavorable";
    const verdictTone = patternResults.known < 5 ? "slate" : wr >= 58 ? "green" : wr >= 48 ? "orange" : "red";
    const avgGoldDiff = Math.round((sumRows(patternAlly, "gold") - sumRows(patternEnemy, "gold")) / Math.max(1, games));
    const avgDamageDiff = Math.round((sumRows(patternAlly, "damage") - sumRows(patternEnemy, "damage")) / Math.max(1, games));
    const cs10 = averageValues(patternInsights.flatMap((entry) => entry.roleStats.map((stat) => stat.cs10Diff)));
    const cs20 = averageValues(patternInsights.flatMap((entry) => entry.roleStats.map((stat) => stat.cs20Diff)));
    const firstObjective = averageValues(patternInsights.map((entry) => entry.firstObjectiveMinute));
    const firstDragon = averageValues(patternInsights.map((entry) => entry.firstDragonMinute));
    const firstGrub = averageValues(patternInsights.map((entry) => entry.firstGrubMinute));
    const bestRole = ROSTER_ROLE_ORDER.map((role) => ({
      role,
      score: averageValues(patternInsights.map((entry) => entry.roleStats.find((stat) => stat.role === role)?.score)),
      cs10: averageValues(patternInsights.map((entry) => entry.roleStats.find((stat) => stat.role === role)?.cs10Diff)),
    })).filter((stat) => Number.isFinite(stat.score)).sort((a, b) => b.score - a.score)[0];
    return {
      id,
      label,
      tone: options.tone || verdictTone,
      games,
      ...patternResults,
      wins: patternWins,
      wr,
      verdict,
      verdictTone,
      bestRole,
      avgGoldDiff,
      avgDamageDiff,
      cs10,
      cs20,
      firstObjective,
      sourceGames: patternInsights.map(sourceGameFromInsight),
      details: [
        `${games} game${games > 1 ? "s" : ""} · ${resultLabel(patternResults)} · ${winrateLabel(wr)} de victoires`,
        `Écart or ${formatGoldDiff(avgGoldDiff)} · dégâts ${avgDamageDiff >= 0 ? "+" : ""}${formatPoints(avgDamageDiff)}`,
        `CS10 ${Number.isFinite(cs10) ? `${cs10 >= 0 ? "+" : ""}${cs10.toFixed(1)}` : "n/a"} · CS20 ${Number.isFinite(cs20) ? `${cs20 >= 0 ? "+" : ""}${cs20.toFixed(1)}` : "n/a"}`,
        `1er obj ${formatMinute(firstObjective)}${Number.isFinite(firstDragon) ? ` · Drake ${formatMinute(firstDragon)}` : Number.isFinite(firstGrub) ? ` · Grubs ${formatMinute(firstGrub)}` : ""}`,
      ],
      read: games ? `${label} : ${verdict}. ${games} game${games > 1 ? "s" : ""}, ${resultLabel(patternResults)}, ${winrateLabel(wr)} de victoires, ${formatGoldDiff(avgGoldDiff)} or/game et ${Number.isFinite(firstObjective) ? `premier objectif moyen à ${formatMinute(firstObjective)}` : "timing objectif non disponible"}.` : "",
    };
  };
  const hasTags = (stat, tags) => tags.some((tag) => stat?.tags?.includes(tag));
  const autoPatterns = [
    summarizePattern("adc-centric", "ADC centrique", (entry) => {
      const adc = entry.roleStats.find((stat) => stat.role === "ADC");
      return entry.topRoles[0] === "ADC" || (adc && (adc.score >= 54 || adc.goldShare >= 23 || adc.damageShare >= 29));
    }, { tone: "cyan" }),
    summarizePattern("jgl-mid", "Axe JGL + MID", (entry) => {
      const roles = new Set(entry.topRoles);
      const jungle = entry.roleStats.find((stat) => stat.role === "JGL");
      const mid = entry.roleStats.find((stat) => stat.role === "MID");
      return (roles.has("JGL") && roles.has("MID")) || ((jungle?.score || 0) + (mid?.score || 0) >= 94);
    }, { tone: "purple" }),
    summarizePattern("top-frontline", "TOP frontline / tank", (entry) => {
      const top = entry.roleStats.find((stat) => stat.role === "TOP");
      return hasTags(top, ["frontline", "engage", "teamfight", "control", "sustain", "peel"]);
    }, { tone: "green" }),
    summarizePattern("early-objectives", "Contrôle objectifs early", (entry) => Number.isFinite(entry.firstObjectiveMinute) && entry.firstObjectiveMinute <= 9.5, { tone: "orange" }),
    summarizePattern("front-to-back", "Front-to-back / scaling", (entry) => entry.roleStats.flatMap((stat) => stat.tags).filter((tag) => ["front-to-back", "scaling", "peel", "control"].includes(tag)).length >= 3, { tone: "blue" }),
  ].filter((pattern) => pattern.games).sort((a, b) => b.games - a.games || b.wr - a.wr).slice(0, 5);
  const laneTimings = ROSTER_ROLE_ORDER.map((role) => {
    const values10 = matchInsights.map((entry) => entry.roleStats.find((stat) => stat.role === role)?.cs10Diff).filter((value) => Number.isFinite(value));
    const values20 = matchInsights.map((entry) => entry.roleStats.find((stat) => stat.role === role)?.cs20Diff).filter((value) => Number.isFinite(value));
    return {
      role,
      cs10: averageValues(values10),
      cs20: averageValues(values20),
      samples: Math.max(values10.length, values20.length),
    };
  }).filter((stat) => stat.samples).sort((a, b) => Math.abs(b.cs10 || 0) - Math.abs(a.cs10 || 0));
  const strongestPattern = autoPatterns[0] || null;
  const fragilePattern = autoPatterns.slice().filter((pattern) => pattern.known >= 3 && Number.isFinite(pattern.wr) && pattern.wr < 50).sort((a, b) => a.wr - b.wr || b.games - a.games)[0] || null;
  const measuredLanes = laneTimings.filter((stat) => Number.isFinite(stat.cs10));
  const bestLaneTiming = measuredLanes.slice().sort((a, b) => b.cs10 - a.cs10)[0] || null;
  const worstLaneTiming = measuredLanes.filter((stat) => stat.role !== bestLaneTiming?.role).sort((a, b) => a.cs10 - b.cs10)[0] || null;
  const objectiveTimingValues = matchInsights.map((entry) => entry.firstObjectiveMinute).filter((value) => Number.isFinite(value));
  const averageFirstObjective = averageValues(objectiveTimingValues);
  const earlyObjectiveRate = objectiveTimingValues.length ? Math.round((objectiveTimingValues.filter((value) => value <= 9.5).length / objectiveTimingValues.length) * 100) : null;
  const earlyObjectiveLabel = earlyObjectiveRate === null ? "Non mesuré" : `${earlyObjectiveRate}%`;
  const bestSide = comparableSides(sideStats) ? sideStats.slice().sort((a, b) => b.winrate - a.winrate || b.known - a.known)[0] : null;
  const teamKpAverage = Math.round(ally.reduce((total, row) => total + parsePercent(row.kill_participation || row.kp || 0), 0) / Math.max(1, ally.length));
  const teamCsAverage = (ally.reduce((total, row) => total + Number(row.cs_per_min || 0), 0) / Math.max(1, ally.length)).toFixed(1);
  const deathsPerGame = Number(objectiveRatio(sumRows(ally, "deaths"), matches.length));
  const lossModel = summarizeMatchSet(matches.filter((match) => match.result === "Défaite"));
  const roleSystemRows = ROSTER_ROLE_ORDER.map((role) => {
    const roleInsights = matchInsights.filter((entry) => entry.roleStats.some((stat) => stat.role === role));
    const samples = roleInsights.map((entry) => entry.roleStats.find((stat) => stat.role === role)).filter(Boolean);
    const championText = Array.from(samples.reduce((map, stat) => {
      if (stat.champion) map.set(stat.champion, (map.get(stat.champion) || 0) + 1);
      return map;
    }, new Map()).entries()).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([champion, count]) => `${championDisplayName(champion)} x${count}`).join(" · ");
    const roleResults = resultSummary(roleInsights.map((entry) => entry.match));
    const goldShare = averageValues(samples.map((stat) => stat.goldShare));
    const damageShare = averageValues(samples.map((stat) => stat.damageShare));
    const kp = averageValues(samples.map((stat) => stat.kp));
    const cs10 = averageValues(samples.map((stat) => stat.cs10Diff));
    const cs20 = averageValues(samples.map((stat) => stat.cs20Diff));
    const score = averageValues(samples.map((stat) => stat.score));
    const functionLabel = damageShare >= 28 ? "Carry dégâts" : goldShare >= 23 ? "Ressources fortes" : kp >= 65 ? "Connecteur fights" : (cs10 || 0) >= 4 ? "Priorité lane" : (cs10 || 0) <= -4 ? "Lane sous pression" : "Rôle stable";
    return {
      role,
      games: samples.length,
      ...roleResults,
      wr: roleResults.winrate,
      goldShare,
      damageShare,
      kp,
      cs10,
      cs20,
      score,
      championText,
      functionLabel,
      sourceGames: sourceGamesForRole(role),
      toneName: (cs10 || 0) < -5 ? "red" : damageShare >= 28 || goldShare >= 23 || kp >= 65 ? "green" : "cyan",
    };
  }).filter((row) => row.games).sort((a, b) => (b.score || 0) - (a.score || 0));
  const focusRoleModel = roleSystemRows.find((row) => row.role === focusRole?.role) || roleSystemRows[0];
  const objectiveSourceGames = matchInsights.filter((entry) => Number.isFinite(entry.firstObjectiveMinute)).map(sourceGameFromInsight);
  const teamModelCards = [
    {
      id: "win-condition",
      toneName: strongestPattern?.verdictTone || championStyleTone(identity.primary),
      label: "Condition de victoire",
      title: strongestPattern ? strongestPattern.label : tagLabel(identity.primary),
      value: strongestPattern ? `${winrateLabel(strongestPattern.wr)} de victoires` : `${winrateLabel(winrate)} de victoires`,
      text: strongestPattern ? `Le plan qui revient le plus : ${strongestPattern.games} games, ${resultLabel(strongestPattern)}. C'est la meilleure hypothèse actuelle pour comprendre comment l'équipe veut gagner.` : `Aucun pattern dominant assez net : l'identité la plus visible reste ${tagLabel(identity.primary)}.`,
      details: strongestPattern?.details || [
        identity.tags[0] && `${tagLabel(identity.tags[0][0])}: ${identity.tags[0][1]} pick(s).`,
        identity.tags[1] && `${tagLabel(identity.tags[1][0])}: ${identity.tags[1][1]} pick(s).`,
        identity.tags[2] && `${tagLabel(identity.tags[2][0])}: ${identity.tags[2][1]} pick(s).`,
      ].filter(Boolean),
      sourceGames: strongestPattern?.sourceGames || sourceGames,
    },
    {
      id: "resource-map",
      toneName: focusRoleModel?.toneName || "cyan",
      label: "Répartition des rôles",
      title: focusRoleModel ? `${roleLabel(focusRoleModel.role)} structure le jeu` : "Ressources non isolées",
      value: focusRoleModel ? `${Math.round(focusRoleModel.goldShare || 0)}% or` : "—",
      text: focusRoleModel ? `${roleLabel(focusRoleModel.role)} capte ${Math.round(focusRoleModel.goldShare || 0)}% de l'or, ${Math.round(focusRoleModel.damageShare || 0)}% des dégâts et ${Math.round(focusRoleModel.kp || 0)}% KP. Ce rôle structure le plus souvent le jeu.` : "Le volume ne permet pas encore de lire une répartition fiable.",
      details: roleSystemRows.slice(0, 3).map((row) => `${roleLabel(row.role)} : ${row.functionLabel}, ${Math.round(row.goldShare || 0)}% or, ${Math.round(row.damageShare || 0)}% dégâts, ${winrateLabel(row.wr)} de victoires`),
      sourceGames: focusRoleModel?.sourceGames || sourceGames,
    },
    {
      id: "tempo-map",
      toneName: !Number.isFinite(averageFirstObjective) ? "slate" : averageFirstObjective <= 9.5 ? "green" : averageFirstObjective <= 12 ? "orange" : "red",
      label: "Tempo carte",
      title: `Premier objectif ${formatMinute(averageFirstObjective)}`,
      value: earlyObjectiveRate === null ? "Timing indisponible" : `${earlyObjectiveLabel} early`,
      text: `${earlyObjectiveRate === null ? "Aucun timing de premier objectif allié disponible." : `${earlyObjectiveLabel} avant 9:30 parmi les ${objectiveTimingValues.length} games avec un timing connu.`} Moyenne : ${formatMinute(averageFirstObjective)}, avec ${objectiveRatio(objectiveTotals.dragons, matches.length)} drakes/game et ${objectiveRatio(objectiveTotals.grubs, matches.length)} grubs/game.`,
      details: [`Timings exploitables : ${objectiveTimingValues.length}/${matches.length}`, `Objectifs neutres/game : ${objectiveRatio(objectiveTotals.dragons + objectiveTotals.grubs + objectiveTotals.heralds + objectiveTotals.barons, matches.length)}`, bestSide && `Côté à explorer : ${sideLabel(bestSide.side)} (${winrateLabel(bestSide.winrate)} sur ${bestSide.known} résultats connus)`].filter(Boolean),
      sourceGames: objectiveSourceGames,
    },
    {
      id: "fail-state",
      toneName: deathsPerGame >= 20 || fragilePattern?.wr < 45 ? "red" : "orange",
      label: "Fail state",
      title: fragilePattern ? `Risque : ${fragilePattern.label}` : "Risque principal",
      value: `${deathsPerGame.toFixed(Number.isInteger(deathsPerGame) ? 0 : 1)} morts/G`,
      text: fragilePattern ? `${fragilePattern.label} tombe à ${winrateLabel(fragilePattern.wr)} de victoires. Quand ce pattern sort mal, la review doit vérifier les morts avant objectif, la vision du side faible et la surcharge d'une seule win condition.` : `Le signal le plus instable vient de l'exposition collective : ${deathsPerGame} morts/game, ${formatGoldDiff(lossModel.goldDiff)} or/game en défaite et ${lossModel.visionDiff >= 0 ? "+" : ""}${lossModel.visionDiff} vision en défaite.`,
      details: [`Morts équipe : ${deathsPerGame} / game`, `Défaites : ${lossModel.games} games, ${formatGoldDiff(lossModel.goldDiff)} or/game`, `Vision en défaite : ${lossModel.visionDiff >= 0 ? "+" : ""}${lossModel.visionDiff}`].filter(Boolean),
      sourceGames: fragilePattern?.sourceGames?.length ? fragilePattern.sourceGames : lossModel.sourceGames.length ? lossModel.sourceGames : sourceGames,
    },
  ];
  const primaryTeamModelCard = teamModelCards[0];

  const coachBriefs = [
    {
      toneName: winrate === null ? "slate" : winrate >= 55 ? "green" : winrate >= 45 ? "orange" : "red",
      label: "Bilan",
      title: `${winrate === null ? "Résultats indisponibles" : winrate >= 55 ? "Bloc favorable" : winrate >= 45 ? "Bloc compétitif mais instable" : "Bloc défavorable"}`,
      text: `${matches.length} games, ${resultLabel(results)}. Écarts moyens : ${formatGoldDiff(avgInt(goldDiff))} or, ${signedAvg(damageDiff)} dégâts, ${signedAvg(visionDiff)} vision.${matches.length < 5 ? " L’échantillon reste limité." : ""}`,
      evidence: [`WR ${winrateLabel(winrate)}`, `morts ${objectiveRatio(sumRows(ally, "deaths"), matches.length)}/game`, `KP équipe ${teamKpAverage}%`],
      sourceGames,
    },
    strongestPattern && {
      toneName: strongestPattern.verdictTone,
      label: "Plan de jeu",
      title: `${strongestPattern.label} · ${strongestPattern.verdict}`,
      text: `${strongestPattern.games} occurrence${strongestPattern.games > 1 ? "s" : ""}, ${resultLabel(strongestPattern)}, ${winrateLabel(strongestPattern.wr)} de victoires. ${strongestPattern.bestRole ? `${roleLabel(strongestPattern.bestRole.role)} est le rôle le plus porteur dans ce pattern` : "Rôle porteur non isolé"}, avec ${formatGoldDiff(strongestPattern.avgGoldDiff)} or/game et ${strongestPattern.avgDamageDiff >= 0 ? "+" : ""}${formatPoints(strongestPattern.avgDamageDiff)} dégâts/game.`,
      evidence: [`Pattern ${strongestPattern.games} games`, `CS10 ${Number.isFinite(strongestPattern.cs10) ? `${strongestPattern.cs10 >= 0 ? "+" : ""}${strongestPattern.cs10.toFixed(1)}` : "n/a"}`, `1er obj ${formatMinute(strongestPattern.firstObjective)}`],
      sourceGames: strongestPattern.sourceGames,
    },
    {
      toneName: !Number.isFinite(averageFirstObjective) ? "slate" : averageFirstObjective <= 9.5 ? "green" : averageFirstObjective <= 12 ? "orange" : "red",
      label: "Objectifs",
      title: Number.isFinite(averageFirstObjective) ? `Tempo objectifs : ${formatMinute(averageFirstObjective)}` : "Timing indisponible",
      text: `${objectiveRatio(objectiveTotals.dragons, matches.length)} drakes/game, ${objectiveRatio(objectiveTotals.grubs, matches.length)} grubs/game, ${objectiveRatio(objectiveTotals.towers, matches.length)} tours/game. ${earlyObjectiveRate === null ? "Timing du premier objectif indisponible" : `${earlyObjectiveLabel} avant 9:30 parmi les ${objectiveTimingValues.length} games avec timing connu`}${bestSide ? ` ; côté à explorer : ${sideLabel(bestSide.side)} (${winrateLabel(bestSide.winrate)} sur ${bestSide.known} résultats connus)` : " ; comparaison des côtés : au moins 3 résultats connus par côté nécessaires"}.`,
      evidence: [`Nashor ${objectiveRatio(objectiveTotals.barons, matches.length)}/game`, `Herald ${objectiveRatio(objectiveTotals.heralds, matches.length)}/game`, `${objectiveTimingValues.length}/${matches.length} timings`],
      sourceGames: objectiveSourceGames,
    },
    {
      toneName: worstLaneTiming && worstLaneTiming.cs10 < -5 ? "red" : bestLaneTiming && bestLaneTiming.cs10 > 5 ? "green" : "orange",
      label: "Laning",
      title: worstLaneTiming && worstLaneTiming.cs10 < -5 ? `${roleLabel(worstLaneTiming.role)} sous pression` : bestLaneTiming ? measuredLanes.length === 1 ? `${roleLabel(bestLaneTiming.role)} : seul rôle mesuré` : `${roleLabel(bestLaneTiming.role)} crée la priorité` : "Peu de données de lane",
      text: `${bestLaneTiming ? `${roleLabel(bestLaneTiming.role)} ${measuredLanes.length === 1 ? "seul rôle mesuré au CS10" : "meilleur CS10"} (${bestLaneTiming.cs10 >= 0 ? "+" : ""}${bestLaneTiming.cs10.toFixed(1)})` : "Pas de CS10 fiable"}.${worstLaneTiming ? ` Point de contrôle : ${roleLabel(worstLaneTiming.role)} au CS10 (${worstLaneTiming.cs10 >= 0 ? "+" : ""}${worstLaneTiming.cs10.toFixed(1)}), CS20 ${Number.isFinite(worstLaneTiming.cs20) ? `${worstLaneTiming.cs20 >= 0 ? "+" : ""}${worstLaneTiming.cs20.toFixed(1)}` : "n/a"}.` : ""} À revoir : wave 1-3, premier reset et move river associé.`,
      evidence: [bestLaneTiming && `${roleLabel(bestLaneTiming.role)} ${bestLaneTiming.samples} sample(s)`, worstLaneTiming && `${roleLabel(worstLaneTiming.role)} ${worstLaneTiming.samples} sample(s)`, `CS/min ${teamCsAverage}`].filter(Boolean),
      sourceGames: sourceGamesForInsights(matchInsights.filter((entry) => entry.roleStats.some((stat) => [bestLaneTiming?.role, worstLaneTiming?.role].filter(Boolean).includes(stat.role)))),
    },
    {
      toneName: deathsPerGame >= 20 || fragilePattern?.wr < 45 ? "red" : "purple",
      label: "Priorité review",
      title: fragilePattern ? `Stabiliser ${fragilePattern.label}` : "Conserver les forces identifiées",
      text: fragilePattern ? `${fragilePattern.label} descend à ${winrateLabel(fragilePattern.wr)} de victoires sur ${fragilePattern.games} games. Croiser cette séquence avec les morts avant objectif, la vision du side faible et le plan de draft associé.` : `Le bloc reste à stabiliser collectivement : ${teamKpAverage}% KP équipe, ${objectiveRatio(sumRows(ally, "deaths"), matches.length)} morts/game et ${signedAvg(visionDiff)} vision moyenne. Garder le plan fort sans dépendre d'une seule condition.`,
      evidence: [`KP équipe ${teamKpAverage}%`, `Morts équipe ${objectiveRatio(sumRows(ally, "deaths"), matches.length)}/G`, `Vision ${signedAvg(visionDiff)}`].filter(Boolean),
      sourceGames: fragilePattern?.sourceGames || sourceGames,
    },
  ].filter(Boolean).slice(0, 5);

  const autoReads = coachBriefs.map((brief) => `${brief.label} — ${brief.title}. ${brief.text}`);
  const forceItems = [
    `${resultLabel(results)} sur ${matches.length} game${matches.length > 1 ? "s" : ""} (${winrateLabel(winrate)} de victoires).`,
    `Écart or moyen: ${formatGoldDiff(avgInt(goldDiff))} par game.`,
    `Écart dégâts moyen: ${signedAvg(damageDiff)} par game.`,
    `Écart vision moyen: ${signedAvg(visionDiff)} par game.`,
    focusRole && `Ressources dominantes: ${roleLabel(focusRole.role)} (${formatPoints(avgInt(focusRole.gold))} or · ${formatPoints(avgInt(focusRole.damage))} dégâts).`
  ].filter(Boolean).slice(0, 5);
  const riskItems = [
    `Écart morts moyen: ${signedAvg(deathsDiff)} par game.`,
    `Morts alliées: ${objectiveRatio(sumRows(ally, "deaths"), matches.length)} par game.`,
    lossModel.games > 0 && `En défaite: ${lossModel.deaths} morts/game et ${formatGoldDiff(lossModel.goldDiff)} or/game.`,
    `Nashor: ${objectiveRatio(objectiveTotals.barons, matches.length)} par game.`,
    `Tours: ${objectiveRatio(objectiveTotals.towers, matches.length)} par game.`
  ].filter(Boolean).slice(0, 5);
  const timingItems = [
    `Drakes: ${objectiveRatio(objectiveTotals.dragons, matches.length)} par game.`,
    `Grubs: ${objectiveRatio(objectiveTotals.grubs, matches.length)} par game.`,
    `Herald: ${objectiveRatio(objectiveTotals.heralds, matches.length)} par game.`,
    `Nashor: ${objectiveRatio(objectiveTotals.barons, matches.length)} par game.`,
    `Tours: ${objectiveRatio(objectiveTotals.towers, matches.length)} par game.`
  ];
  const draftNeeds = [
    identity.tags[0] && `${tagLabel(identity.tags[0][0])}: ${identity.tags[0][1]} pick(s).`,
    identity.tags[1] && `${tagLabel(identity.tags[1][0])}: ${identity.tags[1][1]} pick(s).`,
    identity.tags[2] && `${tagLabel(identity.tags[2][0])}: ${identity.tags[2][1]} pick(s).`,
    winTags[0] && `En victoire: ${tagLabel(winTags[0][0])} x${winTags[0][1]}.`,
    lossTags[0] && `En défaite: ${tagLabel(lossTags[0][0])} x${lossTags[0][1]}.`
  ].filter(Boolean).slice(0, 5);
  const recommendations = [
    `KP moyen équipe: ${teamKpAverage}%.`,
    `CS/min moyen équipe: ${teamCsAverage}.`,
    `Rendement ressources: ${signedAvg(damageDiff)} dégâts pour ${formatGoldDiff(avgInt(goldDiff))} or par game.`,
    `Tempo objectif: ${formatMinute(averageFirstObjective)} en moyenne, ${earlyObjectiveLabel} avant 9:30 sur ${objectiveTimingValues.length} timings connus.`,
    focusRole && `Rôle moteur collectif: ${roleLabel(focusRole.role)} concentre les ressources du bloc.`
  ].filter(Boolean).slice(0, 5);

  const topMetrics = [
    { icon: Trophy, label: "Winrate", value: `${winrateLabel(winrate)}`, hint: `${resultLabel(results)}`, tone: winrate === null ? "slate" : winrate >= 50 ? "green" : "red" },
    { icon: Flame, label: "Écart dégâts", value: signedAvg(damageDiff), hint: "Moyenne / game", tone: diffTone(damageDiff) },
    { icon: Eye, label: "Écart vision", value: signedAvg(visionDiff), hint: "Moyenne / game", tone: diffTone(visionDiff) },
    { icon: Shield, label: "Morts alliées", value: objectiveRatio(sumRows(ally, "deaths"), matches.length), hint: "Par game", tone: avg(sumRows(ally, "deaths")) <= 15 ? "green" : avg(sumRows(ally, "deaths")) >= 20 ? "red" : "orange" },
  ];

  const clampPercent = (value) => Math.max(0, Math.min(100, Math.round(Number(value || 0))));
  const objectiveTone = (progress) => {
    if (!Number.isFinite(progress)) return "slate";
    const value = clampPercent(progress);
    return value >= 78 ? "green" : value >= 52 ? "orange" : "red";
  };
  const roleAiObjectives = ROSTER_ROLE_ORDER.map((role) => {
    const row = roleSystemRows.find((item) => item.role === role);
    if (!row) return null;
    const cs10 = Number.isFinite(row.cs10) ? row.cs10 : 0;
    const kp = Number.isFinite(row.kp) ? row.kp : 0;
    const damageShare = Number.isFinite(row.damageShare) ? row.damageShare : 0;
    const goldShare = Number.isFinite(row.goldShare) ? row.goldShare : 0;
    const sourceGamesForObjective = row.sourceGames?.length ? row.sourceGames : sourceGamesForRole(role);
    let title = "Préciser le rôle dans le plan de jeu";
    let target = "Appliquer le plan sur 2 des 3 prochaines parties";
    let current = `${winrateLabel(row.wr)} de victoires`;
    let why = `${roleLabel(role)} est lu comme ${row.functionLabel.toLowerCase()} sur ce bloc.`;
    let progress = row.wr;
    if ((role === "TOP" || role === "MID") && cs10 < -3) {
      title = "Stabiliser la lane";
      target = "CS10 >= -3 pendant 3 games";
      current = `CS10 ${cs10 >= 0 ? "+" : ""}${cs10.toFixed(1)}`;
      why = "Le retard de ressources apparaît en début de partie. Revois les trois premières vagues, le premier retour à la base et la couverture en rivière.";
      progress = 100 - Math.min(100, Math.abs(cs10) * 12);
    } else if (role === "JGL" && earlyObjectiveRate !== null && earlyObjectiveRate < 60) {
      title = "Débloquer le premier objectif";
      target = "1er objectif avant 9:30 sur 2/3 games";
      current = `${earlyObjectiveRate}% avant 9:30`;
      why = "Travaille la prise de dragon, de larves du Néant ou du Héraut quand tes voies ont la priorité.";
      progress = earlyObjectiveRate;
    } else if ((role === "ADC" || role === "TOP" || role === "MID") && damageShare < 24) {
      title = "Contribuer davantage aux combats";
      target = "Part des dégâts ≥ 26%";
      current = `${Math.round(damageShare)}% dégâts`;
      why = "Choisis un point à travailler en combat : le placement, le moment d’entrée ou les dégâts infligés.";
      progress = (damageShare / 26) * 100;
    } else if (role === "SUP" && visionDiff < 0) {
      title = "Préparer la vision autour des objectifs";
      target = "Écart de vision positif 60 s avant l’objectif";
      current = signedAvg(visionDiff);
      why = "Le support prépare les objectifs ; l'équipe les joue.";
      progress = 42;
    } else if (kp < 58) {
      title = "Participer aux actions de l’équipe";
      target = "KP >= 60% sur les 3 prochaines games";
      current = `KP ${Math.round(kp)}%`;
      why = "La participation aux éliminations est faible. Vérifie si ce rôle pouvait rejoindre plus tôt les actions de l’équipe.";
      progress = (kp / 60) * 100;
    } else if (goldShare >= 23 || damageShare >= 28 || kp >= 65) {
      title = "Préparer le plan autour de ce rôle";
      target = "Annoncer le plan avant la draft, puis débriefer la partie";
      current = `${Math.round(goldShare)}% or / ${Math.round(damageShare)}% dégâts`;
      why = "Ce rôle contribue beaucoup aux ressources ou aux actions de l’équipe. Précise sa place dans le plan, puis essaie de reproduire ce qui fonctionne.";
      progress = Math.max(row.wr, 72);
    }
    return {
      role,
      title,
      target,
      current,
      why,
      progress: clampPercent(progress),
      toneName: objectiveTone(progress),
      sourceGames: sourceGamesForObjective,
    };
  }).filter(Boolean);
  const teamProfiles = sortPlayersByRole((data.players || []).filter((player) => String(player.team_id || "") === String(selectedTeamId || "") && isGameplayRole(player.role)));
  const profileAiObjectives = teamProfiles.map((player) => {
    const role = normalizeProfileRole(player.role);
    const profileRows = playerIntegratedRows(player, matches);
    const gamesCount = profileRows.length;
    const roleObjective = roleAiObjectives.find((item) => item.role === role);
    const profileResults = resultSummary(profileRows.map((row) => row.match));
    const avgProfile = (field) => profileRows.reduce((total, row) => total + Number(row[field] || 0), 0) / Math.max(1, gamesCount);
    const avgProfileKp = profileRows.reduce((total, row) => total + parsePercent(row.kill_participation || row.kp || 0), 0) / Math.max(1, gamesCount);
    const avgProfileDamageShare = profileRows.reduce((total, row) => total + shareOfTeam(row, teamRows(row.match, "ALLY"), "damage"), 0) / Math.max(1, gamesCount);
    const avgProfileGoldShare = profileRows.reduce((total, row) => total + shareOfTeam(row, teamRows(row.match, "ALLY"), "gold"), 0) / Math.max(1, gamesCount);
    const cs10Values = profileRows.map((row) => csAtMinute(row, 10)).filter((value) => Number.isFinite(value));
    const cs20Values = profileRows.map((row) => csAtMinute(row, 20)).filter((value) => Number.isFinite(value));
    const avgCs10 = averageValues(cs10Values);
    const avgCs20 = averageValues(cs20Values);
    const mainChampion = Array.from(profileRows.reduce((map, row) => {
      if (!row.champion) return map;
      const current = map.get(row.champion) || { champion: row.champion, games: 0, wins: 0 };
      current.games += 1;
      current.wins += row.match?.result === "Victoire" ? 1 : 0;
      map.set(row.champion, current);
      return map;
    }, new Map()).values()).sort((a, b) => b.games - a.games || b.wins - a.wins)[0];
    const worstDeathRow = profileRows.slice().sort((a, b) => Number(b.deaths || 0) - Number(a.deaths || 0))[0];
    const lowKpRow = profileRows.slice().sort((a, b) => parsePercent(a.kill_participation || a.kp || 0) - parsePercent(b.kill_participation || b.kp || 0))[0];
    const profileSourceGames = sourceGamesForMatches(Array.from(new Map(profileRows.map((row) => [matchKey(row.match), row.match])).values()));
    const rolePlaybook = {
      TOP: { habit: "annoncer l’état de la vague et la disponibilité du TP 70 s avant l’objectif", review: "vagues 1 à 3, premier retour à la base et morts sur une voie latérale avant l’objectif", scrim: "sur un objectif, rejoindre le combat sans perdre la vague de la voie latérale" },
      JGL: { habit: "annoncer le premier parcours jungle et le premier objectif avant 3:15", review: "enchaînement des camps, déplacement en rivière et prise d’objectif, puis combats", scrim: "jouer 2 objectifs en début de partie en annonçant leur timing 45 s avant" },
      MID: { habit: "profiter de chaque priorité de voie pour revenir à la base ou aller en rivière", review: "vague avant le décalage, position du jungler adverse et moment du retour à la base", scrim: "annoncer le côté joué avant chaque objectif neutre" },
      ADC: { habit: "annoncer quand tu peux attaquer et quand tu as besoin de protection", review: "distance en combat, retours à la base sur les vagues canon et morts avant 20 minutes", scrim: "jouer 1 combat sans devoir utiliser Flash pour se défendre avant l’objectif" },
      SUP: { habit: "poser la première vision autour de l’objectif avant le retour adverse à la base", review: "décalages sans vague sous la tour adverse, entrées sans vision et accès à la rivière", scrim: "préparer la vision 60 s avant l’objectif et annoncer la zone à éviter" },
    }[role] || { habit: "préciser le rôle avant la partie", review: "décisions clés du poste", scrim: "un objectif mesurable sur 3 parties" };
    let title = roleObjective?.title || "Définir un objectif pour le joueur";
    let target = roleObjective?.target || "Suivre le même objectif sur 3 parties";
    let trigger = roleObjective?.why || "Précise ce que ce joueur doit faire dans le plan d’équipe.";
    let drill = rolePlaybook.scrim;
    let review = rolePlaybook.review;
    let validation = "Validé si la cible est atteinte sur 2 des 3 prochaines parties.";
    let danger = "Trop peu de parties pour tirer une conclusion.";
    let progress = profileResults.winrate;
    if (!gamesCount) {
      title = "Associer le joueur à ses parties";
      target = "Importer 3 parties où ce Riot ID est présent";
      trigger = "Aucune partie importée ne permet encore d’analyser les résultats de ce joueur.";
      drill = "Après chaque import : vérifier que le profil NXT5 est bien lié au compte Riot.";
      review = "Importe au moins 3 parties associées au profil avant le débrief individuel.";
      validation = "Validé avec 3 parties exploitables.";
      danger = "Sans partie associée au joueur, NXT5 peut seulement proposer l’objectif de son rôle.";
    } else if ((role === "TOP" || role === "MID" || role === "ADC") && Number.isFinite(avgCs10) && avgCs10 < 68) {
      title = "Revoir le plan de lane";
      target = `${role === "ADC" ? "CS10 >= 72" : "CS10 >= 70"} sur 2/3 games`;
      trigger = `CS10 moyen ${Math.round(avgCs10)}${Number.isFinite(avgCs20) ? `, CS20 ${Math.round(avgCs20)}` : ""}.`;
      drill = rolePlaybook.habit;
      validation = "Validé si le CS10 remonte sans augmenter les morts avant objectif.";
      danger = "Si les CS à 10 minutes et les morts augmentent ensemble, revois les échanges en lane.";
      progress = (avgCs10 / (role === "ADC" ? 72 : 70)) * 100;
    } else if (avgProfile("deaths") >= 4.2) {
      title = "Limiter les prises de risque";
      target = "<= 3.5 morts/game sur le prochain bloc";
      trigger = `${avgProfile("deaths").toFixed(1)} morts/game, pic à ${Number(worstDeathRow?.deaths || 0)} morts.`;
      drill = "Avant chaque objectif, annonce le choix : retour à la base, cible à isoler ou combat. Suis ensuite la décision de l’équipe.";
      validation = "Validé si le joueur ne meurt pas dans les 60 s avant deux objectifs importants.";
      danger = worstDeathRow ? `Review prioritaire : ${matchDisplayName(worstDeathRow.match, "game")} sur ${championDisplayName(worstDeathRow.champion)}.` : "Revois les morts pendant la préparation des objectifs.";
      progress = 100 - Math.min(100, (avgProfile("deaths") - 2.6) * 18);
    } else if (avgProfileKp < 56) {
      title = "Préparer les actions du joueur avec l’équipe";
      target = "KP >= 60% sur 2/3 games";
      trigger = `KP moyen ${Math.round(avgProfileKp)}%, trop bas pour un rôle qui doit peser dans les actions collectives.`;
      drill = rolePlaybook.habit;
      validation = "Validé si le joueur rejoint les deux premiers combats utiles à l’équipe.";
      danger = lowKpRow ? `Game à ouvrir : ${matchDisplayName(lowKpRow.match, "game")} (${Math.round(parsePercent(lowKpRow.kill_participation || lowKpRow.kp || 0))}% KP).` : "Vérifie comment l’avance en lane profite aux actions de l’équipe.";
      progress = (avgProfileKp / 60) * 100;
    } else if ((role === "ADC" || role === "MID" || role === "TOP") && avgProfileDamageShare < avgProfileGoldShare - 2) {
      title = "Utiliser les ressources en combat";
      target = "Part des dégâts ≥ part de l’or − 1";
      trigger = `${avgProfileGoldShare.toFixed(1)}% or pour ${avgProfileDamageShare.toFixed(1)}% dégâts.`;
      drill = "Revois les combats qui pouvaient être gagnés : position à l’entrée, cible attaquée et sort défensif utilisé.";
      validation = "Validé si l’écart entre la part de l’or et celle des dégâts repasse sous 1 point.";
      danger = "Si la part des dégâts reste inférieure à celle de l’or, revois la composition et la préparation des combats.";
      progress = 100 - Math.min(100, Math.max(0, avgProfileGoldShare - avgProfileDamageShare) * 12);
    }
    return {
      player,
      role,
      games: gamesCount,
      title,
      target,
      trigger,
      drill,
      review,
      validation,
      danger,
      progress: clampPercent(progress),
      toneName: objectiveTone(progress),
      sourceGames: profileSourceGames.length ? profileSourceGames : roleObjective?.sourceGames || sourceGames,
      mainChampion,
      stats: gamesCount ? [resultLabel(profileResults), `KP ${Math.round(avgProfileKp)}%`, `${avgProfile("deaths").toFixed(1)} morts/G`, mainChampion ? championDisplayName(mainChampion.champion) : "Pool à lire"] : ["0 game", player.riot_id || "Riot ID manquant", roleLabel(role), "À lier"],
    };
  });
  const teamAiObjective = (() => {
    if (earlyObjectiveRate !== null && earlyObjectiveRate < 55) {
      return {
        title: "Accélérer le premier objectif",
        target: "2 games sur 3 avec un objectif avant 9:30",
        current: `${earlyObjectiveRate}% actuellement`,
        why: `Le premier objectif moyen arrive à ${formatMinute(averageFirstObjective)}. C'est le meilleur levier collectif du bloc.`,
        progress: clampPercent(earlyObjectiveRate),
        toneName: objectiveTone(earlyObjectiveRate),
        sourceGames: objectiveSourceGames,
      };
    }
    if (deathsPerGame >= 18) {
      const progress = 100 - Math.min(100, (deathsPerGame - 12) * 8);
      return {
        title: "Réduire les morts gratuites",
        target: "<= 16 morts équipe par game",
        current: `${deathsPerGame.toFixed(Number.isInteger(deathsPerGame) ? 0 : 1)} morts/G`,
        why: "Les deaths montent trop haut pour transformer les bons plans en games contrôlées.",
        progress: clampPercent(progress),
        toneName: objectiveTone(progress),
        sourceGames: lossModel.sourceGames.length ? lossModel.sourceGames : sourceGames,
      };
    }
    if (visionDiff < 0) {
      const progress = clampPercent(50 + avgInt(visionDiff) * 2);
      return {
        title: "Reprendre l'information carte",
        target: "Vision diff positive sur le prochain bloc",
        current: signedAvg(visionDiff),
        why: "Moins d'information que l'adversaire fragilise les setups et l'accès rivière.",
        progress,
        toneName: objectiveTone(progress),
        sourceGames,
      };
    }
    if (fragilePattern) {
      const progress = clampPercent(fragilePattern.wr);
      return {
        title: `Stabiliser ${fragilePattern.label}`,
        target: "1 review ciblée + 2 drafts test",
        current: `${winrateLabel(fragilePattern.wr)} de victoires`,
        why: "Ce plan de jeu obtient moins de victoires. Revois les champions choisis, les actions et leur timing pour comprendre cet écart.",
        progress,
        toneName: objectiveTone(progress),
        sourceGames: fragilePattern.sourceGames,
      };
    }
    return {
      title: "Rejouer le plan de l’équipe",
      target: "Reproduire le plan sur 3 games consécutives",
      current: `${winrateLabel(winrate)} de victoires`,
      why: "Les résultats de cette sélection suggèrent de poursuivre le plan. Vérifie ce qui fonctionne en le rejouant.",
      progress: clampPercent(winrate),
      toneName: winrate === null ? "slate" : objectiveTone(winrate),
      sourceGames,
    };
  })();
  const aiObjectiveItems = [
    `Équipe: ${teamAiObjective.title} — ${teamAiObjective.target}.`,
    ...profileAiObjectives.map((item) => `${item.player.name}: ${item.title} — ${item.target}.`),
    ...roleAiObjectives.map((item) => `${roleLabel(item.role)}: ${item.title} — ${item.target}.`)
  ].slice(0, 10);
  const exportTrendSections = [
    { title: "Objectifs", items: aiObjectiveItems, tone: "purple" },
    { title: "Modèle d'équipe", items: teamModelCards.map((card) => `${card.label}: ${card.title}. ${card.text}`), tone: "cyan" },
    { title: "Lecture automatique", items: autoReads, tone: "cyan" },
    { title: "Écarts moyens", items: forceItems, tone: "green" },
    { title: "Pression et exposition", items: riskItems, tone: "red" },
    { title: "Objectifs / game", items: timingItems, tone: "cyan" },
    { title: "Identité draft", items: draftNeeds, tone: "purple" },
    { title: "Lecture collective", items: recommendations, tone: "orange" },
  ];
  const exportTrends = async () => {
    setExportState("loading");
    try { await exportTrendsPng({
    matches,
    teamName: (data.teams || []).find((team) => String(team.id) === String(selectedTeamId))?.name || "Notre équipe",
    categoryName: activeTrendCategory?.name || "Toutes les games",
    periodLabel: trendPeriod === "all" ? "Historique complet" : `${trendPeriod} dernières games`,
    filename: trendsExportFilename(activeTrendCategory?.name)
  });
    setExportState("done");
    } catch { setExportState("error"); }
  };
  const openTrendSources = ({ title, subtitle, metrics, games, playstyle = false }) => {
    const scopedGames = games ?? sourceGames;
    const resultGames = scopedGames.filter((game) => ["Victoire", "Défaite"].includes(game.result));
    setTrendSourceModal({
      title,
      subtitle,
      playstyle,
      metrics: metrics || [
        { label: "Contexte", value: activeTrendCategory?.name || "Toutes" },
        { label: "Games sources", value: String(scopedGames.length) },
        { label: "Timelines", value: `${scopedGames.filter((game) => hasTrendTimeline(game.match)).length}/${scopedGames.length}` },
        { label: "WR sources", value: resultGames.length ? `${Math.round(resultGames.filter((game) => game.result === "Victoire").length / resultGames.length * 100)}%` : "—" },
      ],
      games: scopedGames,
    });
  };
  const openSourceGame = (game) => {
    const matchId = game?.id || game?.match?.id || game?.match?.game_id || "";
    openAppPath(matchId ? `/games?match=${encodeURIComponent(String(matchId))}` : "/games");
  };
  const sourceGameSignals = (game) => [
    { label: "Or", value: formatGoldDiff(game.goldDiff), toneName: game.goldDiff >= 0 ? "green" : "red" },
    { label: "Dégâts", value: `${game.damageDiff >= 0 ? "+" : ""}${formatPoints(game.damageDiff)}`, toneName: game.damageDiff >= 0 ? "green" : "red" },
    { label: "Vision", value: `${game.visionDiff >= 0 ? "+" : ""}${game.visionDiff}`, toneName: game.visionDiff >= 0 ? "cyan" : "red" },
    { label: "Morts : nous / adv.", value: `${game.deaths} / ${game.enemyDeaths}`, toneName: game.deaths <= game.enemyDeaths ? "green" : "orange" },
    { label: "Premier objectif", value: game.firstObjective || "—", toneName: game.firstObjective && game.firstObjective !== "—" ? "cyan" : "slate" },
  ];
  const sourceGameRead = (game) => {
    if (game.result === "Victoire" && game.goldDiff >= 0) return "Victoire avec un avantage d’or en fin de partie.";
    if (game.result === "Victoire" && game.goldDiff < 0) return "Victoire malgré un retard d’or en fin de partie : revoir les combats décisifs.";
    if (game.result === "Défaite" && game.deaths > game.enemyDeaths) return "Plus de morts en défaite : vérifier leur contexte avant de conclure.";
    if (game.visionDiff < 0) return "Score de vision inférieur : revoir la préparation des objectifs et les entrées dans les zones sans vision.";
    return "Partie utile pour comparer les décisions, le moment des objectifs et la contribution des rôles.";
  };
  const staffAlerts = buildStaffAlerts(matches, (data.players || []).filter((player) => player.team_id === selectedTeamId));
  const showPlaystyle = () => {
    focusPlaystyle.current = true;
    setTrendPanel("playstyle");
  };

  return <div className="nxt5-data-dense nxt5-trends-page">
    {detailHeader || <PageHeader eyebrow={t("Comprendre l’équipe")} title={t("Analyses de l’équipe")} subtitle={t("Compare les parties et repère les tendances.")}>
      {trendPanel !== "comparison" && <Button type="button" variant="ghost" icon={ImageIcon} disabled={exportState === "loading"} onClick={exportTrends}>{exportState === "loading" ? t("Export en cours…") : t("Exporter la synthèse")}</Button>}
    </PageHeader>}
    {exportState === "error" && <p role="alert" className="trends-export-status">{t("L’export n’a pas abouti. Réessaie avec le bouton « Exporter la synthèse ».")}</p>}
    {exportState === "done" && <p role="status" className="trends-export-status">{t("La synthèse PNG a été téléchargée.")}</p>}
    {trendPanel !== "comparison" && <div className="trends-filters">
      <div className="trends-filter-controls">
        {trendPanel !== "statistics" && <SelectInput label={t("Catégorie")} value={selectedCategoryId} onChange={setSelectedCategoryId}><option value="">{t("Toutes les parties")}</option>{matchCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</SelectInput>}
        <TrendPeriodFilter value={trendPeriod} onChange={setTrendPeriod} />
      </div>
      <div className="trends-scope"><p aria-live="polite"><strong>{matches.length}{t(matches.length > 1 ? " parties" : " partie")}{t(matches.length > 1 ? " analysées" : " analysée")}</strong>{t(" sur ")}{categoryMatches.length} · {activeTrendCategory?.name || t("Tous les contextes")}</p>{(selectedCategoryId || trendPeriod !== "all") && <button type="button" className="trends-text-action" onClick={() => { navigation.resetFilters(); }}><RefreshCw aria-hidden="true" />{t(" Réinitialiser les filtres")}</button>}</div>
      <p className="trends-results-context">{t(resultLabel(results))}{t(" · Taux de victoire : ")}{t(winrateLabel(winrate))}{t(" sur ")}{results.known}{t(results.known > 1 ? " résultats" : " résultat")}{t(results.known > 1 ? " connus" : " connu")}.</p>
    </div>}
    {trendPanel !== "comparison" && matches.length < 5 && <p className="trends-sample-note"><AlertTriangle aria-hidden="true" /><span>{t("Peu de parties : les répétitions restent à confirmer. Ces observations portent sur ")}{matches.length}{t(matches.length > 1 ? " parties" : " partie")}.</span></p>}
    {detailSection ? <DraftTrendDetails key={draftDetail} sectionId={draftDetail} model={draftTrendModel} onOpenSources={openTrendSources} sourceGamesForMatches={sourceGamesForMatches} /> : <>
    <TrendNavigation items={trendPanelOptions} activeId={trendPanel} onChange={changeTrendPanel} />
    {trendPanelOptions.map(([id, label]) => <div key={id} id={`trend-panel-${id}`} role="tabpanel" aria-label={t(label)} tabIndex={0} hidden={trendPanel !== id} className="trends-tab-content">
      {trendPanel === id && <>
        {id === "coach" && <TrendsOverview objective={teamAiObjective} plan={primaryTeamModelCard} roles={roleSystemRows} briefs={coachBriefs} alerts={staffAlerts} onOpenSources={openTrendSources} onPlaystyle={showPlaystyle} />}
        {id === "evolution" && <TrendEvolution matches={matches} onOpenMatch={openSourceGame} />}
        {id === "comparison" && <Suspense fallback={<Surface><p className="mb-3 text-sm font-semibold text-slate-300" role="status">{t("Chargement de la comparaison…")}</p><SkeletonRows /></Surface>}><BlockComparisonPanel matches={baseMatches} categories={matchCategories} /></Suspense>}
        {id === "draft" && <DraftTrendsModule key={selectedTeamId} model={draftTrendModel} onOpenSources={openTrendSources} sourceGamesForMatches={sourceGamesForMatches} detailHref={navigation.detailHref} onNavigateDetail={navigation.onNavigate} />}
        {id === "statistics" && <Surface className="player-comparison-surface"><PlayerComparison key={selectedTeamId} matches={matches} players={teamProfiles} categories={matchCategories} category={selectedCategoryId} onCategoryChange={setSelectedCategoryId} /></Surface>}
        {id === "playstyle" && <PlaystyleAnalysis matches={matches} players={teamProfiles} sourceGames={sourceGames} onOpenSources={openTrendSources} onOpenContracts={() => setProfileContractsOpen(true)} />}
      </>}
    </div>)}
    </>}
    <details className="trends-reading-help"><summary>{t("Comment lire ces informations ?")}</summary><div><p>{t("La catégorie et la période d’analyse sont communes à Synthèse, Évolution, Statistiques, Champions et Style de jeu. Comparer et Drafts & bans ont leurs propres sélections.")}</p><p>{t("Les écarts d’or, de dégâts et de vision comparent notre équipe aux adversaires à la fin des parties : une valeur par partie dans Évolution, des moyennes par bloc dans Comparer. Une valeur positive indique un avantage sur cette mesure.")}</p><p>{t("KP : participation aux éliminations de l’équipe. CS10 / CS20 : nombre de sbires et monstres tués à 10 / 20 minutes ; dans une comparaison, l’écart est calculé face au rôle adverse. WR : taux de victoire. « — » indique une donnée indisponible.")}</p><p>{t("Les plans de jeu et objectifs sont des pistes à vérifier dans les parties sources. Une répétition ou une évolution ne suffit pas à prouver sa cause.")}</p></div></details>
    {profileContractsOpen && <TrendContractsDialog objectives={profileAiObjectives} onClose={() => setProfileContractsOpen(false)} onOpenSources={openTrendSources} />}
    {trendSourceModal && <TrendSourcesDialog source={trendSourceModal} onClose={() => setTrendSourceModal(null)} onOpenGame={openSourceGame} signals={sourceGameSignals} read={sourceGameRead} />}
  </div>;
}

export { TrendsPage, BlockComparisonPanel };
export { buildDraftTrendModel, draftRows, draftIdentityForRows, draftTagScores, DRAFT_SCORE_TAGS, DraftTrendsModule, DraftMiniChampion, DraftScoreBoard, draftScoreTone, DraftTrendTable } from "../../components/trends/DraftTrends.jsx";
