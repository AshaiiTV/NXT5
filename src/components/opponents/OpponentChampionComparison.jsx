import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, X } from "lucide-react";
import { ROLES } from "../../../shared/roles.js";
import { RoleIcon } from "../brand/BrandAssets.jsx";
import { roleLabel } from "../../pages/workspace/shell-shared.jsx";
import { t } from "../../i18n/translate.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { ChampionPortrait, championDisplayName } from "../../pages/workspace/workspace-shared.jsx";
import { GroupedGameList } from "../games/GroupedGameList.jsx";
import { matchResult } from "../../utils/statistics.js";
import { ReferenceDate, ResultBadge, ResultSelect } from "./MeetingMeta.jsx";
import { ChampionGameScore, ChampionRowStats, ChampionStatSummary } from "./OpponentChampionStats.jsx";
import { Button } from "../ui/Core.jsx";
import HistoryPagination, { historyPageSize } from "./HistoryPagination.jsx";
import "./opponent-ban-comparison.css";

const comparisonText = {
  bans: {
    enemy: "Leurs bans", ally: "Nos bans", back: "Retour aux bans",
    oneMatch: "{0} · Voir la partie avec ce ban", manyMatches: "{0} · Voir les {1} parties avec ce ban",
  },
  played: {
    enemy: "Leurs champions", ally: "Nos champions", back: "Retour aux champions",
    oneMatch: "{0} · Voir la partie avec ce champion", manyMatches: "{0} · Voir les {1} parties avec ce champion",
  },
};

const laneOrder = [...ROLES, "unknown"];
const positionName = role => role === "unknown" ? t("Poste non renseigné") : t(roleLabel(role));

function RankingList({ camp, role, labels, entries, pageSize, choice, onChoose, describedBy }) {
  const listId = useId();
  const [rankingIndex, setRankingIndex] = useState(0);
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const page = Math.min(Math.floor(rankingIndex / pageSize) + 1, pageCount);
  const start = (page - 1) * pageSize;
  return <>
    <ol className="opponent-ban-ranking" start={start + 1}>
      {entries.slice(start, start + pageSize).map(({ champion, count, stats }, index) => {
        const name = championDisplayName(champion);
        const active = choice?.camp === camp && choice.champion === champion && choice.role === role;
        const statsId = `${listId}-stats-${start + index}`;
        return <li key={champion}><button type="button" data-stats={stats ? true : undefined} aria-describedby={stats ? `${describedBy} ${statsId}` : describedBy} aria-current={active ? "true" : undefined}
          onClick={(event) => {
            setRankingIndex(start + index);
            onChoose({ camp, champion, role }, event.currentTarget);
          }}
          aria-label={t(count === 1 ? labels.oneMatch : labels.manyMatches, [name, count])}>
          <span className="opponent-ban-portrait" aria-hidden="true"><ChampionPortrait champion={champion} /></span>
          <strong>{name}</strong><span className="opponent-ban-count">×{count}</span>
          {stats && <ChampionRowStats stats={stats} id={statsId} />}
          <ChevronRight className="opponent-ban-open" size={14} aria-hidden="true" />
        </button></li>;
      })}
    </ol>
    <HistoryPagination page={page} pageCount={pageCount} onPageChange={next => setRankingIndex((next - 1) * pageSize)} />
  </>;
}

function CampRanking({ camp, labels, summary, roles, documented, emptyMessage, total, pageSize, choice, onChoose }) {
  const titleId = useId();
  const { entries, partial } = summary;
  const listProps = { camp, labels, pageSize, choice, onChoose };
  return <section className="opponent-ban-camp" data-camp={camp} aria-labelledby={titleId}>
    <div>
      <h3 id={titleId}>{t(labels[camp])}</h3>
      {documented > 0 && <p className="opponent-ban-coverage">
        {t(total === 1 ? "{0}/1 partie documentée" : "{0}/{1} parties documentées", [documented, total])}
        {partial > 0 && <span> · {t(partial === 1 ? "1 relevé partiel" : "{0} relevés partiels", [partial])}</span>}
      </p>}
      {!entries.length && <p className="opponent-ban-empty">{t(emptyMessage)}</p>}
    </div>
    {roles ? roles.map(role => {
      const group = summary.byRole[role];
      const roleId = `${titleId}-${role}`;
      return <section key={role} className="opponent-champion-position" data-role={role} aria-labelledby={roleId}>
        <h4 id={roleId}>{role !== "unknown" && <span aria-hidden="true"><RoleIcon role={role} lightweight className="h-4 w-4" /></span>}{positionName(role)}</h4>
        {group.length ? <RankingList {...listProps} role={role} entries={group} describedBy={`${titleId} ${roleId}`} /> : <span className="opponent-position-empty">—</span>}
      </section>;
    }) : entries.length > 0 && <RankingList {...listProps} entries={entries} describedBy={titleId} />}
  </section>;
}

