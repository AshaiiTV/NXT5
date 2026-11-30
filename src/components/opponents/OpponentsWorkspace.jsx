import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Ban, Check, ChevronDown, ChevronRight, FileText, Loader2, Plus, RefreshCw, Search, Shield, Swords, X } from "lucide-react";
import { fetchDraftHistory, forgetDraftHistory, peekDraftHistory, rememberDraftHistory } from "../../api/draft-history.js";
import { apiFetch } from "../../api/client.js";
import { canonicalChampion } from "../../../shared/champions.js";
import { assetProxyUrl } from "../../utils/matches.js";
import { t } from "../../i18n/translate.js";
import { getLocale } from "../../i18n/locale.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { ChampionPortrait, championDisplayName } from "../../pages/workspace/workspace-shared.jsx";
import { Badge, Button, EmptyState, PageHeader, SelectInput, SkeletonRows, Surface, TabNav, TextAreaInput, TextInput } from "../ui/Core.jsx";
import { buildOpponentObservations } from "../../utils/opponent-observations.js";
import { completeDraftSlots } from "../../utils/draft-analysis.js";
import { matchResult, resultSummary } from "../../utils/statistics.js";
import DraftBoard from "../draft/DraftBoard.jsx";
import { SourceLink } from "./SourceLink.jsx";
import "./opponents-workspace.css";
import "./opponents-directory.css";
import "./opponents-scouting.css";
import "./opponents-index.css";

export { SourceLink };

function ChampionList({ champions = [], bans = false, banStates = [], showPositions = true }) {
  return <ol className={bans ? "opponents-champions opponents-bans" : "opponents-champions"}>
    {Array.from({ length: 5 }, (_, index) => {
      const champion = champions[index];
      const skipped = bans && champion === null && banStates[index] === "skipped";
      return <li key={index} className={bans && showPositions && index === 3 ? "opponents-ban-phase" : undefined}>
        {champion ? <span aria-hidden="true" className="opponents-portrait"><ChampionPortrait champion={champion} /></span> : <span className="opponents-portrait opponents-unknown" aria-hidden="true">{skipped ? "—" : "?"}</span>}
        <span>{champion ? championDisplayName(champion) : t(skipped ? "Ban non utilisé" : "Non renseigné")}</span>
        {bans && showPositions && <small>{t("Ban {0}", [index + 1])}</small>}
      </li>;
    })}
  </ol>;
}

export function DraftSnapshot({ snapshot, allySide = "" }) {
  return <div className="opponents-draft-camps">
    {["blue", "red"].map((side) => <section className="opponents-camp" data-side={side} key={side}>
      <div className="opponents-camp-heading"><span>{t(side === "blue" ? "Côté bleu" : "Côté rouge")}</span>{allySide && <Badge tone={allySide === side ? "info" : "neutral"}>{t(allySide === side ? "Notre équipe" : "Adversaire")}</Badge>}</div>
      <h4>{snapshot[`${side}Name`] || t("Équipe sans nom")}</h4>
      <h5>{t("Picks affichés")}</h5>
      <ChampionList champions={snapshot[`${side}Picks`]} />
      <h5>{t("Bans")}</h5>
      {snapshot.selectionSources && !snapshot[`${side}Bans`]?.some(Boolean) && !snapshot.banStates?.[side]?.includes("skipped")
        ? <p className="opponents-help">{t("Bans indisponibles pour ce camp.")}</p>
        : <ChampionList champions={snapshot[`${side}Bans`]} bans banStates={snapshot.banStates?.[side]} showPositions={!snapshot.selectionSources} />}
    </section>)}
  </div>;
}

export function SnapshotContext({ snapshot, importedAt }) {
  const date = new Date(importedAt || snapshot.importedAt);
  return <div className="opponents-snapshot-context">
    <p className="opponents-help">{snapshot.patch ? t("Patch {0}", [snapshot.patch]) : t("Patch non fourni")}{Number.isFinite(date.getTime()) && <> · <time dateTime={date.toISOString()}>{t("Importée le {0}", [new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(date)])}</time></>}</p>
    {snapshot.warnings?.length > 0 && <ul className="opponents-warnings">{snapshot.warnings.map((warning, index) => <li key={index}>{t(warning)}</li>)}</ul>}
    {!snapshot.selectionSources && <p className="opponents-help">{t("Les picks suivent l’affichage du drafter : ils ne confirment pas les rôles joués. Les bans manquants restent inconnus.")}</p>}
  </div>;
}

const matchCount = (count) => t(count === 1 ? "{0} partie rattachée" : "{0} parties rattachées", [count]);
const draftCount = (count) => t(count === 1 ? "{0} draft liée" : "{0} drafts liées", [count]);
const searchKey = (value = "") => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
const dateValue = (value) => { const date = new Date(value || NaN); return Number.isFinite(date.getTime()) ? date : null; };
function ReferenceDate({ value }) {
  const date = dateValue(value);
  return date ? <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium" }).format(date)}</time> : <span>{t("Date non renseignée")}</span>;
}
function ResultBadge({ match }) {
  const result = matchResult(match);
  return <span className="opponent-result" data-result={result === 1 ? "win" : result === 0 ? "loss" : "unknown"}>{t(result === 1 ? "Victoire" : result === 0 ? "Défaite" : "Résultat inconnu")}</span>;
}

