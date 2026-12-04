import crypto from 'node:crypto';
import { sql } from './db';
import { assertSessionSecret } from './auth';
import { TEAM_STAFF_ROLES } from './teams';
import { recordedMatchBans } from './match-bans';
import type { DrafterSnapshot } from './drafter-import';
import { canonicalChampion } from '../../../shared/champions.js';
import { completeRiotId } from '../../../shared/riot-id.js';
import { canonicalRole } from '../../../shared/roles.js';
import type { NeonQueryFunctionInTransaction } from '@neondatabase/serverless';

export const OPPONENTS_SCHEMA_VERSION = 'opponents-drafts-20261012-v1';
export const MATCH_DRAFTS_SCHEMA_VERSION = 'match-drafts-20261012-v1';
export const MATCH_OPPONENTS_SCHEMA_VERSION = 'match-opponents-20261012-v1';
export const GROUP_OPPONENTS_SCHEMA_VERSION = 'group-opponents-20261012-v1';
export const OPPONENT_LIMITS = { opponents: 100, drafts: 200, opponentMatches: 2000, opponentGroups: 2000 };
const PREVIEW_LIFETIME_MS = 15 * 60 * 1000;
const TOKEN_CONTEXT = 'nxt5:drafter-preview:v1:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(message: string, status = 400, code = 'INVALID_OPPONENT_INPUT') {
  return Object.assign(new Error(message), { status, code });
}

export function groupOpponentError(error: any) {
  if (error?.code === 'P0G01') return failure(
    'Une partie de ce groupe appartient déjà à un groupe lié à une autre équipe adverse. Retire cette partie du groupe ou modifie son autre groupe.',
    409, 'GROUP_OPPONENT_CONFLICT');
  if (error?.code === 'P0G02') return failure(
    'Les parties de ce groupe ont changé ou ne sont pas valides pour cette équipe. Recharge le groupe puis réessaie.',
    409, 'GROUP_MATCHES_CHANGED');
  return error;
}

function linkedGroupOpponentFailure() {
  return failure('Cette partie appartient à un groupe lié à une équipe adverse. Modifie l’équipe depuis ce groupe ou retire la partie du groupe.',
    409, 'MATCH_OPPONENT_LINKED_GROUP');
}

export function opponentUuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw failure('Identifiant invalide.');
  return value.toLowerCase();
}

export function opponentInput(name: unknown, notes: unknown = '') {
  if (typeof name !== 'string' || typeof notes !== 'string') throw failure('Nom et notes invalides.');
  const cleanName = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const cleanNotes = notes.replace(/\r\n?/g, '\n').trim();
  if (!cleanName || cleanName.length > 80 || /[\u0000-\u001f\u007f]/.test(cleanName)) {
    throw failure('Le nom doit contenir entre 1 et 80 caractères.');
  }
  if (cleanNotes.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cleanNotes)) {
    throw failure('Les notes doivent contenir au maximum 2 000 caractères.');
  }
  return { name: cleanName, normalizedName: cleanName.toLowerCase(), notes: cleanNotes };
}

/** Only explicit import-envelope fields carry affiliation authority. */
export function importOpponentInput(opponentId: unknown, newOpponentName: unknown) {
  if (opponentId === undefined && newOpponentName === undefined) return null;
  if (opponentId !== undefined && newOpponentName !== undefined) {
    throw failure('Choisis une équipe adverse existante ou un nouveau nom, pas les deux.');
  }
  if (opponentId !== undefined) return { id: opponentUuid(opponentId), name: null, normalizedName: null };
  const input = opponentInput(newOpponentName);
  return { id: null, name: input.name, normalizedName: input.normalizedName };
}

type ImportOpponentInput = ReturnType<typeof importOpponentInput>;

export async function assertImportOpponentAvailable(teamId: string, input: ImportOpponentInput, gameId?: string) {
  if (!input) return;
  await assertOpponentsSchemaReady();
  const existing = await sql`select id from team_opponents where team_id = ${teamId}
    and (id = ${input.id}::uuid or normalized_name = ${input.normalizedName}) limit 1`;
  if (!existing.length && input.id) throw failure('Adversaire introuvable dans cette équipe.', 404, 'OPPONENT_NOT_FOUND');
  if (gameId) {
    const conflicts = await sql`select a.id from match_archives a
      join matches m on m.team_id = a.team_id and a.match_ids ? m.id::text
      where m.team_id = ${teamId} and m.game_id = ${gameId} and a.opponent_id is not null
        and a.opponent_id is distinct from ${existing[0]?.id || null}::uuid limit 1`;
    if (conflicts.length) throw linkedGroupOpponentFailure();
  }
  if (existing.length) return;
  const counts = await sql`select count(*)::integer as total from team_opponents where team_id = ${teamId}`;
  if (counts[0].total >= OPPONENT_LIMITS.opponents) {
    throw failure(`Ce prototype accepte ${OPPONENT_LIMITS.opponents} adversaires par équipe.`, 409, 'OPPONENT_LIMIT_REACHED');
  }
}

