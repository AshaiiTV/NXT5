import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import { getLocale } from "../../i18n/locale.js";
import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Clock3, FileText, Folder, Search, X } from "lucide-react";
import { Button, SelectInput, Surface } from "../ui/Core.jsx";
import { SortButton } from "../ui/SortButton.jsx";
import { ChampionPortrait, championDisplayName, ROSTER_ROLE_ORDER } from "../../pages/workspace/workspace-shared.jsx";
import { matchCategoryIds, matchDisplayName } from "../../utils/matches.js";
import { groupMembershipsByMatch, linkedGroupOpponent } from "../../utils/group-overview.js";
import { trendMatchTimestamp } from "../../utils/trends.js";
import { filterImportedGames, importedGameDurationSeconds, importedGameImportTimestamp, importedGameSide } from "../../utils/imported-games.js";
import "./imported-games.css";

const pluralCount = (count) => count !== 1 && (count !== 0 || getLocale() !== "fr-FR");

const initialFilters = { query: "", result: "", side: "", category: "", sort: "newest", page: 1, pageSize: 10 };

function gameDate(match, history) {
  const timestamp = history ? importedGameImportTimestamp(match) : trendMatchTimestamp(match);
  return timestamp === null ? null : new Date(timestamp);
}

function gameDuration(match) {
  const seconds = importedGameDurationSeconds(match);
  if (seconds === null) return t("Durée inconnue");
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function GameComposition({ participants, teamKey, side, id }) {
  useLanguage();
  const roleIndex = (row) => {
    const index = ROSTER_ROLE_ORDER.indexOf(row.role);
    return index < 0 ? ROSTER_ROLE_ORDER.length : index;
  };
  const rows = participants.filter((row) => row.team_key === teamKey).sort((a, b) => roleIndex(a) - roleIndex(b)).slice(0, 5);
  const sideName = side === "blue" ? t("Côté bleu") : side === "red" ? t("Côté rouge") : t("Côté inconnu");
  return <span id={id} className={`ig-composition ig-composition-${teamKey.toLowerCase()}`} data-side={side || undefined}>
    <span className="ig-composition-label"><i aria-hidden="true" />{teamKey === "ALLY" ? t("Alliés") : t("Ennemis")}<span className="ig-side">{sideName}</span></span>
    <span className="ig-champions">{rows.length ? rows.map((row, index) => <ChampionPortrait key={row.id || index} row={row} champion={row.champion} alt={championDisplayName(row.champion)} className="ig-champion" />) : <span className="ig-missing">{t("Composition indisponible")}</span>}</span>
  </span>;
}

function ResultsOverview({ results }) {
  const language = useLanguage();
  const wins = results.filter((match) => match.result === "Victoire").length;
  const losses = results.filter((match) => match.result === "Défaite").length;
  const known = wins + losses;
  if (!known) return null;
  const rate = Math.round((wins / known) * 100);
  return <div className="ig-overview" role="img" aria-label={t("{0} V · {1} D · {2} % de victoires", [wins, losses, rate])}>
    <span className="ig-overview-count ig-win">{wins} {language === "en" ? "W" : "V"}</span>
    <span className="ig-overview-bar"><span style={{ width: `${(wins / known) * 100}%` }} /></span>
    <span className="ig-overview-count ig-loss">{losses} {language === "en" ? "L" : "D"}</span>
    <strong className="ig-overview-rate">{rate} %</strong>
  </div>;
}

function groupVisibleGames(matches, memberships) {
  const sections = [];
  const membershipsInOrder = matches.map((match) => memberships.get(match.id) || []);
  for (const [index, match] of matches.entries()) {
    const groups = membershipsInOrder[index];
    // Keep a series together if a game also belongs to an isolated group.
    const group = groups.find((candidate) => membershipsInOrder[index - 1]?.includes(candidate) || membershipsInOrder[index + 1]?.includes(candidate)) || groups[0];
    const last = sections.at(-1);
    if (group && last?.group === group) {
      last.matches.push(match);
    } else {
      sections.push({ group, matches: [match] });
    }
  }
  return sections;
}

function matchSubtitle(name, opponent, gameId) {
  if (name === opponent || name === gameId) return "";
  if (name.startsWith(opponent)) {
    const suffix = name.slice(opponent.length);
    const separator = /^\s*[·:|]\s*|^\s+[-–—]\s+/;
    if (separator.test(suffix)) return suffix.replace(separator, "").trim();
  }
  return name;
}

function GroupFrame({ group, matches, onOpenGroup, renderGame }) {
  const { archive, total } = group;
  const titleId = useId();
  return <li className="ig-group-frame">
    <div className="ig-group-heading">
      <div className="ig-group-identity"><Folder size={18} aria-hidden="true" /><div>
        <h4 id={titleId}>{archive.name}</h4>
        <span className="ig-group-total">{t(total === 1 ? "{0} partie au total" : "{0} parties au total", [total])}</span>
      </div></div>
      <button type="button" className="ig-group-link" aria-label={t("Infos du groupe {0}", [archive.name])}
        data-group-id={archive.id} data-history-group-id={archive.id} data-group-anchor={matches[0].id}
        onClick={(event) => onOpenGroup(archive.id, event.currentTarget)}>
        <span className="ig-group-full-label">{t("Infos du groupe")}</span><span className="ig-group-short-label">{t("Infos")}</span><ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
    <ul className="ig-list ig-group-games" aria-labelledby={titleId}>{matches.map((match) => renderGame(match, group))}</ul>
  </li>;
}

export function ImportedGames({ filterScope = "", ...props }) {
  const filtersByScope = useRef(new Map());
  return <ImportedGamesList key={filterScope} {...props} filterScope={filterScope} filtersByScope={filtersByScope} />;
}

function ImportedGamesList({ groupArchives, onOpenGroup, filterScope, filtersByScope, matches = [], categories = [], selectedMatchId, selectedMatch, selectedReport, onSelectMatch, onCreateReview, onOpenReview, onViewStats, onResetScope, scopeName = "", history = false, dateTimeZone, headerActions, categoryManager, selectionActions, selectionDetails, selectionLocked = false, showSelection = true, showCategoryFilter = history, allowImportSort = history, title, description, emptyAction, historyComplete = true, historyLoading = false, historyError = "", totalMatches, onLoadMore, onLoadHistory }) {
  const language = useLanguage();
  const locale = getLocale(language);
  const { dateFormat, timeFormat } = useMemo(() => ({
    dateFormat: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: dateTimeZone }),
    timeFormat: new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: dateTimeZone }),
  }), [dateTimeZone, locale]);
  const [filters, setFilters] = useState(() => filtersByScope.current.get(filterScope) || {
    ...initialFilters, sort: history || (!historyComplete && allowImportSort) ? "import-newest" : "newest",
  });
  useEffect(() => { filtersByScope.current.set(filterScope, filters); }, [filterScope, filters, filtersByScope]);
  const membershipByMatch = useMemo(() => groupMembershipsByMatch(groupArchives, matches), [groupArchives, matches]);
  const titleId = useId();
  const searchId = useId();
  const searchRef = useRef(null);
  const resultsRef = useRef(null);
  const deferredQuery = useDeferredValue(filters.query);
  const hasFilters = Boolean(filters.query.trim() || filters.result || filters.side || filters.category);
  const awaitingHistory = !historyComplete && (hasFilters || deferredQuery.trim() || filters.sort !== "import-newest");
  const knownTotal = totalMatches != null && Number.isFinite(Number(totalMatches)) ? Math.max(matches.length, Number(totalMatches)) : null;
  const loadedSummary = knownTotal === null ? t("{0} parties chargées", [matches.length]) : t("{0} parties chargées sur {1}", [matches.length, knownTotal]);
  const results = useMemo(() => awaitingHistory ? [] : filterImportedGames(matches, { ...filters, query: deferredQuery }, categories, membershipByMatch), [awaitingHistory, matches, categories, membershipByMatch, deferredQuery, filters.result, filters.side, filters.category, filters.sort, locale]);
  const pageCount = Math.max(1, Math.ceil(results.length / filters.pageSize));
  const page = Math.min(filters.page, pageCount);
  const start = (page - 1) * filters.pageSize;
  const visibleMatches = results.slice(start, start + filters.pageSize);
  const selectionVisible = visibleMatches.some((match) => String(match.id) === String(selectedMatchId));
  const selectionInScope = matches.some((match) => String(match.id) === String(selectedMatchId));
  const loadHistory = () => { Promise.resolve(onLoadHistory?.()).catch(() => {}); };
  const loadMore = () => { Promise.resolve(onLoadMore?.()).catch(() => {}); };
  const setFilter = (key, value) => {
    const next = { ...filters, [key]: value, page: 1 };
    setFilters(next);
    if (!historyComplete && (next.query.trim() || next.result || next.side || next.category || next.sort !== "import-newest")) loadHistory();
  };
  const resetFilters = () => setFilters({ ...initialFilters, sort: filters.sort, pageSize: filters.pageSize });
  const clearSearch = () => { setFilter("query", ""); searchRef.current?.focus(); };
  const revealSelection = () => {
    const ordered = filterImportedGames(matches, { sort: filters.sort }, categories);
    const index = ordered.findIndex((match) => String(match.id) === String(selectedMatchId));
    setFilters({ ...initialFilters, sort: filters.sort, pageSize: filters.pageSize, page: Math.floor(Math.max(0, index) / filters.pageSize) + 1 });
  };
  const changePage = (nextPage) => {
    setFilters({ ...filters, page: nextPage });
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  function renderGame(match, frameGroup) {
    const active = String(match.id) === String(selectedMatchId);
    const won = match.result === "Victoire";
    const lost = match.result === "Défaite";
    const side = importedGameSide(match);
    const date = gameDate(match, history);
    const matchCategories = matchCategoryIds(match).map((id) => categories.find((category) => String(category.id) === id)?.name).filter(Boolean);
    const compositionId = `${titleId}-${match.id}-composition`;
    const groups = membershipByMatch.get(match.id) || [];
    const otherGroups = groups.filter((group) => group !== frameGroup);
    const linkedOpponent = groups.map(({ archive }) => linkedGroupOpponent(archive)).find(Boolean) || linkedGroupOpponent(match);
    const name = matchDisplayName(match, t("Partie"));
    const opponent = groupArchives && linkedOpponent?.name;
    const primaryName = opponent || name;
    const secondaryName = opponent
      ? matchSubtitle(name, opponent, match.game_id)
      : (groupArchives ? t("Adversaire non renseigné") : "");
    return <li key={match.id} data-result={won ? "win" : lost ? "loss" : undefined}>
      <button type="button" className="ig-game" data-match-id={match.id} disabled={selectionLocked} aria-pressed={active} aria-describedby={`${compositionId}-ally ${compositionId}-enemy`} onClick={() => onSelectMatch(active ? "" : match.id)} aria-label={`${active ? t("Désélectionner") : t("Sélectionner")} ${primaryName}${secondaryName ? ` · ${secondaryName}` : ""} · ${t(match.result || "Sans résultat")} · ${match.game_id || t("Partie")}`}>
        <span className={`ig-result ${won ? "ig-win" : lost ? "ig-loss" : ""}`}><span aria-hidden="true">{won ? language === "en" ? "W" : "V" : lost ? language === "en" ? "L" : "D" : "—"}</span><span className="ig-result-label">{won ? t("Victoire") : lost ? t("Défaite") : t("Sans résultat")}</span></span>
        <span className="ig-game-identity"><strong>{primaryName}</strong>{secondaryName && <span className="ig-match-name">{secondaryName}</span>}<span className="ig-game-meta">{matchCategories.length ? matchCategories.map((name) => <span key={name} className="ig-chip">{name}</span>) : <span className="ig-chip ig-chip-muted">{t("Non classée")}</span>}<span className="ig-game-id">{match.game_id || t("Identifiant indisponible")}</span></span>{history && (match.created_by_name || match.created_by_account) && <span className="ig-game-author">{t("Par ")}{match.created_by_name || match.created_by_account}</span>}</span>
        <span className="ig-matchup">
          <GameComposition participants={match.participants || []} teamKey="ALLY" side={side} id={`${compositionId}-ally`} />
          <span className="ig-versus" aria-hidden="true">VS</span>
          <GameComposition participants={match.participants || []} teamKey="ENEMY" side={side === "blue" ? "red" : side === "red" ? "blue" : ""} id={`${compositionId}-enemy`} />
        </span>
        <span className="ig-date"><span className="ig-duration"><Clock3 aria-hidden="true" />{gameDuration(match)}</span><span className="ig-when">{date ? <><time dateTime={date.toISOString()}>{dateFormat.format(date)}</time><span>{timeFormat.format(date)}</span></> : <span>{t("Date inconnue")}</span>}</span></span>
        <span className="ig-open" aria-hidden="true">{active ? <Check /> : <ChevronRight />}</span>
      </button>
      {otherGroups.length > 0 && <div className="ig-other-groups">
        <span>{t(otherGroups.length === 1 ? "Autre groupe" : "Autres groupes")}</span>
        {otherGroups.map(({ archive }) => <button type="button" key={archive.id} className="ig-group-link"
          aria-label={t("Infos du groupe {0}", [archive.name])} data-group-id={archive.id}
          data-history-group-id={archive.id} data-group-anchor={match.id}
          onClick={(event) => onOpenGroup(archive.id, event.currentTarget)}>{archive.name}<ChevronRight size={14} aria-hidden="true" /></button>)}
      </div>}
    </li>;
  }

  return <Surface className="ig-surface">
    <section className={`imported-games${history ? " import-history" : ""}${groupArchives ? " ig-group-history" : ""}`} aria-labelledby={titleId}>
      <header className="ig-heading">
        <div className="ig-heading-copy">
          <div className="ig-heading-title">
            <h3 id={titleId}>{title || (history ? t("Historique des imports") : t("Parties importées"))}</h3>
            <p className="ig-total"><strong>{knownTotal ?? matches.length}</strong>{t(pluralCount(knownTotal ?? matches.length) ? " parties" : " partie")}</p>
          </div>
          {scopeName && <p className="ig-scope-name">{scopeName}</p>}
          <p className="ig-description">{description || (history ? t("Retrouve tes imports, classe tes parties et vérifie les joueurs associés.") : t("Retrouve une partie, consulte son bilan et prépare son débrief."))}</p>
        </div>
        {headerActions}
      </header>
      {categoryManager}

      <div className={`ig-controls${showCategoryFilter ? " ig-controls-with-category" : ""}`} data-filtered={Boolean(filters.result || filters.side || filters.category) || undefined}>
      <div className="ig-search-row">
        <div className="ig-search">
          <label htmlFor={searchId} className="ig-label">{t("Rechercher une partie")}</label>
          <span className="ig-search-field">
            <Search aria-hidden="true" />
            <input id={searchId} ref={searchRef} name="game-search" autoComplete="off" type="search" value={filters.query} onChange={(event) => setFilter("query", event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") clearSearch(); }} placeholder={groupArchives ? t("Groupe, adversaire, joueur…") : t("Adversaire, identifiant, joueur, champion…")} className="nxt5-input-shell nxt5-control" />
            {filters.query && <button type="button" onClick={clearSearch} aria-label={t("Effacer la recherche")}><X aria-hidden="true" /></button>}
          </span>
        </div>
        <div className="ig-sort"><span className="ig-label">{t("Trier par")}</span><div className="nxt5-sort-options" role="group" aria-label={t("Trier par")}>
          {(allowImportSort ? [["Imports", "import-newest", "import-oldest"], ["Date", "newest", "oldest"], ["Durée", "longest", "shortest"]] : [["Date", "newest", "oldest"], ["Durée", "longest", "shortest"]]).map(([label, descending, ascending]) => <SortButton key={descending} label={label} active={[descending, ascending].includes(filters.sort)} direction={filters.sort === ascending ? "ascending" : "descending"} onClick={() => setFilter("sort", filters.sort === descending ? ascending : descending)} />)}
        </div></div>
      </div>
      <div className={`ig-filters${showCategoryFilter ? " ig-filters-history" : ""}`}>
        {showCategoryFilter && <SelectInput label={t("Catégorie")} value={filters.category} onChange={(value) => setFilter("category", value)}>
          <option value="">{t("Toutes")}</option><option value="__uncategorized__">{t("Non classées")}</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          {filters.category && filters.category !== "__uncategorized__" && !categories.some((category) => String(category.id) === filters.category) && <option value={filters.category}>{t("Catégorie supprimée")}</option>}
        </SelectInput>}
        <SelectInput label={t("Résultat")} value={filters.result} onChange={(value) => setFilter("result", value)}>
          <option value="">{t("Tous")}</option><option value="Victoire">{t("Victoires")}</option><option value="Défaite">{t("Défaites")}</option>
        </SelectInput>
        <SelectInput label={t("Côté")} value={filters.side} onChange={(value) => setFilter("side", value)}>
          <option value="">{groupArchives ? t("Tous") : t("Tous les côtés")}</option><option value="blue">{t("Côté bleu")}</option><option value="red">{t("Côté rouge")}</option>
        </SelectInput>
      </div>
      </div>
      <div className="ig-results-summary">
        <p role="status" aria-live="polite">{awaitingHistory && historyLoading ? t("Chargement de l’historique pour appliquer les filtres et le tri…") : !historyComplete ? loadedSummary : deferredQuery !== filters.query ? t("Recherche en cours…") : hasFilters ? t(pluralCount(results.length) ? "{0} parties sur {1}" : "{0} partie sur {1}", [results.length, matches.length]) : t(pluralCount(results.length) ? "{0} parties disponibles" : "{0} partie disponible", [results.length])}</p>
        {hasFilters ? <button type="button" className="ig-text-action" onClick={resetFilters}><X aria-hidden="true" />{t(" Réinitialiser les filtres")}</button> : !awaitingHistory && <ResultsOverview results={results} />}
      </div>

      {showSelection && selectedMatch && <div className="ig-selection">
        <div className="ig-selection-title">
          <span className="ig-label">{t("Sélection active")}</span>
          <h4>{matchDisplayName(selectedMatch, t("Partie"))}</h4>
          {!selectionVisible && <p>{t("Cette partie reste sélectionnée hors des résultats affichés.")}{selectionInScope && <> <button type="button" className="ig-text-action" onClick={revealSelection}>{t("Afficher dans la liste")}</button></>}</p>}
        </div>
        <div className="ig-selection-actions">
          {selectionActions ?? <>
          <Button type="button" variant="ghost" icon={ArrowRight} onClick={onViewStats}>{t("Voir le bilan")}</Button>
          <Button type="button" icon={FileText} onClick={selectedReport ? onOpenReview : onCreateReview}>{selectedReport ? t("Ouvrir la note") : t("Ajouter une note")}</Button>
          {selectedReport && <button type="button" className="ig-text-action" onClick={onCreateReview}>{t("Nouvelle note")}</button>}
          </>}
          <button type="button" className="ig-icon-button" disabled={selectionLocked} onClick={() => onSelectMatch("")} aria-label={t("Désélectionner la partie")}><X aria-hidden="true" /></button>
        </div>
      </div>}
      {selectedMatch && selectionDetails}

      {!historyComplete && historyError && <div className="ig-results-summary"><p role="alert">{t(historyError)}</p><Button type="button" variant="ghost" disabled={historyLoading} onClick={awaitingHistory ? loadHistory : loadMore}>{historyLoading ? t("Chargement…") : t("Réessayer")}</Button></div>}

      <div ref={resultsRef} className="ig-results" tabIndex={-1} aria-label={t("Liste des parties")} aria-busy={Boolean(awaitingHistory && historyLoading) || deferredQuery !== filters.query}>
        {awaitingHistory ? <div className="ig-empty"><p>{t("Les résultats seront affichés une fois l’historique complet chargé.")}</p>{!historyLoading && !historyError && onLoadHistory && <Button type="button" variant="ghost" onClick={loadHistory}>{t("Charger l’historique complet")}</Button>}</div> : visibleMatches.length ? <ul className="ig-list">{groupVisibleGames(visibleMatches, membershipByMatch).map(({ group, matches: sectionMatches }) => group
          ? <GroupFrame key={sectionMatches[0].id} group={group} matches={sectionMatches} renderGame={renderGame} onOpenGroup={onOpenGroup} />
          : renderGame(sectionMatches[0]))}</ul> : !historyComplete ? <div className="ig-empty"><p>{loadedSummary}</p></div> : <div className="ig-empty">
          <Search aria-hidden="true" />
          <h4>{hasFilters ? t("Aucune partie ne correspond") : history ? t("Aucune partie importée") : t("Aucune partie dans cette sélection")}</h4>
          <p>{hasFilters ? t("Essaie moins de mots ou élargis tes filtres.") : emptyAction ? t("Importe une première partie pour retrouver ici son bilan.") : history ? t("Importe une première partie pour alimenter ton historique et tes statistiques.") : t("Choisis une autre catégorie pour retrouver tes parties.")}</p>
          {hasFilters ? <Button type="button" variant="ghost" onClick={resetFilters}>{t("Réinitialiser les filtres")}</Button> : emptyAction || onResetScope && <Button type="button" variant="ghost" onClick={onResetScope}>{t("Voir toutes les parties")}</Button>}
        </div>}
      </div>
      {results.length > 0 && <footer className="ig-pagination">
        <p>{t("{0}–{1} sur {2}", [start + 1, Math.min(start + filters.pageSize, results.length), results.length])}</p>
        <label className="ig-page-size">{t("Par page ")}<select value={filters.pageSize} onChange={(event) => setFilter("pageSize", Number(event.target.value))}>{[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
        <nav aria-label={t("Pagination des parties")}><button type="button" className="ig-icon-button" aria-label={t("Page précédente")} disabled={page === 1} onClick={() => changePage(page - 1)}><ChevronLeft aria-hidden="true" /></button><span>{t("Page ")}{page} / {pageCount}</span><button type="button" className="ig-icon-button" aria-label={t("Page suivante")} disabled={page === pageCount} onClick={() => changePage(page + 1)}><ChevronRight aria-hidden="true" /></button></nav>
      </footer>}
      {!historyComplete && !awaitingHistory && onLoadMore && <div className="ig-pagination"><p>{loadedSummary}</p><Button type="button" variant="ghost" disabled={historyLoading} onClick={loadMore}>{historyLoading ? t("Chargement…") : t("Charger la suite")}</Button></div>}
    </section>
  </Surface>;
}
