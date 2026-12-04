import crypto from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { applyMigrations, loadMigrations } from '../../tools/migration-runner.mjs';

const { query, authenticate, importDraft } = vi.hoisted(() => ({ query: vi.fn(), authenticate: vi.fn(), importDraft: vi.fn() }));
vi.mock('../../netlify/functions/_lib/db', () => ({ sql: query }));
vi.mock('../../netlify/functions/_lib/auth', async importOriginal => ({ ...await importOriginal<any>(), requireAuth: authenticate }));
vi.mock('../../netlify/functions/_lib/drafter-import', async load => ({ ...await load<any>(), importDrafterDraft: importDraft }));
import handler from '../../netlify/functions/opponents-drafts';
import rooms from '../../netlify/functions/draft-rooms';
import { STANDARD_DRAFT_TURNS, draftTurns, draftOrder } from '../../shared/draft-order.js';
import { buildDraftAnalysis } from '../utils/draft-analysis.js';
import champions from '../../shared/riot-champion-ids.json';
import manageArchives from '../../netlify/functions/match-archives-manage';
import { createDraftPreviewToken, GROUP_OPPONENTS_SCHEMA_VERSION, MATCH_DRAFTS_SCHEMA_VERSION, MATCH_OPPONENTS_SCHEMA_VERSION, OPPONENTS_SCHEMA_VERSION, OPPONENT_LIMITS } from '../../netlify/functions/_lib/opponents';
import type { DrafterSnapshot } from '../../netlify/functions/_lib/drafter-import';

const owner = crypto.randomUUID();
const staff = crypto.randomUUID();
const outsider = crypto.randomUUID();
const viewer = crypto.randomUUID();
const teamId = crypto.randomUUID();
const otherTeam = crypto.randomUUID();
const matchId = crypto.randomUUID();
const otherMatchId = crypto.randomUUID();
const foreignMatchId = crypto.randomUUID();
let db: PGlite;
let beforeTransaction: (() => Promise<void>) | null = null;
const snapshot: DrafterSnapshot = {
  source: 'drafter.lol', sourceId: 'IiYYZGok', sourceDraftId: 'SecondDraft', gameNumber: 2,
  sourceUrl: 'https://drafter.lol/draft/IiYYZGok?game=2', blueName: 'Arcane Horizon', redName: 'OPIF',
  bluePicks: ['Aatrox', 'Zeri', 'Braum', 'DrMundo', 'Locke'], redPicks: ['Yunara', 'Lulu', 'Anivia', 'Kennen', 'Maokai'],
  blueBans: ['Jhin', 'Khazix', 'JarvanIV', 'Gnar', null], redBans: ['MonkeyKing', 'Poppy', 'Thresh', 'Syndra', 'Diana'],
  status: 'completed' as const, fearless: false, ironman: false, firstPick: 'blue' as const,
  patch: null, importedAt: '2026-10-12T10:00:00.000Z', warnings: ['Un ban vide.']
};
// These handlers run against isolated PGlite, even inside a Netlify build.
// Hosted SITE_ID/AWS markers otherwise override the local CONTEXT fallback.
// The deployment-barrier test supplies its own explicit preview context.
const context: any = { deploy: { context: 'dev' } };
function request(body: any, headers: Record<string, string> = {}) {
  return new Request('https://nxt5.org/api/opponents-drafts', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://nxt5.org', ...headers }, body: JSON.stringify(body)
  });
}
const call = (action: string, values: any = {}) => handler(request({ action, teamId, ...values }), context);
async function create(name = 'OPIF', values: any = {}) {
  const response = await call('create-opponent', { name, ...values });
  expect(response.status).toBe(200);
  return (await response.json()).opponent;
}
async function preview() {
  const response = await call('preview', { url: snapshot.sourceUrl });
  expect(response.status).toBe(200);
  return response.json();
}
const statement = (parts: TemplateStringsArray) => parts.reduce((text, part, index) => text + (index ? `$${index}` : '') + part, '');

beforeAll(async () => {
  db = new PGlite(); await db.waitReady;
  const client = { query: async (text: string, params?: unknown[]) => params ? db.query(text, params) : (await db.exec(text)).at(-1) || { rows: [] } };
  const migrations = (await loadMigrations()).map(m => ({ ...m, sql: m.sql.replace(/create extension if not exists pgcrypto;/g, '').replaceAll('gen_random_bytes(5)', "decode('0123456789','hex')") }));
  expect(migrations.some(m => m.key === OPPONENTS_SCHEMA_VERSION)).toBe(true);
  expect(migrations.some(m => m.key === MATCH_DRAFTS_SCHEMA_VERSION)).toBe(true);
  expect(migrations.some(m => m.key === MATCH_OPPONENTS_SCHEMA_VERSION)).toBe(true);
  expect(migrations.some(m => m.key === GROUP_OPPONENTS_SCHEMA_VERSION)).toBe(true);
  await applyMigrations(client, migrations);
  query.mockImplementation(async (parts: TemplateStringsArray, ...values: unknown[]) => (await db.query(statement(parts), values)).rows);
  (query as any).transaction = async callback => {
    if (beforeTransaction) { const run = beforeTransaction; beforeTransaction = null; await run(); }
    const queries = callback((parts: TemplateStringsArray, ...values: unknown[]) => ({ text: statement(parts), values }));
    return db.transaction(async tx => {
      const results: unknown[] = [];
      for (const item of queries) results.push((await tx.query(item.text, item.values)).rows);
      return results;
    });
  };
}, 20_000);

beforeEach(async () => {
  vi.stubEnv('SESSION_SECRET', 'opponents-test-secret-'.repeat(5));
  vi.stubEnv('CONTEXT', 'dev');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await db.exec('truncate users cascade; delete from rate_limits;');
  await db.query('insert into app_schema_migrations(migration_key) values($1),($2),($3),($4) on conflict do nothing', [OPPONENTS_SCHEMA_VERSION, MATCH_DRAFTS_SCHEMA_VERSION, MATCH_OPPONENTS_SCHEMA_VERSION, GROUP_OPPONENTS_SCHEMA_VERSION]);
  for (const id of [owner, staff, viewer, outsider]) {
    await db.query('insert into users(id,account_name,name,password_hash,email,email_verified) values($1::uuid,$1::text,$1::text,$1::text,$2,true)', [id, `${id}@example.test`]);
  }
  await db.query("insert into teams(id,owner_id,name,tag) values($1,$2,'Main','NXT'),($3,$4,'Other','OTHER')", [teamId, owner, otherTeam, outsider]);
  await db.query("insert into team_members(team_id,user_id,role) values($1,$2,'analyst'),($1,$3,'viewer')", [teamId, staff, viewer]);
  await db.query("insert into matches(id,team_id,game_id,created_by) values($1,$2,'first-match',$3),($4,$2,'second-match',$3),($5,$6,'foreign-match',$7)",
    [matchId, teamId, owner, otherMatchId, foreignMatchId, otherTeam, outsider]);
  beforeTransaction = null;
  query.mockClear(); authenticate.mockReset().mockResolvedValue({ id: owner });
  importDraft.mockReset().mockResolvedValue(structuredClone(snapshot));
});

const matchToken = (values: Partial<DrafterSnapshot> = {}, userId = owner) => createDraftPreviewToken({ ...snapshot, ...values }, teamId, userId);
const linkMatch = (values: any = {}) => call('save-match-draft', { matchId, allySide: 'blue', previewToken: matchToken(), ...values });
async function linkedDraft(values: any = {}) {
  const response = await linkMatch(values);
  expect(response.status).toBe(200);
  return (await response.json()).draft;
}

