import { canonicalChampion } from '../../shared/champions.js';
import { canonicalRole, ROLES } from '../../shared/roles.js';
import { draftSlotState } from '../../shared/draft-order.js';
import { buildDraftAnalysis } from './draft-analysis.js';

const OTHER = { blue: 'red', red: 'blue' };
function champions(values) {
  return Array.isArray(values) ? values.filter(value => typeof value === 'string' && value.trim() && value.trim().toLowerCase() !== 'none').map(canonicalChampion).filter(Boolean) : [];
}
function completeLineup(values) {
  if (!Array.isArray(values) || values.length !== 5) return [];
  const picks = champions(values);
  return new Set(picks.map(value => value.toLowerCase())).size === 5 ? picks : [];
}
function ranking(counts, total) {
  return [...counts].map(([champion, count]) => ({ champion, count, total }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion, 'en'));
}
function summarizeLineups(lineups) {
  const confirmed = lineups.filter(picks => picks.length > 0);
  const counts = new Map();
  for (const picks of confirmed) for (const champion of picks) counts.set(champion, (counts.get(champion) || 0) + 1);
  return { entries: ranking(counts, confirmed.length), coverage: confirmed.length };
}
function collectPlayedCamp(game, match, camp) {
  if (match[`${camp}PicksComplete`] !== true) return;
  const picks = completeLineup(match[`${camp}Picks`]);
  if (!picks.length) return;
  if (!game.playedPicksByCamp[camp].length) {
    game.playedPicksByCamp[camp] = picks;
    if (camp === 'enemy') game.match = match;
  }
  const selected = new Map(game.playedPicksByCamp[camp].map(champion => [champion.toLowerCase(), champion]));
  if (!picks.every(champion => selected.has(champion.toLowerCase()))) return;
  // Older listings included the roles of named opponents only.
  const recorded = match.playedRolesByCamp?.[camp];
  const entries = recorded ? Object.entries(recorded)
    : camp === 'enemy' && Array.isArray(match.enemyPlayers) ? match.enemyPlayers.map(player => [player?.champion, player?.role]) : [];
  const evidence = game.roleEvidence[camp];
  for (const [rawChampion, rawRole] of entries) {
    const champion = selected.get(canonicalChampion(rawChampion).toLowerCase());
    const role = canonicalRole(rawRole);
    if (!champion || !role) continue;
    const previous = evidence.get(champion);
    evidence.set(champion, previous && previous !== role ? 'unknown' : role);
  }
}
function summarizePlayedCamp(observations, camp) {
  const summary = summarizeLineups(observations.map(match => match.playedPicksByCamp[camp]));
  const counts = new Map([...ROLES, 'unknown'].map(role => [role, new Map()]));
  for (const match of observations) {
    for (const [champion, role] of Object.entries(match.playedRolesByCamp[camp])) {
      const champions = counts.get(role);
      champions.set(champion, (champions.get(champion) || 0) + 1);
    }
  }
  const byRole = Object.fromEntries([...counts].map(([role, champions]) => [role, ranking(champions, summary.coverage)]));
  return { ...summary, byRole };
}
function imported(draft) {
  const value = Date.parse(draft.importedAt || draft.snapshot?.importedAt || '');
  return Number.isFinite(value) ? value : 0;
}

// A false slot is a recorded pass; a missing slot has no observational value.
function banRecord(slots) {
  if (!Array.isArray(slots) || slots.length > 5) return null;
  const selected = new Set(champions(slots));
  const known = selected.size + slots.filter(value => value === false).length;
  return known ? { selected: [...selected], known } : null;
}

function draftBans(draft, side) {
  const snapshot = draft?.snapshot;
  const values = snapshot?.[`${side}Bans`];
  if (!Array.isArray(values)) return null;
  return banRecord(values.map((champion, index) => draftSlotState(snapshot, side, 'ban', index + 1) === 'skipped' ? false : champion));
}

// Prefer the most complete source for each camp, then the first on a tie.
// Never combine two different versions of the five slots into a fictitious draft.
function betterBans(first, second) {
  return (first?.known || 0) >= (second?.known || 0) ? first : second;
}

