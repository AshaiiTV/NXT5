import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  pg: null as any,
  statements: [] as string[],
  matchQuery: null as null | { query: string; params: unknown[] },
  afterQuery: null as null | ((query: string) => void),
  beforeBatch: null as null | (() => Promise<void>),
  beforeCategorySeed: null as null | (() => Promise<void>)
}));

// Keep the real Neon query builder, parameter encoding and HTTP batch protocol.
// Only its transport is replaced: every statement runs against local PostgreSQL
// (PGlite). A failed batch therefore rolls back in the engine, not in a mock.
vi.mock('../../netlify/functions/_lib/db', async () => {
  const { neon, neonConfig } = await import('@neondatabase/serverless');
  neonConfig.fetchFunction = async (_url, options: any) => {
    const body = JSON.parse(options.body);
    async function execute(connection: any, statement: any) {
      database.statements.push(statement.query);
      if (statement.query.includes('from match_page matches')) database.matchQuery = statement;
      const result = await connection.query(statement.query, statement.params);
      database.afterQuery?.(statement.query);
      return {
        fields: result.fields,
        rows: result.rows.map((row: any) => result.fields.map((field: any) => {
          const value = row[field.name];
          if (value === null || value === undefined) return null;
          if (field.dataTypeID === 114 || field.dataTypeID === 3802) return JSON.stringify(value);
          if (typeof value === 'boolean') return value ? 't' : 'f';
          if (value instanceof Date) return value.toISOString().replace('T', ' ').replace('Z', field.dataTypeID === 1184 ? '+00' : '');
          return String(value);
        })),
        rowCount: result.affectedRows ?? result.rows.length
      };
    }
    try {
      // Inject concurrent changes immediately before a mutation, whether the
      // endpoint uses an atomic batch or the former standalone write.
      // Category seeding first reads existing defaults without a lock: inject
      // there too, so a rename racing the whole initialization is still covered.
      const seedCheck = /select distinct team_id from match_categories/.test(body.query || '');
      if (body.queries || seedCheck || /update matches\s+set review_status|(?:insert into|update|delete from) match_archives/.test(body.query || '')) {
        const categorySeed = seedCheck || body.queries?.some((statement: any) => /insert into match_categories/.test(statement.query) && /where not exists/.test(statement.query));
        const hook = categorySeed ? 'beforeCategorySeed' : 'beforeBatch';
        const beforeBatch = database[hook];
        database[hook] = null;
        await beforeBatch?.();
      }
      if (body.queries) {
        const results = await database.pg.transaction(async (tx: any) => {
          const rows = [];
          for (const statement of body.queries) rows.push(await execute(tx, statement));
          return rows;
        });
        return new Response(JSON.stringify({ results }));
      }
      return new Response(JSON.stringify(await execute(database.pg, body)));
    } catch (error: any) {
      return new Response(JSON.stringify({ message: error.message, code: error.code, constraint: error.constraint }), { status: 400 });
    }
  };
  return { sql: neon('postgresql://test:test@local-test.invalid/nxt5') };
});

import { persistAnalyzedMatch, rebuildChampionPool } from '../../netlify/functions/_lib/analytics';
import { loadMatchPage } from '../../netlify/functions/_lib/match-page';
import bootstrap from '../../netlify/functions/bootstrap';
import importRiot from '../../netlify/functions/matches-import';
import { fetchRiotMatch } from '../../netlify/functions/_lib/riot';
import importFile from '../../netlify/functions/matches-import-file';
import manageCategories from '../../netlify/functions/match-categories-manage';
import { seedDefaultMatchCategories } from '../../netlify/functions/_lib/match-categories';
import manageMatches from '../../netlify/functions/matches-manage';
import manageArchives from '../../netlify/functions/match-archives-manage';
import linkAccount from '../../netlify/functions/players-link-account';
import manageReports from '../../netlify/functions/reports-manage';
import { canonicalChampion } from '../../shared/champions.js';
import removeMember from '../../netlify/functions/team-member-remove';
import availability from '../../netlify/functions/player-availability-manage';
import manualPool from '../../netlify/functions/champion-pool-manual';
import { sendNotification } from '../../netlify/functions/_lib/email';
import importRoster from '../../netlify/functions/players-import-roster';

vi.mock('../../netlify/functions/_lib/auth', () => ({
  assertSessionSecret: () => {},
  sha256: (value: string) => value,
  requireAuth: async () => ({ id: '00000000-0000-4000-8000-000000000001' })
}));
vi.mock('../../netlify/functions/_lib/rate-limit', () => ({ assertRateLimit: async () => {}, assertSubjectRateLimit: async () => {} }));
vi.mock('../../netlify/functions/_lib/team-member-emails', () => ({ getTeamMemberEmails: async () => ['subscriber@example.test'], ensureUserNotificationColumns: async () => {} }));
vi.mock('../../netlify/functions/_lib/email', async (importOriginal) => ({ ...(await importOriginal<object>()), sendNotification: vi.fn() }));
vi.mock('../../netlify/functions/_lib/riot', () => ({ fetchRiotMatch: vi.fn(() => { throw new Error('Unexpected Riot request in local file import'); }) }));

const userId = '00000000-0000-4000-8000-000000000001';
const teamId = '00000000-0000-4000-8000-000000000002';
const otherTeamId = '00000000-0000-4000-8000-000000000003';
const categoryId = '00000000-0000-4000-8000-000000000004';
const foreignCategoryId = '00000000-0000-4000-8000-000000000005';
const nextCategoryId = '00000000-0000-4000-8000-000000000006';
const roles = ['TOP', 'JGL', 'MID', 'ADC', 'SUP'];
const roster = roles.map((role, index) => ({
  id: `00000000-0000-4000-8000-00000000001${index}`,
  team_id: teamId, role, name: `Player${index}`, riot_id: `Player${index}#EUW`
}));

function importArgs(kills = 1): any {
  return {
    team: { id: teamId, name: 'Audit team' }, userId, gameId: 'EUW1_123456789',
    label: 'First scrim', categoryIds: [categoryId], allyTeamSide: 'BLUE', roster,
    laneAssignments: Object.fromEntries(roles.map((role, index) => [role, `Champion${index}`])),
    enemyLaneAssignments: Object.fromEntries(roles.map((role, index) => [role, `Champion${index + 5}`])),
    playerAssignments: Object.fromEntries(roster.map((player) => [player.role, player.id])),
    match: {
      metadata: { matchId: 'EUW1_123456789' },
      info: {
        gameDuration: 1800, gameVersion: '16.1.1',
        participants: Array.from({ length: 10 }, (_, index) => ({
          participantId: index + 1, teamId: index < 5 ? 100 : 200,
          championName: `Champion${index}`, summonerName: `Player${index}`,
          riotIdGameName: `Player${index}`, riotIdTagline: 'EUW',
          teamPosition: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][index % 5],
          kills, deaths: 1, assists: 2, totalMinionsKilled: 100,
          neutralMinionsKilled: 10, goldEarned: 10000,
          totalDamageDealtToChampions: 12000, visionScore: 10
        })),
        teams: [{ teamId: 100, win: true }, { teamId: 200, win: false }]
      }
    }
  };
}

async function storedMatch() {
  const matches = await database.pg.query('select * from matches order by id');
  const participants = await database.pg.query('select * from match_participants order by id');
  const archives = await database.pg.query('select * from match_raw_archives order by id');
  return { matches: matches.rows, participants: participants.rows, archives: archives.rows };
}

beforeAll(async () => {
  database.pg = new PGlite();
  // PGlite omits pgcrypto. Only invitation-code entropy is substituted; the
  // tables, constraints, indexes and triggers are the production schema.
  const schema = readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8')
    .replace('create extension if not exists pgcrypto;', '')
    .replaceAll('gen_random_bytes(5)', "decode('0000000000', 'hex')");
  await database.pg.exec(schema);
  await database.pg.exec(readFileSync(new URL('../../database/migrations/20260906_runtime_schema.sql', import.meta.url), 'utf8'));
  await database.pg.exec(readFileSync(new URL('../../database/migrations/20260928_team_activation_milestones.sql', import.meta.url), 'utf8'));
  await database.pg.exec(readFileSync(new URL('../../database/migrations/20260929_report_source.sql', import.meta.url), 'utf8'));
  // The bootstrap report feed reads this column from 20260922_discord_bot_workflows.sql.
  await database.pg.exec("alter table reports add column if not exists discord_status text not null default 'published'");
  for (const file of ['20261012_opponents_drafts.sql', '20261012_match_drafts.sql', '20261012_match_opponents.sql', '20261012_group_opponents.sql']) {
    await database.pg.exec(readFileSync(new URL(`../../database/migrations/${file}`, import.meta.url), 'utf8'));
  }
  await database.pg.exec(`create table if not exists app_schema_migrations (
    migration_key text primary key, applied_at timestamptz not null default now(), checksum text
  ); insert into app_schema_migrations(migration_key) values ('audit-runtime-20260906-v1'),
    ('opponents-drafts-20261012-v1'), ('match-drafts-20261012-v1'), ('match-opponents-20261012-v1'), ('group-opponents-20261012-v1')`);
}, 20_000);

beforeEach(async () => {
  // These integration tests simulate a local invocation, including on Netlify CI.
  for (const key of ['AWS_LAMBDA_FUNCTION_NAME', 'LAMBDA_TASK_ROOT', 'SITE_ID']) vi.stubEnv(key, '');
  vi.stubEnv('CONTEXT', 'dev');
  database.beforeBatch = null;
  database.beforeCategorySeed = null;
  database.afterQuery = null;
  await database.pg.exec('alter table match_participants drop constraint if exists reject_test_stat; alter table champion_pool drop constraint if exists reject_pool_refresh; truncate users cascade');
  await database.pg.query('insert into users(id, account_name, name, password_hash) values ($1, $2, $3, $4)', [userId, 'test', 'Test account', 'unused']);
  for (const id of [teamId, otherTeamId]) {
    await database.pg.query('insert into teams(id, owner_id, name, tag) values ($1, $2, $3, $4)', [id, userId, id, 'TEST']);
  }
  for (const player of roster) {
    await database.pg.query('insert into players(id, team_id, name, riot_id, role) values ($1, $2, $3, $4, $5)', [player.id, teamId, player.name, player.riot_id, player.role]);
  }
  for (const [id, team, name] of [[categoryId, teamId, 'Scrim'], [nextCategoryId, teamId, 'Tournament'], [foreignCategoryId, otherTeamId, 'Other team']]) {
    await database.pg.query('insert into match_categories(id, team_id, name) values ($1, $2, $3)', [id, team, name]);
  }
  database.statements = [];
  database.matchQuery = null;
  vi.mocked(sendNotification).mockClear();
});

