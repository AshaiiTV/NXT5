import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, X } from "lucide-react";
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

const countLabel = (count) => t(count === 1 ? "{0} partie" : "{0} parties", [count]);

function PlayerGames({ profile, wide, pageSize, teamId, memberships, onOpenGroup, headingRef, onBack }) {
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.ceil(profile.games.length / pageSize);
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * pageSize;
  const headingId = useId();
  const games = profile.games.slice(start, start + pageSize).map(({ match, role, champion }) => ({
    ...match, playerRole: role, playerChampion: champion,
  }));
  return <section className="opponent-player-detail" aria-labelledby={headingId}>
    {!wide && <Button type="button" variant="ghost" icon={ArrowLeft} onClick={onBack}>{t("Retour aux profils")}</Button>}
    <div className="flex items-center justify-between gap-3">
      <h3 id={headingId} ref={headingRef} tabIndex={-1}>{profile.name}</h3>
      {wide && <button type="button" className="ig-icon-button" aria-label={t("Fermer")} title={t("Fermer")} onClick={onBack}>
        <X size={16} aria-hidden="true" />
      </button>}
    </div>
    <p className="opponent-player-caption">{countLabel(profile.games.length)}{profile.roles.length > 0 && " · " + profile.roles.map(role => t(roleLabel(role))).join(" / ")}</p>
    <GroupedGameList matches={games} memberships={memberships} onOpenGroup={onOpenGroup} className="opponent-match-list"
      renderGame={(match, otherGroupLinks) => <li key={match.id}>
        <a className="opponent-meeting-row" href={`/games?match=${encodeURIComponent(match.id)}${teamId ? '&team=' + encodeURIComponent(teamId) : ''}`}>
          <strong className="opponent-meeting-name">{match.label || match.gameId || t("Partie sans nom")}</strong>
          <span className="opponent-meeting-date"><ReferenceDate value={match.date} source={match.dateSource} withTime /></span>
          <span className="opponent-meeting-result"><ResultBadge match={match} /></span>
          <span className="opponent-meeting-lineup"><span className="opponent-player-game-champion">{match.playerChampion && <span aria-hidden="true"><ChampionPortrait champion={match.playerChampion} className="opponent-player-portrait" /></span>}
            <span>{match.playerChampion ? championDisplayName(match.playerChampion) : t("Champion inconnu")}{match.playerRole && <small>{t(roleLabel(match.playerRole))}</small>}</span></span></span>
          <ChevronRight size={16} aria-hidden="true" />
        </a>{otherGroupLinks}
      </li>} />
    <HistoryPagination page={page} pageCount={pageCount} onPageChange={setPage} />
  </section>;
}

export function OpponentPlayerProfiles({ observations = [], teamId, memberships, onOpenGroup, wide = false, pageSize = historyPageSize }) {
  useLanguage();
  const profiles = useMemo(() => opponentPlayerProfiles(observations), [observations]);
  const [activeKey, setActiveKey] = useState("");
  const [profilePage, setProfilePage] = useState(1);
  const headingId = useId();
  const headingRef = useRef(null);
  const directoryHeading = useRef(null);
  const buttons = useRef(new Map());
  const previousKey = useRef("");
  const active = profiles.find(profile => profile.key === activeKey);
  const currentKey = active?.key || "";
  useLayoutEffect(() => {
    if (currentKey === previousKey.current) return;
    const target = currentKey ? headingRef.current : buttons.current.get(previousKey.current) || directoryHeading.current;
    previousKey.current = currentKey;
    target?.focus?.();
  }, [currentKey]);
  const pageCount = Math.max(1, Math.ceil(profiles.length / pageSize));
  const page = Math.min(profilePage, pageCount);
  const start = (page - 1) * pageSize;

  function backToProfiles() {
    const index = profiles.indexOf(active);
    if (index >= 0) setProfilePage(Math.floor(index / pageSize) + 1);
    setActiveKey("");
  }

  return <div className="opponent-players" data-wide={wide || undefined} data-split={wide && active ? true : undefined}>
    {(wide || !active) && <section className="opponent-player-directory" aria-labelledby={headingId}>
      <h3 id={headingId} ref={directoryHeading} tabIndex={-1}>{t("Profils des joueurs")}</h3>
      {profiles.length ? <>
        <div className="opponent-player-labels" aria-hidden="true"><span>{t("Joueur")}</span><span>{t("Champions joués")}</span><span>{t("Dernière partie")}</span></div>
        <ul className="opponent-player-list">{profiles.slice(start, start + pageSize).map(profile => <li key={profile.key}>
          <button type="button" className="opponent-player-row" aria-current={profile.key === currentKey ? "true" : undefined}
            ref={node => { if (node) buttons.current.set(profile.key, node); else buttons.current.delete(profile.key); }}
            onClick={() => setActiveKey(profile.key)}>
            <span className="opponent-player-identity">{profile.roles[0] && <span aria-hidden="true"><RoleIcon role={profile.roles[0]} lightweight className="opponent-player-role-icon" /></span>}
              <span><strong>{profile.name}</strong><small>{profile.roles.length ? profile.roles.map(role => t(roleLabel(role))).join(" / ") : t("Rôle non renseigné")}</small></span></span>
            <span className="opponent-player-portraits">{profile.champions.slice(0, wide ? 5 : 3).map(champion => <ChampionPortrait key={champion} champion={champion} alt={championDisplayName(champion)} className="opponent-player-portrait" />)}{!profile.champions.length && <small>{t("Champion inconnu")}</small>}</span>
            <span className="opponent-player-last"><small>{countLabel(profile.games.length)}</small><ReferenceDate value={profile.lastDate} /></span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>)}</ul>
        <HistoryPagination page={page} pageCount={pageCount} onPageChange={setProfilePage} />
      </> : <p className="opponent-empty-inline">{t("Aucun joueur adverse identifié dans les parties de cette équipe.")}</p>}
    </section>}
    {active && <PlayerGames key={active.key} profile={active} wide={wide} pageSize={pageSize} teamId={teamId} memberships={memberships}
      onOpenGroup={onOpenGroup} headingRef={headingRef} onBack={backToProfiles} />}
  </div>;
}
