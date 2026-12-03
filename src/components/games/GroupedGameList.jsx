import React, { useId } from "react";
import { ChevronRight, Folder } from "lucide-react";
import { t } from "../../i18n/translate.js";
import "./imported-games.css";

function groupVisibleGames(matches, memberships) {
  const sections = [];
  const membershipsInOrder = matches.map((match) => memberships?.get(match.id) || []);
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

function GroupAction({ archive, anchor, onOpenGroup, children }) {
  const props = { className: "ig-group-link", "aria-label": t("Infos du groupe {0}", [archive.name]),
    "data-group-id": archive.id, "data-history-group-id": archive.id, "data-group-anchor": anchor };
  return onOpenGroup
    ? <button type="button" {...props} onClick={(event) => onOpenGroup(archive.id, event.currentTarget)}>{children}</button>
    : <a {...props} href={`/games?view=groups&archive=${encodeURIComponent(archive.id)}&team=${encodeURIComponent(archive.team_id)}`}>{children}</a>;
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
      <GroupAction archive={archive} anchor={matches[0].id} onOpenGroup={onOpenGroup}>
        <span className="ig-group-full-label">{t("Infos du groupe")}</span><span className="ig-group-short-label">{t("Infos")}</span><ChevronRight size={16} aria-hidden="true" />
      </GroupAction>
    </div>
    <ul className="ig-list ig-group-games" aria-labelledby={titleId}>{matches.map((match) => renderGame(match, group))}</ul>
  </li>;
}

export function GroupedGameList({ matches, memberships, onOpenGroup, renderGame, className = "ig-list" }) {
  function renderRow(match, frameGroup) {
    const others = memberships?.get(match.id)?.filter((group) => group !== frameGroup) || [];
    const links = others.length > 0 && <div className="ig-other-groups">
      <span>{t(others.length === 1 ? "Autre groupe" : "Autres groupes")}</span>
      {others.map(({ archive }) => <GroupAction key={archive.id} archive={archive} anchor={match.id} onOpenGroup={onOpenGroup}>
        {archive.name}<ChevronRight size={14} aria-hidden="true" />
      </GroupAction>)}
    </div>;
    return renderGame(match, links);
  }
  return <ul className={className}>{groupVisibleGames(matches, memberships).map(({ group, matches: section }) => group
    ? <GroupFrame key={section[0].id} group={group} matches={section} renderGame={renderRow} onOpenGroup={onOpenGroup} />
    : renderRow(section[0]))}</ul>;
}
