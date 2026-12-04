import { describe, expect, it } from 'vitest';
import { buildOpponentObservations } from '../utils/opponent-observations.js';

const picks = ['Gnar', 'Viego', 'Orianna', 'Jinx', 'Nami'];
const draftPicks = ['Yunara', 'Lulu', 'Anivia', 'Kennen', 'Maokai'];
const bans = ['MonkeyKing', 'Poppy', 'Thresh', 'Syndra', 'Diana'];
const game = { id: 'm1', opponentId: 'opif', gameId: 'EUW1_42', date: '2026-10-12T12:00:00Z', enemyPicks: picks, enemyPicksComplete: true };
const draft = { id: 'd1', matchId: 'm1', opponentId: 'opif', allySide: 'blue', snapshot: {
  source: 'drafter.lol', sourceId: 'series01', sourceDraftId: 'draft001', gameNumber: 1, status: 'completed', redPicks: draftPicks, redBans: bans,
} };
const model = (games = [game], drafts = []) => buildOpponentObservations('opif', games, drafts);

describe('opponent game observations', () => {
  it('observes games with no draft independently', () => {
    const result = model();
    expect(result.total).toBe(1); expect(result.coverage).toEqual({ played: 1, draft: 0, unknown: 0, bans: 0 });
    expect(result.playedPicks).toContainEqual(expect.objectContaining({ champion: 'Jinx', count: 1, total: 1 }));
    expect(result.observations[0].draft).toBeNull();
  });
  it('does not create a game observation from an unattached or stale opponent draft', () => {
    expect(model([], [draft]).total).toBe(0);
    const result = model([game], [{ ...draft, matchId: null }, { ...draft, matchId: 'another' }, { ...draft, opponentId: 'other' }]);
    expect(result.coverage.bans).toBe(0); expect(result.bans).toEqual([]);
    expect(result.observations[0].draft).toBeNull();
  });
  it('prefers complete played participants to a linked draft', () => {
    const result = model([game], [draft]);
    expect(result.observations[0]).toMatchObject({ pickSource: 'match', picks });
    expect(result.draftPicks).toEqual([]); expect(result.coverage.bans).toBe(1);
    expect(result.observations[0].draft).toBe(draft);
  });
  it('uses complete linked picks only as a separately labelled fallback', () => {
    const result = model([{ ...game, enemyPicks: ['Jinx'], enemyPicksComplete: false }], [draft]);
    expect(result.observations[0]).toMatchObject({ pickSource: 'draft', picks: draftPicks });
    expect(result.playedPicks).toEqual([]); expect(result.coverage.draft).toBe(1);
    expect(result.draftPicks).toContainEqual({ champion: 'Yunara', count: 1, total: 1 });
  });
  it('keeps partial participants visible but excludes incomplete champion frequencies', () => {
    const result = model([{ ...game, enemyPicks: ['Jinx'], enemyPicksComplete: false }]);
    expect(result.observations[0]).toMatchObject({ pickSource: 'unknown', picks: ['Jinx'] });
    expect(result.coverage.unknown).toBe(1); expect(result.playedPicks).toEqual([]);
  });
  it('does not treat malformed duplicate champions as a complete composition', () => {
    const result = model([{ ...game, enemyPicks: ['Wukong', 'MonkeyKing', 'Jinx', 'Nami', 'Gnar'] }], [{ ...draft, snapshot: { ...draft.snapshot, redPicks: ['None', ...draftPicks.slice(1)] } }]);
    expect(result.coverage.unknown).toBe(1); expect(result.draftPicks).toEqual([]);
  });
  it('deduplicates game IDs, chooses complete participants, and follows draft links to duplicate rows', () => {
    const result = model([{ ...game, enemyPicks: [], enemyPicksComplete: false }, { ...game, id: 'duplicate' }], [draft, { ...draft, id: 'duplicate-draft', matchId: 'duplicate' }]);
    expect(result.total).toBe(1); expect(result.observations[0].id).toBe('duplicate');
    expect(result.coverage.played).toBe(1); expect(result.coverage.bans).toBe(1);
    expect(result.playedPicks.every(entry => entry.count === 1 && entry.total === 1)).toBe(true);
  });
  it('falls back to match IDs and excludes matches assigned to a different opponent', () => {
    const result = model([{ ...game, gameId: null }, { ...game, id: 'm2', gameId: null }, { ...game, id: 'm3', opponentId: 'other' }]);
    expect(result.total).toBe(2); expect(result.playedPicks[0]).toMatchObject({ count: 2, total: 2 });
  });
  it('chooses the newest draft for one game and uses the opposite of allySide', () => {
    const result = model([{ ...game, enemyPicksComplete: false }], [draft, { ...draft, importedAt: '2026-10-12T13:00:00Z', allySide: 'red', snapshot: { ...draft.snapshot, bluePicks: picks, blueBans: bans } }]);
    expect(result.observations[0].picks).toEqual(picks); expect(result.coverage.bans).toBe(1);
  });
  it('exposes the exact latest linked draft even when game deduplication retains another match row', () => {
    const duplicate = { ...game, id: 'duplicate' };
    const original = { ...game, enemyPicks: [], enemyPicksComplete: false };
    const older = { ...draft, id: 'old-draft', matchId: duplicate.id, importedAt: '2026-10-12T11:00:00Z' };
    const latest = { ...draft, id: 'latest-draft', importedAt: '2026-10-12T13:00:00Z' };
    for (const input of [[older, latest], [latest, older]]) {
      const result = model([original, duplicate], input);
      expect(result.observations).toHaveLength(1);
      expect(result.observations[0].id).toBe(duplicate.id);
      expect(result.observations[0].draft).toBe(latest);
      expect(result.observations[0].pickSource).toBe('match');
      expect(result.coverage.bans).toBe(1);
    }
  });
  it('does not expose newer detached, foreign, unfinished or invalid-side drafts instead of the valid link', () => {
    const valid = { ...draft, importedAt: '2026-10-12T10:00:00Z' };
    const newer = { ...draft, id: 'newer', importedAt: '2026-10-12T15:00:00Z' };
    const excluded = [
      { ...newer, matchId: null }, { ...newer, matchId: 'unknown-match' },
      { ...newer, opponentId: 'other-opponent' }, { ...newer, allySide: 'unknown' },
      { ...newer, snapshot: { ...newer.snapshot, status: 'in-progress' } },
    ];
    expect(model([game], [...excluded, valid]).observations[0].draft).toBe(valid);
    expect(model([game], excluded).observations[0].draft).toBeNull();
  });
  it('excludes an unknown ban from all global ban counts', () => {
    const result = model([game], [{ ...draft, snapshot: { ...draft.snapshot, redBans: [null, ...bans.slice(1)] } }]);
    expect(result.bans).toEqual([]); expect(result.coverage.bans).toBe(0);
  });
  it('counts explicitly unused bans as known coverage without a None champion', () => {
    const result = model([game], [{ ...draft, snapshot: { ...draft.snapshot, redBans: [null, ...bans.slice(1)], banStates: { red: ['skipped', 'selected', 'selected', 'selected', 'selected'] } } }]);
    expect(result.coverage.bans).toBe(1); expect(result.bans).toHaveLength(4);
    expect(result.bans.every(entry => entry.champion !== 'None' && entry.total === 1)).toBe(true);
  });
});