function summarizeBans(observations, camp) {
  const counts = new Map();
  let complete = 0, partial = 0;
  for (const match of observations) {
    const record = match.banRecords[camp];
    if (!record) continue;
    if (record.known === 5) complete += 1;
    else partial += 1;
    for (const champion of record.selected) counts.set(champion, (counts.get(champion) || 0) + 1);
  }
  const entries = [...counts].map(([champion, count]) => ({ champion, count }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion, 'en'));
  return { entries, complete, partial };
}

/** A dossier observes played games. A linked draft can fill missing picks, but
 * remains a separate source and never creates another observation of a game. */
export function buildOpponentObservations(opponentId, opponentMatches = [], drafts = []) {
  const games = new Map();
  const gameByMatch = new Map();
  const recordedByGame = new Map();
  for (const match of opponentMatches) {
    if (!match?.id || match.opponentId !== opponentId) continue;
    const key = match.gameId ? `game:${match.gameId}` : `match:${match.id}`;
    const game = games.get(key) || { match, playedPicksByCamp: { enemy: [], ally: [] }, roleEvidence: { enemy: new Map(), ally: new Map() } };
    collectPlayedCamp(game, match, 'enemy');
    collectPlayedCamp(game, match, 'ally');
    games.set(key, game);
    gameByMatch.set(String(match.id), key);
    if (match.recordedBans) {
      const saved = recordedByGame.get(key);
      recordedByGame.set(key, {
        enemy: betterBans(banRecord(match.recordedBans.enemy), saved?.enemy),
        ally: betterBans(banRecord(match.recordedBans.ally), saved?.ally),
      });
    }
  }
  const linkedByGame = new Map();
  for (const draft of drafts) {
    if (!draft?.matchId || draft.opponentId !== opponentId || !OTHER[draft.allySide]
      || !['drafter.lol', 'nxt5'].includes(draft.snapshot?.source) || draft.snapshot.status !== 'completed') continue;
    const key = gameByMatch.get(String(draft.matchId));
    if (!key) continue;
    const previous = linkedByGame.get(key);
    if (!previous || imported(draft) > imported(previous)) linkedByGame.set(key, draft);
  }
  const observations = [...games].map(([key, { match, playedPicksByCamp, roleEvidence }]) => {
    const playedRolesByCamp = Object.fromEntries(Object.entries(playedPicksByCamp).map(([camp, picks]) => [
      camp, Object.fromEntries(picks.map(champion => [champion, roleEvidence[camp].get(champion) || 'unknown'])),
    ]));
    const draft = linkedByGame.get(key);
    const draftPicks = completeLineup(draft?.snapshot[`${OTHER[draft.allySide]}Picks`]);
    const pickSource = playedPicksByCamp.enemy.length ? 'match' : draftPicks.length ? 'draft' : 'unknown';
    const recorded = recordedByGame.get(key);
    const bansFor = (camp, side) => {
      const linked = draftBans(draft, side);
      return draft?.snapshot.selectionSources?.[`${side}Bans`] === 'staff'
        ? betterBans(linked, recorded?.[camp]) : betterBans(recorded?.[camp], linked);
    };
    const banRecords = { enemy: bansFor('enemy', OTHER[draft?.allySide]), ally: bansFor('ally', draft?.allySide) };
    return { ...match, playedPicksByCamp, playedRolesByCamp, banRecords, picks: pickSource === 'draft' ? draftPicks : champions(match.enemyPicks), pickSource, draft: draft || null };
  }).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  const playedPicksByCamp = {
    enemy: summarizePlayedCamp(observations, 'enemy'),
    ally: summarizePlayedCamp(observations, 'ally'),
  };
  const draftLineups = summarizeLineups(observations.filter(item => item.pickSource === 'draft').map(item => item.picks));
  const bans = buildDraftAnalysis([...linkedByGame.values()]).enemy;
  return {
    total: observations.length,
    observations,
    playedPicksByCamp,
    playedPicks: playedPicksByCamp.enemy.entries,
    draftPicks: draftLineups.entries,
    bans: bans.bans,
    banComparison: { enemy: summarizeBans(observations, 'enemy'), ally: summarizeBans(observations, 'ally') },
    coverage: {
      played: playedPicksByCamp.enemy.coverage,
      draft: draftLineups.coverage,
      unknown: observations.filter(item => item.pickSource === 'unknown').length,
      bans: bans.coverage.bans,
    },
  };
}
