import { canonicalChampion } from '../../shared/champions.js';
import { draftSlotState } from '../../shared/draft-order.js';
import { buildDraftAnalysis } from './draft-analysis.js';

const OTHER = { blue: 'red', red: 'blue' };
function champions(values) {
  return Array.isArray(values) ? values.filter(value => typeof value === 'string' && value.trim() && value.trim().toLowerCase() !== 'none').map(canonicalChampion).filter(Boolean) : [];
}
function complete(values) {
  const picks = champions(values);
  return Array.isArray(values) && values.length === 5 && picks.length === 5 && new Set(picks.map(value => value.toLowerCase())).size === 5;
}
function isPlayed(match) { return match.enemyPicksComplete === true && complete(match.enemyPicks); }
function frequency(observations, source) {
  const included = observations.filter(item => item.pickSource === source);
  const counts = new Map();
  for (const item of included) for (const champion of new Set(item.picks)) counts.set(champion, (counts.get(champion) || 0) + 1);
  return [...counts].map(([champion, count]) => ({ champion, count, total: included.length }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion, 'en'));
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
    const previous = games.get(key);
    if (!previous || (!isPlayed(previous) && isPlayed(match))) games.set(key, match);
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
  const observations = [...games].map(([key, match]) => {
    const draft = linkedByGame.get(key);
    const draftPicks = draft?.snapshot[`${OTHER[draft.allySide]}Picks`];
    const pickSource = isPlayed(match) ? 'match' : complete(draftPicks) ? 'draft' : 'unknown';
    const recorded = recordedByGame.get(key);
    const bansFor = (camp, side) => {
      const linked = draftBans(draft, side);
      return draft?.snapshot.selectionSources?.[`${side}Bans`] === 'staff'
        ? betterBans(linked, recorded?.[camp]) : betterBans(recorded?.[camp], linked);
    };
    const banRecords = { enemy: bansFor('enemy', OTHER[draft?.allySide]), ally: bansFor('ally', draft?.allySide) };
    return { ...match, banRecords, picks: champions(pickSource === 'draft' ? draftPicks : match.enemyPicks), pickSource, draft: draft || null };
  }).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  const bans = buildDraftAnalysis([...linkedByGame.values()]).enemy;
  return {
    total: observations.length,
    observations,
    playedPicks: frequency(observations, 'match'),
    draftPicks: frequency(observations, 'draft'),
    bans: bans.bans,
    banComparison: { enemy: summarizeBans(observations, 'enemy'), ally: summarizeBans(observations, 'ally') },
    coverage: {
      played: observations.filter(item => item.pickSource === 'match').length,
      draft: observations.filter(item => item.pickSource === 'draft').length,
      unknown: observations.filter(item => item.pickSource === 'unknown').length,
      bans: bans.coverage.bans,
    },
  };
}