/** Append to the existing match transaction AFTER its team lock and final staff
 * check. A disappearing reference or exhausted quota aborts the entire import,
 * including a newly created opponent. Group conflicts are rechecked here after
 * name resolution: a group may have been linked since the preflight read.
 * Omission leaves a reimport untouched. */
export function importOpponentQueries(tx: NeonQueryFunctionInTransaction<false, false>, teamId: string,
  userId: string, gameId: string, input: ImportOpponentInput) {
  if (!input) return [];
  return [
    tx`select 1 / case when exists (
        select id from team_opponents where team_id = ${teamId}
          and (id = ${input.id}::uuid or normalized_name = ${input.normalizedName}) for key share
      ) or (${input.id}::uuid is null and (select count(*) from team_opponents where team_id = ${teamId}) < ${OPPONENT_LIMITS.opponents})
      then 1 else 0 end as opponent_available`,
    ...(input.id ? [] : [tx`insert into team_opponents(team_id, created_by, name, normalized_name, notes)
      select ${teamId}::uuid, ${userId}::uuid, ${input.name}, ${input.normalizedName}, ''
      where not exists(select 1 from team_opponents where team_id = ${teamId} and normalized_name = ${input.normalizedName})
      on conflict(team_id, normalized_name) do nothing`]),
    tx`select 1 / case when not exists (
        select 1 from match_archives a join matches m on m.team_id = a.team_id and a.match_ids ? m.id::text
        where m.team_id = ${teamId} and m.game_id = ${gameId} and a.opponent_id is not null
          and a.opponent_id is distinct from (
            select id from team_opponents where team_id = ${teamId}
              and (id = ${input.id}::uuid or normalized_name = ${input.normalizedName})
          )
      ) then 1 else 0 end as group_opponent_compatible`,
    tx`update matches set opponent_id = (
        select id from team_opponents where team_id = ${teamId}
          and (id = ${input.id}::uuid or normalized_name = ${input.normalizedName}) for key share
      ) where team_id = ${teamId} and game_id = ${gameId}`
  ];
}

export async function assertOpponentsSchemaReady() {
  try {
    const rows = await sql`select migration_key from app_schema_migrations where migration_key = any(${[OPPONENTS_SCHEMA_VERSION, MATCH_DRAFTS_SCHEMA_VERSION, MATCH_OPPONENTS_SCHEMA_VERSION, GROUP_OPPONENTS_SCHEMA_VERSION]}::text[])`;
    if (rows.length !== 4) throw new Error('Missing opponents migration');
  } catch {
    throw Object.assign(new Error('Service en cours de mise à jour.'), {
      status: 503, code: 'SCHEMA_MIGRATION_REQUIRED', publicMessage: 'Service en cours de mise à jour.'
    });
  }
}

export async function requireOpponentTeam(teamId: string, userId: string, edit = false) {
  const rows = await sql`
    select t.owner_id, m.role from teams t
    left join team_members m on m.team_id = t.id and m.user_id = ${userId}
    where t.id = ${teamId} and (t.owner_id = ${userId} or m.user_id = ${userId}) limit 1
  `;
  if (!rows[0]) throw failure('Accès à cette équipe refusé.', 403, 'OPPONENT_ACCESS_DENIED');
  const canEdit = rows[0].owner_id === userId || TEAM_STAFF_ROLES.includes(rows[0].role);
  if (edit && !canEdit) throw failure('Seul le propriétaire ou le staff peut gérer les adversaires et les drafts.', 403, 'OPPONENT_ACCESS_DENIED');
  return canEdit;
}

function secret(): string {
  assertSessionSecret();
  return (globalThis as any).Netlify?.env?.get?.('SESSION_SECRET') || process.env.SESSION_SECRET || '';
}

function signature(payload: string) {
  return crypto.createHmac('sha256', secret()).update(TOKEN_CONTEXT + payload).digest();
}

/** Bind the trusted import to its authenticated viewer and team. Saving never
 * accepts a client-supplied snapshot or re-fetches a draft that may have changed. */
