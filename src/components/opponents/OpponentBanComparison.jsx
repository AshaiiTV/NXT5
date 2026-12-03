import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { t } from "../../i18n/translate.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { ChampionPortrait, championDisplayName } from "../../pages/workspace/workspace-shared.jsx";
import { GroupedGameList } from "../games/GroupedGameList.jsx";
import { ReferenceDate, ResultBadge } from "./MeetingMeta.jsx";
import { Button } from "../ui/Core.jsx";
import HistoryPagination, { historyPageSize } from "./HistoryPagination.jsx";
import "./opponent-ban-comparison.css";

function BanCamp({ camp, summary, total, onChoose }) {
  const titleId = useId();
  const [requestedPage, setPage] = useState(1);
  const { entries, complete, partial } = summary;
  const documented = complete + partial;
  const pageCount = Math.max(1, Math.ceil(entries.length / historyPageSize));
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * historyPageSize;
  return <section className="opponent-ban-camp" data-camp={camp} aria-labelledby={titleId}>
    <h3 id={titleId}>{t(camp === "enemy" ? "Leurs bans" : "Nos bans")}</h3>
    {documented > 0 && <p className="opponent-ban-coverage">
      {t(total === 1 ? "{0}/1 partie documentée" : "{0}/{1} parties documentées", [documented, total])}
      {partial > 0 && <span> · {t(partial === 1 ? "1 relevé partiel" : "{0} relevés partiels", [partial])}</span>}
    </p>}
    {entries.length ? <ol className="opponent-ban-ranking" start={start + 1}>
      {entries.slice(start, start + historyPageSize).map(({ champion, count }) => {
        const name = championDisplayName(champion);
        return <li key={champion}><button type="button" onClick={(event) => onChoose(camp, champion, event.currentTarget)}
          aria-label={t(count === 1 ? "{0} · Voir la partie avec ce ban" : "{0} · Voir les {1} parties avec ce ban", [name, count])}>
          <span className="opponent-ban-portrait" aria-hidden="true"><ChampionPortrait champion={champion} /></span>
          <strong>{name}</strong><span className="opponent-ban-count">×{count}</span>
          <ChevronRight className="opponent-ban-open" size={14} aria-hidden="true" />
        </button></li>;
      })}
    </ol> : <p className="opponent-ban-empty">{t(!documented ? "Bans non renseignés." : partial ? "Aucun champion banni identifié." : "Aucun ban utilisé.")}</p>}
    <HistoryPagination page={page} pageCount={pageCount} onPageChange={setPage} />
  </section>;
}

function BanMatches({ choice, matches, teamId, memberships, onOpenGroup, headingRef, onBack }) {
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(matches.length / historyPageSize));
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * historyPageSize;
  return <section className="opponent-ban-matches">
    <Button type="button" icon={ArrowLeft} variant="ghost" onClick={onBack}>{t("Retour aux bans")}</Button>
    <h3 ref={headingRef} tabIndex={-1}>{t(choice.camp === "enemy" ? "Leurs bans" : "Nos bans")} · {championDisplayName(choice.champion)}</h3>
    <GroupedGameList matches={matches.slice(start, start + historyPageSize)} memberships={memberships} onOpenGroup={onOpenGroup}
      className="opponent-match-list" renderGame={(match, otherGroupLinks) => <li key={match.id}><a className="opponent-meeting-row" href={`/games?match=${encodeURIComponent(match.id)}${teamId ? `&team=${encodeURIComponent(teamId)}` : ""}`}>
        <strong className="opponent-meeting-name">{match.label || match.gameId || t("Partie sans nom")}</strong>
        <span className="opponent-meeting-date"><ReferenceDate value={match.date} source={match.dateSource} withTime /></span>
        <span className="opponent-meeting-result"><ResultBadge match={match} /></span>
        <ChevronRight size={16} aria-hidden="true" />
      </a>{otherGroupLinks}</li>} />
    {!matches.length && <p>{t("Aucune partie liée")}</p>}
    <HistoryPagination page={page} pageCount={pageCount} onPageChange={setPage} />
  </section>;
}

export function OpponentBanComparison({ model, teamId, memberships, onOpenGroup }) {
  useLanguage();
  const [choice, setChoice] = useState(null);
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
  function choose(camp, champion, button) {
    returnTarget.current = button;
    setChoice({ camp, champion });
  }
  return <>
    <div ref={comparisonRef} tabIndex={-1} className="opponent-ban-comparison" hidden={Boolean(choice)}>
      {["enemy", "ally"].map(camp => <BanCamp key={camp} camp={camp} summary={model.banComparison[camp]} total={model.total} onChoose={choose} />)}
    </div>
    {choice && <BanMatches choice={choice} teamId={teamId} memberships={memberships} onOpenGroup={onOpenGroup} headingRef={headerRef} onBack={() => setChoice(null)}
      matches={model.observations.filter(match => match.banRecords[choice.camp]?.selected.includes(choice.champion))} />}
  </>;
}
