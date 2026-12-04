import React from "react";
import { getLocale } from "../../i18n/locale.js";
import { t } from "../../i18n/translate.js";

function percent(value) {
  return Number.isFinite(value) ? (value / 100).toLocaleString(getLocale(), { style: "percent", maximumFractionDigits: 0 }) : "—";
}

function ratio(value) {
  return Number.isFinite(value) ? value.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
}

function recordedGames(measured, count) {
  return t(count === 1 ? "{0}/1 partie" : "{0}/{1} parties", [measured, count]);
}

export function ChampionRowStats({ stats, id }) {
  return <span id={id} className="opponent-champion-row-stats">
    <span><abbr title={t("Taux de victoire")}>WR</abbr> <b>{percent(stats.winrate)}</b></span>
    <span><abbr title={t("Ratio KDA")}>KDA</abbr> <b>{ratio(stats.kda)}</b></span>
  </span>;
}

export function ChampionStatSummary({ entry, camp }) {
  const { stats, count, total } = entry;
  return <dl className="opponent-champion-stat-summary" aria-label={t("Statistiques du champion")}>
    <div><dt>{t(camp === "enemy" ? "WR adverse" : "Notre WR")}</dt><dd>{percent(stats.winrate)}</dd>
      <dd className="opponent-stat-source">{t("{0} V · {1} D", [stats.wins, stats.losses])}</dd></div>
    <div><dt>{t("Ratio KDA")}</dt><dd>{ratio(stats.kda)}</dd>
      <dd className="opponent-stat-source">{recordedGames(stats.kdaGames, count)}</dd></div>
    <div><dt>{t("Fréquence de pick")}</dt><dd>{percent(total ? count / total * 100 : null)}</dd>
      <dd className="opponent-stat-source">{t(total === 1 ? "{0}/{1} composition" : "{0}/{1} compositions", [count, total])}</dd></div>
    {stats.kpGames > 0 && <div><dt>{t("Participation aux éliminations")}</dt><dd>{percent(stats.killParticipation)}</dd>
      <dd className="opponent-stat-source">{recordedGames(stats.kpGames, count)}</dd></div>}
  </dl>;
}

export function ChampionGameScore({ score }) {
  return <span className="opponent-game-kda"><abbr title={t("Éliminations / morts / assistances")}>K/D/A</abbr>
    <b>{score ? `${score.kills} / ${score.deaths} / ${score.assists}` : "—"}</b></span>;
}