afterAll(async () => { await database.pg?.close(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('opponent affiliation within the match import transaction', () => {
  const query = async (sql: string, params: unknown[] = []) => (await database.pg.query(sql, params)).rows;
  const opponent = async (name = 'OPIF', selectedTeam = teamId) => (await query(
    'insert into team_opponents(team_id,name,normalized_name,notes) values($1,$2,$3,$4) returning *',
    [selectedTeam, name, name.toLowerCase(), 'Existing preparation notes']))[0];
  const groupFor = async (matchId: string, opponentId: string | null = null) => (await query(
    "insert into match_archives(team_id,created_by,name,match_ids,opponent_id) values($1,$2,'Linked scrim',$3::jsonb,$4) returning *",
    [teamId, userId, JSON.stringify([matchId]), opponentId]))[0];
  const submit = (kind: string, body: object) => (kind === 'file' ? importFile : importRiot)(new Request('https://nxt5.example/test', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://nxt5.example' }, body: JSON.stringify({ teamId, ...body })
  }), { deploy: { context: 'dev' } } as any);

  it.each(['file', 'riot'])('attaches an explicitly selected opponent through the %s import endpoint', async kind => {
    const selected = await opponent(); const args = importArgs();
    vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    const response = await submit(kind, { ...args, payload: args.match, opponentId: selected.id });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ firstImport: true, match: { opponent_id: selected.id } });
    const stored = await storedMatch();
    expect(stored.matches).toHaveLength(1); expect(stored.participants).toHaveLength(10);
    expect(stored.matches[0].opponent_id).toBe(selected.id);
    expect(await query('select * from team_opponents')).toEqual([selected]);
    expect(await query('select * from opponent_drafts')).toEqual([]);
  });

  it.each(['file', 'riot'])('creates and reuses a normalized opponent from the %s envelope without overwriting its notes', async kind => {
    const args = importArgs(); vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    const first = await submit(kind, { ...args, payload: args.match, newOpponentName: '  ＯＰＩＦ   Academy  ' });
    expect(first.status).toBe(200);
    const opponentId = (await first.json()).match.opponent_id;
    expect(await query('select id,name,normalized_name from team_opponents')).toEqual([{ id: opponentId, name: 'OPIF Academy', normalized_name: 'opif academy' }]);
    await query("update team_opponents set notes='Keep scouting' where id=$1", [opponentId]);
    const nextArgs = importArgs(2);
    vi.mocked(fetchRiotMatch).mockResolvedValue(nextArgs.match);
    const next = await submit(kind, { ...nextArgs, payload: nextArgs.match, newOpponentName: 'opif academy' });
    expect(next.status).toBe(200); expect((await next.json()).match.opponent_id).toBe(opponentId);
    expect(await query('select id,notes from team_opponents')).toEqual([{ id: opponentId, notes: 'Keep scouting' }]);
    expect((await storedMatch()).matches).toHaveLength(1);
  });

  it.each(['file', 'riot'])('preserves affiliation when the %s request omits both explicit fields', async kind => {
    const selected = await opponent();
    const first = await persistAnalyzedMatch({ ...importArgs(), opponentId: selected.id });
    await groupFor(first.id, selected.id);
    const nextArgs = importArgs(2);
    // Source metadata has no authority, even if a file names a real foreign ID.
    const foreign = await opponent('Foreign opponent', otherTeamId);
    Object.assign(nextArgs.match, { opponentId: foreign.id, newOpponentName: 'Injected file opponent' });
    Object.assign(nextArgs.match.metadata, { opponentId: foreign.id, newOpponentName: 'Injected metadata' });
    vi.mocked(fetchRiotMatch).mockResolvedValue(nextArgs.match);
    const response = await submit(kind, { ...nextArgs, payload: nextArgs.match });
    expect(response.status).toBe(200);
    expect((await response.json()).match).toMatchObject({ id: first.id, opponent_id: selected.id });
    expect(await query('select id from team_opponents where team_id=$1', [teamId])).toEqual([{ id: selected.id }]);
  });

  it('ignores uploaded opponent names and identifiers when no explicit choice exists on a first file import', async () => {
    const args = importArgs(); const foreign = await opponent('Foreign', otherTeamId);
    Object.assign(args.match, { opponentId: foreign.id, newOpponentName: 'Uploaded team' });
    const response = await submit('file', { ...args, payload: { match: args.match, opponentId: foreign.id, newOpponentName: 'Uploaded wrapper', metadata: { opponentId: foreign.id } } });
    expect(response.status).toBe(200); expect((await response.json()).match.opponent_id).toBeNull();
    expect(await query('select id from team_opponents where team_id=$1', [teamId])).toEqual([]);
  });

  it('changes the opponent only when a new explicit choice accompanies a reimport', async () => {
    const first = await opponent(); const second = await opponent('Second team');
    const saved = await persistAnalyzedMatch({ ...importArgs(), opponentId: first.id });
    const updated = await persistAnalyzedMatch({ ...importArgs(2), opponentId: second.id });
    expect(updated).toMatchObject({ id: saved.id, opponent_id: second.id, firstImport: false, inserted: false });
    const created = await persistAnalyzedMatch({ ...importArgs(3), newOpponentName: 'Third team' });
    expect(created.id).toBe(saved.id); expect(created.opponent_id).not.toBe(second.id);
    expect(await query('select id from team_opponents')).toHaveLength(3);
  });

  it.each(['file', 'riot'])('rejects contradictory opponent choices on %s reimports of a linked group without changing the game', async kind => {
    const selected = await opponent(); const other = await opponent('Other team');
    const saved = await persistAnalyzedMatch({ ...importArgs(), opponentId: selected.id });
    await groupFor(saved.id, selected.id);
    const before = await storedMatch(); const opponentsBefore = await query('select * from team_opponents order by id');
    const args = importArgs(8); vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    for (const choice of [{ opponentId: other.id }, { newOpponentName: 'Incompatible new team' }]) {
      const response = await submit(kind, { ...args, payload: args.match, ...choice });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'MATCH_OPPONENT_LINKED_GROUP' });
      expect(await storedMatch()).toEqual(before);
      expect(await query('select * from team_opponents order by id')).toEqual(opponentsBefore);
    }
  });

  it.each(['file', 'riot'])('permits the same opponent ID or normalized name when reimporting a linked group through %s', async kind => {
    const selected = await opponent();
    const saved = await persistAnalyzedMatch({ ...importArgs(), opponentId: selected.id });
    const archive = await groupFor(saved.id, selected.id);
    const args = importArgs(8); vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    for (const choice of [{ opponentId: selected.id }, { newOpponentName: '  ｏｐｉｆ ' }]) {
      const response = await submit(kind, { ...args, payload: args.match, ...choice });
      expect(response.status).toBe(200);
      expect((await response.json()).match).toMatchObject({ id: saved.id, opponent_id: selected.id });
    }
    expect(await query('select * from team_opponents')).toEqual([selected]);
    expect(await query('select * from match_archives')).toEqual([archive]);
    expect((await storedMatch()).participants.every((row: any) => row.kills === 8)).toBe(true);
  });

  it.each(['existing-id', 'new-name'])('rolls back a %s affiliation and all import writes when a group is linked after preflight', async mode => {
    const selected = await opponent(); const other = await opponent('Other team');
    const saved = await persistAnalyzedMatch({ ...importArgs(), opponentId: selected.id });
    const archive = await groupFor(saved.id);
    const before = await storedMatch(); const opponentsBefore = await query('select * from team_opponents order by id');
    const poolBefore = await query('select * from champion_pool order by id');
    const reportsBefore = await query('select * from reports order by id');
    database.beforeBatch = async () => { await query('update match_archives set opponent_id=$1 where id=$2', [selected.id, archive.id]); };
    const choice = mode === 'existing-id' ? { opponentId: other.id } : { newOpponentName: 'Must roll back' };
    await expect(persistAnalyzedMatch({ ...importArgs(8), ...choice })).rejects.toMatchObject({ status: 409, code: 'NXT5_IMPORT_REFERENCE_CHANGED' });
    expect(await storedMatch()).toEqual(before);
    expect(await query('select * from team_opponents order by id')).toEqual(opponentsBefore);
    expect(await query('select * from champion_pool order by id')).toEqual(poolBefore);
    expect(await query('select * from reports order by id')).toEqual(reportsBefore);
    expect(await query('select opponent_id from match_archives where id=$1', [archive.id])).toEqual([{ opponent_id: selected.id }]);
  });

  it('rejects ambiguous or invalid explicit choices before any mutation', async () => {
    const selected = await opponent(); await persistAnalyzedMatch(importArgs());
    const before = await storedMatch(); database.statements = [];
    for (const input of [{ opponentId: selected.id, newOpponentName: 'Ambiguous' }, { opponentId: null },
      { opponentId: '' }, { opponentId: 'invalid' }, { newOpponentName: null }, { newOpponentName: '' },
      { newOpponentName: 'x'.repeat(81) }, { newOpponentName: {} }]) {
      await expect(persistAnalyzedMatch({ ...importArgs(2), ...input })).rejects.toMatchObject({ status: 400 });
    }
    expect(database.statements.some(statement => /\b(insert|update|delete)\b/i.test(statement))).toBe(false);
    expect(await storedMatch()).toEqual(before);
  });

  it('rejects an existing opponent from another team or an unknown ID without changing the match', async () => {
    const local = await opponent(); const foreign = await opponent('Foreign', otherTeamId);
    await persistAnalyzedMatch({ ...importArgs(), opponentId: local.id });
    const before = await storedMatch();
    for (const opponentId of [foreign.id, '00000000-0000-4000-8000-000000000098']) {
      await expect(persistAnalyzedMatch({ ...importArgs(2), opponentId })).rejects.toMatchObject({ status: 404, code: 'OPPONENT_NOT_FOUND' });
    }
    expect(await storedMatch()).toEqual(before);
  });

  it.each([false, true])('rolls back the created opponent and all match data after participant rejection, reimport=%s', async reimport => {
    if (reimport) await persistAnalyzedMatch({ ...importArgs(), newOpponentName: 'Existing team' });
    const before = await storedMatch(); const opponentsBefore = await query('select * from team_opponents');
    await database.pg.exec('alter table match_participants add constraint reject_test_stat check(kills <> 666)');
    await expect(persistAnalyzedMatch({ ...importArgs(666), newOpponentName: 'Must roll back' })).rejects.toMatchObject({ code: '23514' });
    expect(await storedMatch()).toEqual(before);
    expect(await query('select * from team_opponents')).toEqual(opponentsBefore);
    expect((await query('select first_import_at from teams where id=$1', [teamId]))[0].first_import_at === null).toBe(!reimport);
  });

  it('enforces the opponent quota while permitting reuse of an existing normalized name at capacity', async () => {
    const existing = await opponent();
    await query("insert into team_opponents(team_id,name,normalized_name) select $1,'Team '||n,'team '||n from generate_series(1,99)n", [teamId]);
    await expect(persistAnalyzedMatch({ ...importArgs(), newOpponentName: 'Over quota' })).rejects.toMatchObject({ status: 409, code: 'OPPONENT_LIMIT_REACHED' });
    expect((await storedMatch()).matches).toHaveLength(0);
    expect(await persistAnalyzedMatch({ ...importArgs(), newOpponentName: '  opif ' })).toMatchObject({ opponent_id: existing.id });
    expect(await query('select id from team_opponents')).toHaveLength(100);
    expect(await query('select notes from team_opponents where id=$1', [existing.id])).toEqual([{ notes: existing.notes }]);
  });

  it('rechecks capacity under the team lock if another writer fills the last slot after preflight', async () => {
    await query("insert into team_opponents(team_id,name,normalized_name) select $1,'Team '||n,'team '||n from generate_series(1,99)n", [teamId]);
    database.beforeBatch = async () => { await opponent('Last slot'); };
    await expect(persistAnalyzedMatch({ ...importArgs(), newOpponentName: 'Racing team' })).rejects.toMatchObject({ status: 409, code: 'NXT5_IMPORT_REFERENCE_CHANGED' });
    expect((await storedMatch()).matches).toHaveLength(0);
    expect(await query('select id from team_opponents')).toHaveLength(100);
    expect(await query("select id from team_opponents where normalized_name='racing team'")).toHaveLength(0);
    expect((await query('select first_import_at from teams where id=$1', [teamId]))[0].first_import_at).toBeNull();
  });

  it('rechecks opponent existence and staff permission before committing any new affiliation', async () => {
    const selected = await opponent();
    database.beforeBatch = async () => { await query('delete from team_opponents where id=$1', [selected.id]); };
    await expect(persistAnalyzedMatch({ ...importArgs(), opponentId: selected.id })).rejects.toMatchObject({ status: 409, code: 'NXT5_IMPORT_REFERENCE_CHANGED' });
    expect((await storedMatch()).matches).toHaveLength(0);
    const otherOwner = '00000000-0000-4000-8000-000000000099';
    await query("insert into users(id,account_name,name,password_hash) values($1,'other-owner','Owner','disabled')", [otherOwner]);
    database.beforeBatch = async () => { await query('update teams set owner_id=$1 where id=$2', [otherOwner, teamId]); };
    await expect(persistAnalyzedMatch({ ...importArgs(), newOpponentName: 'Unauthorized orphan' })).rejects.toMatchObject({ status: 409 });
    expect((await storedMatch()).matches).toHaveLength(0); expect(await query('select id from team_opponents')).toHaveLength(0);
  });
});

describe('cancelled match import requests', () => {
  function request(args: any, signal: AbortSignal, payload = args.match) {
    return new Request('https://nxt5.example/test', {
      method: 'POST', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...args, teamId, payload })
    });
  }

  async function expectNoImport() {
    expect(await storedMatch()).toEqual({ matches: [], participants: [], archives: [] });
    expect((await database.pg.query('select * from reports')).rows).toEqual([]);
    expect((await database.pg.query("select * from audit_logs where action in ('match.import','match.import_file')")).rows).toEqual([]);
    expect((await database.pg.query('select first_import_at from teams where id=$1', [teamId])).rows[0].first_import_at).toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  }

  it.each(['file', 'riot'])('rejects an already cancelled %s request before work starts', async kind => {
    const args = importArgs();
    const controller = new AbortController();
    controller.abort();
    vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    const response = await (kind === 'file' ? importFile : importRiot)(request(args, controller.signal), {} as any);
    expect(response.status).toBe(408);
    expect(await response.json()).toMatchObject({ code: 'NXT5_IMPORT_CANCELLED' });
    expect(database.statements).toEqual([]);
    await expectNoImport();
  });

  it.each(['file', 'riot'])('cancels the Riot lookup for a %s request without persisting', async kind => {
    const args = importArgs();
    const controller = new AbortController();
    vi.mocked(fetchRiotMatch).mockImplementationOnce(async (_gameId, options) => {
      controller.abort();
      options?.signal?.throwIfAborted();
      return args.match;
    });
    // The file path also accepts an envelope containing only a Riot game ID.
    const response = await (kind === 'file' ? importFile : importRiot)(request(args, controller.signal, { gameId: args.gameId }), {} as any);
    expect(response.status).toBe(408);
    expect(await response.json()).toMatchObject({ code: 'NXT5_IMPORT_CANCELLED' });
    expect(vi.mocked(fetchRiotMatch).mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(true);
    await expectNoImport();
  });

  it('rechecks a local file cancellation after reference reads and before the transaction', async () => {
    const controller = new AbortController();
    database.afterQuery = query => {
      if (/select id from match_categories where team_id/.test(query)) controller.abort();
    };
    const response = await importFile(request(importArgs(), controller.signal), {} as any);
    expect(response.status).toBe(408);
    expect(await response.json()).toMatchObject({ code: 'NXT5_IMPORT_CANCELLED' });
    await expectNoImport();
  });

  it('completes an atomic write already started when cancellation arrives', async () => {
    const controller = new AbortController();
    database.beforeBatch = async () => { controller.abort(); };
    const response = await importFile(request(importArgs(), controller.signal), {} as any);
    expect(controller.signal.aborted).toBe(true);
    expect(response.status).toBe(200);
    expect((await storedMatch()).matches).toHaveLength(1);
    expect((await storedMatch()).participants).toHaveLength(10);
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });
});

