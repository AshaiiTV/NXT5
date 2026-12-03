import championIds from '../../../shared/riot-champion-ids.json';

// Riot Data Dragon 16.23.1. New champions are resolved through the live catalogue.
export const championById = new Map<number, string>(championIds.map(([key, id]) => [Number(key), String(id)]));
function banId(ban: any): number | null {
  const raw = typeof ban === 'object' ? ban?.championId : ban;
  if (typeof raw !== 'number' && !(typeof raw === 'string' && /^-?\d+$/.test(raw))) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && (id > 0 || id === -1) ? id : null;
}
export function matchBans(teams: any, sideId: number): (number | null)[] {
  if (!Array.isArray(teams)) return [];
  const rows = teams.filter(team => Number(team?.teamId) === sideId);
  if (rows.length !== 1 || !Array.isArray(rows[0].bans) || rows[0].bans.length > 5) return [];
  return rows[0].bans.map(banId);
}

/** In the compact match response, false is a recorded pass and null an unknown slot. */
export function recordedMatchBans(teams: unknown, side: unknown) {
  const normalized = String(side || '').trim().toLowerCase();
  const ally = ['blue side', 'blue'].includes(normalized) ? 100 : ['red side', 'red'].includes(normalized) ? 200 : null;
  if (!ally || !Array.isArray(teams)) return undefined;
  const camp = (id: number) => matchBans(teams, id).map(championId =>
    championId === -1 ? false : championId === null ? null : championById.get(championId) ?? null);
  const enemyBans = camp(ally === 100 ? 200 : 100);
  const allyBans = camp(ally);
  return enemyBans.length || allyBans.length ? { ally: allyBans, enemy: enemyBans } : undefined;
}