export function createDraftPreviewToken(snapshot: DrafterSnapshot, teamId: string, userId: string, now = Date.now()) {
  const encoded = Buffer.from(JSON.stringify({ version: 1, teamId, userId, expiresAt: now + PREVIEW_LIFETIME_MS, snapshot })).toString('base64url');
  if (encoded.length > 20000) throw failure('Cette draft est trop volumineuse.', 422, 'DRAFTER_SNAPSHOT_TOO_LARGE');
  return `${encoded}.${signature(encoded).toString('base64url')}`;
}

export function readDraftPreviewToken(token: unknown, teamId: string, userId: string, now = Date.now()): DrafterSnapshot {
  const invalid = () => failure('Aperçu invalide ou expiré. Importe à nouveau le lien.', 409, 'DRAFTER_PREVIEW_EXPIRED');
  if (typeof token !== 'string' || token.length > 20100) throw invalid();
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) throw invalid();
  const actual = Buffer.from(match[2], 'base64url');
  const expected = signature(match[1]);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw invalid();
  let payload;
  try { payload = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')); } catch { throw invalid(); }
  if (payload?.version !== 1 || payload.teamId !== teamId || payload.userId !== userId
    || !Number.isSafeInteger(payload.expiresAt) || payload.expiresAt <= now
    || payload.expiresAt > now + PREVIEW_LIFETIME_MS || payload.snapshot?.source !== 'drafter.lol'
    || payload.snapshot.status !== 'completed') throw invalid();
  return payload.snapshot;
}

function opponentView(row) {
  return { id: row.id, name: row.name, notes: row.notes, createdAt: new Date(row.created_at).toISOString() };
}

function draftView(row) {
  return { id: row.id, opponentId: row.match_opponent_id ?? null, matchId: row.match_id || null, allySide: row.ally_side, sourceId: row.source_id,
    gameNumber: row.game_number, sourceUrl: row.source_url, importedAt: new Date(row.imported_at).toISOString(), snapshot: row.snapshot };
}

export async function listOpponentProfiles(teamId: string) {
  const rows = await sql`select id, name, notes, created_at from team_opponents where team_id = ${teamId}
    order by name, id limit ${OPPONENT_LIMITS.opponents + 1}`;
  if (rows.length > OPPONENT_LIMITS.opponents) {
    throw failure('La limite de ce prototype est dépassée. Contacte le staff NXT5.', 409, 'OPPONENT_LIMIT_REACHED');
  }
  return { opponents: rows.map(opponentView) };
}

export async function listDraftPage(teamId: string, cursor?: { time: string; id: string }) {
  if (cursor && (typeof cursor.time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(cursor.time)
    || !Number.isFinite(Date.parse(cursor.time)) || !UUID.test(cursor.id))) throw failure('Position de lecture invalide.');
  const rows = await sql`select d.*, m.opponent_id as match_opponent_id,
      to_char(d.imported_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_time
    from opponent_drafts d left join matches m on m.team_id=d.team_id and m.id=d.match_id
    where d.team_id=${teamId} and (${cursor?.time ?? null}::timestamptz is null
      or (d.imported_at,d.id) < (${cursor?.time ?? null}::timestamptz,${cursor?.id ?? null}::uuid))
    order by d.imported_at desc,d.id desc limit ${OPPONENT_LIMITS.drafts + 1}`;
  const page = rows.slice(0, OPPONENT_LIMITS.drafts);
  const last = page[page.length - 1];
  return { drafts: page.map(draftView), nextDraftPage: rows.length > page.length ? {time:last.cursor_time, id:last.id} : null };
}