describe('atomic match imports against PostgreSQL', () => {
  it.each([
    ['file', 'remove', false], ['riot', 'remove', true],
    ['file', 'demote', true], ['riot', 'demote', false]
  ])('rejects a %s import after staff %s, preserving existing data=%s', async (kind, change, reimport) => {
    if (reimport) await persistAnalyzedMatch(importArgs());
    const previous = await storedMatch();
    const beforeReports = (await database.pg.query('select * from reports order by id')).rows;
    const otherUserId = '00000000-0000-4000-8000-000000000099';
    await database.pg.query("insert into users(id,account_name,name,password_hash) values($1,'owner','Owner','unused')", [otherUserId]);
    await database.pg.query('update teams set owner_id=$1 where id=$2', [otherUserId, teamId]);
    await database.pg.query("insert into team_members(team_id,user_id,role) values($1,$2,'coach') on conflict(team_id,user_id) do update set role='coach'", [teamId, userId]);
    database.beforeBatch = async () => {
      await database.pg.query(change === 'remove'
        ? 'delete from team_members where team_id=$1 and user_id=$2'
        : "update team_members set role='player' where team_id=$1 and user_id=$2", [teamId, userId]);
    };
    const args = importArgs(9);
    vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    const response = await (kind === 'file' ? importFile : importRiot)(new Request('https://nxt5.example/test', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...args, teamId, payload: args.match })
    }), {} as any);
    expect(response.status).toBe(409);
    expect(await storedMatch()).toEqual(previous);
    expect((await database.pg.query('select * from reports order by id')).rows).toEqual(beforeReports);
    expect((await database.pg.query("select * from audit_logs where action in ('match.import','match.import_file')")).rows).toEqual([]);
    expect(sendNotification).not.toHaveBeenCalled();
    if (!reimport) expect((await database.pg.query('select first_import_at from teams where id=$1', [teamId])).rows[0].first_import_at).toBeNull();
  });

  it.each(['BLUE', 'RED'])('persists explicit participant selections and enemy role swaps with anonymous names on %s side', async (side) => {
    const args = importArgs();
    args.allyTeamSide = side;
    const allyOffset = side === 'BLUE' ? 0 : 5;
    const enemyOffset = side === 'BLUE' ? 5 : 0;
    args.laneAssignments = Object.fromEntries(roles.map((role, index) => [role, `participant:${allyOffset + index + 1}`]));
    args.enemyLaneAssignments = Object.fromEntries(roles.map((role, index) => [role, `participant:${enemyOffset + index + 1}`]));
    [args.enemyLaneAssignments.TOP, args.enemyLaneAssignments.JGL] = [args.enemyLaneAssignments.JGL, args.enemyLaneAssignments.TOP];
    for (const participant of args.match.info.participants) {
      participant.summonerName = 'Anonymous';
      participant.riotIdGameName = 'Anonymous';
      participant.riotIdTagline = '';
    }

    await persistAnalyzedMatch(args);
    const saved = await storedMatch();
    expect(saved.participants).toHaveLength(10);
    for (const [teamKey, assignments] of [['ALLY', args.laneAssignments], ['ENEMY', args.enemyLaneAssignments]]) {
      const participants = saved.participants.filter((row: any) => row.team_key === teamKey);
      expect(Object.fromEntries(participants.map((row: any) => [row.role, `participant:${row.raw.participantId}`]))).toEqual(assignments);
      if (teamKey === 'ALLY') expect(participants.every((row: any) => row.player_id === args.playerAssignments[row.role])).toBe(true);
    }
  });

  it('keeps legacy champion, summoner-name and Riot-ID assignments compatible', async () => {
    const args = importArgs();
    args.laneAssignments.TOP = ' player0 # euw ';
    args.laneAssignments.JGL = 'Player1';
    args.enemyLaneAssignments.TOP = ' player6 # euw ';
    args.enemyLaneAssignments.JGL = 'Player5';
    await persistAnalyzedMatch(args);
    const saved = await storedMatch();
    expect(saved.participants.find((row: any) => row.raw.participantId === 7)).toMatchObject({ team_key: 'ENEMY', role: 'TOP' });
    expect(saved.participants.find((row: any) => row.raw.participantId === 6)).toMatchObject({ team_key: 'ENEMY', role: 'JGL' });
    expect(saved.participants.filter((row: any) => row.team_key === 'ALLY').every((row: any) => row.player_id === args.playerAssignments[row.role])).toBe(true);
  });

  it.each([
    ['laneAssignments', 'participant:6'],
    ['laneAssignments', 'participant:11'],
    ['laneAssignments', 'participant:1x'],
    ['laneAssignments', 'participant:2'],
    ['enemyLaneAssignments', 'participant:1'],
    ['enemyLaneAssignments', 'participant:11'],
    ['enemyLaneAssignments', 'participant:6x'],
    ['enemyLaneAssignments', 'participant:7'],
  ])('rejects invalid, wrong-side or duplicate %s token %s before changing the previous import', async (field, value) => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    database.statements = [];
    const next = importArgs(2);
    next.laneAssignments = Object.fromEntries(roles.map((role, index) => [role, `participant:${index + 1}`]));
    next.enemyLaneAssignments = Object.fromEntries(roles.map((role, index) => [role, `participant:${index + 6}`]));
    next[field].TOP = value;
    // An invalid explicit reference must not fall through to the legacy loose
    // name matcher, even when that normalized name exists in the right team.
    const participant = next.match.info.participants[field === 'laneAssignments' ? 0 : 5];
    participant.summonerName = value.replace(':', '');
    participant.riotIdGameName = participant.summonerName;
    participant.riotIdTagline = '';
    await expect(persistAnalyzedMatch(next)).rejects.toMatchObject({ status: 400 });
    expect(await storedMatch()).toEqual(before);
    expect(database.statements.some((query) => /\b(insert|update|delete)\b/i.test(query))).toBe(false);
  });

  it('reimports into the same match with one coherent participant set, archive and metadata', async () => {
    const first = await persistAnalyzedMatch(importArgs());
    const next = importArgs(7);
    next.label = 'Reviewed scrim';
    next.categoryIds = [nextCategoryId];
    const second = await persistAnalyzedMatch(next);
    const saved = await storedMatch();
    expect(second.id).toBe(first.id);
    expect(saved.matches).toHaveLength(1);
    expect(saved.matches[0]).toMatchObject({ id: first.id, created_by: userId, opponent: next.label, category_id: nextCategoryId, category_ids: [nextCategoryId] });
    expect(saved.participants).toHaveLength(10);
    expect(saved.participants.every((row: any) => row.match_id === first.id && row.kills === 7)).toBe(true);
    expect(saved.archives).toHaveLength(1);
    expect(saved.archives[0].payload.info.participants[0].kills).toBe(7);
    expect(saved.matches[0].raw.info.participants[0].kills).toBe(7);
  });

  it('rolls back the match, archive and deletion when PostgreSQL rejects the new participants', async () => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    await database.pg.exec('alter table match_participants add constraint reject_test_stat check (kills <> 666)');
    const next = importArgs(666);
    next.label = 'Must not overwrite';
    next.categoryIds = [nextCategoryId];
    await expect(persistAnalyzedMatch(next)).rejects.toMatchObject({ code: '23514' });
    expect(database.statements.some((query) => /delete from match_participants/i.test(query))).toBe(true);
    expect(await storedMatch()).toEqual(before);
  });

  it('does not migrate legacy categories outside an import that later rolls back', async () => {
    await persistAnalyzedMatch(importArgs());
    await database.pg.query('update match_categories set name = $1 where id = $2', ['Match officiel', categoryId]);
    const before = await storedMatch();
    await database.pg.exec('alter table match_participants add constraint reject_test_stat check (kills <> 666)');
    await expect(persistAnalyzedMatch(importArgs(666))).rejects.toMatchObject({ code: '23514' });
    expect(await storedMatch()).toEqual(before);
    const category = await database.pg.query('select name from match_categories where id = $1', [categoryId]);
    expect(category.rows).toEqual([{ name: 'Match officiel' }]);
  });

  it.each(['not-a-number', -1, 1.5, 2147483648])('rejects invalid persisted statistics (%s) without changing the previous import', async (value) => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    database.statements = [];
    const next = importArgs();
    next.match.info.participants[0].kills = value;
    await expect(persistAnalyzedMatch(next)).rejects.toMatchObject({ status: 400 });
    expect(await storedMatch()).toEqual(before);
    expect(database.statements.some((query) => /\b(insert|update|delete)\b/i.test(query))).toBe(false);
  });

  it('rejects a category belonging to another team before changing any imported data', async () => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const next = importArgs(2);
    next.categoryIds = [foreignCategoryId];
    await expect(persistAnalyzedMatch(next)).rejects.toMatchObject({ status: 404 });
    expect(await storedMatch()).toEqual(before);
  });

  it.each([{ categoryIds: undefined }, { categoryIds: [] }])('rejects an untagged reimport (%j) without replacing the saved game', async ({ categoryIds }) => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    database.statements = [];
    await expect(persistAnalyzedMatch({ ...importArgs(2), categoryIds })).rejects.toMatchObject({
      status: 400, code: 'NXT5_MATCH_TAG_REQUIRED', message: 'Ajoute au moins un tag à la partie.'
    });
    expect(await storedMatch()).toEqual(before);
    expect(database.statements.some((query) => /\b(insert|update|delete)\b/i.test(query))).toBe(false);
  });

  describe.each([['file', importFile], ['Riot', importRiot]] as const)('%s import requires a tag', (source, handler) => {
    async function submit(categoryIds: unknown, previewOnly = false) {
      const args = importArgs();
      if (source === 'Riot') vi.mocked(fetchRiotMatch).mockResolvedValueOnce(args.match);
      return handler(new Request('https://nxt5.example/.netlify/functions/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teamId, gameId: args.gameId, payload: { match: args.match }, label: args.label,
          laneAssignments: args.laneAssignments, enemyLaneAssignments: args.enemyLaneAssignments,
          playerAssignments: args.playerAssignments, allyTeamSide: args.allyTeamSide, categoryIds, previewOnly })
      }), {} as any);
    }

    it.each([{ categoryIds: undefined }, { categoryIds: [] }, { categoryIds: ['  '] }])('rejects absent or empty tags (%j) before saving or notifying', async ({ categoryIds }) => {
      const response = await submit(categoryIds);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: 'Ajoute au moins un tag à la partie.', code: 'NXT5_MATCH_TAG_REQUIRED' });
      expect(await storedMatch()).toEqual({ matches: [], participants: [], archives: [] });
      expect((await database.pg.query('select first_import_at from teams where id = $1', [teamId])).rows[0].first_import_at).toBeNull();
      expect(vi.mocked(sendNotification)).not.toHaveBeenCalled();
      expect(database.statements.some((query) => /\b(insert|update|delete)\b/i.test(query))).toBe(false);
    });

    it('still previews an untagged file without creating a match', async () => {
      const response = await submit(undefined, true);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ gameId: importArgs().gameId, match: { teams: expect.any(Array) } });
      expect(await storedMatch()).toEqual({ matches: [], participants: [], archives: [] });
      expect(vi.mocked(sendNotification)).not.toHaveBeenCalled();
    });
  });

  it('rejects a profile outside the roster instead of silently detaching participants', async () => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const next = importArgs(2);
    next.playerAssignments.TOP = userId;
    await expect(persistAnalyzedMatch(next)).rejects.toMatchObject({ status: 400 });
    expect(await storedMatch()).toEqual(before);
  });

  it('rechecks a category deleted after validation and preserves the prior match', async () => {
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const next = importArgs(2);
    next.categoryIds = [nextCategoryId];
    database.beforeBatch = async () => {
      await database.pg.query('delete from match_categories where id = $1', [nextCategoryId]);
    };
    await expect(persistAnalyzedMatch(next)).rejects.toMatchObject({ status: 409 });
    expect(await storedMatch()).toEqual(before);
  });

  it('keeps one complete version when two callers import the same game', async () => {
    // PGlite serializes connections. This exercises overlapping callers and the
    // real unique constraints; multi-connection row-lock contention needs Neon.
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await Promise.all([persistAnalyzedMatch(importArgs(2)), persistAnalyzedMatch(importArgs(3))]);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
    const saved = await storedMatch();
    expect(saved.matches).toHaveLength(1);
    expect(saved.participants).toHaveLength(10);
    expect(saved.archives).toHaveLength(1);
    const kills = saved.matches[0].raw.info.participants[0].kills;
    expect(saved.participants.every((row: any) => row.kills === kills)).toBe(true);
    expect(saved.archives[0].payload.info.participants[0].kills).toBe(kills);
  });

  it('passes labels and categories from the file endpoint into the atomic import', async () => {
    const args = importArgs();
    const request = new Request('https://nxt5.example/.netlify/functions/matches-import-file', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId, payload: { match: args.match }, label: args.label, categoryIds: args.categoryIds,
        laneAssignments: args.laneAssignments, enemyLaneAssignments: args.enemyLaneAssignments,
        playerAssignments: args.playerAssignments, allyTeamSide: args.allyTeamSide })
    });
    const response = await importFile(request, {} as any);
    expect(response.status).toBe(200);
    const saved = await storedMatch();
    expect(saved.matches[0]).toMatchObject({ opponent: args.label, category_ids: [categoryId] });
    expect(saved.archives[0].payload.nxt5Label).toBe(args.label);
    expect(saved.participants).toHaveLength(10);
  });

  it.each([categoryId, nextCategoryId])('removes tag %s while retaining the other valid tag', async (deleted) => {
    const args = importArgs();
    args.categoryIds = [categoryId, nextCategoryId];
    await persistAnalyzedMatch(args);
    const request = new Request('https://nxt5.example/.netlify/functions/match-categories-manage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', teamId, categoryId: deleted })
    });
    const response = await manageCategories(request, {} as any);
    expect(response.status).toBe(200);
    const saved = await storedMatch();
    const expected = args.categoryIds.filter((id: string) => id !== deleted);
    expect(saved.matches[0].category_ids).toEqual(expected);
    expect(saved.matches[0].category_id).toBe(expected[0]);
    expect(saved.participants).toHaveLength(10);
  });

  it('does not replace another team’s copy of the same Riot game', async () => {
    const first = await persistAnalyzedMatch(importArgs(2));
    const other = importArgs(3);
    other.team = { id: otherTeamId, name: 'Other team' };
    other.categoryIds = [foreignCategoryId];
    other.roster = roster.map((player, index) => ({ ...player, team_id: otherTeamId, id: `00000000-0000-4000-8000-00000000002${index}` }));
    other.playerAssignments = Object.fromEntries(other.roster.map((player: any) => [player.role, player.id]));
    for (const player of other.roster) {
      await database.pg.query('insert into players(id, team_id, name, riot_id, role) values ($1, $2, $3, $4, $5)', [player.id, otherTeamId, player.name, player.riot_id, player.role]);
    }
    const second = await persistAnalyzedMatch(other);
    await persistAnalyzedMatch(importArgs(9));
    const saved = await storedMatch();
    expect(saved.matches).toHaveLength(2);
    expect(saved.archives).toHaveLength(2);
    expect(saved.participants.filter((row: any) => row.match_id === first.id).every((row: any) => row.kills === 9)).toBe(true);
    const otherParticipants = saved.participants.filter((row: any) => row.match_id === second.id);
    expect(otherParticipants).toHaveLength(10);
    expect(otherParticipants.every((row: any) => row.kills === 3)).toBe(true);
    expect(saved.matches.find((row: any) => row.id === second.id).category_ids).toEqual([foreignCategoryId]);
  });
});