describe('drafts attached to played matches', () => {
  it('reads an empty match draft for all team members and refuses matches outside the selected team', async () => {
    authenticate.mockResolvedValue({ id: viewer });
    expect(await (await call('get-match-draft', { matchId })).json()).toEqual({ draft: null, opponents: [], canEdit: false });
    expect((await call('get-match-draft', { matchId: foreignMatchId })).status).toBe(404);
    expect((await call('get-match-draft', { matchId: crypto.randomUUID() })).status).toBe(404);
    expect((await call('get-match-draft', { matchId: 'invalid' })).status).toBe(400);
  });

  it('saves drafts without creating or inferring any opponent affiliation', async () => {
    const draft = await linkedDraft({ snapshot: { redName: 'Forged enemy' }, name: 'Forged name' });
    const second = await linkedDraft({ matchId: otherMatchId, previewToken: matchToken({ gameNumber: 3 }) });
    const listed = await (await call('list')).json();
    expect(listed.opponents).toEqual([]); expect(listed.opponentMatches).toEqual([]);
    expect(draft.opponentId).toBeNull(); expect(second.opponentId).toBeNull();
    expect(listed.drafts.map(d => d.matchId).sort()).toEqual([matchId, otherMatchId].sort());
    expect(await (await call('get-match-draft', { matchId })).json()).toMatchObject({ draft, canEdit: true, opponents: listed.opponents });
    expect(importDraft).not.toHaveBeenCalled();
  });

  it('does not assign a dossier from either the chosen side or an obsolete client opponentId', async () => {
    const first = await linkedDraft({ allySide: 'red' });
    expect((await (await call('list')).json()).opponents).toEqual([]);
    const custom = await create('Known organization', { notes: 'Keep historical notes' });
    const second = await linkedDraft({ opponentId: custom.id, allySide: 'red' });
    expect(second.id).toBe(first.id); expect(second.opponentId).toBeNull();
    expect((await (await call('list')).json()).opponents).toContainEqual(custom);
  });

  it('replaces links with an existing or new source while keeping every old snapshot in its dossier', async () => {
    const original = await linkedDraft();
    const legacyOpponent = await create();
    const existing = await (await call('save-draft', { opponentId: legacyOpponent.id, allySide: 'blue',
      previewToken: matchToken({ sourceId: 'ExistingLoose', sourceDraftId: 'ExistingLoose' }) })).json();
    expect(existing.draft.matchId).toBeNull();
    const linked = await linkedDraft({ previewToken: matchToken({ sourceId: 'ExistingLoose', sourceDraftId: 'ExistingLoose' }) });
    expect(linked.id).toBe(existing.draft.id);
    let listed = await (await call('list')).json();
    expect(listed.drafts).toHaveLength(2);
    expect(listed.drafts.find(d => d.id === original.id).matchId).toBeNull();
    const replacement = await linkedDraft({ previewToken: matchToken({ sourceId: 'NewSource', sourceDraftId: 'NewSource', redName: 'New Enemy' }) });
    listed = await (await call('list')).json();
    expect(listed.drafts).toHaveLength(3); expect(listed.opponents).toHaveLength(1);
    expect(listed.drafts.filter(d => d.matchId)).toEqual([replacement]);
    expect(listed.drafts.find(d => d.id === original.id).snapshot).toEqual(snapshot);
  });

  it('refuses to steal a source linked to another match without detaching either match or creating an orphan dossier', async () => {
    const first = await linkedDraft();
    const second = await linkedDraft({ matchId: otherMatchId, previewToken: matchToken({ sourceId: 'SecondSource' }) });
    const response = await linkMatch({ matchId: otherMatchId, previewToken: matchToken({ redName: 'Must not create' }) });
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'DRAFT_ALREADY_LINKED' });
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual(first);
    expect((await (await call('get-match-draft', { matchId: otherMatchId })).json()).draft).toEqual(second);
    expect((await (await call('list')).json()).opponents).toHaveLength(0);
  });

  it('detaches idempotently without deleting history and then allows explicit relinking to another match', async () => {
    const draft = await linkedDraft();
    for (let n = 0; n < 2; n++) expect(await (await call('unlink-match-draft', { matchId })).json()).toEqual({ ok: true, draft: null });
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toBeNull();
    expect((await (await call('list')).json()).drafts).toEqual([{ ...draft, matchId: null }]);
    expect(await linkedDraft({ matchId: otherMatchId })).toMatchObject({ id: draft.id, matchId: otherMatchId });
  });

  it('saves match-bound observations, checks the preview scope and preserves an existing Drafter import', async () => {
    const local = { ...snapshot, recordedMatchId: matchId, sourceDraftId: null, selectionSources: { bluePicks: 'match', redPicks: 'match' } };
    importDraft.mockResolvedValue(local);
    const { previewToken } = await preview();
    expect((await linkMatch({ previewToken, matchId: otherMatchId })).status).toBe(409);
    const link = await linkedDraft({ previewToken });
    expect(link.snapshot).toEqual(local);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual(link);
    expect((await linkedDraft()).snapshot).toEqual(snapshot);
    expect((await linkedDraft({ previewToken })).snapshot).toEqual(snapshot);
  });

  it('rejects stale staff edits without releasing the previous link and accepts a retried save', async () => {
    const a = { ...snapshot, recordedMatchId: matchId, selectionSources: { bluePicks: 'staff' }, baseRevision: null };
    const first = createDraftPreviewToken(a as DrafterSnapshot, teamId, owner);
    const initial = await linkedDraft({ previewToken: first });
    expect(await linkedDraft({ previewToken: first })).toEqual(expect.objectContaining({ id: initial.id, snapshot: a }));
    const stale = createDraftPreviewToken({ ...a, importedAt: '2026-11-19T01:00:00Z' } as DrafterSnapshot, teamId, owner);
    expect((await linkMatch({ previewToken: stale })).status).toBe(409);
    expect((await (await call('get-match-draft', { matchId })).json()).draft.snapshot).toEqual(a);
  });

  it('preserves matchId when an existing source is reimported through the dossier action', async () => {
    const draft = await linkedDraft();
    const legacyOpponent = await create();
    const updated = await call('save-draft', { opponentId: legacyOpponent.id, allySide: 'red', previewToken: matchToken() });
    expect(updated.status).toBe(200); expect((await updated.json()).draft).toMatchObject({ id: draft.id, matchId, allySide: 'red' });
  });

  it('requires staff permissions for attach/detach and validates token, match and opponent without partial writes', async () => {
    authenticate.mockResolvedValue({ id: viewer });
    expect((await linkMatch()).status).toBe(403);
    expect((await call('unlink-match-draft', { matchId })).status).toBe(403);
    authenticate.mockResolvedValue({ id: outsider });
    expect((await call('get-match-draft', { matchId })).status).toBe(403);
    await create('Foreign dossier', { teamId: otherTeam });
    authenticate.mockResolvedValue({ id: owner });
    expect((await linkMatch({ matchId: foreignMatchId })).status).toBe(404);
    expect((await call('unlink-match-draft', { matchId: foreignMatchId })).status).toBe(404);
    expect((await linkMatch({ matchId: crypto.randomUUID() })).status).toBe(404);
    expect((await linkMatch({ previewToken: matchToken({}, staff) })).status).toBe(409);
    expect((await linkMatch({ previewToken: 'forged' })).status).toBe(409);
    const listed = await (await call('list')).json(); expect(listed.opponents).toEqual([]); expect(listed.drafts).toEqual([]);
  });

  it.each(['save-match-draft', 'unlink-match-draft'])('revalidates staff permission under the team lock before %s', async action => {
    const original = await linkedDraft();
    authenticate.mockResolvedValue({ id: staff });
    beforeTransaction = async () => { await db.query("update team_members set role='viewer' where user_id=$1", [staff]); };
    const response = await call(action, { matchId, allySide: 'blue', previewToken: matchToken({ sourceId: 'RejectedSource' }, staff) });
    expect(response.status).toBe(403);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual(original);
    expect((await (await call('list')).json()).drafts).toHaveLength(1);
  });

  it('rechecks the match under the transaction lock after a concurrent deletion', async () => {
    beforeTransaction = async () => { await db.query('delete from matches where id=$1', [matchId]); };
    expect((await linkMatch()).status).toBe(404);
    expect((await db.query('select id from team_opponents')).rows).toEqual([]);
    expect((await db.query('select id from opponent_drafts')).rows).toEqual([]);
  });

  it('checks draft capacity before creating a dossier or releasing the current match draft', async () => {
    const original = await linkedDraft();
    await db.query(`insert into opponent_drafts(team_id,opponent_id,ally_side,source_id,game_number,source_url,snapshot)
      select $1,$2,'blue','source_'||g,1,'https://drafter.lol/draft/source_'||g,$3::jsonb from generate_series(1,199) g`, [teamId, original.opponentId, JSON.stringify(snapshot)]);
    expect((await linkMatch({ previewToken: matchToken({ sourceId: 'OverCapacity', redName: 'Do not create' }) })).status).toBe(409);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual(original);
    expect((await (await call('list')).json()).opponents).toHaveLength(0);
    const replacement = await linkedDraft({ previewToken: matchToken({ sourceId: 'source_1', gameNumber: 1 }) });
    expect(replacement.matchId).toBe(matchId);
    expect((await (await call('list')).json()).drafts).toHaveLength(200);
  });

  it('saves match drafts independently of dossier capacity', async () => {
    const original = await linkedDraft();
    await db.query(`insert into team_opponents(team_id,name,normalized_name)
      select $1,'Opponent '||g,'opponent '||g from generate_series(1,100) g`, [teamId]);
    expect(await linkedDraft({ previewToken: matchToken({ sourceId: 'OtherSource' }) })).toMatchObject({ matchId, opponentId: original.opponentId });
  });

  it('rolls back a released link and an automatic dossier when the database rejects the replacement draft', async () => {
    const original = await linkedDraft();
    await db.exec("alter table opponent_drafts add constraint test_reject_draft check(source_id <> 'RejectedSource')");
    try {
      const response = await linkMatch({ previewToken: matchToken({ sourceId: 'RejectedSource', redName: 'Rollback this dossier' }) });
      expect(response.status).toBe(500);
      expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual(original);
      expect((await (await call('list')).json()).opponents).toHaveLength(0);
    } finally { await db.exec('alter table opponent_drafts drop constraint test_reject_draft'); }
  });

  it('enforces match isolation and uniqueness in SQL and retains draft history when a match is deleted', async () => {
    const original = await linkedDraft();
    await expect(db.query('update opponent_drafts set match_id=$1 where id=$2', [foreignMatchId, original.id])).rejects.toMatchObject({ code: '23503' });
    await expect(db.query(`insert into opponent_drafts(team_id,opponent_id,match_id,ally_side,source_id,game_number,source_url,snapshot)
      values($1,$2,$3,'blue','duplicate',1,'https://drafter.lol/draft/duplicate','{}')`, [teamId, original.opponentId, matchId])).rejects.toMatchObject({ code: '23505' });
    await db.query('delete from matches where id=$1', [matchId]);
    expect((await (await call('list')).json()).drafts).toEqual([{ ...original, matchId: null }]);
  });

  it('requires the additional match draft migration before querying its new column', async () => {
    await db.query('delete from app_schema_migrations where migration_key=$1', [MATCH_DRAFTS_SCHEMA_VERSION]);
    expect((await call('get-match-draft', { matchId })).status).toBe(503);
    expect((await call('list')).status).toBe(503);
  });
});
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await db.close(); });