export async function listOpponents(teamId: string) {
  const [opponents, draftPage, matches, groups] = await Promise.all([
    sql`select id, name, notes, created_at from team_opponents where team_id = ${teamId} order by name, id limit ${OPPONENT_LIMITS.opponents + 1}`,
    listDraftPage(teamId),
    sql`select m.id, m.opponent_id, m.game_id, m.opponent, m.result, m.created_at,
        m.side, m.raw #> '{info,teams}' as ban_teams,
        left(m.raw->>'nxt5Label', 200) as label, nxt5_match_started_at(m.raw) as played_at,
        lineups.enemy_participants, lineups.ally_participants
      from matches m cross join lateral (
        select jsonb_agg(slot || jsonb_build_object('name', p.summoner_name, 'riotId', p.riot_id, 'puuid', p.raw->>'puuid')
            order by p.role, p.id) filter (where p.team_key = 'ENEMY') as enemy_participants,
          jsonb_agg(slot order by p.role, p.id) filter (where p.team_key = 'ALLY') as ally_participants
        from match_participants p cross join lateral (select jsonb_build_object(
          'champion', p.champion, 'role', p.role,
          'kills', coalesce(p.raw->>'kills', p.raw#>>'{stats,kills}', p.raw#>>'{participant,kills}', p.raw#>>'{participant,stats,kills}', nullif(p.kills, 0)::text),
          'deaths', coalesce(p.raw->>'deaths', p.raw#>>'{stats,deaths}', p.raw#>>'{participant,deaths}', p.raw#>>'{participant,stats,deaths}', nullif(p.deaths, 0)::text),
          'assists', coalesce(p.raw->>'assists', p.raw#>>'{stats,assists}', p.raw#>>'{participant,assists}', p.raw#>>'{participant,stats,assists}', nullif(p.assists, 0)::text),
          'teamPosition', coalesce(p.raw->>'teamPosition', p.raw#>>'{participant,teamPosition}'),
          'individualPosition', coalesce(p.raw->>'individualPosition', p.raw#>>'{participant,individualPosition}'),
          'duoRole', coalesce(p.raw#>>'{timeline,role}', p.raw#>>'{participant,timeline,role}', p.raw->>'role', p.raw#>>'{participant,role}'),
          'lane', coalesce(p.raw->>'lane', p.raw#>>'{participant,lane}', p.raw#>>'{timeline,lane}', p.raw#>>'{participant,timeline,lane}')
        ) as slot) lineup where p.match_id = m.id
      ) lineups where m.team_id = ${teamId} and m.opponent_id is not null
      order by m.created_at desc, m.id desc limit ${OPPONENT_LIMITS.opponentMatches + 1}`,
    sql`select id, name, opponent_id, match_ids, updated_at from match_archives
      where team_id = ${teamId} and opponent_id is not null
      order by updated_at desc, id desc limit ${OPPONENT_LIMITS.opponentGroups + 1}`
  ]);
  // Never present incomplete counts as complete opponent trends.
  if (opponents.length > OPPONENT_LIMITS.opponents
    || matches.length > OPPONENT_LIMITS.opponentMatches || groups.length > OPPONENT_LIMITS.opponentGroups) {
    throw failure('La limite de ce prototype est dépassée. Contacte le staff NXT5.', 409, 'OPPONENT_LIMIT_REACHED');
  }
  return { opponents: opponents.map(opponentView), ...draftPage, opponentMatches: matches.map(row => opponentMatchView(row, teamId)),
    opponentGroups: groups.map(row => ({ id: row.id, name: row.name, opponentId: row.opponent_id,
      matchIds: row.match_ids, updatedAt: new Date(row.updated_at).toISOString() })), limits: OPPONENT_LIMITS };
}

function gameChampion(value: unknown) {
  const champion = typeof value === 'string' && value.length <= 48 ? canonicalChampion(value) : '';
  return /^(none|null|unknown|undefined|0)$/i.test(champion) ? '' : champion;
}

function playedRole(player: Record<string, unknown>) {
  const assigned = canonicalRole(player.role) || canonicalRole(player.teamPosition) || canonicalRole(player.individualPosition);
  if (assigned) return assigned;
  const duo = String(player.duoRole || '').trim().toUpperCase();
  if (duo === 'DUO_SUPPORT' || duo === 'SUPPORT') return 'SUP';
  if (duo === 'DUO_CARRY') return 'ADC';
  const lane = String(player.lane || '').trim().toUpperCase();
  // A lane alone cannot distinguish the two bot-lane positions.
  return lane === 'BOTTOM' || lane === 'BOT' ? 'unknown' : canonicalRole(lane) || 'unknown';
}

function recordedCount(value: unknown) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) return null;
  const number = Number(value);
  return number <= 2147483647 ? number : null;
}

function playedLineup(participants: Record<string, unknown>[]) {
  const picks = [...new Set(participants.map(player => gameChampion(player.champion)).filter(Boolean))];
  const complete = participants.length === 5 && new Set(picks.map(champion => champion.toLowerCase())).size === 5;
  const roles: Record<string, string> = {};
  const kda: Record<string, { kills: number; deaths: number; assists: number }> = {};
  if (complete) {
    for (const player of participants) {
      const champion = gameChampion(player.champion);
      roles[champion] = playedRole(player);
      // Stored counts default to zero. The query only treats a zero recorded in the import as evidence.
      const kills = recordedCount(player.kills);
      const deaths = recordedCount(player.deaths);
      const assists = recordedCount(player.assists);
      if (kills !== null && deaths !== null && assists !== null) kda[champion] = { kills, deaths, assists };
    }
  }
  return { picks, complete, roles, kda };
}

function playerName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name.length <= 32 && !/^(unknown|inconnu|joueur (inconnu|supprimé)|deleted player|null|undefined)$/i.test(name)
    && !/[\u0000-\u001f\u007f#]/.test(name) ? name : '';
}