describe('editing match categories against PostgreSQL', () => {
  const ownerId = '00000000-0000-4000-8000-000000000099';
  const query = async (statement: string, params: unknown[] = []) => (await database.pg.query(statement, params)).rows;
  const submit = (body: object = {}) => manageCategories(new Request('https://nxt5.example/.netlify/functions/match-categories-manage', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'update', teamId, categoryId: nextCategoryId, name: 'Bootcamp', color: 'purple', ...body })
  }), {} as any);
  const category = async (id = nextCategoryId) => (await query('select * from match_categories where id=$1', [id]))[0];
  const audit = () => query("select * from audit_logs where action='match_categories.update' order by id");
  const makeStaff = async (role: string, memberTeamId = teamId) => {
    await query("insert into users(id,account_name,name,password_hash) values($1,'category-owner','Owner','unused')", [ownerId]);
    await query('update teams set owner_id=$1 where id=$2', [ownerId, teamId]);
    await query('insert into team_members(team_id,user_id,role) values($1,$2,$3) on conflict(team_id,user_id) do update set role=excluded.role', [memberTeamId, userId, role]);
  };

  it('renames and recolors for an owner, preserving IDs, match associations and repeated updates', async () => {
    await persistAnalyzedMatch({ ...importArgs(), categoryIds: [nextCategoryId, categoryId] });
    const before = await storedMatch();
    const previousCategory = await category();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await submit();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ category: { id: nextCategoryId, team_id: teamId, name: 'Bootcamp', color: 'purple' } });
      expect(await storedMatch()).toEqual(before);
    }
    expect(await category()).toMatchObject({ id: nextCategoryId, created_at: previousCategory.created_at, name: 'Bootcamp', color: 'purple' });
    expect(await audit()).toHaveLength(2);
    expect((await audit())[0].metadata).toEqual({ teamId, name: 'Bootcamp', color: 'purple' });
  });

  it.each(['captain', 'coach', 'assistant', 'analyst', 'manager', 'board'])('permits the current team staff role %s', async role => {
    await makeStaff(role);
    const response = await submit();
    expect(response.status).toBe(200);
    expect((await category()).name).toBe('Bootcamp');
  });

  it.each([['player', teamId], ['coach', otherTeamId]])('refuses role %s in team %s without writing the category or audit', async (role, memberTeamId) => {
    await makeStaff(role, memberTeamId);
    const before = await category();
    const response = await submit();
    expect(response.status).toBe(403);
    expect(await category()).toEqual(before);
    expect(await audit()).toEqual([]);
  });

  it('does not update a category belonging to another team', async () => {
    const before = await category(foreignCategoryId);
    const response = await submit({ categoryId: foreignCategoryId });
    expect(response.status).toBe(404);
    expect(await category(foreignCategoryId)).toEqual(before);
    expect(await audit()).toEqual([]);
  });

  it('renames the default without replacing its ID, associations or default status across reloads and imports', async () => {
    await query('update match_categories set is_default=true where id=$1', [categoryId]);
    await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const original = await category(categoryId);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await submit({ categoryId, name: 'Entraînement', color: 'pink' });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ category: { id: categoryId, name: 'Entraînement', color: 'pink', is_default: true } });
      expect(await storedMatch()).toEqual(before);
      const reload = await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}`), {} as any);
      expect(reload.status).toBe(200);
      const categories = (await reload.json()).matchCategories;
      expect(categories.filter((row: any) => row.is_default)).toEqual([expect.objectContaining({ id: categoryId, name: 'Entraînement', color: 'pink' })]);
      expect(categories.some((row: any) => row.name === 'Scrim')).toBe(false);
    }
    const reimported = await persistAnalyzedMatch(importArgs(3));
    expect(reimported.id).toBe(before.matches[0].id);
    expect((await storedMatch()).matches[0]).toMatchObject({ category_id: categoryId, category_ids: [categoryId] });
    const created = await submit({ action: 'create', name: 'Practice', color: 'blue' });
    expect(created.status).toBe(200);
    expect(await category(categoryId)).toMatchObject({ id: categoryId, created_at: original.created_at, name: 'Entraînement', color: 'pink', is_default: true });
    expect(await query('select id from match_categories where team_id=$1 and is_default', [teamId])).toEqual([{ id: categoryId }]);
    expect(await query("select id from match_categories where team_id=$1 and lower(name)='scrim'", [teamId])).toEqual([]);
    expect((await audit()).map((row: any) => row.metadata)).toEqual([
      { teamId, name: 'Entraînement', color: 'pink' }, { teamId, name: 'Entraînement', color: 'pink' }
    ]);
  });

  it('keeps deletion protection after renaming the default', async () => {
    await query('update match_categories set is_default=true where id=$1', [categoryId]);
    expect((await submit({ categoryId, name: 'Entraînement' })).status).toBe(200);
    const before = await category(categoryId);
    const refused = await submit({ action: 'delete', categoryId });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: 'La catégorie par défaut ne peut pas être supprimée.' });
    expect(await category(categoryId)).toEqual(before);
    expect(await query("select id from audit_logs where action='match_categories.delete'")).toEqual([]);
  });

  it('rejects a duplicate name when renaming the default without changing it', async () => {
    await query('update match_categories set is_default=true where id=$1', [categoryId]);
    const before = await category(categoryId);
    const response = await submit({ categoryId, name: 'TOURNAMENT' });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'NXT5_CATEGORY_NAME_CONFLICT' });
    expect(await category(categoryId)).toEqual(before);
    expect(await audit()).toEqual([]);
  });

  it('does not seed another default when a rename commits while initialization is pending', async () => {
    await query('update match_categories set is_default=true where id=$1', [categoryId]);
    database.beforeCategorySeed = async () => {
      expect((await submit({ categoryId, name: 'Entraînement' })).status).toBe(200);
    };
    await Promise.all(Array.from({ length: 4 }, () => seedDefaultMatchCategories([teamId], userId)));
    expect(await query('select id,name from match_categories where team_id=$1 and is_default', [teamId])).toEqual([{ id: categoryId, name: 'Entraînement' }]);
    expect(await query("select id from match_categories where team_id=$1 and lower(name)='scrim'", [teamId])).toEqual([]);
  });

  it.each([false, true])('reports an existing or concurrently created duplicate name (concurrent=%s)', async concurrent => {
    const before = await category();
    if (concurrent) database.beforeBatch = async () => {
      await query("insert into match_categories(team_id,name,color) values($1,'BOOTCAMP','blue')", [teamId]);
    };
    const response = await submit({ name: concurrent ? 'Bootcamp' : 'sCrIm' });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Une catégorie portant ce nom existe déjà dans cette équipe.', code: 'NXT5_CATEGORY_NAME_CONFLICT' });
    expect(await category()).toEqual(before);
    expect(await audit()).toEqual([]);
  });

  it('returns 404 when the category disappears between validation and the update', async () => {
    database.beforeBatch = async () => { await query('delete from match_categories where id=$1', [nextCategoryId]); };
    const response = await submit();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Catégorie introuvable.' });
    expect(await category()).toBeUndefined();
    expect(await audit()).toEqual([]);
  });

  it.each(['remove', 'demote', 'transfer-owner'])('rechecks authorization before writing after %s', async change => {
    if (change !== 'transfer-owner') await makeStaff('coach');
    else await query("insert into users(id,account_name,name,password_hash) values($1,'category-owner','Owner','unused')", [ownerId]);
    const before = await category();
    database.beforeBatch = async () => {
      if (change === 'transfer-owner') await query('update teams set owner_id=$1 where id=$2', [ownerId, teamId]);
      else await query(change === 'remove'
        ? 'delete from team_members where team_id=$1 and user_id=$2'
        : "update team_members set role='player' where team_id=$1 and user_id=$2", [teamId, userId]);
    };
    const response = await submit();
    expect(response.status).toBe(403);
    expect(await category()).toEqual(before);
    expect(await audit()).toEqual([]);
  });

  it('keeps a concurrent rename when only the color is requested', async () => {
    database.beforeBatch = async () => { await query("update match_categories set name='Current name' where id=$1", [nextCategoryId]); };
    const response = await submit({ name: '' });
    expect(response.status).toBe(200);
    expect(await category()).toMatchObject({ name: 'Current name', color: 'purple' });
    expect((await audit())[0].metadata).toMatchObject({ name: 'Current name', color: 'purple' });
  });

  it('rolls back the category change if its audit cannot be written', async () => {
    const before = await category();
    await database.pg.exec("alter table audit_logs add constraint reject_category_update_audit check (action <> 'match_categories.update')");
    try {
      const response = await submit();
      expect(response.status).toBe(500);
      expect(await category()).toEqual(before);
      expect(await audit()).toEqual([]);
    } finally {
      await database.pg.exec('alter table audit_logs drop constraint reject_category_update_audit');
    }
  });
});

describe('default match category initialization against PostgreSQL', () => {
  const query = async (statement: string, params: unknown[] = []) => (await database.pg.query(statement, params)).rows;

  it('initializes a new team exactly once across concurrent and repeated calls', async () => {
    await query('delete from match_categories where team_id=$1', [teamId]);
    await Promise.all(Array.from({ length: 4 }, () => seedDefaultMatchCategories([teamId, teamId], userId)));
    const before = await query('select * from match_categories where team_id=$1', [teamId]);
    expect(before).toEqual([expect.objectContaining({ team_id: teamId, created_by: userId, name: 'Scrim', color: 'cyan', is_default: true })]);
    await seedDefaultMatchCategories([teamId], userId);
    expect(await query('select * from match_categories where team_id=$1', [teamId])).toEqual(before);
  });

  it('does not let a renamed default in another team prevent initialization', async () => {
    await query('delete from match_categories where team_id=$1', [teamId]);
    await query("update match_categories set is_default=true,name='Entraînement privé' where id=$1", [foreignCategoryId]);
    const foreignBefore = await query('select * from match_categories where team_id=$1', [otherTeamId]);
    await seedDefaultMatchCategories([teamId], userId);
    expect(await query('select name,is_default from match_categories where team_id=$1', [teamId])).toEqual([{ name: 'Scrim', is_default: true }]);
    expect(await query('select * from match_categories where team_id=$1', [otherTeamId])).toEqual(foreignBefore);
  });

  it('reads an existing default without locking the team or writing', async () => {
    await query('update match_categories set is_default=true where id=$1', [categoryId]);
    database.statements = [];
    await seedDefaultMatchCategories([teamId, teamId], userId);
    expect(database.statements).toHaveLength(1);
    expect(database.statements[0]).not.toMatch(/for update|insert/i);
    database.statements = [];
    await seedDefaultMatchCategories([teamId, otherTeamId], userId);
    // Only the team still missing its default takes the lock and inserts it.
    expect(database.statements.filter(statement => /for update/i.test(statement))).toHaveLength(1);
    expect(await query('select team_id,name from match_categories where is_default order by team_id')).toEqual([
      { team_id: teamId, name: 'Scrim' }, { team_id: otherTeamId, name: 'Scrim' },
    ]);
  });

  it('preserves an existing custom Scrim instead of promoting or recoloring it', async () => {
    await query("update match_categories set color='blue' where id=$1", [categoryId]);
    const before = await query('select * from match_categories where team_id=$1 order by id', [teamId]);
    await seedDefaultMatchCategories([teamId], userId);
    await seedDefaultMatchCategories([teamId], userId);
    expect(await query('select * from match_categories where team_id=$1 order by id', [teamId])).toEqual(before);
  });
});

describe('required match tags on edits and category deletion', () => {
  const submit = (handler: typeof manageMatches | typeof manageCategories, body: object) => handler(new Request('https://nxt5.example/.netlify/functions/manage', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamId, ...body })
  }), {} as any);

  it.each([{ categoryIds: undefined }, { categoryIds: [] }, { categoryIds: ['  '] }])('does not remove the last tag through a metadata update (%j)', async ({ categoryIds }) => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    database.statements = [];
    const response = await submit(manageMatches, { matchId: match.id, label: 'Rejected rename', categoryIds });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'Ajoute au moins un tag à la partie.', code: 'NXT5_MATCH_TAG_REQUIRED' });
    expect(await storedMatch()).toEqual(before);
    expect(database.statements.some((query) => /\b(insert|update|delete)\b/i.test(query))).toBe(false);
  });

  it('requires team-owned tags and still accepts a replacement tag', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const invalid = await submit(manageMatches, { matchId: match.id, categoryIds: [foreignCategoryId] });
    expect(invalid.status).toBe(404);
    expect(await invalid.json()).toMatchObject({ error: 'Catégorie introuvable pour cette team.' });
    expect(await storedMatch()).toEqual(before);
    const valid = await submit(manageMatches, { matchId: match.id, label: 'Tournament game', categoryIds: [nextCategoryId] });
    expect(valid.status).toBe(200);
    expect((await storedMatch()).matches[0]).toMatchObject({ opponent: 'Tournament game', category_ids: [nextCategoryId], category_id: nextCategoryId });
  });

  it.each(['current', 'legacy-primary', 'foreign-secondary'])('blocks deleting the last valid tag from a %s match', async (format) => {
    const match = await persistAnalyzedMatch(importArgs());
    if (format !== 'current') {
      await database.pg.query('update matches set category_ids = $1 where id = $2', [JSON.stringify(format === 'legacy-primary' ? [] : [categoryId, foreignCategoryId]), match.id]);
    }
    const before = await storedMatch();
    const response = await submit(manageCategories, { action: 'delete', categoryId });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'NXT5_MATCH_TAG_REQUIRED' });
    expect(await storedMatch()).toEqual(before);
    expect((await database.pg.query('select id from match_categories where id = $1', [categoryId])).rows).toHaveLength(1);
    expect((await database.pg.query("select id from audit_logs where action = 'match_categories.delete'")).rows).toHaveLength(0);
  });

  it('allows deleting an unused tag', async () => {
    const response = await submit(manageCategories, { action: 'delete', categoryId: nextCategoryId });
    expect(response.status).toBe(200);
    expect((await database.pg.query('select id from match_categories where id = $1', [nextCategoryId])).rows).toHaveLength(0);
  });

  it('rechecks the last-tag constraint after a concurrent match update', async () => {
    const args = importArgs();
    args.categoryIds = [categoryId, nextCategoryId];
    const match = await persistAnalyzedMatch(args);
    database.beforeBatch = async () => {
      await database.pg.query('update matches set category_id = $1, category_ids = $2 where id = $3', [categoryId, JSON.stringify([categoryId]), match.id]);
    };
    const response = await submit(manageCategories, { action: 'delete', categoryId });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'NXT5_MATCH_TAG_REQUIRED' });
    expect((await storedMatch()).matches[0]).toMatchObject({ category_id: categoryId, category_ids: [categoryId] });
    expect((await database.pg.query('select id from match_categories where id = $1', [categoryId])).rows).toHaveLength(1);
    expect((await database.pg.query("select id from audit_logs where action = 'match_categories.delete'")).rows).toHaveLength(0);
  });
});

describe('team side correction against PostgreSQL', () => {
  async function seedSideMatch() {
    const args = importArgs();
    args.match.info.teams = [
      { teamId: 100, win: true, objectives: { dragon: { kills: 4 }, baron: { kills: 2 }, tower: { kills: 9 } } },
      { teamId: 200, win: false, objectives: { dragon: { kills: 1 }, baron: { kills: 0 }, tower: { kills: 3 } } }
    ];
    args.match.info.participants.forEach((participant: any, index: number) => {
      participant.visionScore = index < 5 ? 30 : 10;
    });
    args.match.timeline = { info: { frames: [{ timestamp: 600000, events: [
      { type: 'ELITE_MONSTER_KILL', timestamp: 590000, killerTeamId: 100, killerId: 1, monsterType: 'DRAGON' },
      { type: 'CHAMPION_KILL', timestamp: 591000, killerId: 6, victimId: 1 },
      { type: 'WARD_PLACED', timestamp: 592000, creatorId: 6, position: { x: 500, y: 12000 } }
    ] }] } };
    return persistAnalyzedMatch(args);
  }

  function correctSide(matchId: string, body: Record<string, unknown> = {}) {
    return manageMatches(new Request('https://nxt5.example/.netlify/functions/matches-manage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'side', teamId, matchId, allyTeamSide: 'RED', playerAssignments: importArgs().playerAssignments, ...body })
    }), {} as any);
  }

  it('changes our team and its summaries, preserves participant IDs/stats, metadata, archives, timeline and reviews, and refreshes profiles', async () => {
    const match = await seedSideMatch();
    await database.pg.query("update matches set review_status='done', reviewed_at=now(), reviewed_by=$1, primary_focus='Coaching note' where id=$2", [userId, match.id]);
    await database.pg.query('insert into match_archives(team_id,name,match_ids) values ($1,$2,$3)', [teamId, 'Scrims', JSON.stringify([match.id])]);
    await database.pg.query("update reports set content='Manual review: keep this analysis', title='Our review' where match_id=$1", [match.id]);
    await database.pg.query("update champion_pool set source='manual', notes='Keep training plan' where player_id=$1", [roster[0].id]);
    const before = await storedMatch();
    const reviewsBefore = (await database.pg.query('select * from reports order by id')).rows;
    const foldersBefore = (await database.pg.query('select * from match_archives order by id')).rows;
    const manualPoolBefore = (await database.pg.query("select * from champion_pool where source='manual'")).rows;
    const response = await correctSide(match.id);
    expect(response.status).toBe(200);
    expect((await response.json()).warnings).toEqual([expect.objectContaining({ code: 'MATCH_REVIEWS_NEED_CHECK' })]);
    const after = await storedMatch();
    expect(after.matches[0]).toEqual({ ...before.matches[0], side: 'Red Side', result: 'Défaite', objective_score: 'Dragons 1 · Barons 0 · Tours 3', vision_score: '-100' });
    expect(after.archives).toEqual(before.archives);
    expect((await database.pg.query('select * from reports order by id')).rows).toEqual(reviewsBefore);
    expect((await database.pg.query('select * from match_archives order by id')).rows).toEqual(foldersBefore);
    expect((await database.pg.query("select * from champion_pool where source='manual'")).rows).toEqual(manualPoolBefore);
    for (const previous of before.participants) {
      const isAlly = previous.raw.teamId === 200;
      expect(after.participants.find((participant: any) => participant.id === previous.id)).toEqual({
        ...previous, team_key: isAlly ? 'ALLY' : 'ENEMY', player_id: isAlly ? importArgs().playerAssignments[previous.role] : null
      });
    }
    const pool = (await database.pg.query("select * from champion_pool where source='riot'")).rows;
    expect(pool).toHaveLength(5);
    expect(pool.every((row: any) => row.losses === 1 && row.wins === 0 && Number(row.champion.replace('Champion', '')) >= 5)).toBe(true);
    expect(after.matches[0].raw.nxt5.timelineSummary.wards[0].teamId).toBe(200);
    expect(after.matches[0].raw.nxt5.timelineEvents).toEqual(before.matches[0].raw.nxt5.timelineEvents);
    expect((await database.pg.query("select metadata from audit_logs where action='matches.side'")).rows).toEqual([
      { metadata: { teamId, fromSide: 'Blue Side', toSide: 'Red Side', playerAssignments: importArgs().playerAssignments } }
    ]);
  });

  it('can restore Blue Side and treats the already selected side as an idempotent no-op', async () => {
    const match = await seedSideMatch();
    const before = await storedMatch();
    expect((await correctSide(match.id)).status).toBe(200);
    expect((await correctSide(match.id, { allyTeamSide: 'BLUE' })).status).toBe(200);
    expect(await storedMatch()).toEqual(before);
    database.statements = [];
    expect((await correctSide(match.id, { allyTeamSide: 'BLUE', playerAssignments: {} })).status).toBe(200);
    expect(database.statements.some((query) => /\b(insert|update|delete)\b/i.test(query))).toBe(false);
  });

  it('uses the saved archive for older imports with missing team data without rewriting their source', async () => {
    const match = await seedSideMatch();
    await database.pg.query("update matches set raw = raw #- '{info,teams}' #- '{info,participants}' where id=$1", [match.id]);
    await database.pg.query("update match_participants set raw=raw-'teamId' where match_id=$1", [match.id]);
    const before = await storedMatch();
    expect((await correctSide(match.id)).status).toBe(200);
    const after = await storedMatch();
    expect(after.matches[0]).toMatchObject({ side: 'Red Side', result: 'Défaite', objective_score: 'Dragons 1 · Barons 0 · Tours 3' });
    expect(after.matches[0].raw).toEqual(before.matches[0].raw);
    expect(after.archives).toEqual(before.archives);
    expect(after.participants.filter((row: any) => row.team_key === 'ALLY').map((row: any) => row.raw.participantId).sort()).toEqual([6, 7, 8, 9, 10].sort());
  });

  it('supports legacy participant snapshots nested under raw.participant and an empty match source', async () => {
    const match = await seedSideMatch();
    await database.pg.query("update matches set raw='{}' where id=$1", [match.id]);
    await database.pg.query("update match_participants set raw=jsonb_build_object('participant',raw) where match_id=$1", [match.id]);
    const before = await storedMatch();
    expect((await correctSide(match.id)).status).toBe(200);
    const after = await storedMatch();
    expect(after.matches[0]).toMatchObject({ side: 'Red Side', result: 'Défaite' });
    expect(after.matches[0].raw).toEqual({});
    expect(after.archives).toEqual(before.archives);
    expect(after.participants.every((row: any) => row.team_key === (row.raw.participant.teamId === 200 ? 'ALLY' : 'ENEMY'))).toBe(true);
  });

  it('refuses missing objective totals in both sources instead of fabricating zeroes or overwriting old data', async () => {
    const match = await seedSideMatch();
    await database.pg.query("update matches set raw=raw #- '{info,teams,1,objectives}' where id=$1", [match.id]);
    await database.pg.query("update match_raw_archives set payload=payload #- '{info,teams,1,objectives}' where match_id=$1", [match.id]);
    const before = await storedMatch();
    const response = await correctSide(match.id);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('incomplètes') });
    expect(await storedMatch()).toEqual(before);
  });

  it('rejects inconsistent participant teams before changing the game', async () => {
    const match = await seedSideMatch();
    await database.pg.query("update match_participants set raw=jsonb_set(raw,'{teamId}','200') where match_id=$1 and champion='Champion0'", [match.id]);
    const before = await storedMatch();
    expect((await correctSide(match.id)).status).toBe(409);
    expect(await storedMatch()).toEqual(before);
  });

  it.each(['GREEN', '', 'Blue Side'])('rejects the invalid requested side %s', async allyTeamSide => {
    const match = await seedSideMatch();
    const before = await storedMatch();
    expect((await correctSide(match.id, { allyTeamSide })).status).toBe(400);
    expect(await storedMatch()).toEqual(before);
  });

  it.each(['missing', 'duplicate', 'foreign'])('rejects %s profile assignments', async kind => {
    const match = await seedSideMatch();
    const profiles = importArgs().playerAssignments;
    if (kind === 'missing') delete profiles.TOP;
    if (kind === 'duplicate') profiles.TOP = profiles.JGL;
    if (kind === 'foreign') {
      await database.pg.query("insert into players(id,team_id,name,role) values ($1,$2,'Foreign player','TOP')", [foreignCategoryId, otherTeamId]);
      profiles.TOP = foreignCategoryId;
    }
    const before = await storedMatch();
    expect((await correctSide(match.id, { playerAssignments: profiles })).status).toBe(400);
    expect(await storedMatch()).toEqual(before);
  });

  it('rejects duplicate future ally roles so profiles cannot be attached to the wrong participant', async () => {
    const match = await seedSideMatch();
    await database.pg.query("update match_participants set role='TOP' where match_id=$1 and champion='Champion6'", [match.id]);
    const before = await storedMatch();
    expect((await correctSide(match.id)).status).toBe(409);
    expect(await storedMatch()).toEqual(before);
  });

  it('scopes the match ID to the requested team', async () => {
    const match = await seedSideMatch();
    const before = await storedMatch();
    expect((await correctSide(match.id, { teamId: otherTeamId })).status).toBe(404);
    expect(await storedMatch()).toEqual(before);
  });

  it.each(['nonmember', 'player', 'captain', 'coach', 'creator'])('enforces editing permissions for %s', async role => {
    const match = await seedSideMatch();
    const otherUserId = '00000000-0000-4000-8000-000000000099';
    await database.pg.query("insert into users(id,account_name,name,password_hash) values ($1,'other','Other','unused')", [otherUserId]);
    await database.pg.query('update teams set owner_id=$1 where id=$2', [otherUserId, teamId]);
    await database.pg.query('update matches set created_by=$1 where id=$2', [role === 'creator' ? userId : otherUserId, match.id]);
    if (role !== 'nonmember') await database.pg.query('insert into team_members(team_id,user_id,role) values ($1,$2,$3)', [teamId, userId, role === 'creator' ? 'player' : role]);
    const before = await storedMatch();
    const allowed = ['captain', 'coach', 'creator'].includes(role);
    expect((await correctSide(match.id)).status).toBe(allowed ? 200 : 403);
    if (!allowed) expect(await storedMatch()).toEqual(before);
  });

  it('rolls back summaries, participant changes, pool and audit together if the statistics refresh fails', async () => {
    const match = await seedSideMatch();
    const before = await storedMatch();
    const poolBefore = (await database.pg.query('select * from champion_pool order by id')).rows;
    await database.pg.exec('alter table champion_pool add constraint reject_pool_refresh check (losses = 0)');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try { expect((await correctSide(match.id)).status).toBe(500); } finally { errors.mockRestore(); }
    expect(await storedMatch()).toEqual(before);
    expect((await database.pg.query('select * from champion_pool order by id')).rows).toEqual(poolBefore);
    expect((await database.pg.query("select * from audit_logs where action='matches.side'")).rows).toEqual([]);
  });

  it('detects a concurrent role edit before changing side and preserves the other edit', async () => {
    const match = await seedSideMatch();
    let expected;
    database.beforeBatch = async () => {
      await database.pg.query("update match_participants set role='MID' where match_id=$1 and champion='Champion0'", [match.id]);
      expected = await storedMatch();
    };
    expect((await correctSide(match.id)).status).toBe(409);
    expect(await storedMatch()).toEqual(expected);
  });

  it('detects a profile removed after validation before changing side', async () => {
    const match = await seedSideMatch();
    let expected;
    database.beforeBatch = async () => {
      await database.pg.query('delete from players where id=$1', [roster[0].id]);
      expected = await storedMatch();
    };
    expect((await correctSide(match.id)).status).toBe(409);
    expect(await storedMatch()).toEqual(expected);
  });

  it('rechecks permissions when access is removed after the endpoint authorization', async () => {
    const match = await seedSideMatch();
    const otherUserId = '00000000-0000-4000-8000-000000000099';
    await database.pg.query("insert into users(id,account_name,name,password_hash) values ($1,'other','Other','unused')", [otherUserId]);
    const before = await storedMatch();
    database.beforeBatch = async () => {
      await database.pg.query('update teams set owner_id=$1 where id=$2', [otherUserId, teamId]);
    };
    expect((await correctSide(match.id)).status).toBe(409);
    expect(await storedMatch()).toEqual(before);
  });
});

describe('atomic role corrections', () => {
  async function correctRoles(matchId: string, assignments: Record<string, unknown>) {
    return manageMatches(new Request('https://nxt5.example/.netlify/functions/matches-manage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'roles', teamId, matchId, roles: assignments }),
    }), {} as any);
  }

  it('validates all profiles before writing the first participant', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const allies = before.participants.filter((p: any) => p.team_key === 'ALLY');
    const response = await correctRoles(match.id, {
      [allies[0].id]: { role: 'SUP' },
      [allies[1].id]: { role: 'TOP', playerId: foreignCategoryId },
    });
    expect(response.status).toBe(400);
    expect(await storedMatch()).toEqual(before);
  });

  it('rolls every role and audit back if one SQL assignment fails', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const allies = before.participants.filter((p: any) => p.team_key === 'ALLY');
    const nextRole = allies[1].role === 'SUP' ? 'TOP' : 'SUP';
    await database.pg.exec(`alter table match_participants add constraint reject_role_test check (id <> '${allies[1].id}' or role <> '${nextRole}')`);
    try {
      const response = await correctRoles(match.id, { [allies[0].id]: 'MID', [allies[1].id]: nextRole });
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(await storedMatch()).toEqual(before);
      expect((await database.pg.query("select * from audit_logs where action='matches.roles'")).rows).toEqual([]);
    } finally { await database.pg.exec('alter table match_participants drop constraint reject_role_test'); }
  });
});

describe('stable and atomic champion pool refresh', () => {
  it('combines two aliases of one profile and champion into one row', async () => {
    await persistAnalyzedMatch(importArgs(2));
    const next = importArgs(4);
    next.gameId = 'EUW1_987654321';
    next.match.metadata.matchId = next.gameId;
    next.match.info.participants[0].summonerName = 'Renamed summoner';
    next.match.info.participants[0].riotIdGameName = 'Second account';
    const saved = await persistAnalyzedMatch(next);
    expect(saved.warnings).toEqual([]);
    const pool = await database.pg.query('select player_name, games, wins from champion_pool where player_id=$1 and champion=$2', [roster[0].id, 'Champion0']);
    expect(pool.rows).toEqual([{ player_name: 'Player0', games: 2, wins: 2 }]);
  });

  it('preserves manual and riot_manual entries while replacing automatic statistics', async () => {
    await persistAnalyzedMatch(importArgs());
    for (const [index, source] of [[0, 'manual'], [1, 'riot_manual']] as const) {
      await database.pg.query('update champion_pool set source=$1, status=$2, notes=$3 where player_id=$4', [source, 'lock', 'Keep this coaching note', roster[index].id]);
    }
    const before = await database.pg.query("select * from champion_pool where source in ('manual','riot_manual') order by id");
    await rebuildChampionPool(teamId);
    const after = await database.pg.query("select * from champion_pool where source in ('manual','riot_manual') order by id");
    expect(after.rows).toEqual(before.rows);
    const auto = await database.pg.query("select count(*)::int as count from champion_pool where source='riot'");
    expect(auto.rows[0].count).toBe(3);
  });

  it('retains the whole previous pool and returns a warning if recalculation fails after import', async () => {
    await persistAnalyzedMatch(importArgs());
    const before = await database.pg.query('select * from champion_pool order by id');
    await database.pg.exec('alter table champion_pool add constraint reject_pool_refresh check (games <> 2)');
    const next = importArgs(4);
    next.gameId = 'EUW1_987654321';
    next.match.metadata.matchId = next.gameId;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const saved = await persistAnalyzedMatch(next);
      expect(saved.warnings).toEqual([expect.objectContaining({ code: 'CHAMPION_POOL_REBUILD_FAILED' })]);
      expect(saved.game_id).toBe(next.gameId);
    } finally { errors.mockRestore(); }
    expect((await database.pg.query('select * from champion_pool order by id')).rows).toEqual(before.rows);
    expect((await database.pg.query('select count(*)::int as count from matches')).rows[0].count).toBe(2);
  });

  it('accepts required enemy lane assignments through the Riot import endpoint', async () => {
    const args = importArgs();
    vi.mocked(fetchRiotMatch).mockResolvedValueOnce(args.match);
    const response = await importRiot(new Request('https://nxt5.example/.netlify/functions/matches-import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        teamId, gameId: args.gameId, label: args.label, categoryIds: args.categoryIds,
        laneAssignments: args.laneAssignments, enemyLaneAssignments: args.enemyLaneAssignments,
        playerAssignments: args.playerAssignments, allyTeamSide: args.allyTeamSide
      })
    }), {} as any);
    expect(response.status).toBe(200);
    expect((await storedMatch()).participants).toHaveLength(10);
  });
});

describe('team scoped and paginated match loading', () => {
  async function seedHistory() {
    await database.pg.query(`insert into matches(team_id,game_id,result,duration_seconds,raw,created_at)
      select $1, 'EUW1_' || n, case when n % 2 = 0 then 'Victoire' else 'Défaite' end, 900,
        '{"nxt5":{"timelineEvents":[{"type":"CHAMPION_KILL"}],"timelineSummary":{"available":true,"wards":[{"x":10}],"csMilestones":{"1":{"cs10":70,"cs20":114}}}},"timeline":{"info":{"frames":[{"timestamp":900000}]}},"info":{"teams":[]}}'::jsonb,
        '2026-01-01'::timestamptz + n * interval '1 minute' from generate_series(1,62) n`, [teamId]);
    await database.pg.query(`insert into matches(team_id,game_id,result) values ($1,'EUW1_999','Victoire')`, [otherTeamId]);
    await database.pg.query(`insert into match_participants(match_id,team_key,champion,role,raw)
      select id, 'ALLY', 'Ahri', 'MID', '{"participantId":1,"timeline":{"frames":[{"large":"omit"}]}}'::jsonb from matches`);
  }

  it('loads only one team and only participants for the requested page, with global totals', async () => {
    await seedHistory();
    const opponent = (await database.pg.query("insert into team_opponents(team_id,name,normalized_name) values ($1,'Aurora','aurora') returning id", [teamId])).rows[0];
    await database.pg.query(`update matches set opponent_id = $1, opponent = 'Training game 1',
      raw = jsonb_set(raw, '{info,gameStartTimestamp}', '1789480800000'::jsonb)
      where team_id = $2 and game_id = 'EUW1_1'`, [opponent.id, teamId]);
    const page = await loadMatchPage(teamId, { limit: 50, offset: 0 });
    const next = await loadMatchPage(teamId, { limit: 50, offset: 50 });
    expect(page.pagination).toEqual({ limit: 50, offset: 0, total: 62, hasMore: true, nextOffset: 50 });
    expect(next.pagination).toEqual({ limit: 50, offset: 50, total: 62, hasMore: false, nextOffset: null });
    expect(page.totals).toEqual({ games: 62, wins: 31, losses: 31 });
    expect(page.matches).toHaveLength(50);
    expect(next.matches).toHaveLength(12);
    expect(page.matches.every(match => match.opponent_name === null)).toBe(true);
    expect(next.matches.find(match => match.game_id === 'EUW1_1')).toMatchObject({
      team_id: teamId, opponent_id: opponent.id, opponent_name: 'Aurora', opponent: 'Training game 1',
      raw: { info: { gameStartTimestamp: 1789480800000 } }
    });
    expect(new Set([...page.matches, ...next.matches].map(match => match.id)).size).toBe(62);
    for (const match of page.matches) {
      expect(match.team_id).toBe(teamId);
      expect(match.participants).toHaveLength(1);
      expect(match.participants[0].match_id).toBe(match.id);
      expect(match.raw.timeline).toBeUndefined();
      expect(match.raw.nxt5.timelineEvents).toBeUndefined();
      expect(match.raw.nxt5.timelineSummary.wards).toBeUndefined();
      expect(match.raw.nxt5.timelineSummary.csMilestones['1'].cs20).toBeNull();
      expect(match.participants[0].raw.timeline?.frames).toBeUndefined();
    }
  });

  it('keeps complete summaries and stable ordering across pages sharing creation timestamps', async () => {
    await seedHistory();
    await database.pg.query("update matches set created_at = '2026-01-01' where team_id=$1", [teamId]);
    const expectedIds = (await database.pg.query('select id from matches where team_id=$1 order by created_at desc,id desc', [teamId])).rows.map((row: any) => row.id);
    const whole = await loadMatchPage(teamId, { limit: 100, offset: 0 });
    const first = await loadMatchPage(teamId, { limit: 50, offset: 0 });
    const last = await loadMatchPage(teamId, { limit: 50, offset: 50 });
    expect(whole.matches.map(match => match.id)).toEqual(expectedIds);
    expect([...first.matches, ...last.matches]).toEqual(whole.matches);
    const empty = await loadMatchPage(teamId, { limit: 50, offset: 100 });
    expect(empty.matches).toEqual([]);
    expect(empty.totals).toEqual(whole.totals);
    expect(empty.pagination).toEqual({ limit: 50, offset: 100, total: 62, hasMore: false, nextOffset: null });
  });

  it('preserves every non-raw typed column, including nullable and newly added columns', async () => {
    await seedHistory();
    await database.pg.exec(`alter table matches add column future_summary_value jsonb;
      alter table match_participants add column future_summary_value numeric`);
    try {
      await database.pg.query(`update matches set future_summary_value = '{"kept":[1,true,null]}'::jsonb,
        raw = raw || jsonb_build_object('unusedLargeSource', repeat('timeline payload', 20000))
        where id in (select id from matches where team_id = $1 order by created_at desc,id desc limit 2)`, [teamId]);
      await database.pg.exec(`update match_participants set future_summary_value = 12.5,
        raw = raw || jsonb_build_object('unusedLargeSource', repeat('participant payload', 20000))
        where match_id in (select id from matches where future_summary_value is not null)`);
      const page = await loadMatchPage(teamId, { limit: 2, offset: 0 });
      const ids = page.matches.map(match => match.id);
      const expectedMatches = (await database.pg.query(`select id, to_jsonb(matches) - 'raw' as summary
        from matches where id = any($1::uuid[])`, [ids])).rows;
      const expectedParticipants = (await database.pg.query(`select id, to_jsonb(match_participants) - 'raw' as summary
        from match_participants where match_id = any($1::uuid[])`, [ids])).rows;
      for (const match of page.matches) {
        const { raw, participants, opponent_name, created_by_name, created_by_account, ...summary } = match;
        expect(summary).toEqual(expectedMatches.find((row: any) => row.id === match.id).summary);
        expect(summary.future_summary_value).toEqual({ kept: [1, true, null] });
        expect(summary.reviewed_at).toBeNull();
        expect(raw.unusedLargeSource).toBeUndefined();
        for (const participant of participants) {
          const { raw: participantRaw, ...participantSummary } = participant;
          expect(participantSummary).toEqual(expectedParticipants.find((row: any) => row.id === participant.id).summary);
          expect(participantSummary.future_summary_value).toBe(12.5);
          expect(participantSummary.player_id).toBeNull();
          expect(participantRaw.unusedLargeSource).toBeUndefined();
        }
      }
    } finally {
      await database.pg.exec(`alter table matches drop column future_summary_value;
        alter table match_participants drop column future_summary_value`);
    }
  });

  it('projects JSON only for the returned deep page and preserves the previous SQL result', async () => {
    await seedHistory();
    await database.pg.exec('analyze matches');
    const page = await loadMatchPage(teamId, { limit: 5, offset: 55 });
    const statement = database.matchQuery!;
    const actual = (await database.pg.query(statement.query, statement.params)).rows;
    // Reconstruct the previous query with exactly the same projection. This
    // checks every summary/raw field, not just the IDs used by pagination.
    const legacyQuery = statement.query.slice(statement.query.indexOf('select to_jsonb('))
      .replace(`to_jsonb(jsonb_populate_record(matches, '{"raw":null}'::jsonb))`, 'to_jsonb(matches)')
      .replace('from match_page matches', 'from matches')
      .replace('order by matches.created_at desc, matches.id desc',
        'where matches.team_id = $1 order by matches.created_at desc, matches.id desc limit $2 offset $3');
    const legacy = (await database.pg.query(legacyQuery, statement.params)).rows;
    expect(actual).toEqual(legacy);
    expect(page.matches).toHaveLength(5);
    const explain = (await database.pg.query(`explain (analyze, format json) ${statement.query}`, statement.params)).rows[0]['QUERY PLAN'][0];
    const nodes: any[] = [];
    function visit(node: any) { nodes.push(node); for (const child of node.Plans || []) visit(child); }
    visit(explain.Plan);
    const objectiveProjection = nodes.find(node => node['Node Type'] === 'Aggregate' && node['Parent Relationship'] === 'SubPlan');
    expect(objectiveProjection).toBeDefined();
    expect(objectiveProjection['Actual Loops']).toBe(page.matches.length);
  });

  it('applies composition/archive limits to the selected team and returns compact subsequent pages', async () => {
    await seedHistory();
    for (const id of [teamId, otherTeamId]) {
      await database.pg.query("insert into composition_types(team_id,title) select $1, 'Draft ' || n from generate_series(1,60) n", [id]);
      await database.pg.query("insert into match_archives(team_id,name) select $1, 'Archive ' || n from generate_series(1,110) n", [id]);
    }
    const response = await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=1`), {} as any);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.selectedTeamId).toBe(teamId);
    expect(body.matches).toHaveLength(1);
    expect(body.dashboard.winrateTrend).toBe('5W / 5L sur les 10 dernières');
    expect(body.teams).toHaveLength(2);
    expect(body.teams.every((team: any) => !('invite_code' in team))).toBe(true);
    expect(body.compositions).toHaveLength(50);
    expect(body.matchArchives).toHaveLength(100);
    expect([...body.compositions, ...body.matchArchives, ...body.players].every((row: any) => row.team_id === teamId)).toBe(true);
    const archiveId = (await database.pg.query('select id from match_archives where team_id=$1 order by created_at asc,id asc limit 1', [teamId])).rows[0].id;
    const foreignArchiveId = (await database.pg.query('select id from match_archives where team_id=$1 order by created_at asc,id asc limit 1', [otherTeamId])).rows[0].id;
    expect(body.matchArchives.some((row: any) => row.id === archiveId)).toBe(false);
    const opponent = (await database.pg.query("insert into team_opponents(team_id,name,normalized_name) values($1,'History opponent','history opponent') returning id", [teamId])).rows[0];
    await database.pg.query('update match_archives set opponent_id=$1 where id=$2', [opponent.id, archiveId]);
    const withArchive = await (await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=1&archive=${archiveId}`), {} as any)).json();
    expect(withArchive.matchArchives).toHaveLength(101);
    expect(withArchive.matchArchives.find((row: any) => row.id === archiveId)).toMatchObject({ team_id: teamId, opponent_id: opponent.id, opponent_name: 'History opponent' });
    expect(withArchive.matchArchives.filter((row: any) => row.id !== archiveId).map((row: any) => row.id)).toEqual(body.matchArchives.map((row: any) => row.id));
    const alreadyPresent = await (await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=1&archive=${body.matchArchives[0].id}`), {} as any)).json();
    expect(alreadyPresent.matchArchives).toHaveLength(100);
    const foreignArchive = await (await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=1&archive=${foreignArchiveId}`), {} as any)).json();
    expect(foreignArchive.matchArchives).toHaveLength(100);
    expect(foreignArchive.matchArchives.every((row: any) => row.team_id === teamId)).toBe(true);
    const next = await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=50&offset=50&matchesOnly=1`), {} as any);
    const nextBody = await next.json();
    expect(nextBody.matches).toHaveLength(12);
    expect(nextBody.teams).toBeUndefined();
    expect(nextBody.compositions).toBeUndefined();
  });

  it('preserves compact objective timings for trends without transferring full timeline events', async () => {
    const args = importArgs();
    args.match.timeline = { info: { frames: [{ timestamp: 600000, events: [
      { type: 'ELITE_MONSTER_KILL', timestamp: 590000, killerTeamId: 100, killerId: 1, monsterType: 'DRAGON', monsterSubType: 'AIR_DRAGON', position: { x: 10, y: 20 } },
      { type: 'CHAMPION_KILL', timestamp: 591000, killerId: 1, victimId: 6 },
      { type: 'ITEM_PURCHASED', timestamp: 592000, participantId: 1, itemId: 1056 }
    ] }] } };
    await persistAnalyzedMatch(args);
    const expected = [{ type: 'ELITE_MONSTER_KILL', timestamp: 590000, killerTeamId: 100, killerId: 1, monsterType: 'DRAGON', monsterSubType: 'AIR_DRAGON' }];
    const page = await loadMatchPage(teamId, { limit: 50, offset: 0 });
    expect(page.matches[0].raw.nxt5.objectiveEvents).toEqual(expected);
    expect(page.matches[0].raw.nxt5.timelineEvents).toBeUndefined();
    expect(page.matches[0].raw.timeline).toBeUndefined();
    // Legacy files without the stored event index use their frames as source.
    await database.pg.query("update matches set raw = raw #- '{nxt5,timelineEvents}' where team_id=$1", [teamId]);
    expect((await loadMatchPage(teamId, { limit: 50, offset: 0 })).matches[0].raw.nxt5.objectiveEvents).toEqual(expected);
  });

  it('refuses inaccessible teams and invalid pagination before loading their data', async () => {
    const inaccessible = await bootstrap(new Request('https://nxt5.example/.netlify/functions/bootstrap?teamId=ffffffff-ffff-4fff-8fff-ffffffffffff'), {} as any);
    expect(inaccessible.status).toBe(403);
    const invalid = await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=100000`), {} as any);
    expect(invalid.status).toBe(400);
    const invalidArchive = await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&archive=not-a-uuid`), {} as any);
    expect(invalidArchive.status).toBe(400);
  });
});


