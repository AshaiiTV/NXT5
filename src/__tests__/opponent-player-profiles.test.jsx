import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { OpponentPlayerProfiles } from "../components/opponents/OpponentPlayerProfiles.jsx";
import { groupMembershipsByMatch } from "../utils/group-overview.js";

const match = (id, name, date) => ({
  id, team_id: "ours", gameId: id, label: "Scrim " + id, result: "Victoire", dateSource: "played", date,
  enemyPlayers: [{ name, riotId: name + "#EUW", role: "MID", champion: "Ahri" }],
});
const text = (node) => typeof node === "string" ? node : node.children.map(text).join("");

it("opens a profile on page two, shows a real grouped game and returns to the original players page", async () => {
  const observations = ["A", "B", "C", "D", "E", "F"].map((name, index) => match(name, name, "2026-12-0" + (6-index)));
  const memberships = groupMembershipsByMatch([{ id: "s", team_id: "ours", match_ids: ["F"], name: "Session" }], observations);
  const onOpenGroup = vi.fn();
  let renderer;
  await act(async () => { renderer = TestRenderer.create(<OpponentPlayerProfiles teamId="ours" observations={observations} memberships={memberships} onOpenGroup={onOpenGroup} />); });
  try {
    await act(async () => renderer.root.findAllByType("button").find(button => button.props["aria-label"] === "Page suivante").props.onClick());
    const row = renderer.root.findByProps({ className: "opponent-player-row" });
    expect(text(row)).toContain("F#EUW");
    await act(async () => row.props.onClick());
    expect(text(renderer.root.findByType("h3"))).toBe("F#EUW");
    const game = renderer.root.findByProps({ href: "/games?match=F&team=ours" });
    expect(text(game)).toMatch(/Scrim F.*Victoire.*Ahri/);
    expect(renderer.root.findAllByType("time")[0].props.dateTime).toContain("2026-12-01");
    expect(renderer.root.findAllByProps({ "data-history-group-id": "s" })).toHaveLength(1);
    await act(async () => renderer.root.findAllByType("button").find(button => text(button).includes("Retour aux profils")).props.onClick());
    expect(text(renderer.root.findByProps({ className: "opponent-player-row" }))).toContain("F#EUW");
  } finally { await act(async () => renderer.unmount()); }
});

it("keeps six players beside the selected player on a wide screen and returns to that player's row on mobile", async () => {
  const observations = ["A", "B", "C", "D", "E", "F"].map((name, index) => match(name, name, "2026-12-0" + (6 - index)));
  const render = wide => <OpponentPlayerProfiles observations={observations} wide={wide} pageSize={wide ? 15 : 5} />;
  let renderer;
  await act(async () => { renderer = TestRenderer.create(render(true)); });
  try {
    const rows = () => renderer.root.findAllByProps({ className: "opponent-player-row" });
    expect(rows()).toHaveLength(6);
    await act(async () => rows()[5].props.onClick());
    expect(rows()[5].props["aria-current"]).toBe("true");
    expect(renderer.root.findByProps({ href: "/games?match=F" })).toBeDefined();
    await act(async () => rows()[1].props.onClick());
    expect(rows()[1].props["aria-current"]).toBe("true");
    expect(renderer.root.findByProps({ href: "/games?match=B" })).toBeDefined();
    const close = renderer.root.findAllByType("button").find(button => button.props["aria-label"] === "Fermer");
    await act(async () => close.props.onClick());
    expect(renderer.root.findAllByType("a")).toHaveLength(0);
    expect(rows()).toHaveLength(6);
    await act(async () => rows()[5].props.onClick());
    await act(async () => renderer.update(render(false)));
    expect(rows()).toHaveLength(0);
    await act(async () => renderer.root.findAllByType("button").find(button => text(button).includes("Retour aux profils")).props.onClick());
    expect(rows()).toHaveLength(1);
    expect(text(rows()[0])).toContain("F#EUW");
  } finally { await act(async () => renderer.unmount()); }
});