function ChampionMatches({ labels, choice, entry, matches, filterResults, wide, pageSize, teamId, memberships, onOpenGroup, headingRef, onBack }) {
  const [requestedPage, setPage] = useState(1);
  const [result, setResult] = useState("all");
  const filtered = result === "all" ? matches : matches.filter(match => String(matchResult(match)) === result);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * pageSize;
  return <section className="opponent-ban-matches">
    {!wide && <Button type="button" icon={ArrowLeft} variant="ghost" onClick={onBack}>{t(labels.back)}</Button>}
    <div className="flex items-center justify-between gap-3">
      <h3 ref={headingRef} tabIndex={-1}>{t(labels[choice.camp])} · {championDisplayName(choice.champion)}{choice.role && ` · ${positionName(choice.role)}`}</h3>
      {wide && <button type="button" className="ig-icon-button" aria-label={t("Fermer")} title={t("Fermer")} onClick={onBack}>
        <X size={16} aria-hidden="true" />
      </button>}
    </div>
    {entry?.stats && <ChampionStatSummary entry={entry} camp={choice.camp} />}
    {filterResults && (matches.length > 1 || result !== "all") && <div className="opponent-match-toolbar">
      <ResultSelect value={result} onChange={value => { setResult(value); setPage(1); }} />
    </div>}
    <GroupedGameList matches={filtered.slice(start, start + pageSize)} memberships={memberships} onOpenGroup={onOpenGroup}
      className="opponent-match-list" renderGame={(match, otherGroupLinks) => <li key={match.id}><a className="opponent-meeting-row" data-champion-score={filterResults || undefined} href={`/games?match=${encodeURIComponent(match.id)}${teamId ? `&team=${encodeURIComponent(teamId)}` : ""}`}>
        <strong className="opponent-meeting-name">{match.label || match.gameId || t("Partie sans nom")}</strong>
        <span className="opponent-meeting-date"><ReferenceDate value={match.date} source={match.dateSource} withTime /></span>
        <span className="opponent-meeting-result"><ResultBadge match={match} ourPerspective={filterResults && choice.camp === "enemy"} /></span>
        {filterResults && <ChampionGameScore score={match.championKdaByCamp?.[choice.camp]?.[choice.champion]} />}
        <ChevronRight size={16} aria-hidden="true" />
      </a>{otherGroupLinks}</li>} />
    {!filtered.length && <p>{t(matches.length ? "Aucune partie ne correspond à ces filtres." : "Aucune partie liée")}</p>}
    <HistoryPagination page={page} pageCount={pageCount} onPageChange={setPage} />
  </section>;
}

export function OpponentChampionComparison({ kind, model, teamId, memberships, onOpenGroup, wide = false, pageSize = historyPageSize }) {
  useLanguage();
  const labels = comparisonText[kind];
  const [choice, setChoice] = useState(null);
  const [order, setOrder] = useState("role");
  const played = kind === "played";
  const roles = played ? laneOrder.filter(role => model.playedPicksByCamp.enemy.byRole[role].length || model.playedPicksByCamp.ally.byRole[role].length) : [];
  const groupedRoles = played && order === "role" ? roles : null;
  const headerRef = useRef(null);
  const returnTarget = useRef(null);
  const comparisonRef = useRef(null);
  useLayoutEffect(() => {
    if (!returnTarget.current) return;
    const target = choice ? headerRef.current : (returnTarget.current.isConnected ? returnTarget.current : comparisonRef.current);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest" });
    if (!choice) returnTarget.current = null;
  }, [choice]);
  function choose(selection, button) {
    returnTarget.current = button;
    setChoice(selection);
  }
  const selectedCamp = played && choice ? model.playedPicksByCamp[choice.camp] : null;
  const selectedEntries = choice?.role ? selectedCamp?.byRole[choice.role] : selectedCamp?.entries;
  const entry = selectedEntries?.find(item => item.champion === choice.champion);
  const matches = choice && model.observations.filter(match => {
    if (choice.role) return match.playedRolesByCamp[choice.camp][choice.champion] === choice.role;
    const champions = played ? match.playedPicksByCamp[choice.camp] : match.banRecords[choice.camp]?.selected;
    return champions?.includes(choice.champion);
  });
  return <div className="opponent-ban-reading" data-kind={kind} data-wide={wide || undefined} data-split={wide && choice ? true : undefined}>
    {roles.some(role => role !== "unknown") && (wide || !choice) && <div className="opponent-result-filters opponent-ranking-order" role="group" aria-label={t("Trier les champions")}>
      {[["role", "Par poste"], ["frequency", "Par fréquence"]].map(([value, label]) =>
        <button key={value} type="button" aria-pressed={order === value} onClick={() => {
          if (order === value) return;
          returnTarget.current = null;
          setChoice(null);
          setOrder(value);
        }}>{t(label)}</button>)}
    </div>}
    <div data-grouped={groupedRoles?.length ? true : undefined} style={groupedRoles?.length ? { "--opponent-position-rows": groupedRoles.length + 1 } : undefined} ref={comparisonRef} tabIndex={-1} className="opponent-ban-comparison" hidden={Boolean(choice) && !wide}>
      {["enemy", "ally"].map(camp => {
        const summary = played ? model.playedPicksByCamp[camp] : model.banComparison[camp];
        const documented = played ? summary.coverage : summary.complete + summary.partial;
        const emptyMessage = played ? "Aucune composition confirmée."
          : !documented ? "Bans non renseignés." : summary.partial ? "Aucun champion banni identifié." : "Aucun ban utilisé.";
        return <CampRanking key={camp} camp={camp} labels={labels} summary={summary} roles={groupedRoles}
          documented={documented} emptyMessage={emptyMessage} total={model.total}
          pageSize={pageSize} choice={choice} onChoose={choose} />;
      })}
    </div>
    {choice && <ChampionMatches labels={labels} entry={entry} filterResults={played} key={[choice.camp, choice.champion, choice.role].join("-")} choice={choice} wide={wide} pageSize={pageSize} teamId={teamId} memberships={memberships} onOpenGroup={onOpenGroup} headingRef={headerRef} onBack={() => setChoice(null)}
      matches={matches} />}
  </div>;
}