describe('confirmed roster import endpoint', () => {
  const profiles = roles.map((role, index) => ({ name: `Imported player ${index}`, riotId: `Imported${index}#EUW`, role }));
  const submit = (nextProfiles: unknown = profiles, nextTeamId = teamId) => importRoster(new Request('https://nxt5.test/players-import-roster', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId: nextTeamId, profiles: nextProfiles })
  }), {} as any);
  const players = async () => (await database.pg.query('select * from players where team_id=$1 order by role', [teamId])).rows;

  it('creates five main profiles on an empty roster and retries without duplicates', async () => {
    await database.pg.query('delete from players where team_id=$1', [teamId]);
    const response = await submit();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ createdCount: 5, players: expect.any(Array) });
    const saved = await players();
    expect(saved).toHaveLength(5);
    expect(saved.every((player: any) => player.roster_status === 'MAIN')).toBe(true);
    expect(new Set(saved.map((player: any) => player.role))).toEqual(new Set(roles));
    const retry = await submit();
    expect((await retry.json()).createdCount).toBe(0);
    expect(await players()).toEqual(saved);
  });

  it('reuses existing Riot IDs case-insensitively without overwriting names or roles', async () => {
    const before = await players();
    const response = await submit(roster.map((player, index) => ({ name: `Do not overwrite ${index}`, riotId: `  ${player.riot_id.toLowerCase()}  `, role: roles[(index + 1) % 5] })));
    expect(response.status).toBe(200);
    expect((await response.json()).createdCount).toBe(0);
    expect(await players()).toEqual(before);
  });

  it('creates substitutes behind existing mains and leaves existing roles intact', async () => {
    const response = await submit();
    expect(response.status).toBe(200);
    expect((await response.json()).createdCount).toBe(5);
    const saved = await players();
    expect(saved.filter((player: any) => player.roster_status === 'MAIN')).toHaveLength(5);
    expect(saved.filter((player: any) => player.roster_status === 'SUB')).toHaveLength(5);
    for (const player of roster) expect(saved.find((row: any) => row.id === player.id)).toMatchObject({ role: player.role, roster_status: 'MAIN' });
  });

  it('does not reuse an identically named Riot account from another team', async () => {
    const response = await submit(roster.map(player => ({ name: player.name, riotId: player.riot_id, role: player.role })), otherTeamId);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.createdCount).toBe(5);
    expect(body.players.every((player: any) => player.team_id === otherTeamId && !roster.some(original => original.id === player.id))).toBe(true);
    expect(await players()).toHaveLength(5);
  });

  it('serializes simultaneous confirmation requests without duplicate profiles', async () => {
    await database.pg.query('delete from players where team_id=$1', [teamId]);
    const responses = await Promise.all([submit(), submit()]);
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    const bodies = await Promise.all(responses.map(response => response.json()));
    expect(bodies.map(body => body.createdCount).sort()).toEqual([0, 5]);
    expect(await players()).toHaveLength(5);
    expect(database.statements.some(query => /from teams[\s\S]*for update/.test(query))).toBe(true);
  });

  it.each(['nonmember', 'player', 'viewer', 'captain', 'coach', 'assistant', 'analyst', 'manager', 'board'])('enforces staff authorization for %s', async role => {
    const otherUserId = '00000000-0000-4000-8000-000000000099';
    await database.pg.query("insert into users(id,account_name,name,password_hash) values ($1,'roster-owner','Owner','unused')", [otherUserId]);
    await database.pg.query('update teams set owner_id=$1 where id=$2', [otherUserId, teamId]);
    if (role !== 'nonmember') await database.pg.query('insert into team_members(team_id,user_id,role) values($1,$2,$3)', [teamId, userId, role]);
    const allowed = !['nonmember', 'player', 'viewer'].includes(role);
    const response = await submit();
    expect(response.status).toBe(allowed ? 200 : 403);
    expect(await players()).toHaveLength(allowed ? 10 : 5);
    expect((await database.pg.query("select * from audit_logs where action='players.import_roster'")).rows).toHaveLength(allowed ? 1 : 0);
  });

  it.each([
    [], [...profiles, { name: 'Extra', riotId: 'Extra#EUW', role: 'TOP' }],
    [profiles[0], { ...profiles[1], riotId: profiles[0].riotId.toLowerCase() }],
    [profiles[0], { ...profiles[1], role: profiles[0].role }],
    [{ ...profiles[0], riotId: 'Missing tagline' }],
    [{ ...profiles[0], name: 'Control\u0000character' }],
    [{ ...profiles[0], role: 'COACH' }]
  ].map(selection => ({ selection })))('rejects malformed or duplicate profile selections before writing', async ({ selection }) => {
    const before = await players();
    const response = await submit(selection);
    expect(response.status).toBe(400);
    expect(await players()).toEqual(before);
    expect((await database.pg.query("select * from audit_logs where action='players.import_roster'")).rows).toHaveLength(0);
  });

  it('bounds the request body independently of Content-Length', async () => {
    const response = await importRoster(new Request('https://nxt5.test/players-import-roster', {
      method: 'POST', body: JSON.stringify({ teamId, profiles, padding: 'x'.repeat(8192) })
    }), {} as any);
    expect(response.status).toBe(413);
    expect(await players()).toHaveLength(5);
  });

  it('rolls back every profile and the audit if one profile violates a constraint', async () => {
    await database.pg.exec("alter table players add constraint reject_roster_name check(name <> 'Imported player 3')");
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await submit()).status).toBe(500);
      expect(await players()).toHaveLength(5);
      expect((await database.pg.query("select * from audit_logs where action='players.import_roster'")).rows).toHaveLength(0);
    } finally {
      log.mockRestore();
      await database.pg.exec('alter table players drop constraint reject_roster_name');
    }
  });
});