describe('independent opponent affiliation of played matches', () => {
  it('backfills only previously linked matches and preserves data when the additive migration is replayed', async () => {
    const legacyDb = new PGlite(); await legacyDb.waitReady;
    try {
      const client = { query: async (text: string, params?: unknown[]) => params ? legacyDb.query(text, params) : (await legacyDb.exec(text)).at(-1) || { rows: [] } };
      const migrations = (await loadMigrations()).map(m => ({ ...m, sql: m.sql.replace(/create extension if not exists pgcrypto;/g, '').replaceAll('gen_random_bytes(5)', "decode('0123456789','hex')") }));
      const migration = migrations.find(m => m.key === MATCH_OPPONENTS_SCHEMA_VERSION)!;
      await applyMigrations(client, migrations.slice(0, migrations.indexOf(migration)));
      await legacyDb.query("insert into users(id,account_name,name,password_hash) values($1,'legacy','Legacy','disabled')", [owner]);
      await legacyDb.query("insert into teams(id,owner_id,name,tag) values($1,$2,'Legacy','OLD')", [teamId, owner]);
      await legacyDb.query("insert into matches(id,team_id,game_id,created_by,raw) values($1,$2,'linked',$3,'{\"preserve\":true}'),($4,$2,'unlinked',$3,'{}')", [matchId, teamId, owner, otherMatchId]);
      const opponentId = crypto.randomUUID();
      await legacyDb.query("insert into team_opponents(id,team_id,name,normalized_name,notes) values($1,$2,'Legacy','legacy','Keep notes')", [opponentId, teamId]);
      await legacyDb.query(`insert into opponent_drafts(team_id,opponent_id,match_id,ally_side,source_id,game_number,source_url,snapshot)
        values($1,$2,$3,'blue','legacy_linked',1,'https://drafter.lol/draft/legacy_linked',$4::jsonb),
        ($1,$2,null,'red','legacy_loose',1,'https://drafter.lol/draft/legacy_loose',$4::jsonb)`, [teamId, opponentId, matchId, JSON.stringify(snapshot)]);
      const draftsBefore = (await legacyDb.query('select * from opponent_drafts order by source_id')).rows;
      expect(await applyMigrations(client, migrations)).toEqual(migrations.slice(migrations.indexOf(migration)).map(item => item.key));
      expect((await legacyDb.query('select id,opponent_id,raw from matches order by game_id')).rows).toEqual([
        { id: matchId, opponent_id: opponentId, raw: { preserve: true } }, { id: otherMatchId, opponent_id: null, raw: {} }
      ]);
      expect((await legacyDb.query('select * from opponent_drafts order by source_id')).rows).toEqual(draftsBefore);
      await legacyDb.query('update matches set opponent_id=null where id=$1', [matchId]);
      await legacyDb.exec(migration.sql);
      expect((await legacyDb.query('select opponent_id from matches where id=$1', [matchId])).rows).toEqual([{ opponent_id: null }]);
      expect((await legacyDb.query('select * from opponent_drafts order by source_id')).rows).toEqual(draftsBefore);
      expect(await applyMigrations(client, migrations)).toEqual([]);
    } finally { await legacyDb.close(); }
  }, 20_000);

  it('assigns, changes and clears an opponent without touching any draft bytes or metadata', async () => {
    const draft = await linkedDraft();
    expect((await (await call('list')).json()).opponents).toEqual([]);
    const first = await create('OPIF'); const second = await create('Other opponent');
    const before = (await db.query('select * from opponent_drafts where id=$1', [draft.id])).rows[0];
    for (const opponentId of [first.id, second.id, null]) {
      expect(await (await call('set-match-opponent', { matchId, opponentId })).json()).toEqual({ opponentId });
      expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(opponentId);
      expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual({ ...draft, opponentId });
      expect((await db.query('select * from opponent_drafts where id=$1', [draft.id])).rows[0]).toEqual(before);
    }
    expect((await (await call('list')).json()).opponentMatches).toEqual([]);
  });

  it('keeps an assigned opponent through draft creation, replacement, legacy save, detach and relink', async () => {
    const opponent = await create('Declared opponent');
    const legacy = await create('Obsolete legacy opponent');
    expect((await call('set-match-opponent', { matchId, opponentId: opponent.id })).status).toBe(200);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toBeNull();
    const draft = await linkedDraft({ opponentId: legacy.id });
    expect(draft.opponentId).toBe(opponent.id);
    const legacySave = await call('save-draft', { opponentId: legacy.id, allySide: 'red', previewToken: matchToken() });
    expect((await legacySave.json()).draft).toMatchObject({ id: draft.id, opponentId: opponent.id, matchId });
    const replacement = await linkedDraft({ opponentId: 'ignored-obsolete-value', previewToken: matchToken({ sourceId: 'Replacement' }) });
    expect(replacement.opponentId).toBe(opponent.id);
    expect((await (await call('list')).json()).drafts.find(row => row.id === draft.id)).toMatchObject({ matchId: null, opponentId: null });
    await call('unlink-match-draft', { matchId });
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(opponent.id);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toBeNull();
    expect(await linkedDraft({ matchId: otherMatchId })).toMatchObject({ opponentId: null, matchId: otherMatchId });
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(opponent.id);
  });

  it('reads imported bans without a linked draft, respects the saved game side and leaves missing slots unknown', async () => {
    const opponent = await create();
    await call('set-match-opponent', { matchId, opponentId: opponent.id });
    const teams = [
      { teamId: 100, bans: [{ championId: 103 }, { championId: -1 }, { championId: 999999 }] },
      { teamId: 200, bans: [{ championId: 22 }] },
    ];
    const get = async () => (await (await call('list')).json()).opponentMatches.find(row => row.id === matchId).recordedBans;
    await db.query('update matches set side=$2, raw=$3::jsonb where id=$1', [matchId, 'Red Side', JSON.stringify({ info: { teams } })]);
    expect(await get()).toEqual({ ally: ['Ashe'], enemy: ['Ahri', false, null] });
    await db.query("update matches set side='Blue Side' where id=$1", [matchId]);
    expect(await get()).toEqual({ ally: ['Ahri', false, null], enemy: ['Ashe'] });
    await db.query("update matches set side=null where id=$1", [matchId]);
    expect(await get()).toBeUndefined();
  });

  it('lists the canonical champions of each camp with independent completeness and no draft fallback', async () => {
    const opponent = await create();
    await call('set-match-opponent', { matchId, opponentId: opponent.id });
    await call('set-match-opponent', { matchId: otherMatchId, opponentId: opponent.id });
    await linkedDraft();
    await db.query(`update matches set raw='{"nxt5Label":"  Scrim A  ","info":{"gameCreation":1699999900000,"gameStartTimestamp":1700000000}}', result='Victoire' where id=$1`, [matchId]);
    for (const [champion, role] of [['Wukong', 'TOP'], ["Kai'Sa", 'ADC'], ['None', 'MID'], ['', 'JUNGLE'], ['unknown', 'SUPPORT']]) {
      await db.query("insert into match_participants(match_id,team_key,champion,role) values($1,'ENEMY',$2,$3)", [matchId, champion, role]);
    }
    await db.query("insert into match_participants(match_id,team_key,champion,role) values($1,'ALLY','Ahri','MID')", [matchId]);
    let listed = (await (await call('list')).json()).opponentMatches;
    expect(listed).toHaveLength(2);
    expect(listed.find(row => row.id === matchId)).toMatchObject({ opponentId: opponent.id, gameId: 'first-match', label: 'Scrim A',
      date: '2023-11-14T22:13:20.000Z', dateSource: 'played', result: 'Victoire', enemyPicks: ['Kaisa', 'MonkeyKing'], enemyPicksComplete: false,
      allyPicks: ['Ahri'], allyPicksComplete: false, playedRolesByCamp: { enemy: {}, ally: {} } });
    expect(listed.find(row => row.id === otherMatchId)).toMatchObject({ dateSource: 'imported', enemyPicks: [], enemyPicksComplete: false,
      allyPicks: [], allyPicksComplete: false });
    await db.query("update match_participants set champion=case role when 'MID' then 'Ahri' when 'JUNGLE' then 'Lee Sin' when 'SUPPORT' then 'Braum' else champion end where match_id=$1 and team_key='ENEMY'", [matchId]);
    listed = (await (await call('list')).json()).opponentMatches;
    expect(listed.find(row => row.id === matchId)).toMatchObject({ enemyPicksComplete: true, allyPicksComplete: false, enemyPlayers: [],
      playedRolesByCamp: { enemy: { Kaisa: 'ADC', MonkeyKing: 'TOP', Ahri: 'MID', LeeSin: 'JGL', Braum: 'SUP' }, ally: {} } });
    await db.query("update match_participants set champion='MonkeyKing' where match_id=$1 and team_key='ENEMY' and role='SUPPORT'", [matchId]);
    for (const [champion, role] of [['Gnar', 'TOP'], ['Xin Zhao', 'JUNGLE'], ['Jinx', 'ADC'], ['Nami', 'SUPPORT']]) {
      await db.query("insert into match_participants(match_id,team_key,champion,role) values($1,'ALLY',$2,$3)", [matchId, champion, role]);
    }
    const getMatch = async () => (await (await call('list')).json()).opponentMatches.find(row => row.id === matchId);
    expect(await getMatch()).toMatchObject({ enemyPicksComplete: false, allyPicksComplete: true, allyPicks: ['Jinx', 'XinZhao', 'Ahri', 'Nami', 'Gnar'] });
    await db.query(`update match_participants set role=null, raw='{"participant":{"individualPosition":"UTILITY"}}' where match_id=$1 and champion='Nami'`, [matchId]);
    await db.query(`update match_participants set role=null, raw='{"lane":"BOTTOM"}' where match_id=$1 and champion='Gnar'`, [matchId]);
    expect((await getMatch()).playedRolesByCamp).toEqual({ enemy: {}, ally: { Gnar: 'unknown', XinZhao: 'JGL', Jinx: 'ADC', Nami: 'SUP', Ahri: 'MID' } });
    await db.query(`update match_participants set role=null, raw='{"participant":{"timeline":{"lane":"BOTTOM","role":"DUO_SUPPORT"}}}' where match_id=$1 and champion='Nami'`, [matchId]);
    await db.query(`update match_participants set role=null, raw='{"role":"DUO_CARRY","lane":"BOT"}' where match_id=$1 and champion='Jinx'`, [matchId]);
    expect((await getMatch()).playedRolesByCamp.ally).toMatchObject({ Gnar: 'unknown', Nami: 'SUP', Jinx: 'ADC' });
    await db.query("update match_participants set champion='ahri' where match_id=$1 and team_key='ALLY' and champion='Nami'", [matchId]);
    expect((await getMatch()).allyPicksComplete).toBe(false);
  });

  it('only reports complete champion scorelines from a confirmed side, preserving recorded zeroes', async () => {
    const opponent = await create();
    await call('set-match-opponent', { matchId, opponentId: opponent.id });
    const add = (camp, champion, raw, kills = 0, deaths = 0, assists = 0) => db.query(
      'insert into match_participants(match_id,team_key,champion,raw,kills,deaths,assists) values($1,$2,$3,$4,$5,$6,$7)',
      [matchId, camp, champion, JSON.stringify(raw), kills, deaths, assists]);
    await add('ALLY', 'Wukong', { kills: 0, deaths: 0, assists: 0, puuid: 'private-ally-id' });
    await add('ALLY', 'Lee Sin', { stats: { kills: 4, deaths: 0, assists: 8 } });
    await add('ALLY', 'Ahri', { participant: { kills: 1, deaths: 2, assists: 0 } });
    await add('ALLY', 'Jinx', { kills: 3, assists: 8 }, 3, 0, 8);
    await add('ALLY', 'Nami', {});
    await add('ENEMY', 'Wukong', { participant: { stats: { kills: 2, deaths: 7, assists: 3 } } });
    await add('ENEMY', 'Lux', { kills: 1, deaths: -1, assists: 7 });
    await add('ENEMY', 'Brand', {}, 3, 2, 4);
    await add('ENEMY', 'Talon', { kills: '5', deaths: '1', assists: '' });
    const readScorelines = async () => (await (await call('list')).json()).opponentMatches[0].championKdaByCamp;
    const ally = { MonkeyKing: { kills: 0, deaths: 0, assists: 0 }, LeeSin: { kills: 4, deaths: 0, assists: 8 }, Ahri: { kills: 1, deaths: 2, assists: 0 } };
    expect(await readScorelines()).toEqual({ enemy: {}, ally });
    await add('ENEMY', 'Braum', { kills: null, deaths: false, assists: 3 });
    expect(await readScorelines()).toEqual({ ally, enemy: { MonkeyKing: { kills: 2, deaths: 7, assists: 3 }, Brand: { kills: 3, deaths: 2, assists: 4 } } });
  });

  it('only projects named enemy participants of linked team games and scopes private identity keys to the dossier', async () => {
    const first = await create('First'), second = await create('Second');
    const puuid = 'test-private-account-identifier-'.repeat(2);
    await call('set-match-opponent', { matchId, opponentId: first.id });
    await call('set-match-opponent', { matchId: otherMatchId, opponentId: first.id });
    for (const [id, side, name] of [[matchId, 'ENEMY', 'Joueur#TAG'], [otherMatchId, 'ENEMY', 'Renommé#TAG'],
      [matchId, 'ALLY', 'Allié#TAG'], [foreignMatchId, 'ENEMY', 'Autre#TAG']]) {
      await db.query("insert into match_participants(match_id,team_key,champion,role,riot_id,raw) values($1,$2,'Wukong','JUNGLE',$3,$4)",
        [id, side, name, JSON.stringify({ puuid, summonerId: 'private-id', accountId: 'private-account' })]);
    }
    await db.query("insert into match_participants(match_id,team_key,champion,summoner_name) values($1,'ENEMY','Braum','Unknown')", [matchId]);
    const list = async () => (await (await call('list')).json()).opponentMatches;
    const games = await list();
    const [player] = games.find(game => game.id === matchId).enemyPlayers;
    expect(player).toEqual({ name: 'Joueur', riotId: 'Joueur#TAG', role: 'JGL', champion: 'MonkeyKing', playerKey: expect.any(String) });
    expect(player.playerKey).toHaveLength(43);
    expect(games.find(game => game.id === matchId).enemyPlayers).toHaveLength(1);
    expect(games.find(game => game.id === otherMatchId).enemyPlayers[0].playerKey).toBe(player.playerKey);
    expect(JSON.stringify(games)).not.toMatch(/test-private|private-id|private-account|Allié#TAG|Autre#TAG/);
    await call('set-match-opponent', { matchId, opponentId: second.id });
    expect((await list()).find(game => game.id === matchId).enemyPlayers[0].playerKey).not.toBe(player.playerKey);
  });

  it('requires staff writes, allows member reads and rejects foreign matches and opponents in the API and SQL', async () => {
    const local = await create();
    authenticate.mockResolvedValue({ id: outsider });
    const foreign = await create('Foreign', { teamId: otherTeam });
    expect((await call('get-match-opponent', { matchId })).status).toBe(403);
    authenticate.mockResolvedValue({ id: viewer });
    expect(await (await call('get-match-opponent', { matchId })).json()).toEqual({ opponentId: null, opponents: [local], linkedGroups: [], canEdit: false });
    expect((await call('set-match-opponent', { matchId, opponentId: local.id })).status).toBe(403);
    authenticate.mockResolvedValue({ id: staff });
    expect((await call('set-match-opponent', { matchId, opponentId: local.id })).status).toBe(200);
    for (const action of ['get-match-opponent', 'set-match-opponent']) {
      expect((await call(action, { matchId: foreignMatchId, opponentId: local.id })).status).toBe(404);
    }
    expect((await call('set-match-opponent', { matchId, opponentId: foreign.id })).status).toBe(404);
    for (const opponentId of [undefined, '', 'invalid', false]) {
      expect((await call('set-match-opponent', { matchId, opponentId })).status).toBe(400);
    }
    await expect(db.query('update matches set opponent_id=$1 where id=$2', [foreign.id, matchId])).rejects.toMatchObject({ code: '23503' });
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(local.id);
    expect((await call('set-match-opponent', { matchId, opponentId: null })).status).toBe(200);
  });

  it('revalidates staff and opponent existence under transaction locks with no partial affiliation changes', async () => {
    const opponent = await create(); const draft = await linkedDraft();
    authenticate.mockResolvedValue({ id: staff });
    beforeTransaction = async () => { await db.query("update team_members set role='viewer' where user_id=$1", [staff]); };
    expect((await call('set-match-opponent', { matchId, opponentId: opponent.id })).status).toBe(403);
    authenticate.mockResolvedValue({ id: owner });
    beforeTransaction = async () => { await db.query('delete from team_opponents where id=$1', [opponent.id]); };
    expect((await call('set-match-opponent', { matchId, opponentId: opponent.id })).status).toBe(404);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual(draft);
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBeNull();
  });

  it('blocks match source writes in deployment previews before authentication or database access', async () => {
    const response = await handler(request({ action: 'set-match-opponent', teamId, matchId, opponentId: null }), { deploy: { context: 'deploy-preview' } } as any);
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'MATCH_SOURCE_DEPLOY_PREVIEW_DISABLED' });
    expect(query).not.toHaveBeenCalled(); expect(authenticate).not.toHaveBeenCalled();
  });

  it('retains matches and snapshots when their opponent is deleted, including legacy references', async () => {
    const opponent = await create();
    await call('set-match-opponent', { matchId, opponentId: opponent.id });
    const draft = await linkedDraft();
    await call('save-draft', { opponentId: opponent.id, allySide: 'blue', previewToken: matchToken() });
    await db.query('delete from team_opponents where id=$1', [opponent.id]);
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBeNull();
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toMatchObject({ id: draft.id, matchId, opponentId: null, snapshot });
    expect((await db.query('select opponent_id from opponent_drafts where id=$1', [draft.id])).rows).toEqual([{ opponent_id: null }]);
  });

  it('fails explicitly when associated matches exceed the read bound instead of reporting truncated trends', async () => {
    const opponent = await create();
    await db.query(`insert into matches(team_id,game_id,created_by,opponent_id)
      select $1,'bounded-'||g,$2,$3 from generate_series(1,$4::int) g`, [teamId, owner, opponent.id, OPPONENT_LIMITS.opponentMatches + 1]);
    const response = await call('list');
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'OPPONENT_LIMIT_REACHED' });
  });

  it('requires the independent affiliation migration before reading or writing its column', async () => {
    await db.query('delete from app_schema_migrations where migration_key=$1', [MATCH_OPPONENTS_SCHEMA_VERSION]);
    expect((await call('get-match-opponent', { matchId })).status).toBe(503);
    expect((await call('set-match-opponent', { matchId, opponentId: null })).status).toBe(503);
    expect((await call('list')).status).toBe(503);
  });
});

