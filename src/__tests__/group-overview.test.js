import { describe, expect, it } from "vitest";
import { groupOverview } from "../utils/group-overview.js";

const aurora = { opponent_id: "a", opponent_name: "Aurora" };
const orion = { opponent_id: "o", opponent_name: "Orion" };
const game = (id, result, values = {}) => ({ id, team_id: "home", result, opponent: "Tournament game", ...values });
const summary = (ids, games, group = {}) => groupOverview(
  { team_id: "home", match_ids: ids, ...group },
  new Map(games.map(match => [match.id, match])),
);

describe("game group overview", () => {
  it("counts unique linked games once and distinguishes each opponent's results", () => {
    const games = [
      game("one", "Victoire", { ...aurora, raw: { info: { gameStartTimestamp: 1789480800, gameCreation: 1789480000 } } }),
      game("two", "Défaite", { ...orion, raw: { info: { gameCreation: 1789400000000 } } }),
      game("three", "Victoire", aurora),
      game("four", "Défaite", { created_at: "2030-10-25" }),
    ];
    const result = summary(["one", "two", "one", "three", "four"], games);
    expect(result).toMatchObject({
      total: 4, wins: 2, losses: 2, unknown: 0, outcome: "tie",
      opponents: [
        { id: "a", name: "Aurora", total: 2, wins: 2, losses: 0, outcome: "win" },
        { id: "o", name: "Orion", total: 1, wins: 0, losses: 1, outcome: "loss" },
      ],
      unknownOpponentRecord: { total: 1, wins: 0, losses: 1, unknown: 0 },
      lastPlayedAt: new Date(1789480800000).toISOString(),
    });
  });

  it("counts missing, cross-team and undetermined results without assigning a loss or opponent", () => {
    const games = [
      game("seen", "win", aurora), game("analysis", "Analyse", { opponent_name: "Unlinked name" }),
      game("foreign", "Victoire", { team_id: "away", ...orion }),
    ];
    expect(summary(["seen", "analysis", "missing", "foreign"], games)).toMatchObject({
      total: 4, wins: 1, losses: 0, unknown: 3, outcome: "partial",
      opponents: [{ id: "a", name: "Aurora", total: 1, wins: 1, losses: 0 }],
      unknownOpponentRecord: { total: 3, wins: 0, losses: 0, unknown: 3 }, lastPlayedAt: null,
    });
    expect(summary(["missing"], []).outcome).toBe("unknown");
  });

  it("uses the saved group affiliation for its games and keeps an empty group distinct from a draw", () => {
    const games = [game("one", "Défaite", aurora), game("two", "Loss")];
    expect(summary(["one", "two"], games, orion)).toMatchObject({
      outcome: "loss", unknownOpponentRecord: { total: 0 },
      opponents: [{ id: "o", name: "Orion", total: 2, wins: 0, losses: 2, unknown: 0 }],
    });
    expect(summary([], [], orion)).toMatchObject({
      total: 0, outcome: "empty", opponents: [{ name: "Orion", total: 0 }], unknownOpponentRecord: { total: 0 },
    });
  });
});
