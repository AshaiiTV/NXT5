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
function opponentFor(row) {
  return row?.opponent_id && row.opponent_name?.trim()
    ? { id: row.opponent_id, name: row.opponent_name.trim() }
    : null;
}

export function groupOverview(archive, matchesById) {
  const ids = new Set((Array.isArray(archive.match_ids) ? archive.match_ids : []).filter(id => typeof id === "string" && id.trim()));
  const matches = Array.from(ids, id => {
    const match = matchesById.get(id);
    return match?.team_id === archive.team_id ? match : null;
  });
  const linked = opponentFor(archive);
  const opponents = new Map();
  if (linked) opponents.set(linked.id, { ...linked, matches: [] });
  const unidentified = [];
  let latest = null;
  for (const match of matches) {
    const timestamp = matchPlayedTimestamp(match);
    if (timestamp !== null && (latest === null || timestamp > latest)) latest = timestamp;
    const opponent = linked || opponentFor(match);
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