function opponentMatchView(row, teamId: string) {
  const participants: Record<string, unknown>[] = Array.isArray(row.enemy_participants) ? row.enemy_participants : [];
  const enemyPlayers = participants.flatMap(player => {
    const tagged = completeRiotId(player.riotId) ? String(player.riotId).trim() : '';
    const name = playerName(tagged.split('#')[0]) || playerName(player.name) || playerName(player.riotId);
    if (!name) return [];
    const riotId = tagged && playerName(tagged.split('#')[0]) ? tagged : '';
    // A private key scoped to this dossier identifies renamed players across matches.
    const puuid = typeof player.puuid === 'string' && /^(?:[a-zA-Z0-9_-]{40,100}|[a-f0-9-]{36})$/.test(player.puuid) ? player.puuid : '';
    const playerKey = puuid ? crypto.createHmac('sha256', secret()).update(JSON.stringify(['opponent-player', teamId, row.opponent_id, puuid])).digest('base64url') : '';
    return [{ name, riotId, playerKey, role: canonicalRole(player.role), champion: gameChampion(player.champion) }];
  });
  const enemy = playedLineup(participants);
  const ally = playedLineup(row.ally_participants || []);
  return { id: row.id, opponentId: row.opponent_id, gameId: row.game_id, recordedBans: recordedMatchBans(row.ban_teams, row.side),
    label: row.label?.trim() || row.opponent?.trim() || row.game_id,
    date: new Date(row.played_at ?? row.created_at).toISOString(), dateSource: row.played_at ? 'played' : 'imported',
    result: row.result, enemyPlayers, enemyPicks: enemy.picks, enemyPicksComplete: enemy.complete,
    allyPicks: ally.picks, allyPicksComplete: ally.complete, playedRolesByCamp: { enemy: enemy.roles, ally: ally.roles },
    championKdaByCamp: { enemy: enemy.kda, ally: ally.kda } };
}

export async function getMatchDraft(teamId: string, matchId: string) {
  const [matches, opponents] = await Promise.all([
    sql`select d.*, m.opponent_id as match_opponent_id from matches m left join opponent_drafts d on d.team_id = m.team_id and d.match_id = m.id
      where m.team_id = ${teamId} and m.id = ${matchId} limit 1`,
    sql`select id, name, notes, created_at from team_opponents where team_id = ${teamId} order by name, id limit ${OPPONENT_LIMITS.opponents + 1}`
  ]);
  if (!matches.length) throw failure('Partie introuvable dans cette équipe.', 404, 'DRAFT_MATCH_NOT_FOUND');
  if (opponents.length > OPPONENT_LIMITS.opponents) {
    throw failure('La limite de ce prototype est dépassée. Contacte le staff NXT5.', 409, 'OPPONENT_LIMIT_REACHED');
  }
  return { draft: matches[0].id ? draftView(matches[0]) : null, opponents: opponents.map(opponentView) };
}

export async function getMatchOpponent(teamId: string, matchId: string) {
  const [matches, opponents, groups] = await Promise.all([
    sql`select opponent_id from matches where team_id = ${teamId} and id = ${matchId} limit 1`,
    sql`select id, name, notes, created_at from team_opponents where team_id = ${teamId} order by name, id limit ${OPPONENT_LIMITS.opponents + 1}`,
    sql`select id, name from match_archives where team_id = ${teamId}
      and opponent_id is not null and match_ids ? ${matchId} order by name, id limit ${OPPONENT_LIMITS.opponentGroups + 1}`
  ]);
  if (!matches.length) throw failure('Partie introuvable dans cette équipe.', 404, 'DRAFT_MATCH_NOT_FOUND');
  if (opponents.length > OPPONENT_LIMITS.opponents || groups.length > OPPONENT_LIMITS.opponentGroups) {
    throw failure('La limite de ce prototype est dépassée. Contacte le staff NXT5.', 409, 'OPPONENT_LIMIT_REACHED');
  }
  return { opponentId: matches[0].opponent_id, opponents: opponents.map(opponentView), linkedGroups: groups };
}

export async function getGroupOpponent(teamId: string, archiveId: string) {
  const [groups, opponents] = await Promise.all([
    sql`select opponent_id, jsonb_array_length(match_ids) as match_count from match_archives
      where team_id = ${teamId} and id = ${archiveId} limit 1`,
    sql`select id, name, notes, created_at from team_opponents where team_id = ${teamId}
      order by name, id limit ${OPPONENT_LIMITS.opponents + 1}`
  ]);
  if (!groups.length) throw failure('Groupe introuvable dans cette équipe.', 404, 'OPPONENT_GROUP_NOT_FOUND');
  if (opponents.length > OPPONENT_LIMITS.opponents) {
    throw failure('La limite de ce prototype est dépassée. Contacte le staff NXT5.', 409, 'OPPONENT_LIMIT_REACHED');
  }
  return { opponentId: groups[0].opponent_id, matchCount: groups[0].match_count, opponents: opponents.map(opponentView) };
}