describe('durable first import activation', () => {
  it('returns true once, false on reimport, and never resets after deleting imported matches', async () => {
    const first = await persistAnalyzedMatch(importArgs());
    expect(first.firstImport).toBe(true);
    expect((await persistAnalyzedMatch(importArgs(2))).firstImport).toBe(false);
    const milestone = (await database.pg.query('select first_import_at from teams where id=$1', [teamId])).rows[0].first_import_at;
    expect(milestone).not.toBeNull();
    await database.pg.query('delete from matches where team_id=$1', [teamId]);
    const importedAgain = await persistAnalyzedMatch(importArgs(3));
    expect(importedAgain.firstImport).toBe(false);
    expect((await database.pg.query('select first_import_at from teams where id=$1', [teamId])).rows[0].first_import_at).toEqual(milestone);
  });

  it('rolls back the activation marker when the initial import fails', async () => {
    await database.pg.exec('alter table match_participants add constraint reject_test_stat check(kills <> 666)');
    await expect(persistAnalyzedMatch(importArgs(666))).rejects.toMatchObject({ code: '23514' });
    expect((await database.pg.query('select first_import_at from teams where id=$1', [teamId])).rows[0].first_import_at).toBeNull();
    expect((await persistAnalyzedMatch(importArgs())).firstImport).toBe(true);
  });
});

