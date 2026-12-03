import { completeRiotId } from "../../shared/riot-id.js";
import { canonicalRole, ROLE_SORT_ORDER } from "../../shared/roles.js";

const playedDate = (match) => match.dateSource === "played" && Number.isFinite(Date.parse(match.date)) ? match.date : "";

export function opponentPlayerProfiles(observations = []) {
  // Older matches may only carry a Riot ID. Resolve it to an observed account
  // only if exactly one account has used that name and tag in this dossier.
  const accountsByTag = new Map();
  for (const match of observations) {
    for (const player of match.enemyPlayers || []) {
      const tag = completeRiotId(player.riotId);
      if (!tag || !player.playerKey) continue;
      if (!accountsByTag.has(tag)) accountsByTag.set(tag, new Set());
      accountsByTag.get(tag).add(player.playerKey);
    }
  }

  const profiles = new Map();
  for (const match of observations) {
    if (!match.id) continue;
    for (const [index, player] of (match.enemyPlayers || []).entries()) {
      if (!player.name?.trim()) continue;
      const tag = completeRiotId(player.riotId);
      const accounts = accountsByTag.get(tag);
      const account = player.playerKey || (accounts?.size === 1 ? [...accounts][0] : "");
      const key = account ? 'account:' + account : tag && !accounts ? 'riot:' + tag : 'appearance:' + match.id + ':' + index;
      if (!profiles.has(key)) profiles.set(key, { key, matches: new Map() });
      const profile = profiles.get(key);
      const game = match.gameId || match.id;
      if (!profile.matches.has(game)) profile.matches.set(game, {
        match, date: playedDate(match), name: tag ? player.riotId : player.name,
        role: canonicalRole(player.role), champion: player.champion || "",
      });
    }
  }

  const rows = [];
  for (const { key, matches } of profiles.values()) {
    const games = [...matches.values()].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
    const roles = [...new Set(games.map(game => game.role).filter(Boolean))];
    const counts = new Map();
    for (const { champion } of games) if (champion) counts.set(champion, (counts.get(champion) || 0) + 1);
    const champions = [...counts].sort((a, b) => b[1] - a[1]).map(([champion]) => champion);
    rows.push({ key, name: games[0].name, lastDate: games[0].date, roles, champions, games });
  }
  return rows.sort((a, b) => b.games.length - a.games.length || (Date.parse(b.lastDate) || 0) - (Date.parse(a.lastDate) || 0)
    || (ROLE_SORT_ORDER[a.roles[0]] || 9) - (ROLE_SORT_ORDER[b.roles[0]] || 9) || a.name.localeCompare(b.name));
}
