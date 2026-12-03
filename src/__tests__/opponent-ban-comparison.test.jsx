import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { OpponentBanComparison } from "../components/opponents/OpponentBanComparison.jsx";
import { buildOpponentObservations } from "../utils/opponent-observations.js";

vi.mock("../pages/workspace/workspace-shared.jsx", () => ({
  ChampionPortrait: ({ champion }) => <img alt={champion} />, championDisplayName: (champion) => champion,
}));

let renderer;
afterEach(() => { if (renderer) act(() => renderer.unmount()); });
const game = (id, day, ally, enemy, dateSource) => ({
  id, gameId: id, label: id, opponentId: "op", date: `2026-11-${day}T15:00:00Z`, dateSource,
  recordedBans: { ally, enemy },
});

it("shows actual champions from one game and opens only the dated matches where the chosen camp banned the champion", async () => {
  const model = buildOpponentObservations("op", [
    game("later", 23, ["Ashe"], ["Ahri"], "imported"), game("earlier", 14, ["Ahri"], ["Ashe"], "played"),
  ]);
  await act(async () => { renderer = TestRenderer.create(<OpponentBanComparison model={model} teamId="our-team" />); });
  const enemy = renderer.root.findByProps({ "data-camp": "enemy" });
  const button = enemy.findByProps({ "aria-label": "Ahri · Voir la partie avec ce ban" });
  await act(async () => button.props.onClick({ currentTarget: null }));
  const links = renderer.root.findAllByType("a");
  expect(links.map(link => link.props.href)).toEqual(["/games?match=later&team=our-team"]);
  expect(renderer.root.findByType("time").props.dateTime).toBe("2026-11-23T15:00:00.000Z");
  const back = renderer.root.findAllByType("button").find(node => node.children.includes("Retour aux bans"));
  await act(async () => back.props.onClick());
  expect(renderer.root.findByProps({ className: "opponent-ban-comparison" }).props.hidden).toBe(false);
  const ally = renderer.root.findByProps({ "data-camp": "ally" });
  await act(async () => ally.findByProps({ "aria-label": "Ahri · Voir la partie avec ce ban" }).props.onClick({ currentTarget: null }));
  expect(renderer.root.findByType("a").props.href).toBe("/games?match=earlier&team=our-team");
});