describe('cross audit backend regressions B1/B2/B5/B6/B7/B8/B9/N1', () => {
  const targetId = '00000000-0000-4000-8000-000000000099';
  const submit = (handler: any, body: any) => handler(new Request('https://nxt5.test/action', {
    method: 'POST', body: JSON.stringify({ teamId, ...body })
  }), {} as any);
  const query = async (sql: string, params: any[] = []) => (await database.pg.query(sql, params)).rows;
  async function target(role = 'player') {
    await query("insert into users(id,account_name,name,password_hash) values ($1,'target','Target','unused')", [targetId]);
    await query('insert into team_members(team_id,user_id,role) values($1,$2,$3)', [teamId, targetId, role]);
  }

  it('B1 refuses availability and pool writes by a removed member with a stale profile link', async () => {
    await target();
    await query('update teams set owner_id=$1 where id=$2', [targetId, teamId]);
    await query('update players set user_id=$1 where id=$2', [userId, roster[0].id]);
    expect((await submit(availability, { playerId: roster[0].id, weekStart: '2026-09-28', slots: {} })).status).toBe(403);
    expect((await submit(manualPool, { playerId: roster[0].id, champion: 'Ahri' })).status).toBe(403);
    expect((await submit(manualPool, { action: 'delete', poolId: categoryId })).status).toBe(403);
  });

  it('B1 rechecks target membership under the team lock if removal wins the race', async () => {
    await target();
    database.beforeBatch = async () => {
      expect((await submit(removeMember, { userId: targetId })).status).toBe(200);
    };
    expect((await submit(linkAccount, { playerId: roster[0].id, userId: targetId })).status).toBe(403);
    expect(await query('select user_id from players where id=$1', [roster[0].id])).toEqual([{ user_id: null }]);
    expect(await query('select * from team_members where user_id=$1', [targetId])).toEqual([]);
    expect(database.statements.filter(s => /from teams.*for update/.test(s)).length).toBeGreaterThanOrEqual(2);
  });

  it('B1 removal unlinks an already linked account and rolls both writes back on failure', async () => {
    await target();
    expect((await submit(linkAccount, { playerId: roster[0].id, userId: targetId })).status).toBe(200);
    await database.pg.exec("alter table audit_logs add constraint reject_remove check(action <> 'team_member.remove')");
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await submit(removeMember, { userId: targetId })).status).toBe(500);
      expect(await query('select user_id from players where id=$1', [roster[0].id])).toEqual([{ user_id: targetId }]);
      expect(await query('select * from team_members where user_id=$1', [targetId])).toHaveLength(1);
    } finally { await database.pg.exec('alter table audit_logs drop constraint reject_remove'); log.mockRestore(); }
    expect((await submit(removeMember, { userId: targetId })).status).toBe(200);
    expect(await query('select user_id from players where id=$1', [roster[0].id])).toEqual([{ user_id: null }]);
  });

  it.each(['coach', 'manager', 'board', 'captain', 'owner'])('N1 linking staff as %s only promotes with owner/captain permission', async role => {
    await target();
    if (role !== 'owner') {
      await query('update teams set owner_id=$1 where id=$2', [targetId, teamId]);
      await query('insert into team_members(team_id,user_id,role) values($1,$2,$3)', [teamId, userId, role]);
    }
    await query("update players set role='COACH' where id=$1", [roster[0].id]);
    expect((await submit(linkAccount, { playerId: roster[0].id, userId: targetId })).status).toBe(200);
    expect((await query('select role from team_members where user_id=$1', [targetId]))[0].role).toBe(['owner', 'captain'].includes(role) ? 'coach' : 'player');
  });


  it('R-I6 returns 404 for a target outside the team without writes', async () => {
    await target();
    await query('delete from team_members where user_id=$1', [targetId]);
    const response = await submit(removeMember, { userId: targetId });
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: 'Profil introuvable dans cette team.' });
    expect(await query("select * from audit_logs where action='team_member.remove'")).toEqual([]);
  });

  it('R-I2 preserves a staff-edited auto report through reimport and match deletion', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const [report] = await query('select * from reports');
    const response = await submit(manageReports, { action: 'update', reportId: report.id, title: report.title, content: 'Human coaching notes', matchIds: [match.id] });
    expect(response.status).toBe(200);
    expect((await response.json()).report.source).toBe('manual');
    await persistAnalyzedMatch(importArgs(2));
    expect(await query('select * from reports')).toHaveLength(1);
    expect((await submit(manageMatches, { action: 'delete', matchId: match.id })).status).toBe(200);
    expect(await query('select content,source,match_id,match_ids from reports')).toEqual([{ content: 'Human coaching notes', source: 'manual', match_id: null, match_ids: [] }]);
  });

  it('R-I1 skips an existing exact-title single-game legacy review regardless of source', async () => {
    await persistAnalyzedMatch(importArgs());
    await query("update reports set source='manual',content='Legacy V3'");
    await persistAnalyzedMatch(importArgs(2));
    expect(await query('select content,source from reports')).toEqual([{ content: 'Legacy V3', source: 'manual' }]);
    // A similarly titled multi-game review is not the generated single-game review.
    await query("update reports set match_ids='[]'::jsonb");
    await persistAnalyzedMatch(importArgs(3));
    expect(await query("select * from reports where source='auto'")).toHaveLength(1);
  });

  it('R-I1 migrates unchanged V3 backups only, without staff notes or duplicate auto reports', async () => {
    const migration = readFileSync(new URL('../../database/migrations/20260929_report_source_v3.sql', import.meta.url), 'utf8');
    await database.pg.exec(migration); // Optional backup table does not exist on fresh installs.
    await database.pg.exec(`create table nxt5_review_backfill_backups (
      operation_key text, report_id uuid references reports(id) on delete cascade, team_id uuid,
      original_content text, rewritten_content text, primary key(operation_key,report_id)
    )`);
    try {
      await query("update teams set name='Audit team' where id=$1", [teamId]);
      await persistAnalyzedMatch(importArgs());
      const [original] = await query('select * from reports');
      const generated = "VERDICT COACH\nAuto\n[NXT5_REPORT_V3]\nNotes staff\n" + original.content;
      await query("update reports set source='manual', content=$1, created_at='2026-01-01'", [generated]);
      for (let i = 0; i < 5; i++) await query(`insert into reports(team_id,match_id,match_ids,title,content)
        select team_id,match_id,match_ids,title,content from reports where id=$1`, [original.id]);
      const all = await query('select * from reports order by created_at,id');
      for (const report of all.slice(0, 5)) await query('insert into nxt5_review_backfill_backups values($1,$2,$3,$4,$5)', ['automatic-review-v3-20260908', report.id, teamId, original.content, generated]);
      await query("update reports set content=content || 'Edited later' where id=$1", [all[2].id]);
      await query("update reports set title='Human title' where id=$1", [all[3].id]);
      await query("update reports set content=content || 'Preexisting staff notes' where id=$1", [all[4].id]);
      await query("update nxt5_review_backfill_backups set original_content=original_content || 'Preexisting staff notes', rewritten_content=rewritten_content || 'Preexisting staff notes' where report_id=$1", [all[4].id]);
      await database.pg.exec(migration);
      expect(await query("select id from reports where source='auto'")).toEqual([{ id: original.id }]);
      await database.pg.exec(migration);
      expect(await query("select id from reports where source='auto'")).toEqual([{ id: original.id }]);
      // An already automatic row prevents the next unchanged duplicate being promoted.
      await query('delete from reports where id=$1', [all[1].id]);
      expect(await query("select * from reports where source='manual'")).toHaveLength(4);
    } finally { await database.pg.exec('drop table nxt5_review_backfill_backups'); }
  });

  it('B9 allows a manager to edit shared staff availability without a linked profile', async () => {
    await target();
    await query('update teams set owner_id=$1 where id=$2', [targetId, teamId]);
    await query("insert into team_members(team_id,user_id,role) values($1,$2,'manager')", [teamId, userId]);
    await query("update players set role='COACH' where id=$1", [roster[0].id]);
    expect((await submit(availability, { playerId: roster[0].id, weekStart: '2026-09-28', slots: { MON: ['10:00'] } })).status).toBe(200);
    expect(await query('select * from player_availability')).toHaveLength(1);
  });

  it('B2/B6 preserves manual reports, detaches deleted matches and refreshes pool statistics', async () => {
    const first = await persistAnalyzedMatch(importArgs());
    const args = importArgs(); args.gameId = 'EUW1_222';
    const second = await persistAnalyzedMatch(args);
    await query("insert into reports(team_id,match_id,match_ids,title,content) values($1,$2,$3,'Manual multi','Human notes'),($1,$2,$4,'Manual orphan','Keep me')",
      [teamId, first.id, JSON.stringify([first.id, second.id]), JSON.stringify([first.id])]);
    expect((await submit(manageMatches, { action: 'delete', matchId: first.id })).status).toBe(200);
    expect(await query("select title,match_id,match_ids,content from reports where source='manual' order by title")).toEqual([
      { title: 'Manual multi', match_id: second.id, match_ids: [second.id], content: 'Human notes' },
      { title: 'Manual orphan', match_id: null, match_ids: [], content: 'Keep me' }
    ]);
    expect(await query("select * from reports where source='auto' and match_id=$1", [first.id])).toEqual([]);
    expect((await query('select games from champion_pool')).every(p => p.games === 1)).toBe(true);
  });

  it('B5 preserves the first automatic report and flags only the new match as inserted', async () => {
    expect((await persistAnalyzedMatch(importArgs())).inserted).toBe(true);
    const before = await query('select * from reports');
    expect((await persistAnalyzedMatch(importArgs(8))).inserted).toBe(false);
    expect(await query('select * from reports')).toEqual(before);
    expect(before).toHaveLength(1);
    expect(before[0].source).toBe('auto');
  });

  it.each(['file', 'riot'])('B5 sends only one notification through the %s endpoint on reimport', async kind => {
    const args = importArgs();
    vi.mocked(fetchRiotMatch).mockResolvedValue(args.match);
    const body = { ...args, teamId, payload: args.match };
    const handler = kind === 'file' ? importFile : importRiot;
    expect((await submit(handler, body)).status).toBe(200);
    expect((await submit(handler, body)).status).toBe(200);
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it('B2/B5 backfills only an exact generated report, choosing the oldest duplicate', async () => {
    await query('update teams set name=$1 where id=$2', ['Audit team', teamId]);
    const match = await persistAnalyzedMatch(importArgs());
    await query("update reports set source='manual', created_at='2026-01-01'");
    await query("insert into reports(team_id,match_id,match_ids,title,content) select team_id,match_id,match_ids,title,content from reports");
    await query("insert into reports(team_id,match_id,match_ids,title,content) select team_id,match_id,match_ids,title,content || E'\\nHuman addition' from reports limit 1");
    const migration = readFileSync(new URL('../../database/migrations/20260929_report_source.sql', import.meta.url), 'utf8');
    await database.pg.exec(migration);
    expect(await query("select source from reports order by created_at, id")).toEqual([{ source: 'auto' }, { source: 'manual' }, { source: 'manual' }]);
    await database.pg.exec(migration);
    expect(await query("select * from reports where source='auto'")).toHaveLength(1);
    await expect(query("insert into reports(team_id,match_id,title,content,source) values($1,$2,'Auto','Auto','auto')", [teamId, match.id])).rejects.toMatchObject({ code: '23505' });
    await expect(query("insert into reports(team_id,title,content,source) values($1,'Bad','Bad','other')", [teamId])).rejects.toMatchObject({ code: '23514' });
  });

  it('B7 keeps allowing an unlinked ally (unregistered substitute)', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const ally = (await storedMatch()).participants.find(p => p.team_key === 'ALLY');
    expect((await submit(manageMatches, { action: 'roles', matchId: match.id, roles: { [ally.id]: { role: ally.role, playerId: null } } })).status).toBe(200);
    expect((await query('select player_id from match_participants where id=$1', [ally.id]))[0].player_id).toBeNull();
  });

  it.each(['duplicate-role', 'duplicate-profile', 'staff', 'foreign-participant'])('B7 rejects %s before any write', async kind => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const allies = before.participants.filter(p => p.team_key === 'ALLY');
    const [a,b] = allies;
    let assignments: any = { [a.id]: { role: a.role, playerId: a.player_id } };
    if (kind === 'duplicate-role') assignments[a.id].role = b.role;
    if (kind === 'duplicate-profile') assignments[a.id].playerId = b.player_id;
    if (kind === 'foreign-participant') assignments = { [categoryId]: 'TOP' };
    if (kind === 'staff') await query("update players set role='COACH' where id=$1", [a.player_id]);
    expect((await submit(manageMatches, { action: 'roles', matchId: match.id, roles: assignments })).status).toBe(400);
    expect(await storedMatch()).toEqual(before);
  });

  it('B6/B7 accepts a final role/profile swap and refreshes aggregates for the new assignments', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const allies = (await storedMatch()).participants.filter(p => p.team_key === 'ALLY');
    const [a,b] = allies;
    expect((await submit(manageMatches, { action: 'roles', matchId: match.id, roles: {
      [a.id]: { role: b.role, playerId: b.player_id }, [b.id]: { role: a.role, playerId: a.player_id }
    } })).status).toBe(200);
    expect((await query('select player_id from champion_pool where champion=$1', [a.champion]))[0].player_id).toBe(b.player_id);
  });

  it.each(['delete','roles'])('B6 rolls back %s and the pool when refresh fails', async action => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const pool = await query('select * from champion_pool order by id');
    // A delete still leaves a second match, ensuring the refresh attempts inserts.
    if (action === 'delete') { const args = importArgs(); args.gameId='EUW1_333'; await persistAnalyzedMatch(args); }
    const snapshot = await storedMatch(); const reports = await query('select * from reports order by id');
    const currentPool = action === 'delete' ? await query('select * from champion_pool order by id') : pool;
    await database.pg.exec('alter table champion_pool add constraint reject_pool_refresh check(games < 0) not valid');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await submit(manageMatches, { action, matchId: match.id, roles: {} })).status).toBe(500);
      expect(await storedMatch()).toEqual(action === 'delete' ? snapshot : before);
      expect(await query('select * from reports order by id')).toEqual(reports);
      expect(await query('select * from champion_pool order by id')).toEqual(currentPool);
    } finally { log.mockRestore(); }
  });

  it('B7 rejects a concurrent participant correction rather than applying an obsolete final state', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    const [a,b] = before.participants.filter(p => p.team_key === 'ALLY');
    database.beforeBatch = async () => {
      await query('update match_participants set role=$1 where id=$2', [b.role, a.id]);
    };
    expect((await submit(manageMatches, { action: 'roles', matchId: match.id, roles: {} })).status).toBe(409);
    expect(await query("select * from audit_logs where action='matches.roles'")).toEqual([]);
  });

  it('B8 rechecks a secondary category deleted between validation and transaction', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    database.beforeBatch = async () => { await query('delete from match_categories where id=$1', [nextCategoryId]); };
    expect((await submit(manageMatches, { matchId: match.id, categoryIds: [categoryId, nextCategoryId] })).status).toBe(409);
    expect((await query('select category_ids from matches where id=$1', [match.id]))[0].category_ids).toEqual([categoryId]);
    expect(await query("select * from audit_logs where action='matches.update'")).toHaveLength(0);
  });
});
describe('review and history archive mutations', () => {
  const query = async (sql: string, params: unknown[] = []) => (await database.pg.query(sql, params)).rows;
  const submit = (handler: any, body: any) => handler(new Request('https://nxt5.example/test', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId, ...body })
  }), {} as any);
  const otherUserId = '00000000-0000-4000-8000-000000000099';
  async function transferOwnership() {
    await query("insert into users(id,account_name,name,password_hash) values($1,'other','Other owner','unused')", [otherUserId]);
    await query('update teams set owner_id=$1 where id=$2', [otherUserId, teamId]);
  }
  async function seedArchive(matchId: string) {
    return (await query("insert into match_archives(team_id,created_by,name,match_ids) values($1,$2,'Existing',$3) returning *", [teamId, userId, JSON.stringify([matchId])]))[0];
  }

  it('sets and clears the review status with its audit atomically', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    for (const status of ['done', 'todo']) {
      const response = await submit(manageMatches, { action: 'review-status', matchId: match.id, status });
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.match.review_status).toBe(status);
      expect(body.match.reviewed_by).toBe(status === 'done' ? userId : null);
      if (status === 'done') expect(body.match.reviewed_at).toBeTruthy();
      else expect(body.match.reviewed_at).toBeNull();
    }
    expect(await query("select * from audit_logs where action='matches.review_status'")).toHaveLength(2);
  });

  it('rejects a review write when team access is revoked after validation', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await query('select review_status,reviewed_by,reviewed_at from matches where id=$1', [match.id]);
    database.beforeBatch = transferOwnership;
    expect((await submit(manageMatches, { action: 'review-status', matchId: match.id, status: 'done' })).status).toBe(409);
    expect(await query('select review_status,reviewed_by,reviewed_at from matches where id=$1', [match.id])).toEqual(before);
    expect(await query("select * from audit_logs where action='matches.review_status'")).toEqual([]);
  });

  it('rolls back a review status when its audit fails', async () => {
    const match = await persistAnalyzedMatch(importArgs());
    const before = await storedMatch();
    await database.pg.exec("alter table audit_logs add constraint reject_history_audit check (action <> 'matches.review_status') not valid");
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await submit(manageMatches, { action: 'review-status', matchId: match.id, status: 'done' })).status).toBe(500);
      expect(await storedMatch()).toEqual(before);
    } finally {
      await database.pg.exec('alter table audit_logs drop constraint reject_history_audit');
      log.mockRestore();
    }
  });

  it.each(['create', 'update', 'delete'])('lets a regular member %s their own archive', async action => {
    const match = await persistAnalyzedMatch(importArgs());
    const archive = action === 'create' ? null : await seedArchive(match.id);
    await transferOwnership();
    await query("insert into team_members(team_id,user_id,role) values($1,$2,'player')", [teamId, userId]);
    const response = await submit(manageArchives, { action, archiveId: archive?.id, name: 'Changed', matchIds: [match.id] });
    expect(response.status).toBe(200);
    const stored = await query('select * from match_archives where team_id=$1', [teamId]);
    if (action === 'delete') expect(stored).toEqual([]);
    else {
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({ name: 'Changed', match_ids: [match.id], created_by: userId });
    }
    expect(await query('select * from audit_logs where action=$1', [`match_archives.${action}`])).toHaveLength(1);
  });

  it.each(['create', 'update', 'delete'])('rejects archive %s when team access changes before committing', async action => {
    const match = await persistAnalyzedMatch(importArgs());
    const archive = action === 'create' ? null : await seedArchive(match.id);
    const before = await query('select * from match_archives order by id');
    database.beforeBatch = transferOwnership;
    expect((await submit(manageArchives, { action, archiveId: archive?.id, name: 'Changed', matchIds: [match.id] })).status).toBe(409);
    expect(await query('select * from match_archives order by id')).toEqual(before);
    expect(await query('select * from audit_logs where action=$1', [`match_archives.${action}`])).toEqual([]);
  });

  it.each(['create', 'update'])('rejects archive %s when a selected game is deleted before committing', async action => {
    const match = await persistAnalyzedMatch(importArgs());
    const archive = action === 'create' ? null : await seedArchive(match.id);
    const before = await query('select * from match_archives order by id');
    database.beforeBatch = async () => { await query('delete from matches where id=$1', [match.id]); };
    expect((await submit(manageArchives, { action, archiveId: archive?.id, name: 'Changed', matchIds: [match.id] })).status).toBe(409);
    expect(await query('select * from match_archives order by id')).toEqual(before);
    expect(await query('select * from audit_logs where action=$1', [`match_archives.${action}`])).toEqual([]);
  });

  it.each(['update', 'delete'])('rejects archive %s after a staff member is demoted', async action => {
    const match = await persistAnalyzedMatch(importArgs());
    const archive = await seedArchive(match.id);
    await transferOwnership();
    await query('update match_archives set created_by=$1 where id=$2', [otherUserId, archive.id]);
    await query("insert into team_members(team_id,user_id,role) values($1,$2,'coach')", [teamId, userId]);
    const before = await query('select * from match_archives order by id');
    database.beforeBatch = async () => { await query("update team_members set role='player' where team_id=$1 and user_id=$2", [teamId, userId]); };
    expect((await submit(manageArchives, { action, archiveId: archive.id, name: 'Changed', matchIds: [match.id] })).status).toBe(409);
    expect(await query('select * from match_archives order by id')).toEqual(before);
  });

  it.each(['create', 'update', 'delete'])('rolls back archive %s when its audit fails', async action => {
    const match = await persistAnalyzedMatch(importArgs());
    const archive = action === 'create' ? null : await seedArchive(match.id);
    const before = await query('select * from match_archives order by id');
    await database.pg.exec("alter table audit_logs add constraint reject_history_audit check (action not like 'match_archives.%') not valid");
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await submit(manageArchives, { action, archiveId: archive?.id, name: 'Changed', matchIds: [match.id] })).status).toBe(500);
      expect(await query('select * from match_archives order by id')).toEqual(before);
    } finally {
      await database.pg.exec('alter table audit_logs drop constraint reject_history_audit');
      log.mockRestore();
    }
  });
});