/** Team lock serializes quotas; member lock prevents a concurrent staff
 * demotion/removal from racing the final authorization check and insert. */
async function mutateOpponentTeam(teamId: string, userId: string, mutation) {
  const results = await sql.transaction(tx => [
    tx`set local statement_timeout = '5000ms'`,
    tx`set local lock_timeout = '3000ms'`,
    tx`select id from teams where id = ${teamId} for update`,
    tx`select user_id from team_members where team_id = ${teamId} and user_id = ${userId} for update`,
    mutation(tx)
  ]);
  const result = results[4]?.[0];
  if (!result?.authorized) throw failure('Accès à cette équipe refusé.', 403, 'OPPONENT_ACCESS_DENIED');
  return result;
}

export async function setMatchOpponent(teamId: string, userId: string, matchId: string, opponentId: string | null) {
  const result = await mutateOpponentTeam(teamId, userId, tx => tx`
    with authorized as (
      select id from teams t where t.id = ${teamId} and (t.owner_id = ${userId} or exists (
        select 1 from team_members m where m.team_id = t.id and m.user_id = ${userId} and m.role = any(${TEAM_STAFF_ROLES}::text[])
      ))
    ), target_match as (
      select id from matches where team_id = ${teamId} and id = ${matchId} for update
    ), opponent as (
      select id from team_opponents where team_id = ${teamId} and id = ${opponentId}::uuid for key share
    ), conflicting_groups as (
      select id from match_archives where team_id = ${teamId} and match_ids ? ${matchId}
        and opponent_id is not null and opponent_id is distinct from ${opponentId}::uuid
    ), saved as (
      update matches set opponent_id = ${opponentId}::uuid where team_id = ${teamId} and id = ${matchId}
        and exists(select 1 from authorized) and exists(select 1 from target_match)
        and (${opponentId}::uuid is null or exists(select 1 from opponent))
        and not exists(select 1 from conflicting_groups)
      returning opponent_id
    )
    select exists(select 1 from authorized) as authorized, exists(select 1 from target_match) as match_exists,
      (${opponentId}::uuid is null or exists(select 1 from opponent)) as opponent_exists,
      exists(select 1 from conflicting_groups) as group_conflict,
      (select opponent_id from saved) as opponent_id
  `);
  if (!result.match_exists) throw failure('Partie introuvable dans cette équipe.', 404, 'DRAFT_MATCH_NOT_FOUND');
  if (!result.opponent_exists) throw failure('Adversaire introuvable dans cette équipe.', 404, 'OPPONENT_NOT_FOUND');
  if (result.group_conflict) throw linkedGroupOpponentFailure();
  return result.opponent_id;
}

export async function setGroupOpponent(teamId: string, userId: string, archiveId: string, opponentId: string | null) {
  const result = await mutateOpponentTeam(teamId, userId, tx => tx`
    with authorized as (
      select id from teams t where t.id = ${teamId} and (t.owner_id = ${userId} or exists (
        select 1 from team_members m where m.team_id = t.id and m.user_id = ${userId} and m.role = any(${TEAM_STAFF_ROLES}::text[])
      ))
    ), target_group as (
      select id from match_archives where team_id = ${teamId} and id = ${archiveId} for update
    ), opponent as (
      select id from team_opponents where team_id = ${teamId} and id = ${opponentId}::uuid for key share
    ), saved as (
      update match_archives set opponent_id = ${opponentId}::uuid, updated_at = now()
      where team_id = ${teamId} and id = ${archiveId}
        and exists(select 1 from authorized) and exists(select 1 from target_group)
        and (${opponentId}::uuid is null or exists(select 1 from opponent))
      returning opponent_id, jsonb_array_length(match_ids) as match_count
    )
    select exists(select 1 from authorized) as authorized, exists(select 1 from target_group) as group_exists,
      (${opponentId}::uuid is null or exists(select 1 from opponent)) as opponent_exists,
      (select opponent_id from saved) as opponent_id, (select match_count from saved) as match_count
  `);
  if (!result.group_exists) throw failure('Groupe introuvable dans cette équipe.', 404, 'OPPONENT_GROUP_NOT_FOUND');
  if (!result.opponent_exists) throw failure('Adversaire introuvable dans cette équipe.', 404, 'OPPONENT_NOT_FOUND');
  return { opponentId: result.opponent_id, matchCount: result.match_count };
}