describe('persistent opponent links for game groups', () => {
  async function group(ids = [matchId], values: { team?: string; creator?: string; name?: string } = {}) {
    return (await db.query(`insert into match_archives(team_id,created_by,name,match_ids)
      values($1,$2,$3,$4::jsonb) returning *`, [values.team || teamId, values.creator || owner,
      values.name || 'Session', JSON.stringify(ids)])).rows[0] as any;
  }
  const link = (archive: any, opponent: any) => call('set-group-opponent', { archiveId: archive.id, opponentId: opponent?.id || null });
  const memberships = async () => (await db.query('select id,opponent_id from matches order by id')).rows;
  const updateGroup = (archive: any, ids: string[], name = 'Updated') => manageArchives(request({ action: 'update', teamId,
    archiveId: archive.id, name, matchIds: ids }), context);

  it('links every game atomically and exposes groups independently of draft availability', async () => {
    const opponent = await create(); const archive = await group([matchId, otherMatchId]);
    const draft = await linkedDraft();
    const before = (await db.query('select id,opponent,raw from matches order by id')).rows;
    expect(await (await call('get-group-opponent', { archiveId: archive.id })).json()).toEqual({
      opponentId: null, opponents: [opponent], matchCount: 2, canEdit: true
    });
    expect(await (await link(archive, opponent)).json()).toEqual({ opponentId: opponent.id, matchCount: 2 });
    expect((await memberships()).filter((row: any) => row.id !== foreignMatchId).every((row: any) => row.opponent_id === opponent.id)).toBe(true);
    expect((await db.query('select id,opponent,raw from matches order by id')).rows).toEqual(before);
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toEqual({ ...draft, opponentId: opponent.id });
    const listed = await (await call('list')).json();
    expect(listed.opponentGroups).toEqual([{ id: archive.id, name: 'Session', opponentId: opponent.id,
      matchIds: [matchId, otherMatchId], updatedAt: expect.any(String) }]);
    expect(listed.opponentMatches).toHaveLength(2);
    expect(await (await call('get-match-opponent', { matchId })).json()).toMatchObject({
      opponentId: opponent.id, linkedGroups: [{ id: archive.id, name: 'Session' }]
    });
  });

  it('allows several groups for one opponent but rolls back an incompatible overlapping link', async () => {
    const firstOpponent = await create(); const secondOpponent = await create('Other opponent');
    const first = await group(); const second = await group([matchId, otherMatchId], { name: 'Second session' });
    expect((await link(first, firstOpponent)).status).toBe(200);
    const before = await memberships();
    const conflict = await link(second, secondOpponent);
    expect(conflict.status).toBe(409); expect(await conflict.json()).toMatchObject({ code: 'GROUP_OPPONENT_CONFLICT' });
    expect(await memberships()).toEqual(before);
    expect((await (await call('get-group-opponent', { archiveId: second.id })).json()).opponentId).toBeNull();
    expect((await link(second, firstOpponent)).status).toBe(200);
    const linked = await memberships();
    expect((await link(first, secondOpponent)).status).toBe(409);
    expect(await memberships()).toEqual(linked);
  });

  it('inherits the opponent for future additions and retains affiliations when games leave the group', async () => {
    const opponent = await create(); const archive = await group();
    expect((await link(archive, opponent)).status).toBe(200);
    expect((await updateGroup(archive, [matchId, otherMatchId])).status).toBe(200);
    expect((await (await call('get-match-opponent', { matchId: otherMatchId })).json()).opponentId).toBe(opponent.id);
    expect((await updateGroup(archive, [otherMatchId])).status).toBe(200);
    expect(await (await call('get-match-opponent', { matchId })).json()).toMatchObject({ opponentId: opponent.id, linkedGroups: [] });
    const replacement = await create('Replacement');
    expect((await link(archive, replacement)).status).toBe(200);
    expect((await (await call('get-match-opponent', { matchId: otherMatchId })).json()).opponentId).toBe(replacement.id);
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(opponent.id);
  });

  it('rolls back all fields and affiliations when membership changes collide with another group', async () => {
    const opponent = await create(); const other = await create('Other');
    const first = await group(); const second = await group([otherMatchId], { name: 'Second' });
    await link(first, opponent); await link(second, other);
    const beforeMatches = await memberships();
    const beforeGroups = (await db.query('select * from match_archives order by id')).rows;
    const response = await updateGroup(first, [matchId, otherMatchId], 'Must roll back');
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'GROUP_OPPONENT_CONFLICT' });
    expect(await memberships()).toEqual(beforeMatches);
    expect((await db.query('select * from match_archives order by id')).rows).toEqual(beforeGroups);
    expect((await db.query("select * from audit_logs where action='match_archives.update'")).rows).toEqual([]);
  });

  it('prevents contradictory individual assignments until every linked group is detached', async () => {
    const opponent = await create(); const other = await create('Other');
    const first = await group(); const second = await group();
    await link(first, opponent); await link(second, opponent);
    for (const opponentId of [null, other.id]) {
      const response = await call('set-match-opponent', { matchId, opponentId });
      expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'MATCH_OPPONENT_LINKED_GROUP' });
    }
    expect((await call('set-match-opponent', { matchId, opponentId: opponent.id })).status).toBe(200);
    expect((await link(first, null)).status).toBe(200);
    expect((await call('set-match-opponent', { matchId, opponentId: null })).status).toBe(409);
    expect((await link(second, null)).status).toBe(200);
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(opponent.id);
    expect((await call('set-match-opponent', { matchId, opponentId: other.id })).status).toBe(200);
  });

  it('keeps match affiliations on group deletion and safely clears both links on opponent deletion', async () => {
    const opponent = await create(); const archive = await group();
    await link(archive, opponent);
    expect((await manageArchives(request({ action: 'delete', teamId, archiveId: archive.id }), context)).status).toBe(200);
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBe(opponent.id);
    const next = await group(); await link(next, opponent);
    const draft = await linkedDraft();
    await db.query('delete from team_opponents where id=$1', [opponent.id]);
    expect((await (await call('get-group-opponent', { archiveId: next.id })).json()).opponentId).toBeNull();
    expect((await (await call('get-match-opponent', { matchId })).json()).opponentId).toBeNull();
    expect((await (await call('get-match-draft', { matchId })).json()).draft).toMatchObject({ id: draft.id, matchId, snapshot });
  });

  it('scopes reads and writes to a team and validates group, opponent and selected match identifiers', async () => {
    const opponent = await create(); const archive = await group();
    const foreign = await group([foreignMatchId], { team: otherTeam, creator: outsider });
    authenticate.mockResolvedValue({ id: outsider }); const otherOpponent = await create('Foreign', { teamId: otherTeam });
    authenticate.mockResolvedValue({ id: owner });
    for (const action of ['get-group-opponent', 'set-group-opponent']) {
      expect((await call(action, { archiveId: foreign.id, opponentId: opponent.id })).status).toBe(404);
      expect((await call(action, { archiveId: 'invalid', opponentId: opponent.id })).status).toBe(400);
    }
    expect((await link(archive, otherOpponent)).status).toBe(404);
    for (const opponentId of [undefined, '', 'invalid', false]) {
      expect((await call('set-group-opponent', { archiveId: archive.id, opponentId })).status).toBe(400);
    }
    await expect(db.query('update match_archives set opponent_id=$1 where id=$2', [otherOpponent.id, archive.id])).rejects.toMatchObject({ code: '23503' });
    expect((await updateGroup(archive, [matchId, foreignMatchId])).status).toBe(400);
    expect((await updateGroup(archive, [matchId, 'invalid'])).status).toBe(400);
    expect((await (await call('get-group-opponent', { archiveId: archive.id })).json()).opponentId).toBeNull();
  });

  it.each(['foreign', 'missing', 'invalid'])('rejects an old group with %s match references without partial writes', async kind => {
    const opponent = await create();
    const invalid = kind === 'foreign' ? foreignMatchId : kind === 'missing' ? crypto.randomUUID() : 'invalid';
    const archive = await group([matchId, invalid]);
    const before = await memberships();
    const response = await link(archive, opponent);
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'GROUP_MATCHES_CHANGED' });
    expect(await memberships()).toEqual(before);
  });

  it('allows member reads and creator metadata edits but requires staff for linked membership and affiliation', async () => {
    const opponent = await create(); const archive = await group([matchId], { creator: viewer });
    await link(archive, opponent);
    authenticate.mockResolvedValue({ id: viewer });
    expect(await (await call('get-group-opponent', { archiveId: archive.id })).json()).toMatchObject({ canEdit: false, opponentId: opponent.id });
    expect((await link(archive, null)).status).toBe(403);
    expect((await updateGroup(archive, [matchId], 'Creator title')).status).toBe(200);
    expect((await updateGroup(archive, [matchId, otherMatchId])).status).toBe(403);
    authenticate.mockResolvedValue({ id: staff });
    expect((await updateGroup(archive, [matchId, otherMatchId])).status).toBe(200);
    beforeTransaction = async () => { await db.query("update team_members set role='viewer' where user_id=$1", [staff]); };
    expect((await link(archive, null)).status).toBe(403);
    expect((await (await call('get-group-opponent', { archiveId: archive.id })).json()).opponentId).toBe(opponent.id);
  });

  it('rechecks a group linked between a creator edit and the transaction', async () => {
    const opponent = await create(); const archive = await group([matchId], { creator: viewer });
    authenticate.mockResolvedValue({ id: viewer });
    beforeTransaction = async () => { await db.query('update match_archives set opponent_id=$1 where id=$2', [opponent.id, archive.id]); };
    expect((await updateGroup(archive, [matchId, otherMatchId])).status).toBe(409);
    expect((await db.query('select match_ids from match_archives where id=$1', [archive.id])).rows).toEqual([{ match_ids: [matchId] }]);
    expect((await (await call('get-match-opponent', { matchId: otherMatchId })).json()).opponentId).toBeNull();
  });

  it.each(['opponent', 'group'])('rechecks a concurrently deleted %s without changing matches', async kind => {
    const opponent = await create(); const archive = await group();
    const before = await memberships();
    beforeTransaction = async () => { await db.query(kind === 'group' ? 'delete from match_archives where id=$1' : 'delete from team_opponents where id=$1', [kind === 'group' ? archive.id : opponent.id]); };
    expect((await link(archive, opponent)).status).toBe(404);
    expect(await memberships()).toEqual(before);
  });

  it('blocks group propagation from deployment previews before any authentication or database access', async () => {
    const previewContext = { deploy: { context: 'deploy-preview' } } as any;
    const response = await handler(request({ action: 'set-group-opponent', teamId, archiveId: crypto.randomUUID(), opponentId: null }), previewContext);
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ code: 'MATCH_SOURCE_DEPLOY_PREVIEW_DISABLED' });
    const archiveResponse = await manageArchives(request({ action: 'update', teamId, archiveId: crypto.randomUUID(), name: 'Group', matchIds: [matchId] }), previewContext);
    expect(archiveResponse.status).toBe(409);
    expect(query).not.toHaveBeenCalled(); expect(authenticate).not.toHaveBeenCalled();
  });

  it('requires the group migration before exposing group columns', async () => {
    const archive = await group();
    await db.query('delete from app_schema_migrations where migration_key=$1', [GROUP_OPPONENTS_SCHEMA_VERSION]);
    for (const action of ['get-group-opponent', 'set-group-opponent', 'list']) {
      expect((await call(action, { archiveId: archive.id, opponentId: null })).status).toBe(503);
    }
  });

  it('backfills only complete unanimous groups once and preserves later unlink decisions on replay', async () => {
    const legacyDb = new PGlite(); await legacyDb.waitReady;
    try {
      const client = { query: async (text: string, params?: unknown[]) => params ? legacyDb.query(text, params) : (await legacyDb.exec(text)).at(-1) || { rows: [] } };
      const migrations = (await loadMigrations()).map(m => ({ ...m, sql: m.sql.replace(/create extension if not exists pgcrypto;/g, '').replaceAll('gen_random_bytes(5)', "decode('0123456789','hex')") }));
      const migration = migrations.find(m => m.key === GROUP_OPPONENTS_SCHEMA_VERSION)!;
      await applyMigrations(client, migrations.slice(0, migrations.indexOf(migration)));
      await legacyDb.query("insert into users(id,account_name,name,password_hash) values($1,'legacy','Legacy','disabled')", [owner]);
      await legacyDb.query("insert into teams(id,owner_id,name,tag) values($1,$2,'Legacy','OLD'),($3,$2,'Other','OTHER')", [teamId, owner, otherTeam]);
      const opponentId = crypto.randomUUID(), otherOpponentId = crypto.randomUUID(), unknownMatch = crypto.randomUUID();
      await legacyDb.query("insert into team_opponents(id,team_id,name,normalized_name) values($1,$2,'First','first'),($3,$2,'Other','other')", [opponentId, teamId, otherOpponentId]);
      await legacyDb.query(`insert into matches(id,team_id,game_id,opponent_id) values
        ($1,$2,'first',$3),($4,$2,'second',$5),($6,$2,'unknown',null),($7,$8,'foreign',null)`,
      [matchId, teamId, opponentId, otherMatchId, otherOpponentId, unknownMatch, foreignMatchId, otherTeam]);
      for (const [name, ids] of [['unanimous', [matchId]], ['mixed', [matchId, otherMatchId]], ['unknown', [matchId, unknownMatch]],
        ['missing', [matchId, crypto.randomUUID()]], ['foreign', [matchId, foreignMatchId]], ['malformed', [matchId, 'invalid']], ['empty', []]] as [string, string[]][]) {
        await legacyDb.query('insert into match_archives(team_id,name,match_ids) values($1,$2,$3::jsonb)', [teamId, name, JSON.stringify(ids)]);
      }
      const before = (await legacyDb.query('select * from matches order by id')).rows;
      expect(await applyMigrations(client, migrations)).toEqual(migrations.slice(migrations.indexOf(migration)).map(item => item.key));
      expect((await legacyDb.query('select name,opponent_id from match_archives where opponent_id is not null')).rows).toEqual([{ name: 'unanimous', opponent_id: opponentId }]);
      expect((await legacyDb.query('select * from matches order by id')).rows).toEqual(before);
      await legacyDb.query('update match_archives set opponent_id=null');
      await legacyDb.exec(migration.sql);
      expect((await legacyDb.query('select name from match_archives where opponent_id is not null')).rows).toEqual([]);
      expect(await applyMigrations(client, migrations)).toEqual([]);
    } finally { await legacyDb.close(); }
  }, 20_000);
});