describe('canonical champion names on import', () => {
  it('groups display names and Riot IDs in the champion pool without rewriting the raw file', async () => {
    for (const names of [['Wukong', 'Lee Sin'], ['MonkeyKing', 'LeeSin']]) {
      const args = importArgs();
      args.gameId += names[0] === 'Wukong' ? '1' : '2';
      args.match.info.participants[0].championName = names[0];
      args.match.info.participants[1].championName = names[1];
      args.laneAssignments.TOP = 'participant:1';
      args.laneAssignments.JGL = 'participant:2';
      await persistAnalyzedMatch(args);
    }
    const rows = (await database.pg.query("select champion, games from champion_pool where champion in ('MonkeyKing', 'LeeSin') order by champion")).rows;
    expect(rows).toEqual([{ champion: 'LeeSin', games: 2 }, { champion: 'MonkeyKing', games: 2 }]);
    const rawNames = (await storedMatch()).matches.map((match: any) => match.raw.info.participants[0].championName).sort();
    expect(rawNames).toEqual(['MonkeyKing', 'Wukong']);
  });
});

it.each(['FiddleSticks', 'Fiddlesticks', 'FIDDLESTICKS', 'fiddlesticks'])('R-I4 canonicalizes %s', name => {
  expect(canonicalChampion(name)).toBe('Fiddlesticks');
});

describe('T3-G1 — roster mutations commit with promotions and audit', () => {
  const call = (handler: any, body: any) => handler(new Request('https://nxt5.example/test', {
    method: 'POST', body: JSON.stringify({ teamId, ...body })
  }), {} as any);
  it.each(['create', 'update'])('rolls back %s, demotion and pool edits if the audit fails', async mode => {
    const { default: create } = await import('../../netlify/functions/players-create');
    const { default: update } = await import('../../netlify/functions/players-update');
    const before = (await database.pg.query('select * from players order by id')).rows;
    await database.pg.exec("alter table audit_logs add constraint reject_roster_audit check (action not in ('player.create','player.update'))");
    try {
      const response = await call(mode === 'create' ? create : update, {
        playerId: roster[0].id, name: 'New main', riotId: 'NewMain#EUW', role: 'TOP', rosterStatus: 'MAIN'
      });
      expect(response.status).toBe(500);
      expect((await database.pg.query('select * from players order by id')).rows).toEqual(before);
    } finally { await database.pg.exec('alter table audit_logs drop constraint reject_roster_audit'); }
    expect(database.statements.findIndex(q => /teams.*for update/.test(q))).toBeLessThan(database.statements.findIndex(q => /update players|insert into players/.test(q)));
  });
  it('computes automatic status under the lock, then atomically promotes a new main', async () => {
    const { default: create } = await import('../../netlify/functions/players-create');
    const sub = await call(create, { name: 'Automatic', riotId: 'Auto#EUW', role: 'TOP' });
    expect(sub.status).toBe(200);
    expect((await sub.json()).player.roster_status).toBe('SUB');
    const main = await call(create, { name: 'Explicit', riotId: 'Main#EUW', role: 'TOP', rosterStatus: 'MAIN' });
    expect(main.status).toBe(200);
    expect((await database.pg.query("select name from players where team_id=$1 and role='TOP' and roster_status='MAIN'", [teamId])).rows).toEqual([{ name: 'Explicit' }]);
    expect((await database.pg.query("select * from audit_logs where action='player.create'")).rows).toHaveLength(2);
  });
});

it.each(['Wukong', 'FiddleSticks'])('T3-02 imports %s and changes side without touching source aliases', async alias => {
  const args = importArgs();
  args.match.info.participants[0].championName = alias;
  args.laneAssignments.TOP = alias;
  args.match.info.teams.forEach((team: any) => { team.objectives = { dragon: { kills: 1 }, baron: { kills: 0 }, tower: { kills: 3 } }; });
  const match = await persistAnalyzedMatch(args);
  const response = await manageMatches(new Request('https://nxt5.example/test', { method: 'POST', body: JSON.stringify({
    action: 'side', teamId, matchId: match.id, allyTeamSide: 'RED', playerAssignments: args.playerAssignments
  }) }), {} as any);
  expect(response.status).toBe(200);
  const stored = await storedMatch();
  expect(stored.matches[0].side).toBe('Red Side');
  expect(stored.matches[0].raw.info.participants[0].championName).toBe(alias);
  expect(stored.participants.find((p: any) => p.raw.participantId === 1).champion).toBe(canonicalChampion(alias));
});

it('T3-03 persists rule 2 summaries at import without manufacturing a late CS milestone', async () => {
  const args = importArgs();
  args.match.timeline = { info: { frames: [{ timestamp: 660000, participantFrames: { '1': { minionsKilled: 70, jungleMinionsKilled: 10 } } }] } };
  await persistAnalyzedMatch(args);
  const stored = await storedMatch();
  expect(stored.matches[0].raw.nxt5.timelineSummary).toMatchObject({ csRule: 2, csMilestones: { '1': { cs10: null } } });
});

it('T3-G1 serialises two requested main creations and returns an explicit main-role conflict', async () => {
  const { default: create } = await import('../../netlify/functions/players-create');
  const call = (name: string) => create(new Request('https://nxt5.example/test', { method: 'POST', body: JSON.stringify({ teamId, name, riotId: `${name}#EUW`, role: 'MID', rosterStatus: 'MAIN' }) }), {} as any);
  const responses = await Promise.all([call('First'), call('Second')]);
  expect(responses.map(r => r.status)).toEqual([200, 200]);
  expect((await database.pg.query("select * from players where team_id=$1 and role='MID' and roster_status='MAIN'", [teamId])).rows).toHaveLength(1);
  expect((await database.pg.query("select * from players where name in ('First','Second')")).rows).toHaveLength(2);
  await database.pg.exec(`create function reject_main_for_test() returns trigger language plpgsql as $$ begin
    raise unique_violation using constraint = 'idx_players_one_main_per_role'; end $$;
    create trigger reject_main_for_test before insert on players for each row execute function reject_main_for_test()`);
  try {
    const response = await call('Rejected');
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain('titulaire');
    expect((await database.pg.query("select * from players where name='Rejected'")).rows).toHaveLength(0);
  } finally {
    await database.pg.exec('drop trigger reject_main_for_test on players; drop function reject_main_for_test()');
  }
});

describe('bootstrap team list and planning window against PostgreSQL', () => {
  const query = async (statement: string, params: unknown[] = []) => (await database.pg.query(statement, params)).rows;
  const load = async () => (await bootstrap(new Request(`https://nxt5.example/.netlify/functions/bootstrap?teamId=${teamId}&limit=1`), {} as any)).json();

  it('lists owned and joined teams once each, with every avatar, and nothing else', async () => {
    const memberTeam = '00000000-0000-4000-8000-0000000000a1';
    const foreignTeam = '00000000-0000-4000-8000-0000000000a2';
    const otherOwner = '00000000-0000-4000-8000-0000000000a3';
    await query("insert into users(id,account_name,name,password_hash) values($1,'other-owner','Other owner','unused')", [otherOwner]);
    await query(`insert into teams(id,owner_id,name,tag,avatar_data_url,created_at) values
      ($1,$3,'Joined','JOIN','data:image/png;base64,am9pbmVk','2020-01-01'),($2,$3,'Foreign','FRGN','data:image/png;base64,Zm9yZWlnbg==','2020-01-02')`,
    [memberTeam, foreignTeam, otherOwner]);
    await query("update teams set avatar_data_url='data:image/png;base64,b3du' where id=$1", [otherTeamId]);
    // Owner and member of the same team: still listed once.
    await query("insert into team_members(team_id,user_id,role) values($1,$3,'player'),($2,$3,'captain')", [memberTeam, teamId, userId]);
    const body = await load();
    expect(body.teams.map((team: any) => team.id)).toEqual((await query(
      'select id from teams where id = any($1::uuid[]) order by created_at asc', [[memberTeam, teamId, otherTeamId]])).map((row: any) => row.id));
    expect(body.teams[0]).toEqual(expect.objectContaining({ id: memberTeam, name: 'Joined', tag: 'JOIN', avatar_data_url: 'data:image/png;base64,am9pbmVk' }));
    expect(body.teams.find((team: any) => team.id === otherTeamId).avatar_data_url).toBe('data:image/png;base64,b3du');
    expect(Object.keys(body.teams[0]).sort()).toEqual(['avatar_data_url', 'avatar_x', 'avatar_y', 'avatar_zoom', 'created_at', 'id', 'name', 'owner_id', 'region', 'tag', 'updated_at']);
  });

  it('ships availability from eight weeks back to twelve weeks ahead only', async () => {
    const weeks = [-9, -8, 0, 1, 12, 13];
    for (const offset of weeks) {
      await query(`insert into player_availability(team_id,player_id,week_start,slots)
        values($1,$2,(date_trunc('week', current_date) + make_interval(weeks => $3))::date,'{}'::jsonb)`, [teamId, roster[0].id, offset]);
    }
    const expected = (await query(`select id from player_availability
      where (week_start - date_trunc('week', current_date)::date) / 7 between -8 and 12 order by id`)).map((row: any) => row.id);
    expect(expected).toHaveLength(4);
    const body = await load();
    expect(body.availability.map((row: any) => row.id).sort()).toEqual(expected);
  });
});
