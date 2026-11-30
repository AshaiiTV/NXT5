import React, { useDeferredValue, useId, useMemo } from "react";
import { ArrowUpRight, ChevronRight, FileText, Search, X } from "lucide-react";
import { getLocale } from "../../i18n/locale.js";
import { t } from "../../i18n/translate.js";
import { groupOverview } from "../../utils/group-overview.js";
import HistoryPagination, { historyPageSize } from "../opponents/HistoryPagination.jsx";
import { EmptyState } from "../ui/Core.jsx";

export function GroupRecord({ overview }) {
  const { total, wins, losses, unknown, outcome } = overview;
  return <span className="games-group-record" role="group" aria-label={t("Notre bilan")} data-outcome={outcome}>
    {wins > 0 && <span className="games-group-wins">{t(wins === 1 ? "{0} victoire" : "{0} victoires", [wins])}</span>}
    {losses > 0 && <span className="games-group-losses">{t(losses === 1 ? "{0} défaite" : "{0} défaites", [losses])}</span>}
    {unknown > 0 && <span>{t(unknown === 1 ? "1 résultat inconnu" : "{0} résultats inconnus", [unknown])}</span>}
    {!total && <span>{t("Aucune partie")}</span>}
  </span>;
}

function GroupRow({ archive, overview, teamId, onOpen, dateFormat }) {
  const id = useId();
  const { opponents, unknownOpponentRecord, lastPlayedAt } = overview;
  const showUnknown = !opponents.length || unknownOpponentRecord.total > 0;
  const gameDate = lastPlayedAt && new Date(lastPlayedAt);
  return <li className="games-group-row">
    <button type="button" className="games-group-open" data-group-id={archive.id} onClick={() => onOpen(archive.id)}
      aria-label={t("Ouvrir le groupe {0}", [archive.name])} aria-describedby={id}>
      <span className="games-group-meta"><span>{archive.name}</span>
        {gameDate && <time dateTime={lastPlayedAt} title={t("Dernière partie")}><span className="sr-only">{t("Dernière partie")} </span>{dateFormat.format(gameDate)}</time>}
      </span>
      <ChevronRight className="games-group-arrow" size={18} aria-hidden="true" />
    </button>
    <div className="games-group-pairs" id={id}>
      {opponents.map((opponent) => <div className="games-group-pair" key={opponent.id}>
        <a className="games-group-opponent" href={`/games?view=teams&opponent=${encodeURIComponent(opponent.id)}&team=${encodeURIComponent(teamId)}`}
          aria-label={t("Voir l’équipe : {0}", [opponent.name])}>
          <span>{opponent.name}</span><ArrowUpRight size={14} aria-hidden="true" />
        </a>
        <GroupRecord overview={opponent} />
      </div>)}
      {showUnknown && <div className="games-group-pair">
        <span className="games-group-unlinked">{t("Adversaire non renseigné")}</span>
        <GroupRecord overview={unknownOpponentRecord} />
      </div>}
    </div>
  </li>;
}

function searchText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function GameGroupList({ archives, matchesById, teamId, onOpen, search, onSearch, page, onPageChange, listRef }) {
  const needle = searchText(useDeferredValue(search).trim());
  const rows = useMemo(() => archives.map((archive) => {
    const overview = groupOverview(archive, matchesById);
    const searchable = searchText([archive.name, archive.description, archive.created_by_name, ...overview.opponents.map((opponent) => opponent.name)].filter(Boolean).join(" "));
    return { archive, overview, searchable };
  }), [archives, matchesById]);
  const filtered = needle ? rows.filter((row) => row.searchable.includes(needle)) : rows;
  const pageCount = Math.max(1, Math.ceil(filtered.length / historyPageSize));
  const activePage = Math.min(page, pageCount);
  const start = (activePage - 1) * historyPageSize;
  const dateFormat = new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium" });

  if (!archives.length) return <EmptyState icon={FileText} title={t("Aucun groupe")} text={t("Rassemble les parties d’un entraînement ou d’une compétition pour lire leurs résultats ensemble.")} />;
  return <div className="games-group-list" ref={listRef}>
    <div className="games-group-searchbar">
      <label className="games-group-search"><Search size={17} aria-hidden="true" />
        <input type="search" role="searchbox" aria-label={t("Rechercher un groupe")} placeholder={t("Groupe ou adversaire")} value={search}
          onChange={(event) => onSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") onSearch(""); }} />
      </label>
      {search && <button className="games-group-clear" type="button" onClick={() => onSearch("")} aria-label={t("Effacer la recherche de groupes")}><X size={16} aria-hidden="true" /></button>}
    </div>
    {needle && <p className="games-group-search-count" role="status">{t(filtered.length === 1 ? "1 groupe trouvé" : "{0} groupes trouvés", [filtered.length])}</p>}
    {filtered.length > 0 ? <>
      <div className="games-group-columns" aria-hidden="true"><span>{t("Adversaire")}</span><span>{t("Notre bilan")}</span></div>
      <ul className="games-group-rows">{filtered.slice(start, start + historyPageSize).map(({ archive, overview }) =>
        <GroupRow key={archive.id} archive={archive} overview={overview} teamId={teamId} onOpen={onOpen} dateFormat={dateFormat} />)}</ul>
      <HistoryPagination page={activePage} pageCount={pageCount} onPageChange={onPageChange} />
    </> : <EmptyState icon={Search} title={t("Aucun groupe trouvé")} text={t("Essaie un autre groupe ou adversaire.")} />}
  </div>;
}