export async function createOpponent(teamId: string, userId: string, input: ReturnType<typeof opponentInput>) {
  const result = await mutateOpponentTeam(teamId, userId, tx => tx`
    with authorized as (
      select id from teams t where t.id = ${teamId} and (t.owner_id = ${userId} or exists (
        select 1 from team_members m where m.team_id = t.id and m.user_id = ${userId} and m.role = any(${TEAM_STAFF_ROLES}::text[])
      ))
    ), existing as (
      select * from team_opponents where team_id = ${teamId} and normalized_name = ${input.normalizedName}
    ), inserted as (
      insert into team_opponents(team_id, created_by, name, normalized_name, notes)
      select id, ${userId}, ${input.name}, ${input.normalizedName}, ${input.notes} from authorized
      where not exists(select 1 from existing)
        and (select count(*) from team_opponents where team_id = ${teamId}) < ${OPPONENT_LIMITS.opponents}
      on conflict (team_id, normalized_name) do nothing returning *
    )
    select exists(select 1 from authorized) as authorized,
      coalesce((select to_jsonb(inserted) from inserted), (select to_jsonb(existing) from existing)) as opponent
  `);
  if (!result.opponent) throw failure(`Ce prototype accepte ${OPPONENT_LIMITS.opponents} adversaires par équipe.`, 409, 'OPPONENT_LIMIT_REACHED');
  return opponentView(result.opponent);
}

export async function saveOpponentDraft(teamId: string, userId: string, opponentId: string, allySide: 'blue' | 'red', snapshot: DrafterSnapshot) {
  const result = await mutateOpponentTeam(teamId, userId, tx => tx`
    with authorized as (
      select id from teams t where t.id = ${teamId} and (t.owner_id = ${userId} or exists (
        select 1 from team_members m where m.team_id = t.id and m.user_id = ${userId} and m.role = any(${TEAM_STAFF_ROLES}::text[])
      ))
    ), opponent as (
      select id from team_opponents where team_id = ${teamId} and id = ${opponentId} for key share
    ), saved as (
      insert into opponent_drafts(team_id, opponent_id, ally_side, source_id, game_number, source_url, snapshot, imported_by)
      select authorized.id, opponent.id, ${allySide}, ${snapshot.sourceId}, ${snapshot.gameNumber}, ${snapshot.sourceUrl}, ${JSON.stringify(snapshot)}::jsonb, ${userId}
      from authorized cross join opponent
      where (select count(*) from opponent_drafts where team_id = ${teamId} and snapshot->>'source' is distinct from 'nxt5') < ${OPPONENT_LIMITS.drafts}
        or exists(select 1 from opponent_drafts where team_id = ${teamId} and source_id = ${snapshot.sourceId} and game_number = ${snapshot.gameNumber})
      on conflict(team_id, source_id, game_number) do update set
        opponent_id = excluded.opponent_id, ally_side = excluded.ally_side, source_url = excluded.source_url,
        snapshot = case when excluded.snapshot ? 'selectionSources'
          and not opponent_drafts.snapshot ? 'selectionSources' and not opponent_drafts.snapshot ? 'dataVisibility'
          then opponent_drafts.snapshot else excluded.snapshot end,
        imported_by = excluded.imported_by, imported_at = now()
      returning *
    )
    select exists(select 1 from authorized) as authorized, exists(select 1 from opponent) as opponent_exists,
      (select to_jsonb(saved) || jsonb_build_object('match_opponent_id', m.opponent_id)
        from saved left join matches m on m.team_id = saved.team_id and m.id = saved.match_id) as draft
  `);
  if (!result.opponent_exists) throw failure('Adversaire introuvable dans cette équipe.', 404, 'OPPONENT_NOT_FOUND');
  if (!result.draft) throw failure(`Ce prototype accepte ${OPPONENT_LIMITS.drafts} drafts par équipe.`, 409, 'OPPONENT_LIMIT_REACHED');
  return draftView(result.draft);
}

/** All validations precede every write. The CTE dependency on `released`
 * frees a previous link before the unique match constraint sees the new link.
 * The old snapshot stays in history; attaching an already linked source
 * elsewhere is an explicit conflict rather than an implicit move. */