describe('played champions by camp', () => {
  const allies = ['Wukong', 'Gwen', 'Ahri', 'Ashe', 'Rell'];
  const allyPicks = ['MonkeyKing', ...allies.slice(1)];

  it('recovers each complete camp from duplicated imports and uses its own game count', () => {
    const first = { ...game, enemyPicks: ['Jinx'], enemyPicksComplete: false, allyPicks: allies, allyPicksComplete: true };
    const duplicate = { ...game, id: 'm1-copy' };
    const second = { ...game, id: 'm2', gameId: 'second', enemyPicks: ['Ashe', ...picks.slice(1)] };
    for (const rows of [[first, duplicate, second], [duplicate, first, second]]) {
      const record = model(rows);
      expect(record.total).toBe(2);
      expect(record.observations.find(match => match.gameId === game.gameId).playedPicksByCamp).toEqual({ ally: allyPicks, enemy: picks });
      expect(record.observations.find(match => match.id === 'm2').playedPicksByCamp.ally).toEqual([]);
      const { enemy, ally } = record.playedPicksByCamp;
      expect(enemy.coverage).toBe(2);
      expect(enemy.entries).toContainEqual(expect.objectContaining({ champion: 'Jinx', count: 2, total: 2 }));
      expect(enemy.entries).toContainEqual(expect.objectContaining({ champion: 'Ashe', count: 1, total: 2 }));
      expect(ally.coverage).toBe(1);
      expect(ally.entries.map(entry => entry.champion)).toEqual([...allyPicks].sort());
      expect(ally.entries.every(entry => entry.count === 1 && entry.total === 1)).toBe(true);
    }
  });

  it('ranks each role in its own camp, retaining flex champions and missing roles', () => {
    const first = { ...game, allyPicks: allies, allyPicksComplete: true,
      playedRolesByCamp: { enemy: { Jinx: 'BOTTOM', Orianna: 'MIDDLE', Gnar: 'TOP' }, ally: { Wukong: 'jungle' } } };
    const second = { ...game, id: 'm2', gameId: 'two', enemyPlayers: [{ champion: 'Jinx', role: 'MID' }] };
    const third = { ...game, id: 'm3', gameId: 'three', playedRolesByCamp: { enemy: { Jinx: 'ADC', Viego: 'JGL' } } };
    const record = model([first, second, third]);
    const enemy = record.playedPicksByCamp.enemy.byRole;
    expect(Object.keys(enemy)).toEqual(['TOP', 'JGL', 'MID', 'ADC', 'SUP', 'unknown']);
    expect(enemy.ADC).toMatchObject([{ champion: 'Jinx', count: 2, total: 3 }]);
    expect(enemy.MID).toMatchObject([{ champion: 'Jinx', count: 1, total: 3 }, { champion: 'Orianna', count: 1, total: 3 }]);
    expect(enemy.unknown[0]).toMatchObject({ champion: 'Nami', count: 3, total: 3 });
    expect(record.playedPicksByCamp.ally.byRole.JGL).toMatchObject([{ champion: 'MonkeyKing', count: 1, total: 1 }]);
    expect(record.observations.find(match => match.id === 'm2').playedRolesByCamp).toEqual({
      enemy: { Gnar: 'unknown', Viego: 'unknown', Orianna: 'unknown', Jinx: 'MID', Nami: 'unknown' }, ally: {},
    });
  });

  it('recovers roles on duplicate imports once and leaves contradictory positions unassigned', () => {
    const first = { ...game, playedRolesByCamp: { enemy: { Jinx: 'BOT', Viego: 'SUB' } } };
    const second = { ...game, id: 'copy', playedRolesByCamp: { enemy: { jinx: 'SUP', Viego: 'JUNGLE' } } };
    const otherLineup = { ...game, id: 'different', enemyPicks: ['Ahri', ...picks.slice(1)], playedRolesByCamp: { enemy: { Nami: 'ADC' } } };
    const partial = { ...game, id: 'partial', enemyPicksComplete: false, playedRolesByCamp: { enemy: { Nami: 'SUP' } } };
    for (const rows of [[first, second, partial, otherLineup], [second, first, partial, otherLineup]]) {
      const record = model(rows);
      expect(record.observations).toHaveLength(1);
      expect(record.observations[0].playedRolesByCamp.enemy).toMatchObject({ Jinx: 'unknown', Viego: 'JGL', Nami: 'unknown' });
      expect(record.playedPicksByCamp.enemy.byRole.JGL).toMatchObject([{ champion: 'Viego', count: 1, total: 1 }]);
    }
  });

  it('aggregates win rate, KDA and kill participation by camp and played position', () => {
    const champions = ['Gnar', 'Viego', 'Orianna', 'Jinx', 'Nami'];
    const kda = (kills, deaths, assists) => ({ kills, deaths, assists });
    const team = (gnar, viego) => Object.fromEntries(champions.map((champion, index) =>
      [champion, [gnar, viego][index] || kda(0, 0, 0)]));
    const round = (id, result, role, scores) => ({ ...game, id, gameId: id, result,
      playedRolesByCamp: { enemy: { Gnar: role } }, championKdaByCamp: { enemy: scores } });
    const first = round('one', 'Victoire', 'TOP', team(kda(2, 0, 1), kda(2, 1, 0)));
    const second = round('two', 'Défaite', 'MID', team(kda(0, 2, 0), kda(1, 1, 0)));
    const partial = round('three', null, 'TOP', { Gnar: kda(3, 1, 0), Viego: kda(0, 1, null) });
    const ally = { ...game, id: 'four', gameId: 'four', enemyPicksComplete: false, allyPicks: champions, allyPicksComplete: true,
      result: 'Victoire', playedRolesByCamp: { ally: { Gnar: 'TOP' } }, championKdaByCamp: { ally: team(kda(0, 0, 0), kda(0, 1, 0)) } };
    const { enemy, ally: ours } = model([first, second, partial, ally]).playedPicksByCamp;
    const stats = (entries, champion = 'Gnar') => entries.find(entry => entry.champion === champion).stats;
    expect(stats(enemy.entries)).toEqual({ wins: 1, losses: 1, winrate: 50,
      kdaGames: 3, kills: 5, deaths: 3, assists: 1, kda: 2, kpGames: 2, killParticipation: 37.5 });
    expect(stats(enemy.byRole.TOP)).toMatchObject({ wins: 0, losses: 1, winrate: 0, kda: 6, kpGames: 1, killParticipation: 75 });
    expect(stats(enemy.byRole.MID)).toMatchObject({ wins: 1, losses: 0, winrate: 100, kda: 0, kpGames: 1, killParticipation: 0 });
    expect(stats(ours.byRole.TOP)).toEqual({ wins: 1, losses: 0, winrate: 100, kdaGames: 1,
      kills: 0, deaths: 0, assists: 0, kda: 0, kpGames: 0, killParticipation: null });
    expect(stats(enemy.entries, 'Viego').kdaGames).toBe(2);

    const impossible = round('impossible', null, 'TOP', team(kda(2, 0, 0), kda(1, 2, 3)));
    expect(stats(model([impossible]).playedPicksByCamp.enemy.entries)).toMatchObject({ winrate: null, kda: 2, kpGames: 0, killParticipation: null });
  });

  it('combines matching duplicate reports once, excluding incomplete or conflicting champion scores', () => {
    const recorded = { kills: 4, deaths: 0, assists: 2 };
    const first = { ...game, result: 'Victoire', championKdaByCamp: { enemy: { gnar: recorded,
      Viego: { kills: 1, deaths: 3, assists: 2 }, Jinx: { kills: 7, deaths: null, assists: 1 } } } };
    const second = { ...game, id: 'copy', result: null, championKdaByCamp: { enemy: {
      Gnar: recorded, Viego: { kills: 2, deaths: 3, assists: 2 }, Nami: { kills: 0, deaths: 1, assists: 8 } } } };
    const malformed = { ...game, id: 'bad', championKdaByCamp: { enemy: {
      Jinx: { kills: -1, deaths: 0, assists: 0 }, Orianna: { kills: true, deaths: 0, assists: 0 } } } };
    const otherLineup = { ...game, id: 'other', enemyPicks: ['Ahri', ...picks.slice(1)],
      championKdaByCamp: { enemy: { Jinx: recorded } } };
    for (const rows of [[first, second, malformed, otherLineup], [second, first, malformed, otherLineup]]) {
      const dossier = model(rows);
      expect(dossier.observations[0].championKdaByCamp).toEqual({ ally: {}, enemy: { Gnar: recorded, Nami: { kills: 0, deaths: 1, assists: 8 } } });
      const entries = dossier.playedPicksByCamp.enemy.entries;
      expect(entries.find(entry => entry.champion === 'Gnar')).toMatchObject({ count: 1,
        stats: { winrate: 0, losses: 1, kdaGames: 1, kda: 6, killParticipation: null } });
      expect(entries.find(entry => entry.champion === 'Viego').stats).toMatchObject({ kdaGames: 0, kda: null });
    }
    const conflictingOutcome = model([first, { ...second, result: 'Défaite' }]);
    expect(conflictingOutcome.observations[0].result).toBeNull();
    expect(conflictingOutcome.playedPicks[0].stats.winrate).toBeNull();
    expect(model().playedPicks[0].stats).toMatchObject({ kda: null, kdaGames: 0, winrate: null, kpGames: 0, killParticipation: null });
  });

  it('excludes partial, duplicate and unconfirmed lineups without borrowing any draft picks', () => {
    const first = { ...game, enemyPicksComplete: false, allyPicks: allies, allyPicksComplete: false };
    const second = { ...game, id: 'm2', gameId: 'second', allyPicks: ['Wukong', 'MonkeyKing', ...allies.slice(2)], allyPicksComplete: true };
    const third = { ...game, id: 'm3', gameId: 'third', enemyPicks: [], allyPicks: allies.slice(1), allyPicksComplete: true };
    const foreign = { ...first, opponentId: 'another', gameId: 'foreign', allyPicksComplete: true };
    const completeDraft = { ...draft, snapshot: { ...draft.snapshot, bluePicks: allyPicks } };
    const record = model([first, second, third, foreign], [completeDraft]);
    expect(record.observations.find(match => match.id === first.id)).toMatchObject({ pickSource: 'draft', playedPicksByCamp: { enemy: [], ally: [] } });
    expect(record.playedPicksByCamp.ally).toEqual({ entries: [], coverage: 0, byRole: { TOP: [], JGL: [], MID: [], ADC: [], SUP: [], unknown: [] } });
    expect(record.playedPicksByCamp.enemy.coverage).toBe(1);
    expect(record.playedPicksByCamp.enemy.entries.every(entry => picks.includes(entry.champion))).toBe(true);
  });
});


