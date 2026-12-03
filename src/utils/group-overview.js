import { resultSummary } from "./statistics.js";
import { matchPlayedTimestamp } from "./trends.js";

export function groupRecord(matches) {
  const { games: total, wins, losses, unknown, known } = resultSummary(matches);
  let outcome;
  if (!total) outcome = "empty";
  else if (!known) outcome = "unknown";
  else if (unknown) outcome = "partial";
  else if (wins === losses) outcome = "tie";
  else outcome = wins > losses ? "win" : "loss";
  return { total, wins, losses, unknown, outcome };
}

// The persisted opponent link identifies a team. matches.opponent is the editable game title.
export function linkedGroupOpponent(row) {
  return row?.opponent_id && row.opponent_name?.trim()
    ? { id: row.opponent_id, name: row.opponent_name.trim() }
    : null;
}

function uniqueMatchIds(archive) {
  return new Set((Array.isArray(archive.match_ids) ? archive.match_ids : []).filter(id => typeof id === "string" && id.trim()));
}

// Frame the most specific group when a game also belongs to a larger collection.
export function groupMembershipsByMatch(archives, matches) {
  const memberships = new Map();
  if (!archives?.length) return memberships;
  const teamsByMatch = new Map(matches.map((match) => [match.id, match.team_id]));
  for (const archive of archives) {
    const ids = uniqueMatchIds(archive);
    const group = { archive, total: ids.size };
    for (const id of ids) {
      if (!teamsByMatch.has(id) || teamsByMatch.get(id) !== archive.team_id) continue;
      if (!memberships.has(id)) memberships.set(id, []);
      memberships.get(id).push(group);
    }
  }
  for (const groups of memberships.values()) groups.sort((a, b) => a.total - b.total);
  return memberships;
}

export function groupOverview(archive, matchesById) {
  const ids = uniqueMatchIds(archive);
  const matches = Array.from(ids, id => {
    const match = matchesById.get(id);
    return match?.team_id === archive.team_id ? match : null;
  });
  const linked = linkedGroupOpponent(archive);
  const opponents = new Map();
  if (linked) opponents.set(linked.id, { ...linked, matches: [] });
  const unidentified = [];
  let latest = null;
  for (const match of matches) {
    const timestamp = matchPlayedTimestamp(match);
    if (timestamp !== null && (latest === null || timestamp > latest)) latest = timestamp;
    const opponent = linked || linkedGroupOpponent(match);
    if (!opponent) {
      unidentified.push(match);
      continue;
    }
    if (!opponents.has(opponent.id)) opponents.set(opponent.id, { ...opponent, matches: [] });
    opponents.get(opponent.id).matches.push(match);
  }
  return {
    ...groupRecord(matches),
    opponents: [...opponents.values()].map(({ id, name, matches }) => ({ id, name, ...groupRecord(matches) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    unknownOpponentRecord: groupRecord(unidentified),
    lastPlayedAt: latest === null ? null : new Date(latest).toISOString(),
  };
}
