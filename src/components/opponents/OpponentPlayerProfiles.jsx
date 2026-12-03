import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { championDisplayName } from "../../../shared/champions.js";
import { t } from "../../i18n/translate.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { roleLabel } from "../../pages/workspace/shell-shared.jsx";
import { ChampionPortrait } from "../../pages/workspace/workspace-shared.jsx";
import { opponentPlayerProfiles } from "../../utils/opponent-players.js";
import { RoleIcon } from "../brand/BrandAssets.jsx";
import { Button } from "../ui/Core.jsx";
import { GroupedGameList } from "../games/GroupedGameList.jsx";
import HistoryPagination, { historyPageSize } from "./HistoryPagination.jsx";
import { ReferenceDate, ResultBadge } from "./MeetingMeta.jsx";
import "./opponent-player-profiles.css";

export function OpponentPlayerProfiles({ observations = [], teamId, memberships, onOpenGroup }) {
  useLanguage();
  const profiles = useMemo(() => opponentPlayerProfiles(observations), [observations]);
  const [activeKey, setActiveKey] = useState("");
  const [profilePage, setProfilePage] = useState(1);
  const [gamesPage, setGamesPage] = useState(1);
  const id = useId();
  const headingRef = useRef(null);
  const buttons = useRef(new Map());
  const previousKey = useRef("");
  const active = profiles.find(profile => profile.key === activeKey);
  const currentKey = active?.key || "";
  useLayoutEffect(() => {
    if (currentKey === previousKey.current) return;
    const target = currentKey ? headingRef.current : buttons.current.get(previousKey.current);
    previousKey.current = currentKey;
    target?.focus?.();
  }, [currentKey]);
  const rows = active ? active.games : profiles;
  const pageCount = Math.max(1, Math.ceil(rows.length / historyPageSize));
  const page = Math.min(active ? gamesPage : profilePage, pageCount);
  const pageRows = rows.slice((page - 1) * historyPageSize, page * historyPageSize);
  const countLabel = (count) => t(count === 1 ? "{0} partie" : "{0} parties", [count]);

  return <section className="opponent-players" aria-labelledby={id}>
    {active && <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => setActiveKey("")}>{t("Retour aux profils")}</Button>}
    <h3 id={id} ref={headingRef} tabIndex={-1}>{active ? active.name : t("Profils des joueurs")}</h3>
    {active ? <>
      <p className="opponent-player-caption">{countLabel(active.games.length)}{active.roles.length > 0 && ' · ' + active.roles.map(role => t(roleLabel(role))).join(' / ')}</p>
      <GroupedGameList matches={pageRows.map(({ match, role, champion }) => ({ ...match, playerRole: role, playerChampion: champion }))}
        memberships={memberships} onOpenGroup={onOpenGroup} className="opponent-match-list" renderGame={(match, otherGroupLinks) => <li key={match.id}>
        <a className="opponent-meeting-row" href={`/games?match=${encodeURIComponent(match.id)}${teamId ? '&team=' + encodeURIComponent(teamId) : ''}`}>
          <strong className="opponent-meeting-name">{match.label || match.gameId || t("Partie sans nom")}</strong>
          <span className="opponent-meeting-date"><ReferenceDate value={match.date} source={match.dateSource} withTime /></span>
          <span className="opponent-meeting-result"><ResultBadge match={match} /></span>
          <span className="opponent-meeting-lineup"><span className="opponent-player-game-champion">{match.playerChampion && <span aria-hidden="true"><ChampionPortrait champion={match.playerChampion} className="opponent-player-portrait" /></span>}
            <span>{match.playerChampion ? championDisplayName(match.playerChampion) : t("Champion inconnu")}{match.playerRole && <small>{t(roleLabel(match.playerRole))}</small>}</span></span></span>
          <ChevronRight size={16} aria-hidden="true" />
        </a>{otherGroupLinks}
      </li>} />
    </> : profiles.length ? <>
      <div className="opponent-player-labels" aria-hidden="true"><span>{t("Joueur")}</span><span>{t("Champions joués")}</span><span>{t("Dernière partie")}</span></div>
      <ul className="opponent-player-list">{pageRows.map(profile => <li key={profile.key}>
        <button type="button" className="opponent-player-row" ref={node => { if (node) buttons.current.set(profile.key, node); else buttons.current.delete(profile.key); }}
          onClick={() => { setGamesPage(1); setActiveKey(profile.key); }}>
          <span className="opponent-player-identity">{profile.roles[0] && <span aria-hidden="true"><RoleIcon role={profile.roles[0]} lightweight className="opponent-player-role-icon" /></span>}
            <span><strong>{profile.name}</strong><small>{profile.roles.length ? profile.roles.map(role => t(roleLabel(role))).join(" / ") : t("Rôle non renseigné")}</small></span></span>
          <span className="opponent-player-portraits">{profile.champions.slice(0, 3).map(champion => <ChampionPortrait key={champion} champion={champion} alt={championDisplayName(champion)} className="opponent-player-portrait" />)}{!profile.champions.length && <small>{t("Champion inconnu")}</small>}</span>
          <span className="opponent-player-last"><small>{countLabel(profile.games.length)}</small><ReferenceDate value={profile.lastDate} /></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </li>)}</ul>
    </> : <p className="opponent-empty-inline">{t("Aucun joueur adverse identifié dans les parties de cette équipe.")}</p>}
    <HistoryPagination page={page} pageCount={pageCount} onPageChange={active ? setGamesPage : setProfilePage} />
  </section>;
}