describe('bans by team in an opponent dossier', () => {
  it('includes observed champions even in partial records, keeping complete, skipped and missing camps distinct', () => {
    const recorded = { ally: ['Wukong', 'MonkeyKing', null], enemy: ['Poppy', 'Ahri', false, false, false] };
    const second = { ...game, id: 'm2', gameId: 'second', recordedBans: { enemy: ['Poppy', null], ally: [] } };
    const record = model([{ ...game, recordedBans: recorded }, second, { ...game, id: 'foreign', gameId: 'third', opponentId: 'elsewhere', recordedBans: recorded }]);
    expect(record.banComparison.enemy).toEqual({ complete: 1, partial: 1, entries: [{ champion: 'Poppy', count: 2 }, { champion: 'Ahri', count: 1 }] });
    expect(record.banComparison.ally).toEqual({ complete: 0, partial: 1, entries: [{ champion: 'MonkeyKing', count: 1 }] });
    expect(record.observations.find(m => m.id === 'm2').banRecords.ally).toBeFalsy();
    expect(model([{ ...game, recordedBans: { ally: Array(5).fill(false), enemy: Array(5).fill(null) } }]).banComparison)
      .toEqual({ enemy: { complete: 0, partial: 0, entries: [] }, ally: { complete: 1, partial: 0, entries: [] } });
  });

  it('uses each linked draft camp independently and can restore records available only on a duplicated match', () => {
    const record = model([{ ...game, enemyPicksComplete: false, recordedBans: { ally: ['Anivia', 'Kennen', 'Shen', 'Illaoi', 'Jax'], enemy: ['Zyra'] } },
      { ...game, id: 'second-copy' }], [{ ...draft, allySide: 'red', snapshot: { ...draft.snapshot, blueBans: ['Aatrox', 'Ashe', 'Zilean', 'Varus', 'Xayah'], redBans: ['Ashe', null, null, null, null] } }]);
    expect(record.total).toBe(1);
    expect(record.observations[0].banRecords.ally.selected).toEqual(['Anivia', 'Kennen', 'Shen', 'Illaoi', 'Jax']);
    expect(record.observations[0].banRecords.enemy.selected).toEqual(['Aatrox', 'Ashe', 'Zilean', 'Varus', 'Xayah']);
    expect(record.banComparison.enemy.complete).toBe(1);
    expect(record.banComparison.ally.complete).toBe(1);
  });
});