describe('opponent draft server', () => {
  it('lists only opponent profiles without loading draft snapshots or played matches', async () => {
    const opponent = await create(); await linkedDraft();
    authenticate.mockResolvedValue({ id: viewer }); query.mockClear();
    expect(await (await call('list-opponents')).json()).toEqual({ opponents: [opponent], canEdit: false });
    const statements = query.mock.calls.map(([parts]) => parts.join(' ')).join(' ');
    expect(statements).not.toMatch(/from\s+(?:opponent_drafts|matches|match_participants)\b/i);
    authenticate.mockResolvedValue({ id: outsider });
    expect((await call('list-opponents')).status).toBe(403);
    authenticate.mockResolvedValue({ id: owner });
    expect((await (await call('list-opponents')).json()).canEdit).toBe(true);
  });

  it('imports a preview, stores its trusted snapshot and lists the opponent with its chosen ally side', async () => {
    const opponent = await create('  OPIF  ', { notes: 'Préparer la prochaine série.' });
    const imported = await preview();
    expect(imported.snapshot).toEqual(snapshot);
    const response = await call('save-draft', { opponentId: opponent.id, allySide: 'blue', previewToken: imported.previewToken,
      snapshot: { ...snapshot, blueName: 'Forged' } });
    expect(response.status).toBe(200);
    const saved = (await response.json()).draft;
    expect(saved).toMatchObject({ opponentId: null, allySide: 'blue', sourceId: 'IiYYZGok', gameNumber: 2, snapshot });
    expect(importDraft).toHaveBeenCalledTimes(1);
    const listed = await (await call('list')).json();
    expect(listed).toMatchObject({ canEdit: true, limits: OPPONENT_LIMITS, opponents: [opponent], drafts: [saved] });
  });

  it('keeps opponent creation idempotent without overwriting notes and upserts reimported drafts', async () => {
    const original = await create('OPIF', { notes: 'Keep me' });
    expect(await create('  opif ', { notes: 'Overwrite' })).toEqual(original);
    const second = await create('Other opponent');
    const imported = await preview();
    const first = await (await call('save-draft', { opponentId: original.id, allySide: 'blue', previewToken: imported.previewToken })).json();
    const changed = await (await call('save-draft', { opponentId: second.id, allySide: 'red', previewToken: imported.previewToken })).json();
    expect(changed.draft).toMatchObject({ id: first.draft.id, opponentId: null, allySide: 'red' });
    expect((await (await call('list')).json()).drafts).toHaveLength(1);
  });

  it('allows staff writes and member reads while denying viewer writes and outsiders', async () => {
    authenticate.mockResolvedValue({ id: staff }); await create();
    authenticate.mockResolvedValue({ id: viewer });
    expect(await (await call('list')).json()).toMatchObject({ canEdit: false, opponents: [expect.objectContaining({ name: 'OPIF' })] });
    for (const action of ['create-opponent', 'preview', 'save-draft']) expect((await call(action, { name: 'No', url: snapshot.sourceUrl })).status).toBe(403);
    authenticate.mockResolvedValue({ id: outsider });
    expect((await call('list')).status).toBe(403);
    expect(importDraft).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated, cross-origin, wrong-method, invalid identifiers and oversized requests', async () => {
    authenticate.mockRejectedValueOnce(Object.assign(new Error('Session absente.'), { status: 401 }));
    expect((await call('list')).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
    expect((await handler(request({ action: 'list', teamId }, { origin: 'https://evil.example' }), context)).status).toBe(403);
    expect((await handler(request({ action: 'list', teamId }, { 'sec-fetch-site': 'cross-site' }), context)).status).toBe(403);
    expect((await handler(new Request('https://nxt5.org/api/opponents-drafts'), context)).status).toBe(405);
    for (const invalid of ['', 'not-a-uuid', 123, {}, 'x'.repeat(80)]) expect((await call('list', { teamId: invalid })).status).toBe(400);
    expect((await call('list', { huge: 'x'.repeat(25000) })).status).toBe(413);
    expect((await call('unknown')).status).toBe(400);
    expect(importDraft).not.toHaveBeenCalled();
  });

  it('validates name, notes, side and opponent id without truncating input', async () => {
    for (const values of [{ name: '' }, { name: 'x'.repeat(81) }, { name: {} }, { name: 'OPIF', notes: 'x'.repeat(2001) }]) {
      expect((await call('create-opponent', values)).status).toBe(400);
    }
    const opponent = await create(); const imported = await preview();
    expect((await call('save-draft', { opponentId: 'invalid', allySide: 'blue', previewToken: imported.previewToken })).status).toBe(400);
    expect((await call('save-draft', { opponentId: opponent.id, allySide: 'other', previewToken: imported.previewToken })).status).toBe(400);
    expect((await call('preview', { url: {} })).status).toBe(400);
  });

  it('binds preview tokens to account, team and lifetime, rejects tampering and requires the session secret', async () => {
    const opponent = await create(); const imported = await preview();
    const save = (token: string) => call('save-draft', { opponentId: opponent.id, allySide: 'blue', previewToken: token });
    const dot = imported.previewToken.indexOf('.');
    const forgedPayload = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(imported.previewToken.slice(0, dot), 'base64url').toString()),
      snapshot: { ...snapshot, blueName: 'Forged' } })).toString('base64url');
    for (const token of [forgedPayload + imported.previewToken.slice(dot),
      createDraftPreviewToken(snapshot, teamId, staff), createDraftPreviewToken(snapshot, otherTeam, owner),
      createDraftPreviewToken(snapshot, teamId, owner, Date.now() - 16 * 60 * 1000), 'invalid', 'a'.repeat(21000)]) {
      expect((await save(token)).status).toBe(409);
    }
    vi.stubEnv('SESSION_SECRET', '');
    expect((await save(imported.previewToken)).status).toBe(500);
    expect((await db.query('select id from opponent_drafts')).rows).toEqual([]);
  });

  it('rejects cross-team opponent attachments in the API and the database', async () => {
    authenticate.mockResolvedValue({ id: outsider });
    const foreign = await create('Foreign', { teamId: otherTeam });
    authenticate.mockResolvedValue({ id: owner }); const imported = await preview();
    expect((await call('save-draft', { opponentId: foreign.id, allySide: 'red', previewToken: imported.previewToken })).status).toBe(404);
    await expect(db.query(`insert into opponent_drafts(team_id,opponent_id,ally_side,source_id,game_number,source_url,snapshot)
      values($1,$2,'blue','x',1,'https://drafter.lol/draft/x','{}')`, [teamId, foreign.id])).rejects.toMatchObject({ code: '23503' });
  });

  it.each(['create-opponent', 'save-draft'])('revalidates staff permissions under the mutation lock for %s', async action => {
    const opponent = await create();
    authenticate.mockResolvedValue({ id: staff }); const imported = await preview();
    beforeTransaction = async () => { await db.query("update team_members set role='viewer' where team_id=$1 and user_id=$2", [teamId, staff]); };
    const response = await call(action, { name: 'Blocked', opponentId: opponent.id, allySide: 'blue', previewToken: imported.previewToken });
    expect(response.status).toBe(403);
    expect((await db.query('select id from opponent_drafts')).rows).toEqual([]);
    expect((await db.query('select name from team_opponents')).rows).toEqual([{ name: 'OPIF' }]);
  });

  it('rechecks access after importing the remote source', async () => {
    authenticate.mockResolvedValue({ id: staff });
    importDraft.mockImplementationOnce(async () => {
      await db.query('delete from team_members where user_id=$1', [staff]); return snapshot;
    });
    expect((await call('preview', { url: snapshot.sourceUrl })).status).toBe(403);
  });

  it.each(['user', 'team'])('enforces the %s preview budget before requesting Drafter again', async budget => {
    await preview();
    await db.query('update rate_limits set attempts=$1 where endpoint=$2', [budget === 'user' ? 6 : 12, `drafter-preview-${budget}`]);
    const response = await call('preview', { url: snapshot.sourceUrl });
    expect(response.status).toBe(429); expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(importDraft).toHaveBeenCalledTimes(1);
  });

  it('requires its migration without running runtime DDL', async () => {
    await db.query('delete from app_schema_migrations where migration_key=$1', [OPPONENTS_SCHEMA_VERSION]); query.mockClear();
    const response = await call('list');
    expect(response.status).toBe(503); expect(await response.json()).toMatchObject({ code: 'SCHEMA_MIGRATION_REQUIRED' });
    expect(query.mock.calls.map(([parts]) => parts.join(' ')).join(' ')).not.toMatch(/create |alter /i);
  });

  it('caps stored opponents and drafts while allowing existing records to be reused at the cap', async () => {
    const opponent = await create(); const imported = await preview();
    await db.query(`insert into team_opponents(team_id,name,normalized_name)
      select $1,'Opponent '||g,'opponent '||g from generate_series(1,99) g`, [teamId]);
    expect((await call('create-opponent', { name: 'One too many' })).status).toBe(409);
    expect(await create()).toEqual(opponent);
    await db.query(`insert into opponent_drafts(team_id,opponent_id,ally_side,source_id,game_number,source_url,snapshot)
      select $1,$2,'blue','source_'||g,1,'https://drafter.lol/draft/source_'||g,$3::jsonb from generate_series(1,200) g`, [teamId, opponent.id, JSON.stringify(snapshot)]);
    const save = () => call('save-draft', { opponentId: opponent.id, allySide: 'blue', previewToken: imported.previewToken });
    expect((await save()).status).toBe(409);
    await db.query("update opponent_drafts set source_id='IiYYZGok',game_number=2 where source_id='source_1'");
    expect((await save()).status).toBe(200);
    const listed = await (await call('list')).json(); expect(listed.opponents).toHaveLength(100); expect(listed.drafts).toHaveLength(200);
    await db.query("insert into team_opponents(team_id,name,normalized_name) values($1,'Legacy excess','legacy excess')", [teamId]);
    expect((await call('list')).status).toBe(409);
  });
});