export async function saveMatchDraft(teamId: string, userId: string, matchId: string,
  allySide: 'blue' | 'red', snapshot: DrafterSnapshot) {
  const result = await mutateOpponentTeam(teamId, userId, tx => tx`
    with authorized as (
      select id from teams t where t.id = ${teamId} and (t.owner_id = ${userId} or exists (
        select 1 from team_members m where m.team_id = t.id and m.user_id = ${userId} and m.role = any(${TEAM_STAFF_ROLES}::text[])
      ))
    ), target_match as (
      select id, opponent_id from matches where team_id = ${teamId} and id = ${matchId} for key share
    ), existing_source as (
      select id, match_id, snapshot from opponent_drafts
      where team_id = ${teamId} and source_id = ${snapshot.sourceId} and game_number = ${snapshot.gameNumber} for update
    ), validation as (
      select exists(select 1 from authorized) as authorized,
        exists(select 1 from target_match) as match_exists,
        exists(select 1 from existing_source where match_id is not null and match_id <> ${matchId}::uuid) as source_linked_elsewhere,
        exists(select 1 from existing_source e where e.snapshot ? 'selectionSources'
          and ${Boolean(snapshot.selectionSources)} and e.snapshot->>'importedAt' is distinct from ${snapshot.baseRevision ?? null}::text
          and e.snapshot <> ${JSON.stringify(snapshot)}::jsonb) as stale_capture,
        (exists(select 1 from existing_source) or (select count(*) from opponent_drafts where team_id = ${teamId} and snapshot->>'source' is distinct from 'nxt5') < ${OPPONENT_LIMITS.drafts}) as draft_capacity
    ), eligible as (
      select 1 from validation where authorized and match_exists and not source_linked_elsewhere and not stale_capture and draft_capacity
    ), released as (
      update opponent_drafts set match_id = null
      where team_id = ${teamId} and match_id = ${matchId}
        and (source_id <> ${snapshot.sourceId} or game_number <> ${snapshot.gameNumber})
        and exists(select 1 from eligible)
      returning id
    ), saved as (
      insert into opponent_drafts(team_id, match_id, ally_side, source_id, game_number, source_url, snapshot, imported_by)
      select ${teamId}::uuid, target_match.id, ${allySide}, ${snapshot.sourceId}, ${snapshot.gameNumber},
        ${snapshot.sourceUrl}, ${JSON.stringify(snapshot)}::jsonb, ${userId}::uuid
      from eligible cross join target_match cross join (select count(*) from released) release_done
      on conflict(team_id, source_id, game_number) do update set
        match_id = excluded.match_id, ally_side = excluded.ally_side,
        source_url = excluded.source_url, snapshot = case when excluded.snapshot ? 'selectionSources'
          and not opponent_drafts.snapshot ? 'selectionSources' and not opponent_drafts.snapshot ? 'dataVisibility'
          then opponent_drafts.snapshot else excluded.snapshot end,
        imported_by = excluded.imported_by, imported_at = now()
      returning *
    )
    select validation.*, (select to_jsonb(saved) || jsonb_build_object('match_opponent_id', target_match.opponent_id)
      from saved cross join target_match) as draft from validation
  `);
  if (!result.match_exists) throw failure('Partie introuvable dans cette équipe.', 404, 'DRAFT_MATCH_NOT_FOUND');
  if (result.stale_capture) throw failure('Les sélections ont été modifiées. Vérifie à nouveau la draft.', 409, 'DRAFT_PREVIEW_STALE');
  if (result.source_linked_elsewhere) {
    throw failure('Cette draft est déjà liée à une autre partie. Détache-la de cette partie avant de la réutiliser.', 409, 'DRAFT_ALREADY_LINKED');
  }
  if (!result.draft_capacity || !result.draft) {
    throw failure(`Ce prototype accepte ${OPPONENT_LIMITS.drafts} drafts par équipe.`, 409, 'OPPONENT_LIMIT_REACHED');
  }
  return draftView(result.draft);
}

export async function unlinkMatchDraft(teamId: string, userId: string, matchId: string) {
  const result = await mutateOpponentTeam(teamId, userId, tx => tx`
    with authorized as (
      select id from teams t where t.id = ${teamId} and (t.owner_id = ${userId} or exists (
        select 1 from team_members m where m.team_id = t.id and m.user_id = ${userId} and m.role = any(${TEAM_STAFF_ROLES}::text[])
      ))
    ), target_match as (
      select id from matches where team_id = ${teamId} and id = ${matchId} for key share
    ), unlinked as (
      update opponent_drafts set match_id = null
      where team_id = ${teamId} and match_id = ${matchId}
        and exists(select 1 from authorized) and exists(select 1 from target_match)
      returning id
    )
    select exists(select 1 from authorized) as authorized, exists(select 1 from target_match) as match_exists,
      (select count(*) from unlinked) as unlinked
  `);
  if (!result.match_exists) throw failure('Partie introuvable dans cette équipe.', 404, 'DRAFT_MATCH_NOT_FOUND');
}