function ScoutingPortrait({ champion }) {
  const [failed, setFailed] = useState(false);
  const id = canonicalChampion(champion);
  if (!id || failed) return <ChampionPortrait champion={champion} className="opponent-portrait-fallback" />;
  return <img src={assetProxyUrl(`https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${id}_0.jpg`)}
    className="opponent-loading-portrait" data-champion={id} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

function championTakeaway([leader, next], bans) {
  const name = championDisplayName(leader.champion);
  const { count, total } = leader;
  if (next?.count === count) {
    const other = championDisplayName(next.champion);
    if (count === total) {
      return t(bans ? "L’adversaire a banni {0} et {1} dans les {2} drafts où ses bans sont connus." : "L’adversaire a joué {0} et {1} dans les {2} compositions connues.", [name, other, total]);
    }
    return t(bans ? "Sur {0} drafts aux bans connus, l’adversaire a banni {1} et {2} {3} fois chacun." : "Sur {0} compositions connues, l’adversaire a joué {1} et {2} {3} fois chacun.", [total, name, other, count]);
  }
  if (count === total) {
    return t(bans ? "L’adversaire a banni {0} dans les {1} drafts où ses bans sont connus." : "L’adversaire a joué {0} dans les {1} compositions connues.", [name, total]);
  }
  return t(bans ? "L’adversaire a banni {0} dans {1} des {2} drafts aux bans connus." : "L’adversaire a joué {0} dans {1} des {2} compositions connues.", [name, count, total]);
}

function FrequencyList({ title, entries, coverage, total, onChampion, activeChampion, bans = false, draftOnly = false }) {
  const frequencyId = useId();
  // A single sighting belongs in the full list, not among the opponent's recurring choices.
  const first = draftOnly ? entries : entries.filter(({ count }) => count >= 2).slice(0, 2);
  const takeaway = !draftOnly && first.length > 0 ? championTakeaway(first, bans) : null;
  const remaining = entries.slice(first.length);
  const KindIcon = bans ? Ban : Swords;
  const renderEntries = (items, featured = false) => <ul className={featured ? "opponent-featured-champions" : "opponent-other-champions"}>{items.map(({ champion, count, total: denominator }) => {
    const countId = `${frequencyId}-${champion}`;
    const content = <>
      <span className="opponent-frequency-art" aria-hidden="true">
        {featured ? <ScoutingPortrait key={champion} champion={champion} /> : <ChampionPortrait champion={champion} />}
      </span>
      <span className="opponent-frequency-info">
        <span className="opponent-champion-name">{championDisplayName(champion)}</span>
        <strong id={countId}>{count} / {denominator}</strong>
        {featured && <meter aria-hidden="true" min={0} max={denominator} value={count} />}
        {onChampion && <ChevronRight size={16} aria-hidden="true" />}
      </span>
    </>;
    return <li key={champion}>{onChampion
      ? <button type="button" aria-label={t("Voir les parties avec {0}", [championDisplayName(champion)])} aria-describedby={countId} aria-pressed={activeChampion === champion} onClick={() => onChampion(champion)}>{content}</button>
      : <div className="opponents-frequency-static">{content}</div>}
    </li>;
  })}</ul>;
  let empty;
  if (!coverage) empty = bans ? "Aucun relevé de bans complet." : "Aucune composition confirmée.";
  else if (bans && !entries.length) empty = "Aucun ban utilisé.";
  else if (coverage !== 1) empty = bans ? "Aucun ban répété." : "Aucun champion joué deux fois.";
  return <section className="opponents-frequency" data-kind={bans ? "bans" : "picks"}>
    <h3><KindIcon size={20} aria-hidden="true" />{title}</h3>
    {takeaway && <p className="opponent-takeaway">{takeaway}</p>}
    {!takeaway && coverage > 0 && <p className="opponents-help">{t(total === 1 ? "1/1 partie documentée" : "{0}/{1} parties documentées", [coverage, total])}</p>}
    {first.length ? renderEntries(first, !draftOnly) : empty && <p className="opponents-frequency-empty">{t(empty)}</p>}
    {remaining.length > 0 && <details className="opponents-more-champions">
      <summary>{first.length ? t(remaining.length === 1 ? "Autre champion ({0})" : "Autres champions ({0})", [remaining.length]) : t(remaining.length === 1 ? "Voir le champion" : "Voir les {0} champions", [remaining.length])}<ChevronDown size={16} aria-hidden="true" /></summary>
      {renderEntries(remaining)}
    </details>}
  </section>;
}

function HistoryLineup({ champions, label, id }) {
  const names = champions.map(championDisplayName);
  return <span id={id} className="opponent-history-lineup" role="img" aria-label={`${label} · ${names.join(", ")}`}>
    {champions.map((champion, index) => <span key={champion} title={names[index]} aria-hidden="true">
      <ChampionPortrait champion={champion} />
    </span>)}
  </span>;
}

function MatchHistory({ observations, championFilter, onClearChampion, headingRef }) {
  const listId = useId();
  const [result, setResult] = useState("all");
  const [limit, setLimit] = useState(10);
  const filtered = observations.filter((match) => (result === "all" || String(matchResult(match)) === result) && (!championFilter || match.pickSource === championFilter.source && match.picks.includes(championFilter.champion)));
  return <section className="opponent-history">
    <h3 ref={headingRef} tabIndex={-1}>{t("Historique")}</h3>
    {championFilter && <div className="opponents-filter-status"><p role="status">{t(championFilter.source === "match" ? "{0} · champions joués" : "{0} · picks de draft", [championDisplayName(championFilter.champion)])}</p><Button type="button" variant="ghost" icon={X} onClick={() => { onClearChampion(); headingRef.current?.focus({ preventScroll: true }); headingRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" }); }}>{t("Tous les champions")}</Button></div>}
    <div className="opponent-history-filter"><SelectInput label={t("Résultat de notre équipe")} value={result} onChange={(value) => { setResult(value); setLimit(10); }}><option value="all">{t("Tous les résultats")}</option><option value="1">{t("Victoires")}</option><option value="0">{t("Défaites")}</option><option value="null">{t("Résultats inconnus")}</option></SelectInput><p role="status">{t(filtered.length === 1 ? "1 partie" : "{0} parties", [filtered.length])}</p></div>
    <ul className="opponent-match-list">{filtered.slice(0, limit).map((match) => <li key={match.id}>
      <a className="opponent-match-line" href={`/games?match=${encodeURIComponent(match.id)}`}>
        <ResultBadge match={match} />
        <strong>{match.label || match.gameId || t("Partie sans nom")}</strong>
        <ReferenceDate value={match.date} />
        <ArrowRight size={16} aria-hidden="true" />
      </a>
      <details className="opponent-match-composition">
        <summary aria-label={t("Composition adverse")} aria-describedby={match.pickSource === "match" ? `${listId}-picks-${match.id}` : undefined}>
          {match.pickSource === "match" && <HistoryLineup champions={match.picks} label={t("Champions joués")} id={`${listId}-picks-${match.id}`} />}
          <span>{t("Composition adverse")}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <p className="opponents-pick-source">{t(match.pickSource === "match" ? "Champions joués" : match.pickSource === "draft" ? "Picks de la draft liée · champions joués non confirmés" : "Champions de la partie incomplets")}</p>
        <ChampionList champions={match.picks} />
      </details>
    </li>)}</ul>
    {!filtered.length && <p className="opponent-empty-inline">{t(observations.length ? "Aucune partie ne correspond à ces filtres." : "Aucune partie rattachée à cet adversaire.")}</p>}
    {filtered.length > limit && <Button type="button" variant="ghost" onClick={() => setLimit((value) => value + 10)}>{t("Afficher plus de parties")}</Button>}
  </section>;
}

function GroupHistory({ groups, teamId }) {
  if (!groups.length) return null;
  return <details className="opponent-groups"><summary>{t("Groupes contre cet adversaire")}<span>{groups.length}</span></summary><ul>{groups.map((group) => <li key={group.id}>
    <div><h4>{group.name}</h4><p className="opponents-help">{t(group.matchIds.length === 1 ? "{0} partie dans ce groupe" : "{0} parties dans ce groupe", [group.matchIds.length])}</p></div>
    <a className="opponents-source" href={`/games?view=groups&archive=${encodeURIComponent(group.id)}&team=${encodeURIComponent(teamId)}`}>{t("Ouvrir le groupe")}<ArrowRight size={16} aria-hidden="true" /></a>
  </li>)}</ul></details>;
}

function DraftHistory({ observations }) {
  const listId = useId();
  const [selectedId, setSelectedId] = useState("");
  const [limit, setLimit] = useState(8);
  const titleRef = useRef(null);
  const reviewRef = useRef(null);
  const listRef = useRef(null);
  const pendingFocus = useRef(false);
  const selected = observations.find((match) => match.draft.id === selectedId);
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const target = selected ? titleRef.current : listRef.current;
    target?.focus({ preventScroll: true });
    (selected ? reviewRef.current : target)?.scrollIntoView({ block: "start", behavior: "instant" });
    pendingFocus.current = false;
  }, [selected]);
  if (selected) return <section ref={reviewRef} className="opponent-draft-review">
    <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => { pendingFocus.current = true; setSelectedId(""); }}>{t("Retour aux drafts")}</Button>
    <h3 ref={titleRef} tabIndex={-1}>{selected.label || selected.gameId || t("Partie sans nom")}</h3>
    <div className="opponent-draft-links"><SourceLink snapshot={selected.draft.snapshot} /><a className="opponents-source" href={`/games?match=${encodeURIComponent(selected.id)}`}>{t("Ouvrir la partie")}<ArrowRight size={16} aria-hidden="true" /></a></div>
    <DraftBoard snapshot={selected.draft.snapshot} allySide={selected.draft.allySide} />
  </section>;
  return <section className="opponent-draft-library">
    <h3 ref={listRef} tabIndex={-1}>{t("Drafts liées")}</h3>
    {observations.length ? <ul>{observations.slice(0, limit).map((match) => {
      const name = match.label || match.gameId || t("Partie sans nom");
      const enemySide = match.draft.allySide === "blue" ? "red" : "blue";
      const snapshot = match.draft.snapshot;
      const picks = completeDraftSlots(snapshot, enemySide, "pick") && snapshot[`${enemySide}Picks`];
      const lineupId = `${listId}-picks-${match.draft.id}`;
      return <li key={match.id}>
        <button type="button" className="opponent-draft-row" aria-label={t("Revoir la draft de {0}", [name])} aria-describedby={picks ? lineupId : undefined}
          onClick={() => { pendingFocus.current = true; setSelectedId(match.draft.id); }}>
          <strong>{name}</strong>
          <span className="opponent-draft-meta">{match.draft.gameNumber != null && <span>{t("Game {0}", [match.draft.gameNumber])}</span>}<ReferenceDate value={match.date} /></span>
          {picks && <HistoryLineup champions={picks} label={t("Picks adverses de la draft")} id={lineupId} />}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </li>;
    })}</ul> : <EmptyState icon={Swords} title={t("Aucune draft liée")} text={t("Ajoute un lien Drafter depuis une partie.")} />}
    {observations.length > limit && <Button type="button" variant="ghost" onClick={() => setLimit((value) => value + 8)}>{t("Afficher plus de drafts")}</Button>}
  </section>;
}

function OpponentRecord({ results }) {
  if (!results.games) return null;
  return <dl className="opponent-record">
    <dt>{t("Notre bilan")}</dt>
    <dd>
      {results.known ? <>
        <span className="opponent-wins">{t(results.wins > 1 ? "{0} victoires" : "{0} victoire", [results.wins])}</span>
        <span className="opponent-losses">{t(results.losses > 1 ? "{0} défaites" : "{0} défaite", [results.losses])}</span>
      </> : "—"}
      {results.unknown > 0 && <small>{t(results.unknown === 1 ? "1 résultat inconnu" : "{0} résultats inconnus", [results.unknown])}</small>}
      <svg className="opponent-record-bar" aria-hidden="true" focusable="false" viewBox={`0 0 ${results.games} 8`} preserveAspectRatio="none">
        <rect className="opponent-record-wins" width={results.wins} height="8" />
        <rect className="opponent-record-losses" x={results.wins} width={results.losses} height="8" />
        <rect className="opponent-record-unknown" x={results.known} width={results.unknown} height="8" />
      </svg>
    </dd>
  </dl>;
}

function LatestOpponentMatch({ match }) {
  return <a className="opponent-last-reference" href={`/games?match=${encodeURIComponent(match.id)}`}>
    <span className="opponent-last-game">
      <span>{t("Dernière partie")}</span>
      <strong>{match.label || match.gameId || t("Partie sans nom")}</strong>
    </span>
    {match.pickSource === "match" && <span className="opponent-last-lineup">
      <span>{t("Composition adverse")}</span>
      <HistoryLineup champions={match.picks} label={t("Champions joués")} />
    </span>}
    <span className="opponent-last-result"><ResultBadge match={match} /><ReferenceDate value={match.date} /></span>
    <ArrowRight size={18} aria-hidden="true" />
  </a>;
}

function OpponentDossier({ opponent, model, groups, teamId, headingRef, panel, onPanel }) {
  const id = useId();
  const [championFilter, setChampionFilter] = useState(null);
  const historyHeadingRef = useRef(null);
  const panelRef = useRef(null);
  const pendingPanelFocus = useRef(false);
  const openGames = () => { setChampionFilter(null); pendingPanelFocus.current = true; onPanel("games"); };
  const filterChampion = (champion, source) => { setChampionFilter({ champion, source }); pendingPanelFocus.current = true; onPanel("games"); };
  useLayoutEffect(() => {
    if (!pendingPanelFocus.current) return;
    const target = panel === "games" && championFilter ? historyHeadingRef.current : panelRef.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start", behavior: "instant" });
    pendingPanelFocus.current = false;
  }, [panel, championFilter]);
  const results = resultSummary(model.observations);
  const drafts = model.observations.filter((match) => match.draft);
  const latest = model.observations.find((match) => dateValue(match.date));
  return <Surface className="opponents-dossier">
    <header className="opponent-dossier-heading">
      <h2 ref={headingRef} tabIndex={-1}>{opponent.name}</h2>
      <OpponentRecord results={results} />
    </header>
    <TabNav idPrefix={id} panelId={`${id}-panel`} label={t("Contenu de la fiche adverse")} className="opponent-dossier-tabs" activeId={panel} onChange={onPanel} items={[{ id: "overview", label: "À retenir" }, { id: "games", label: "Parties", meta: model.total }, { id: "drafts", label: "Drafts", meta: drafts.length }]} />
    <div ref={panelRef} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${panel}`} tabIndex={0} className="opponent-dossier-panel">
      {panel === "overview" && <>
        {model.total ? <>
          <div className="opponents-frequencies">
            <FrequencyList title={t("Champions joués")} entries={model.playedPicks} coverage={model.coverage.played} total={model.total} onChampion={(champion) => filterChampion(champion, "match")} activeChampion={championFilter?.source === "match" ? championFilter.champion : ""} />
            <FrequencyList title={t("Bans adverses")} entries={model.bans} coverage={model.coverage.bans} total={model.total} bans />
          </div>
          {latest && <LatestOpponentMatch match={latest} />}
        </> : <div className="opponent-empty-dossier"><EmptyState icon={Swords} title={t("Aucune partie liée")} text={t("Sélectionne cet adversaire depuis une partie.")} /><a className="opponents-source" href="/games">{t("Ouvrir les parties")}<ArrowRight size={16} aria-hidden="true" /></a>{groups.length > 0 && <Button type="button" variant="ghost" onClick={openGames}>{t("Voir les groupes rattachés")}</Button>}</div>}
        {opponent.notes && <details className="opponent-footnote"><summary><FileText size={17} aria-hidden="true" />{t("Notes du staff")}<ChevronDown size={16} aria-hidden="true" /></summary><p className="opponents-notes">{opponent.notes}</p></details>}
        {model.coverage.draft > 0 && <details className="opponent-footnote">
          <summary>{t("Picks non confirmés")}<ChevronDown size={16} aria-hidden="true" /></summary>
          <FrequencyList title={t("Picks de draft")} entries={model.draftPicks} coverage={model.coverage.draft} total={model.total} draftOnly onChampion={(champion) => filterChampion(champion, "draft")} activeChampion={championFilter?.source === "draft" ? championFilter.champion : ""} />
        </details>}
        {model.total > 0 && <details className="opponent-footnote"><summary>{t("Sources")}<ChevronDown size={16} aria-hidden="true" /></summary>
          <dl className="opponent-source-counts">
            <div><dt>{t("Parties avec composition connue")}</dt><dd>{model.coverage.played}/{model.total}</dd></div>
            <div><dt>{t("Parties avec bans connus")}</dt><dd>{model.coverage.bans}/{model.total}</dd></div>
          </dl>
          <p>{t("Chaque partie compte une fois. Les deux champions les plus fréquents apparaissent dès deux observations. Les égalités sont triées par nom.")}</p>
          <p>{t("Seules comptent les compositions complètes et les drafts dont les cinq bans adverses sont renseignés ou passés.")}</p>
          <p>{t("Si la date de jeu manque, la date d’import est utilisée.")}</p>
        </details>}
      </>}
      {panel === "games" && <><MatchHistory observations={model.observations} championFilter={championFilter} onClearChampion={() => setChampionFilter(null)} headingRef={historyHeadingRef} /><GroupHistory groups={groups} teamId={teamId} /></>}
      {panel === "drafts" && <DraftHistory observations={drafts} />}
    </div>
  </Surface>;
}

const directoryPageSize = 12;

function TeamOpponents({ teamId, userId = "", opponentId = "", refreshRevision = 0, onCountChange, onOpponentChange }) {
  const id = useId();
  // A collection already read in this session shows at once; the read below
  // refreshes it in the background.
  const [cached] = useState(() => peekDraftHistory(teamId, userId));
  const [collection, setCollection] = useState(() => ({ opponents: [], opponentMatches: [], opponentGroups: [], drafts: [], canEdit: false, ...cached }));
  const [loadState, setLoadState] = useState(cached ? "ready" : "loading");
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState(opponentId);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [panel, setPanel] = useState("overview");
  const [directoryLimit, setDirectoryLimit] = useState(directoryPageSize);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const requests = useRef(new Set());
  const mutationRef = useRef(false);
  const readRequest = useRef(null);
  const hasCollection = useRef(Boolean(cached));
  const mounted = useRef(true);
  const pendingFocus = useRef(null);
  const dossierHeading = useRef(null);
  const dossierTop = useRef(null);
  const directoryHeading = useRef(null);
  const directoryRows = useRef(new Map());
  const createButton = useRef(null);

  useEffect(() => {
    mounted.current = true;
    const pending = requests.current;
    return () => { mounted.current = false; for (const request of pending) request.abort(); pending.clear(); };
  }, []);
  useEffect(() => {
    let disposed = false;
    const load = () => {
      // One read at a time; creation owns the collection until it finishes.
      if (disposed || mutationRef.current || readRequest.current) return;
      const controller = new AbortController();
      readRequest.current = controller;
      if (!hasCollection.current) setLoadState("loading");
      setLoadError("");
      fetchDraftHistory(teamId, userId, controller.signal)
        .then((result) => { if (!disposed && !controller.signal.aborted) {
          hasCollection.current = true;
          setCollection({ opponents: [], opponentMatches: [], opponentGroups: [], drafts: [], ...result });
          setSelectedId((current) => result.opponents.some((item) => item.id === current) ? current : "");
          setLoadState("ready");
        } })
        .catch((error) => { if (!disposed && !controller.signal.aborted) {
          if (error.status === 401 || error.status === 403) {
            forgetDraftHistory(teamId, userId);
            hasCollection.current = false;
            setCollection({ opponents: [], opponentMatches: [], opponentGroups: [], drafts: [], canEdit: false });
            setSelectedId("");
          }
          setLoadError(error.message || t("Impossible de charger les adversaires."));
          setLoadState(hasCollection.current ? "ready" : "error");
        } })
        .finally(() => { if (readRequest.current === controller) readRequest.current = null; });
    };
    const doc = typeof document === "undefined" ? null : document;
    const win = typeof window === "undefined" ? null : window;
    const loadVisible = () => { if (doc?.visibilityState !== "hidden") load(); };
    load();
    // Remote edits are checked only while this workspace is open and visible.
    const timer = globalThis.setInterval(loadVisible, 30_000);
    doc?.addEventListener?.("visibilitychange", loadVisible);
    win?.addEventListener?.("focus", loadVisible);
    win?.addEventListener?.("online", loadVisible);
    return () => {
      disposed = true;
      readRequest.current?.abort();
      readRequest.current = null;
      globalThis.clearInterval(timer);
      doc?.removeEventListener?.("visibilitychange", loadVisible);
      win?.removeEventListener?.("focus", loadVisible);
      win?.removeEventListener?.("online", loadVisible);
    };
  }, [teamId, userId, reload, refreshRevision]);

  useEffect(() => {
    // Keep the known badge while the first read is running.
    if (loadState !== "loading") onCountChange?.(loadState === "ready" ? collection.opponents.length : null);
  }, [onCountChange, loadState, collection.opponents.length]);
  useEffect(() => {
    if (loadState === "ready" && hasCollection.current) rememberDraftHistory(teamId, userId, collection);
  }, [teamId, userId, loadState, collection]);

  const dossiers = useMemo(() => {
    const bucket = (rows) => { const groups = new Map(); for (const row of rows) { if (!groups.has(row.opponentId)) groups.set(row.opponentId, []); groups.get(row.opponentId).push(row); } return groups; };
    const matches = bucket(collection.opponentMatches), drafts = bucket(collection.drafts), groups = bucket(collection.opponentGroups);
    return collection.opponents.map((opponent) => ({ opponent, model: buildOpponentObservations(opponent.id, matches.get(opponent.id), drafts.get(opponent.id)), groups: groups.get(opponent.id) || [] }));
  }, [collection]);
  const selected = dossiers.find(({ opponent }) => opponent.id === selectedId);
  const words = searchKey(search).split(/\s+/);
  const filtered = dossiers.filter(({ opponent }) => words.every((word) => searchKey(opponent.name).includes(word))).sort((a, b) => {
    if (sort === "name") return a.opponent.name.localeCompare(b.opponent.name, getLocale());
    if (sort === "games") return b.model.total - a.model.total || a.opponent.name.localeCompare(b.opponent.name, getLocale());
    return (Date.parse(b.model.observations[0]?.date) || 0) - (Date.parse(a.model.observations[0]?.date) || 0) || a.opponent.name.localeCompare(b.opponent.name, getLocale());
  });
  const visibleOpponents = filtered.slice(0, directoryLimit);
  const canEdit = loadState === "ready" && collection.canEdit;

  const linkedOpponent = useRef(opponentId);
  useEffect(() => {
    if (linkedOpponent.current === opponentId) return;
    linkedOpponent.current = opponentId;
    if (selectedId === opponentId) return;
    pendingFocus.current = opponentId ? "dossier" : selectedId || "directory";
    setSelectedId(opponentId);
    setPanel("overview");
    setNotice("");
  }, [opponentId, selectedId]);

  useLayoutEffect(() => {
    const destination = pendingFocus.current;
    if (loadState !== "ready" || !destination) return;
    if (destination !== "dossier" && selected) return;
    const row = directoryRows.current.get(destination);
    const target = selected ? dossierHeading.current : row || directoryHeading.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    (selected ? dossierTop.current : target)?.scrollIntoView({ block: "start", behavior: "instant" });
    pendingFocus.current = null;
  });
  const selectOpponent = (opponent) => {
    pendingFocus.current = "dossier";
    setSelectedId(opponent);
    setPanel("overview");
    setNotice("");
    onOpponentChange?.(opponent);
  };
  const backToDirectory = () => {
    pendingFocus.current = selectedId;
    setSelectedId("");
    setNotice("");
    onOpponentChange?.("");
  };
  const changeSearch = (value) => { setDirectoryLimit(directoryPageSize); setSearch(value); };
  const changeSort = (value) => { setDirectoryLimit(directoryPageSize); setSort(value); };
  const refresh = () => { pendingFocus.current = selected ? "dossier" : "directory"; setNotice(""); setReload((value) => value + 1); };

  async function createOpponent(event) {
    event.preventDefault();
    if (!canEdit || !name.trim() || mutationRef.current) return;
    mutationRef.current = true;
    readRequest.current?.abort();
    const controller = new AbortController(); requests.current.add(controller);
    setCreating(true); setCreateError(""); setNotice("");
    try {
      const { opponent } = await apiFetch("opponents-drafts", { method: "POST", body: JSON.stringify({ action: "create-opponent", teamId, name: name.trim(), notes: notes.trim() }), signal: controller.signal });
      if (!mounted.current || controller.signal.aborted) return;
      setCollection((current) => ({ ...current, opponents: [...current.opponents.filter((item) => item.id !== opponent.id), opponent] }));
      selectOpponent(opponent.id); setCreateOpen(false); setName(""); setNotes("");
      setNotice(t("Fiche adversaire créée."));
    } catch (error) { if (mounted.current && !controller.signal.aborted) setCreateError(error.message || t("Impossible de créer cet adversaire.")); }
    finally { requests.current.delete(controller); mutationRef.current = false; if (mounted.current) { setCreating(false); setReload((value) => value + 1); } }
  }

  return <div className="opponent-browser">
    <div role="status" aria-live="polite" aria-atomic="true" className={notice ? "opponents-notice" : "sr-only"}>{notice && <Check size={18} aria-hidden="true" />}{notice}</div>
    {loadError && loadState === "ready" && <Surface><p role="alert">{t("Les données n’ont pas pu être actualisées")} · {t(loadError)}</p><Button type="button" variant="ghost" icon={RefreshCw} onClick={refresh}>{t("Réessayer")}</Button></Surface>}
    {loadState === "loading" ? <Surface><p role="status">{t("Chargement des adversaires…")}</p><SkeletonRows count={3} /></Surface> : loadState === "error" ? <Surface><p role="alert">{t(loadError)}</p><Button type="button" variant="ghost" icon={RefreshCw} onClick={refresh}>{t("Réessayer")}</Button></Surface> : <>
      <div className="opponent-library">
      {!selected && <Surface className="opponents-directory">
        <header className="opponent-index-heading">
          <h2 ref={directoryHeading} tabIndex={-1}>{t(collection.opponents.length ? "Choisis un adversaire" : "Équipes adverses")}</h2>
          {collection.opponents.length > 0 && <p className="opponent-index-intro">{t("Sa fiche montre quels champions il joue et bannit contre ton équipe.")}</p>}
        </header>
        {collection.opponents.length ? <>
          <div className="opponent-index-filters">
            <TextInput label={t("Rechercher")} aria-label={t("Rechercher une équipe")} type="search" icon={Search} value={search} onChange={changeSearch} placeholder={t("Nom")} disabled={creating} />
            <SelectInput label={t("Tri des équipes")} value={sort} onChange={changeSort} disabled={creating}>
              <option value="recent" title={t("Parties les plus récentes")}>{t("Date")}</option>
              <option value="name" title={t("Nom de l’équipe")}>{t("Nom")}</option>
              <option value="games" title={t("Nombre de parties")}>{t("Parties")}</option>
            </SelectInput>
          </div>
          {search && <div className="opponent-index-search-status">
            <p role="status">{t(filtered.length === 1 ? "1 équipe trouvée sur {1}" : "{0} équipes trouvées sur {1}", [filtered.length, collection.opponents.length])}</p>
            <Button type="button" variant="ghost" onClick={() => changeSearch("")}>{t("Effacer la recherche")}</Button>
          </div>}
          {filtered.length ? <>
            <div className="opponent-index-columns" aria-hidden="true">
              <span>{t("Équipe adverse")}</span><span>{t("Parties")}</span><span>{t("Drafts")}</span><span>{t("Dernière partie")}</span>
            </div>
            <ul className="opponent-index-rows">
              {visibleOpponents.map(({ opponent, model }) => {
                const latest = model.observations[0]?.date;
                const drafts = model.observations.filter((match) => match.draft).length;
                const detailId = `${id}-opponent-${opponent.id}-details`;
                return <li key={opponent.id}>
                  <button type="button" className="opponent-index-row" disabled={creating}
                    ref={(node) => { if (node) directoryRows.current.set(opponent.id, node); else directoryRows.current.delete(opponent.id); }}
                    aria-label={opponent.name} aria-describedby={detailId} onClick={() => selectOpponent(opponent.id)}>
                    <strong>{opponent.name}</strong>
                    <span className="opponent-index-number" aria-hidden="true">{model.total}</span>
                    <span className="opponent-index-number" aria-hidden="true">{drafts}</span>
                    <span className="opponent-index-mobile-counts" aria-hidden="true">{t(model.total === 1 ? "{0} partie" : "{0} parties", [model.total])} · {t(drafts === 1 ? "{0} draft" : "{0} drafts", [drafts])}</span>
                    <span className="opponent-index-date" aria-hidden="true">{dateValue(latest) ? <ReferenceDate value={latest} /> : "—"}</span>
                    <span className="opponent-index-open" aria-hidden="true">{t("Voir la fiche")}<ChevronRight size={16} /></span>
                  </button>
                  <span hidden id={detailId}>{t("Voir la fiche")} · {matchCount(model.total)} · {draftCount(drafts)} · {t("Dernière partie")} · <ReferenceDate value={latest} /></span>
                </li>;
              })}
            </ul>
            {filtered.length > directoryPageSize && <div className="opponent-index-pagination">
              <p role="status">{t("{0} équipes affichées sur {1}", [visibleOpponents.length, filtered.length])}</p>
              {directoryLimit < filtered.length && <Button type="button" variant="ghost" onClick={() => { pendingFocus.current = filtered[directoryLimit].opponent.id; setDirectoryLimit((current) => current + directoryPageSize); }}>{t("Afficher plus d’équipes")}</Button>}
            </div>}
          </> : <EmptyState icon={Search} title={t("Aucune équipe trouvée")} text={t("Essaie un autre nom ou efface la recherche.")} />}
        </> : <EmptyState icon={Shield} title={t("Aucune équipe adverse")} text={t(canEdit ? "Crée une fiche pour regrouper les parties d’un adversaire." : "Lecture seule : le staff peut créer les fiches adversaires.")} />}
        {canEdit && <Button type="button" ref={createButton} icon={Plus} variant="ghost" className="opponent-index-create" disabled={creating}
          aria-expanded={createOpen} aria-controls={createOpen ? `${id}-create` : undefined} onClick={() => setCreateOpen((open) => !open)}>{t("Ajouter un adversaire")}</Button>}
        {canEdit && createOpen && <form id={`${id}-create`} className="opponents-create" onSubmit={createOpponent}>
          <h3>{t("Nouvelle fiche adverse")}</h3>
          <TextInput label={t("Nom de l’adversaire")} value={name} onChange={setName} maxLength={80} required disabled={creating} autoComplete="off" autoFocus />
          <TextAreaInput label={t("Notes du staff (facultatif)")} value={notes} onChange={setNotes} maxLength={2000} rows={3} disabled={creating} />
          {createError && <p className="opponents-error" role="alert">{t(createError)}</p>}
          <div className="opponent-form-actions"><Button type="submit" icon={creating ? Loader2 : Plus} disabled={creating || !name.trim()}>{t(creating ? "Création…" : "Créer la fiche")}</Button><Button type="button" variant="ghost" disabled={creating} onClick={() => { setCreateOpen(false); createButton.current?.focus(); }}>{t("Annuler")}</Button></div>
        </form>}
        {!canEdit && collection.opponents.length > 0 && <p className="opponents-help">{t("Lecture seule : le staff peut créer les fiches adversaires.")}</p>}
      </Surface>}
      {selected && <div className="opponents-dossier-wrap"><div ref={dossierTop} className="opponent-browser-toolbar"><Button type="button" variant="ghost" icon={ArrowLeft} onClick={backToDirectory}>{t("Toutes les équipes")}</Button></div><OpponentDossier key={selectedId} opponent={selected.opponent} model={selected.model} groups={selected.groups} teamId={teamId} headingRef={dossierHeading} panel={panel} onPanel={setPanel} /></div>}
      </div>
    </>}
  </div>;
}

export function OpponentsWorkspace({ selectedTeamId, user, embedded = false, title, opponentId = "", refreshRevision = 0, onCountChange, onOpponentChange }) {
  useLanguage();
  return <div className="opponents-workspace">
    {!embedded && <PageHeader title={title || t("Adversaires")} subtitle={t("Prépare les prochaines rencontres à partir des parties de tes adversaires.")} />}
    {selectedTeamId ? <TeamOpponents key={`${selectedTeamId}:${user?.id || ""}`} teamId={selectedTeamId} userId={user?.id || ""} opponentId={opponentId} refreshRevision={refreshRevision} onCountChange={onCountChange} onOpponentChange={onOpponentChange} /> : <Surface><EmptyState icon={Shield} title={t("Choisis une équipe")} text={t("Les fiches adversaires et leurs parties appartiennent à l’équipe sélectionnée.")} /></Surface>}
  </div>;
}

export default OpponentsWorkspace;