describe('native draft rooms', () => {
  const roomCall = (body: any) => rooms(request(body), context);
  const ready = async (host: any, guest: any, gameNumber?: number) => {
    for (const actor of [host, guest]) expect((await roomCall({action:'ready',...actor,...(gameNumber ? {gameNumber} : {})})).status).toBe(200);
  };
  it('includes native rooms beyond the imported draft quota without dropping or repeating the boundary', async () => {
    await db.query(`insert into opponent_drafts(team_id,ally_side,source_id,game_number,source_url,snapshot)
      select $1,'blue','room_'||g,1,'/draft/salle','{"source":"nxt5"}'::jsonb from generate_series(1,201) g`, [teamId]);
    const first = await (await call('list')).json();
    expect(first.drafts).toHaveLength(200);
    const second = await (await call('list',{after:first.nextDraftPage})).json();
    expect(second.nextDraftPage).toBeNull();
    expect(new Set([...first.drafts,...second.drafts].map(d => d.id)).size).toBe(201);
  });
  it('starts a timed game when the invited captain is ready and preserves the deadline on retries', async () => {
    const {room} = await (await roomCall({action:'create',teamId,creationKey:crypto.randomUUID(),side:'blue',turnSeconds:30})).json();
    const host = {teamId,roomId:room.id}, guest = {invite:room.invite,roomId:room.id};
    const move = {action:'move',...host,step:0,champion:'Ahri'};
    expect((await roomCall(move)).status).toBe(409);
    expect((await roomCall({action:'start',roomId:room.id,invite:room.spectatorInvite})).status).toBe(404);
    const hostReady = (await (await roomCall({action:'ready',...host})).json()).room;
    expect(hostReady).toMatchObject({started:false,canReady:false,ready:{blue:true,red:false},turnStartedAt:null});
    expect((await roomCall(move)).status).toBe(409);
    const start = async () => (await (await roomCall({action:'start',...guest})).json()).room;
    const started = await start();
    expect(started).toMatchObject({turnSeconds:30,canReady:false,started:true,ready:{blue:true,red:true}});
    expect(started.turnStartedAt).toBeTruthy();
    expect((await start()).turnStartedAt).toEqual(started.turnStartedAt);
    const saved = (await (await roomCall(move)).json()).room;
    expect(saved.moves).toEqual(['Ahri']);
    expect((await (await roomCall(move)).json()).room.turnStartedAt).toEqual(saved.turnStartedAt);
  });
  it('keeps one invitation across a Fearless series, with independent sides, turn order and analyses', async () => {
    const create = {action:'create',teamId,creationKey:crypto.randomUUID(),side:'blue',opponent:'Orion',seriesLength:2,mode:'fearless',firstPick:'red'};
    const {room} = await (await roomCall(create)).json();
    const host = {teamId,roomId:room.id}, guest = {invite:room.invite,roomId:room.id};
    const watch = {invite:room.spectatorInvite,roomId:room.id};
    const read = async (fields) => (await (await roomCall({action:'read',...fields})).json()).room;
    const spectator = await read(watch);
    expect(spectator.side).toBeNull();
    expect(spectator).not.toHaveProperty('invite');
    expect(spectator).not.toHaveProperty('matchId');
    expect((await roomCall({action:'move',...watch,gameNumber:1,step:0,champion:'Ahri'})).status).toBe(404);
    const next = {action:'next',...host,gameNumber:1,firstPick:'blue',side:'red'};
    expect((await roomCall(next)).status).toBe(409);
    expect((await roomCall({action:'move',...guest,step:0,champion:'Vi'})).status).toBe(409);
    for (const gameNumber of [1,2]) {
      await ready(host, guest, gameNumber);
      const firstPick = gameNumber === 1 ? 'red' : 'blue';
      const turns = draftTurns(firstPick);
      for (const [step,[,side]] of turns.entries()) {
        const actor = side === firstPick ? guest : host;
        const response = await roomCall({action:'move',...actor,gameNumber,step,champion:champions[(gameNumber-1)*20+step][1]});
        expect(response.status).toBe(200);
      }
      if (gameNumber === 1) {
        const [a,b] = await Promise.all([roomCall(next),roomCall(next)]);
        const game2 = (await a.json()).room;
        expect((await b.json()).room.gameId).toBe(game2.gameId);
        expect(game2).toMatchObject({id:room.id,gameNumber:2,invite:room.invite,side:'red',blueName:'Orion'});
        expect(game2.blocked).toEqual(champions.slice(0,20).filter((_,index)=>turns[index][0]==='pick').map(c=>c[1]));
        expect((await roomCall({action:'move',...guest,gameNumber:2,step:0,champion:game2.blocked[0]})).status).toBe(409);
        expect((await read({...watch,gameNumber:1})).moves).toHaveLength(20);
      }
    }
    expect((await roomCall({...next,gameNumber:2})).status).toBe(409);
    const {rooms:recent} = await (await roomCall({action:'list',teamId})).json();
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({id:room.id,game_number:2});
    const {drafts} = await (await call('list')).json();
    expect(buildDraftAnalysis(drafts)).toMatchObject({total:2,ordered:2});
    for (const draft of drafts) {
      const first = draft.gameNumber === 1 ? 'red' : 'blue';
      expect(draft.snapshot).toMatchObject({seriesId:room.id,firstPick:first,fearless:true,gameNumber:draft.gameNumber});
      expect(draftOrder(draft.snapshot).events[0].side).toBe(first);
    }
  });
  it('plays a guest/host draft, retries safely, publishes the recorded turns once and links the match', async () => {
    const createBody = {action:'create', teamId, creationKey:crypto.randomUUID(), side:'red', opponent:'Foxes'};
    const response = await roomCall(createBody);
    expect(response.status).toBe(200);
    const {room} = await response.json();
    expect((await (await roomCall(createBody)).json()).room.id).toBe(room.id);
    const host = {teamId, roomId:room.id};
    const guest = {invite:room.invite, roomId:room.id};
    expect((await (await roomCall({action:'read',...guest})).json()).room).toMatchObject({side:'blue',blueName:'Foxes'});
    expect((await (await roomCall({action:'read',...guest})).json()).room).not.toHaveProperty('invite');
    expect((await roomCall({action:'read',...guest,invite:'x'.repeat(43)})).status).toBe(404);
    expect((await roomCall({action:'move',...host,step:0,champion:'Ahri'})).status).toBe(403);
    expect((await roomCall({action:'move',...guest,step:0,champion:'invalid'})).status).toBe(400);
    expect((await roomCall({action:'link',...guest,matchId})).status).toBe(404);
    expect((await roomCall({action:'move',...guest,step:0,champion:'Ahri'})).status).toBe(409); // nobody is ready yet
    await ready(host, guest);
    const played = STANDARD_DRAFT_TURNS.map((_,i) => i === 2 ? null : champions[i][1]);
    for (const [step,[kind,side]] of STANDARD_DRAFT_TURNS.entries()) {
      const actor = side === 'blue' ? guest : host;
      if (step === 1) {
        expect((await roomCall({action:'move',...actor,step,champion:played[0]})).status).toBe(409);
        expect((await roomCall({action:'move',...guest,step:0,champion:'Zyra'})).status).toBe(409);
      }
      if (kind === 'pick') expect((await roomCall({action:'move',...actor,step,champion:null})).status).toBe(400);
      const move = {action:'move',...actor,step,champion:played[step]};
      const result = await roomCall(move);
      expect(result.status).toBe(200);
      expect((await result.json()).room.moves).toEqual(played.slice(0,step+1));
      if (step === 0 || step === 19) expect((await roomCall(move)).status).toBe(200);
    }
    const listed = await (await call('list')).json();
    expect(listed.drafts).toHaveLength(1);
    const draft = listed.drafts[0];
    expect(draft).toMatchObject({id:room.id,allySide:'red',matchId:null});
    expect(draft.snapshot.blueBans[1]).toBe(null);
    expect(draft.snapshot.banStates.blue[1]).toBe('skipped');
    expect(draftOrder(draft.snapshot).events.map(e => e.champion)).toEqual(played);
    expect(buildDraftAnalysis(listed.drafts)).toMatchObject({total:1,ordered:1,ally:{coverage:{bans:1,picks:1}}});
    expect((await roomCall({action:'link',...host,matchId:foreignMatchId})).status).toBe(409);
    expect((await roomCall({action:'link',...host,matchId})).status).toBe(200);
    expect((await (await call('get-match-draft',{matchId})).json()).draft.id).toBe(room.id);
    authenticate.mockResolvedValue({id:viewer});
    expect((await (await roomCall({action:'read',...host})).json()).room.side).toBeNull();
    expect((await roomCall(createBody)).status).toBe(403);
    expect((await roomCall({action:'move',...host,step:19,champion:played[19]})).status).toBe(403);
    authenticate.mockResolvedValue({id:outsider});
    expect((await roomCall({action:'read',roomId:room.id,teamId:otherTeam})).status).toBe(404);
  });
  it('lets staff correct a finished game, republishes it and keeps Fearless rules across the series', async () => {
    const create = {action:'create',teamId,creationKey:crypto.randomUUID(),side:'blue',opponent:'Fix',seriesLength:2,mode:'fearless'};
    const {room} = await (await roomCall(create)).json();
    const host = {teamId,roomId:room.id}, guest = {invite:room.invite,roomId:room.id};
    const play = async (gameNumber, offset) => {
      await ready(host, guest, gameNumber);
      for (const [step,[,side]] of STANDARD_DRAFT_TURNS.entries())
        expect((await roomCall({action:'move',...(side === 'blue' ? host : guest),gameNumber,step,champion:champions[offset+step][1]})).status).toBe(200);
    };
    await play(1,0);
    const original = champions.slice(0,20).map(c => c[1]);
    const correct = (moves, fields = {}) => roomCall({action:'correct',...host,gameNumber:1,expected:original,moves,...fields});

    expect((await roomCall({action:'correct',...guest,gameNumber:1,expected:original,moves:original})).status).toBe(404);
    authenticate.mockResolvedValue({id:viewer});
    expect((await correct(original)).status).toBe(403);
    authenticate.mockResolvedValue({id:staff});
    expect((await correct(original.slice(0,19))).status).toBe(400);
    expect((await correct(original.map((c,i) => i === 6 ? null : c))).status).toBe(400); // first pick cannot be empty
    expect((await correct(original.map((c,i) => i === 1 ? original[0] : c))).status).toBe(400);

    const banIndex = STANDARD_DRAFT_TURNS.findIndex(([kind]) => kind === 'ban');
    const fixed = original.map((c,i) => i === banIndex ? null : i === 6 ? champions[60][1] : c);
    const response = await correct(fixed);
    expect(response.status).toBe(200);
    expect((await response.json()).room.moves).toEqual(fixed);
    expect((await correct(fixed)).status).toBe(409); // stale expected board
    const draft = (await (await call('list')).json()).drafts.find(d => d.id === room.id);
    expect(draftOrder(draft.snapshot).events.map(e => e.champion)).toEqual(fixed);
    expect(draft.snapshot.banStates[STANDARD_DRAFT_TURNS[banIndex][1]][0]).toBe('skipped');

    await roomCall({action:'next',...host,gameNumber:1,side:'blue',firstPick:'blue'});
    await play(2,20);
    const clash = fixed.map((c,i) => i === 6 ? champions[26][1] : c);
    const refused = await roomCall({action:'correct',...host,gameNumber:1,expected:fixed,moves:clash});
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toContain('Fearless');
    expect((await (await roomCall({action:'read',...host,gameNumber:1})).json()).room.moves).toEqual(fixed);
  });
  it('deletes a whole series and its published drafts for staff only', async () => {
    const create = {action:'create',teamId,creationKey:crypto.randomUUID(),side:'blue',opponent:'Test',seriesLength:2};
    const {room} = await (await roomCall(create)).json();
    const host = {teamId,roomId:room.id}, guest = {invite:room.invite,roomId:room.id};
    await ready(host, guest, 1);
    for (const [step,[,side]] of STANDARD_DRAFT_TURNS.entries())
      expect((await roomCall({action:'move',...(side === 'blue' ? host : guest),gameNumber:1,step,champion:champions[step][1]})).status).toBe(200);
    expect((await roomCall({action:'link',...host,gameNumber:1,matchId})).status).toBe(200);
    const game2 = (await (await roomCall({action:'next',...host,gameNumber:1,side:'red',firstPick:'blue'})).json()).room;
    expect(game2.gameNumber).toBe(2);
    const {room:kept} = await (await roomCall({action:'create',teamId,creationKey:crypto.randomUUID(),side:'red'})).json();
    expect((await (await roomCall({action:'list',teamId})).json()).rooms.find(r => r.id === room.id)).toMatchObject({linked:1,game_number:2});

    expect((await roomCall({action:'delete',...guest})).status).toBe(404);
    authenticate.mockResolvedValue({id:viewer});
    expect((await roomCall({action:'delete',...host})).status).toBe(403);
    authenticate.mockResolvedValue({id:outsider});
    expect((await roomCall({action:'delete',roomId:room.id,teamId:otherTeam})).status).toBe(404);
    authenticate.mockResolvedValue({id:staff});
    expect((await roomCall({action:'delete',teamId,roomId:game2.gameId})).status).toBe(404);

    const response = await roomCall({action:'delete',...host});
    expect(response.status).toBe(200);
    expect((await response.json()).deleted).toEqual({id:room.id,games:2,drafts:1});
    expect((await db.query('select id from draft_rooms where id=$1 or series_root=$1',[room.id])).rows).toHaveLength(0);
    expect((await db.query('select id from opponent_drafts where id=$1',[room.id])).rows).toHaveLength(0);
    expect((await (await call('get-match-draft',{matchId})).json()).draft).toBeNull();
    expect((await (await roomCall({action:'list',teamId})).json()).rooms.map(r => r.id)).toEqual([kept.id]);
    expect((await roomCall({action:'read',...host})).status).toBe(404);
    expect((await roomCall({action:'delete',...host})).status).toBe(404);
  });
});
