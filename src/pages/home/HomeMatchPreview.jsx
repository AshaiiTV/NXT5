import React, { useMemo, useState } from "react";
import { ChartNoAxesCombined, ChevronDown, Clock3 } from "lucide-react";
import { canonicalChampion, championDisplayName } from "../../../shared/champions.js";
import { roleDuels } from "../public/demo-workspace.js";
import { buildGamePublicationSnapshot } from "../../../shared/publications/game-publication.js";
import { Badge } from "../../components/ui/Core.jsx";
import { getLocale } from "../../i18n/locale.js";
import { t } from "../../i18n/translate.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { matchDisplayName } from "../../utils/matches.js";
import { DemoGoldTimeline } from "../public/DemoMatchSummary.jsx";
import { formatMatchTime } from "./GoldTimelineChart.jsx";
import "./home-match-preview.css";

function LineupPortrait({ player, role }) {
  const [failed, setFailed] = useState(false);
  const name = championDisplayName(player.champion);
  const label = `${role} · ${name}`;
  return <li title={label}>
    {failed
      ? <span className="ps-portrait-name" role="img" aria-label={label}>{name.slice(0, 2)}</span>
      : <img src={`/assets/home-motion/champions/${canonicalChampion(player.champion)}-icon.webp`}
          width="96" height="96" loading="lazy" decoding="async" alt={label} onError={() => setFailed(true)} />}
  </li>;
}

export default function HomeMatchPreview({ match }) {
  useLanguage();
  const [timelineOpen, setTimelineOpen] = useState(false);
  const { context, facts } = useMemo(
    () => buildGamePublicationSnapshot({ match, team: { name: "Horizon" } }),
    [match],
  );
  const format = (value) => Number.isFinite(value) ? value.toLocaleString(getLocale()) : "—";
  const duels = roleDuels(match);
  const teams = [
    { key: "ally", name: context.teamName, side: context.allySide, won: context.result === "Victoire" },
    { key: "enemy", name: context.opponentName, side: context.enemySide, won: context.result === "Défaite" },
  ];
  return (
    <section className="ps-match-preview" aria-label={t("Bilan de la partie")}>
      <header className="ps-report-heading">
        <h3>{matchDisplayName(match)}</h3>
        <time dateTime={`PT${match.duration_seconds}S`} aria-label={`${t("Durée")} · ${formatMatchTime(match.duration_seconds)}`}>
          <Clock3 size={15} aria-hidden="true" />{formatMatchTime(match.duration_seconds)}
        </time>
      </header>
      <table className="ps-report-score">
        <caption className="hm-sr-only">{t("Statistiques")}</caption>
        <thead>
          <tr>
            <td />
            {teams.map(({ key, name, side, won }) => (
              <th key={name} scope="col">
                <span className="ps-report-side" data-side={side}>{t(side === "blue" ? "Côté bleu" : "Côté rouge")}</span>
                <strong>{name}</strong>
                <ol className="ps-report-lineup" aria-label={name}>
                  {duels.map(duel => <LineupPortrait key={duel[key].id} role={duel.role} player={duel[key]} />)}
                </ol>
                <Badge tone={won ? "success" : "neutral"}>{t(won ? "Victoire" : "Défaite")}</Badge>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[[t("Éliminations"), facts.kills], [t("Or final"), facts.gold], [t("Score de vision"), facts.vision]].map(([label, metric]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{format(metric.ally)}</td>
              <td>{format(metric.enemy)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="ps-report-timeline" onToggle={event => setTimelineOpen(event.currentTarget.open)}>
        <summary>
          <ChartNoAxesCombined size={17} aria-hidden="true" />
          {t("Écart d’or")}
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        {timelineOpen && <DemoGoldTimeline match={match} />}
      </details>
    </section>
  );
}
