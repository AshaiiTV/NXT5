import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "../api/client.js";
import { clearDraftHistoryMemory } from "../api/draft-history.js";
import OpponentsWorkspace from "../components/opponents/OpponentsWorkspace.jsx";

vi.mock("../api/client.js", () => ({ apiFetch: vi.fn() }));
vi.mock("../pages/workspace/workspace-shared.jsx", () => ({
  ChampionPortrait: ({ champion }) => <img alt={champion} />,
  championDisplayName: (champion) => champion,
}));

const opponents = [
  { id: "zephyr", name: "Zéphyr" },
  { id: "aegis", name: "Aegis" },
  { id: "eclipse", name: "Éclipse" },
];
const picks = ["Gnar", "Viego", "Orianna", "Jinx", "Nami"];
const otherPicks = ["Ornn", "LeeSin", "Ahri", "Lucian", "Braum"];
const game = (id, opponentId, date, extra = {}) => ({
  id, gameId: `EUW1_${id}`, opponentId, date, label: `Partie ${id}`,
  result: "Victoire", enemyPicks: picks, enemyPicksComplete: true, ...extra,
});
const games = [
  game("z1", "zephyr", "2026-10-02T18:00:00Z"),
  game("z2", "zephyr", "2026-10-03T18:00:00Z"),
  game("z3", "zephyr", "2026-10-04T18:00:00Z"),
  game("a1", "aegis", "2026-10-20T18:00:00Z"),
  game("a2", "aegis", "2026-10-21T18:00:00Z", { result: "Défaite", enemyPicks: otherPicks }),
  game("e1", "eclipse", "2026-10-10T18:00:00Z"),
];
const collection = (extra = {}) => ({ opponents, opponentMatches: games, opponentGroups: [], drafts: [], canEdit: false, ...extra });
let renderer;
let props;

afterEach(() => {
  clearDraftHistoryMemory();
  act(() => renderer?.unmount());
  renderer = undefined;
  vi.resetAllMocks();
});

function content(node) { return node.children.map((child) => typeof child === "string" ? child : content(child)).join(""); }
function button(label) { return renderer.root.findAllByType("button").find((node) => node.props["aria-label"] === label || content(node) === label); }
function directoryButtons() { return renderer.root.findAllByProps({ className: "opponent-index-row" }); }
function dossierName() { return content(renderer.root.findByProps({ className: "opponent-dossier-heading" }).findByType("h2")); }
function field(label) {
  const namedControl = renderer.root.findAllByProps({ "aria-label": label }).find((node) => ["input", "select", "textarea"].includes(node.type));
  if (namedControl) return namedControl;
  const wrapper = renderer.root.findAllByType("label").find((node) => node.findAllByType("span").some((span) => content(span) === label));
  return wrapper.find((node) => ["input", "select"].includes(node.type));
}
function change(label, value) { act(() => field(label).props.onChange({ target: { value } })); }
async function click(label) { await act(async () => button(label).props.onClick()); }
function tab(label) { return renderer.root.findAllByProps({ role: "tab" }).find((node) => node.findAllByType("span").some((span) => content(span) === label)); }
async function selectTab(label) { await act(async () => tab(label).props.onClick()); }
function history() { return renderer.root.findAllByType("section").find((node) => node.props.className?.split(" ").includes("opponent-history")); }
function matchIds(section = renderer.root.findByProps({ role: "tabpanel" })) {
  return section.findAllByType("a").map((node) => node.props.href).filter((href) => href?.startsWith("/games?match="))
    .map((href) => new URL(href, "https://nxt5.test").searchParams.get("match"));
}
function campSection(title) {
  return renderer.root.findAllByType("section").find(section => section.findAllByType("h3").some(heading =>
    heading.props.id === section.props["aria-labelledby"] && content(heading) === title));
}
function playedButton(title, champion, count = 1) {
  const label = count === 1 ? "Voir la partie avec ce champion" : `Voir les ${count} parties avec ce champion`;
  return campSection(title)?.findAllByType("button").find(node => node.props["aria-label"] === `${champion} · ${label}`);
}
async function selectPlayed(title, champion, count = 1, currentTarget = null) {
  await act(async () => playedButton(title, champion, count).props.onClick({ currentTarget }));
}
async function mount(result = collection(), overrides = {}, renderOptions) {
  apiFetch.mockResolvedValue(result);
  props = { selectedTeamId: "team-1", user: { id: "player-1" }, ...overrides };
  await act(async () => { renderer = TestRenderer.create(<OpponentsWorkspace {...props} />, renderOptions); });
}
async function update(overrides) {
  props = { ...props, ...overrides };
  await act(async () => renderer.update(<OpponentsWorkspace {...props} />));
}

describe("opponent scouting shortcuts", () => {

  it("fits history and champion matches to the dossier width on resize", async () => {
    let width = 920;
    let measure;
    const node = { get clientWidth() { return width; }, focus: vi.fn(), scrollIntoView: vi.fn() };
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback) { measure = callback; }
      observe() {}
      disconnect() {}
    });
    try {
      const matches = Array.from({ length: 16 }, (_, index) => game(String(index), "aegis", "2026-10-20", { result: index < 12 ? "Victoire" : "Défaite" }));
      await mount(collection({ opponentMatches: matches }), { opponentId: "aegis" }, { createNodeMock: () => node });
      await selectTab("Parties");
      expect(matchIds()).toHaveLength(15);
      expect(campSection("Leurs champions")).toBeUndefined();
      expect(button("Résultats inconnus")).toBeUndefined();
      await click("Victoires");
      expect(matchIds()).toHaveLength(12);
      width = 740;
      await act(async () => measure());
      expect(matchIds()).toHaveLength(10);
      expect(field("Résultat de notre équipe").props.value).toBe("1");
      width = 350;
      await act(async () => measure());
      expect(matchIds()).toHaveLength(5);
      await selectTab("Champions");
      await selectPlayed("Leurs champions", "Jinx", 16);
      expect(button("Retour aux champions")).toBeDefined();
      expect(matchIds()).toHaveLength(5);
      width = 920;
      await act(async () => measure());
      expect(matchIds()).toHaveLength(15);
      expect(playedButton("Leurs champions", "Jinx", 16).props["aria-current"]).toBe("true");
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("opens the directory first and shows only the chosen dossier, including after browser navigation", async () => {
    const onOpponentChange = vi.fn();
    await mount(collection(), { onOpponentChange });
    expect(button("Toutes les équipes")).toBeUndefined();
    expect(directoryButtons()).toHaveLength(3);

    await click("Zéphyr");
    expect(onOpponentChange).toHaveBeenLastCalledWith("zephyr");
    expect(dossierName()).toBe("Zéphyr");
    expect(directoryButtons()).toHaveLength(0);

    await update({ opponentId: "zephyr" });
    await update({ opponentId: "" });
    expect(button("Toutes les équipes")).toBeUndefined();
    expect(directoryButtons()).toHaveLength(3);
    await update({ opponentId: "zephyr" });
    expect(dossierName()).toBe("Zéphyr");
    await click("Toutes les équipes");
    expect(onOpponentChange).toHaveBeenLastCalledWith("");
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("lists recent opponents first and supports both other sort orders", async () => {
    await mount();
    expect(directoryButtons().map((node) => node.props["aria-label"])).toEqual(["Aegis", "Éclipse", "Zéphyr"]);
    change("Tri des équipes", "games");
    expect(directoryButtons().map((node) => node.props["aria-label"])).toEqual(["Zéphyr", "Aegis", "Éclipse"]);
    change("Tri des équipes", "name");
    expect(directoryButtons().map((node) => node.props["aria-label"])).toEqual(["Aegis", "Éclipse", "Zéphyr"]);
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("breaks recency ties alphabetically and preserves an explicit opponent route", async () => {
    await mount(collection({ opponentMatches: [] }), { opponentId: "zephyr" });
    expect(dossierName()).toBe("Zéphyr");
    await update({ opponentId: "eclipse" });
    expect(dossierName()).toBe("Éclipse");
    await click("Toutes les équipes");
    expect(directoryButtons().map((node) => node.props["aria-label"])).toEqual(["Aegis", "Éclipse", "Zéphyr"]);
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("keeps the full directory after returning from a dossier and refreshing", async () => {
    await mount();
    await click("Aegis");
    await click("Toutes les équipes");
    await update({ refreshRevision: 1 });
    expect(button("Toutes les équipes")).toBeUndefined();
    expect(directoryButtons()).toHaveLength(3);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("filters the directory without fetching again and clears an empty search", async () => {
    await mount();
    change("Rechercher une équipe", "zep");
    expect(directoryButtons().map((node) => node.props["aria-label"])).toEqual(["Zéphyr"]);
    change("Rechercher une équipe", "équipe inexistante");
    expect(directoryButtons()).toHaveLength(0);
    expect(content(renderer.root)).toContain("Aucune équipe trouvée");
    await click("Effacer la recherche");
    expect(directoryButtons()).toHaveLength(3);
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("searches all teams and restores focus to an opponent beyond the first page", async () => {
    const opponents = Array.from({ length: 30 }, (_, index) => {
      const id = String(index + 1).padStart(2, "0");
      return { id, name: `Club ${id}` };
    });
    const focus = vi.fn();
    await mount(collection({ opponents, opponentMatches: [] }), {}, {
      createNodeMock: (node) => ({
        focus: () => focus(node.props["aria-label"] || node.type),
        scrollIntoView: vi.fn(),
      }),
    });
    expect(directoryButtons()).toHaveLength(12);
    change("Rechercher une équipe", "Club 29");
    expect(directoryButtons().map((row) => row.props["aria-label"])).toEqual(["Club 29"]);
    await click("Effacer la recherche");
    await click("Afficher plus d’équipes");
    expect(directoryButtons()).toHaveLength(24);
    expect(focus).toHaveBeenLastCalledWith("Club 13");
    await click("Club 19");
    expect(dossierName()).toBe("Club 19");
    await click("Toutes les équipes");
    expect(directoryButtons()).toHaveLength(24);
    expect(focus).toHaveBeenLastCalledWith("Club 19");
    await update({ opponentId: "30" });
    expect(dossierName()).toBe("Club 30");
    await click("Toutes les équipes");
    expect(directoryButtons()).toHaveLength(24);
    expect(focus).toHaveBeenLastCalledWith("h2");
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("opens matches for the same champion independently for each side", async () => {
    const matches = [
      game("enemy-jinx", "aegis", "2026-10-02", { allyPicks: otherPicks, allyPicksComplete: true }),
      game("our-jinx", "aegis", "2026-10-03", { enemyPicks: otherPicks, allyPicks: picks, allyPicksComplete: true }),
      game("unknown-allies", "aegis", "2026-10-04", { allyPicks: ["Jinx"], allyPicksComplete: false }),
    ];
    await mount(collection({ opponentMatches: matches }), { opponentId: "aegis" });
    await selectTab("Parties");
    expect(campSection("Leurs champions")).toBeUndefined();
    expect(matchIds()).toEqual(["unknown-allies", "our-jinx", "enemy-jinx"]);
    await selectTab("Champions");
    expect(content(campSection("Leurs champions"))).toContain("3/3 parties documentées");
    expect(content(campSection("Nos champions"))).toContain("2/3 parties documentées");
    await selectPlayed("Leurs champions", "Jinx", 2);
    expect(tab("Champions").props["aria-selected"]).toBe(true);
    expect(matchIds()).toEqual(["unknown-allies", "enemy-jinx"]);
    await click("Retour aux champions");
    await selectPlayed("Nos champions", "Jinx");
    expect(matchIds()).toEqual(["our-jinx"]);
    await selectTab("Parties");
    expect(matchIds()).toEqual(["unknown-allies", "our-jinx", "enemy-jinx"]);
  });

  it("separates a flex champion by played position and can show its overall frequency", async () => {
    const enemy = { Gnar: "TOP", Viego: "JGL", Orianna: "MID", Jinx: "ADC", Nami: "SUP" };
    const matches = [
      game("top-one", "aegis", "2026-10-01", { playedRolesByCamp: { enemy } }),
      game("top-two", "aegis", "2026-10-02", { playedRolesByCamp: { enemy } }),
      game("mid", "aegis", "2026-10-03", { playedRolesByCamp: { enemy: { ...enemy, Gnar: "MID", Orianna: "TOP" } } }),
      game("allies", "aegis", "2026-10-04", { enemyPicks: otherPicks, allyPicks: picks, allyPicksComplete: true,
        playedRolesByCamp: { ally: enemy } }),
    ];
    await mount(collection({ opponentMatches: matches }), { opponentId: "aegis" });
    await selectTab("Champions");
    expect(button("Par poste").props["aria-pressed"]).toBe(true);
    const opponents = campSection("Leurs champions");
    expect(opponents.findAllByType("h4").map(content)).toEqual(["Top", "Jungle", "Mid", "ADC", "Support", "Poste non renseigné"]);
    const top = opponents.findByProps({ "data-role": "TOP" });
    expect(top.findAllByType("strong").map(content)).toEqual(["Gnar", "Orianna"]);
    const mid = opponents.findByProps({ "data-role": "MID" });
    await act(async () => mid.findAllByType("button").find(b => b.props["aria-label"].startsWith("Gnar ·")).props.onClick({ currentTarget: null }));
    expect(matchIds()).toEqual(["mid"]);
    expect(renderer.root.findAllByType("h3").some(h => content(h) === "Leurs champions · Gnar · Mid")).toBe(true);
    await click("Retour aux champions");
    await click("Par fréquence");
    expect(button("Par fréquence").props["aria-pressed"]).toBe(true);
    expect(campSection("Leurs champions").findAllByType("h4")).toHaveLength(0);
    await selectPlayed("Leurs champions", "Gnar", 3);
    expect(matchIds()).toEqual(["mid", "top-two", "top-one"]);
    await click("Retour aux champions");
    await click("Par poste");
    await selectPlayed("Nos champions", "Gnar");
    expect(matchIds()).toEqual(["allies"]);
  });

  it("shows champion WR and KDA by position and side, with coverage and scores in the selected history", async () => {
    const score = (kills, deaths, assists) => ({ kills, deaths, assists });
    const top = { enemy: { Gnar: "TOP" } };
    const enemyScores = { Gnar: score(4, 2, 4), Viego: score(6, 1, 0), Orianna: score(0, 0, 0), Jinx: score(0, 0, 0), Nami: score(0, 0, 0) };
    const matches = [
      game("enemy-top", "aegis", "2026-10-01", { playedRolesByCamp: top, championKdaByCamp: { enemy: enemyScores } }),
      game("enemy-unscored", "aegis", "2026-10-02", { result: null, playedRolesByCamp: top }),
      game("enemy-mid", "aegis", "2026-10-03", { result: "Défaite", playedRolesByCamp: { enemy: { Gnar: "MID" } },
        championKdaByCamp: { enemy: { Gnar: score(0, 2, 0) } } }),
      game("our-top", "aegis", "2026-10-04", { enemyPicks: otherPicks, allyPicks: picks, allyPicksComplete: true,
        playedRolesByCamp: { ally: { Gnar: "TOP" } }, championKdaByCamp: { ally: { Gnar: score(6, 1, 1) } } }),
    ];
    await mount(collection({ opponentMatches: matches }), { opponentId: "aegis" });
    await selectTab("Champions");
    const visibleText = node => content(node).replace(/\s+/g, " ");
    const rowStats = row => row.findAllByType("b").map(visibleText);
    expect(rowStats(playedButton("Leurs champions", "Gnar", 2))).toEqual(["0 %", "4,00"]);
    expect(rowStats(playedButton("Leurs champions", "Gnar"))).toEqual(["100 %", "0,00"]);
    expect(rowStats(playedButton("Nos champions", "Gnar"))).toEqual(["100 %", "7,00"]);

    await click("Par fréquence");
    expect(rowStats(playedButton("Leurs champions", "Gnar", 3))).toEqual(["50 %", "2,00"]);
    await selectPlayed("Leurs champions", "Gnar", 3);
    const details = () => renderer.root.findByProps({ "aria-label": "Statistiques du champion" });
    const summary = () => Object.fromEntries(details().findAllByType("dt").map(term =>
      [content(term), term.parent.findAllByType("dd").map(visibleText)]));
    expect(summary()).toEqual({
      "WR adverse": ["50 %", "1 V · 1 D"],
      "Ratio KDA": ["2,00", "2/3 parties"],
      "Fréquence de pick": ["75 %", "3/4 compositions"],
      "Participation aux éliminations": ["80 %", "1/3 parties"],
    });
    const panel = renderer.root.findByProps({ role: "tabpanel" });
    const meeting = id => panel.findAllByType("a").find(link => new URL(link.props.href, "https://nxt5.test").searchParams.get("match") === id);
    expect(content(meeting("enemy-top"))).toContain("Notre victoire");
    expect(content(meeting("enemy-mid"))).toContain("Notre défaite");
    const kdaLine = id => content(meeting(id).findByProps({ className: "opponent-game-kda" }));
    expect(kdaLine("enemy-top")).toBe("K/D/A4 / 2 / 4");
    expect(kdaLine("enemy-unscored")).toBe("K/D/A—");
    expect(content(panel)).not.toMatch(/résultats? inconnus?/i);
    await click("Retour aux champions");
    await selectPlayed("Nos champions", "Gnar");
    expect(summary()["Notre WR"]).toEqual(["100 %", "1 V · 0 D"]);
    expect(summary()).not.toHaveProperty("Participation aux éliminations");
    expect(kdaLine("our-top")).toBe("K/D/A6 / 1 / 1");
  });

  it("lists repeated and one-off played champions with their correct denominator", async () => {
    const partialRepeat = ["Ornn", "Viego", "Ahri", "Jinx", "Nami"];
    await mount(collection({ opponentMatches: [
      game("first", "aegis", "2026-10-02"),
      game("second", "aegis", "2026-10-03", { enemyPicks: partialRepeat }),
      game("third", "aegis", "2026-10-04", { enemyPicks: ["Poppy", "Rell", "Syndra", "Xayah", "Pyke"] }),
    ] }), { opponentId: "aegis" });
    expect(tab("Bans").props["aria-selected"]).toBe(true);
    expect(campSection("Leurs champions")).toBeUndefined();
    await selectTab("Champions");
    const allPlayed = campSection("Leurs champions");
    expect(allPlayed.findAllByType("button").slice(0, 3).map(node => node.props["aria-label"])).toEqual([
      "Jinx · Voir les 2 parties avec ce champion", "Nami · Voir les 2 parties avec ce champion", "Viego · Voir les 2 parties avec ce champion",
    ]);
    expect(content(allPlayed)).toContain("Viego×2");
    expect(content(allPlayed)).toContain("Ahri×1");
    expect(content(allPlayed)).toContain("3/3 parties documentées");
    expect(renderer.root.findAllByType("details")).toHaveLength(0);
  });

  it("derives each leading observation from its own games and the correct side's bans", async () => {
    const matches = [
      game("first", "aegis", "2026-10-02"),
      game("second", "aegis", "2026-10-03", { enemyPicks: ["Ornn", "Viego", "Ahri", "Jinx", "Nami"] }),
      game("third", "aegis", "2026-10-04", { enemyPicks: ["Poppy", "Shen", "Lux", "Jinx", "Braum"] }),
      game("fourth", "aegis", "2026-10-05", { enemyPicks: ["Jax", "Udyr", "Syndra", "Xayah", "Pyke"] }),
      game("partial", "aegis", "2026-10-06", { enemyPicks: [], enemyPicksComplete: false }),
    ];
    const ourBans = ["Ashe", "Kindred", "Azir", "Twitch", "Karma"];
    const drafts = [
      { id: "one", matchId: "first", opponentId: "aegis", allySide: "blue", snapshot: {
        source: "drafter.lol", status: "completed", blueBans: ourBans, redBans: ["Zed", "Hwei", "Zoe", "Blitzcrank", "Gwen"],
      } },
      { id: "two", matchId: "second", opponentId: "aegis", allySide: "red", snapshot: {
        source: "drafter.lol", status: "completed", redBans: ourBans, blueBans: ["Zed", "Corki", "Samira", "Veigar", "Belveth"],
      } },
    ];
    await mount(collection({ opponentMatches: matches, drafts }), { opponentId: "aegis" });
    const theirBans = renderer.root.findByProps({ "data-camp": "enemy" });
    const ours = renderer.root.findByProps({ "data-camp": "ally" });
    expect(content(theirBans)).toContain("2/5 parties documentées");
    expect(content(theirBans)).toContain("Zed×2");
    expect(content(theirBans)).not.toContain("Ashe");
    expect(content(ours)).toContain("Ashe×2");
    expect(content(ours)).not.toContain("Zed");
    await selectTab("Champions");
    const played = content(campSection("Leurs champions"));
    expect(played).toContain("4/5 parties documentées");
    expect(played).toContain("Jinx×3");
    expect(played).toContain("Nami×2");
    await selectTab("Drafts");
    expect(renderer.root.findAllByProps({ className: "opponent-draft-row" })).toHaveLength(2);
    expect(renderer.root.findAllByProps({ "data-camp": "enemy" })).toHaveLength(0);
    expect(renderer.root.findAllByType("details")).toHaveLength(0);
  });

  it("keeps single sightings available in the played champions list", async () => {
    await mount(collection({ opponentMatches: [game("only", "aegis", "2026-10-02")] }), { opponentId: "aegis" });
    expect(content(renderer.root.findByProps({ "data-camp": "enemy" }))).toContain("Bans non renseignés.");
    expect(campSection("Leurs champions")).toBeUndefined();
    await selectTab("Champions");
    expect(playedButton("Leurs champions", "Jinx")).toBeDefined();
  });

  it("returns focus to the selected champion after closing its matches", async () => {
    const headingFocus = vi.fn();
    const trigger = { isConnected: true, focus: vi.fn(), scrollIntoView: vi.fn() };
    await mount(collection(), { opponentId: "aegis" }, { createNodeMock: node => node.type === "h3" ? { focus: headingFocus } : null });
    await selectTab("Champions");
    await selectPlayed("Leurs champions", "Jinx", 1, trigger);
    expect(headingFocus).toHaveBeenCalledWith({ preventScroll: true });
    await click("Retour aux champions");
    expect(trigger.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("preserves the champion selection across a background refresh without taking focus", async () => {
    const focus = vi.fn(), scrollIntoView = vi.fn();
    await mount(collection(), { opponentId: "aegis" }, { createNodeMock: () => ({ focus, scrollIntoView }) });
    await selectTab("Champions");
    await selectPlayed("Leurs champions", "Jinx");
    focus.mockClear(); scrollIntoView.mockClear();
    apiFetch.mockResolvedValueOnce(collection({ opponentMatches: [...games, game("a3", "aegis", "2026-10-22T18:00:00Z", { enemyPicks: otherPicks })] }));
    await update({ refreshRevision: 1 });
    expect(tab("Champions").props["aria-selected"]).toBe(true);
    expect(matchIds()).toEqual(["a1"]);
    expect(button("Retour aux champions")).toBeDefined();
    expect(focus).not.toHaveBeenCalled(); expect(scrollIntoView).not.toHaveBeenCalled();
    await click("Retour aux champions");
    await selectTab("Parties");
    expect(matchIds()).toEqual(["a3", "a2", "a1"]);
  });

  it("paginates the history independently by result", async () => {
    const matches = Array.from({ length: 24 }, (_, index) => game(`series-${index}`, "aegis", `2026-10-${String(index + 1).padStart(2, "0")}T18:00:00Z`, { result: index % 2 ? "Défaite" : "Victoire" }));
    await mount(collection({ opponentMatches: matches }), { opponentId: "aegis" });
    await selectTab("Parties");
    change("Résultat de notre équipe", "1");
    expect(button("Page précédente").props.disabled).toBe(true);
    expect(field("Résultat de notre équipe").props.value).toBe("1");
    change("Résultat de notre équipe", "all");
    const newest = matchIds();
    expect(newest).toHaveLength(5);
    expect(button("Page précédente").props.disabled).toBe(true);
    await click("Page suivante");
    expect(matchIds()).toHaveLength(5);
    expect(matchIds()[0]).not.toBe(newest[0]);
    await click("Page précédente");
    expect(matchIds()).toEqual(newest);
    await click("Page suivante");
    change("Résultat de notre équipe", "0");
    expect(button("Page précédente").props.disabled).toBe(true);
    const losses = [...matchIds()];
    await click("Page suivante");
    losses.push(...matchIds());
    await click("Page suivante");
    losses.push(...matchIds());
    expect(losses).toEqual(matches.filter((game) => game.result === "Défaite").reverse().map((game) => game.id));
    expect(button("Page suivante").props.disabled).toBe(true);
    expect(field("Résultat de notre équipe").props.value).toBe("0");
    expect(matchIds().every((id) => Number(id.split("-")[1]) % 2 === 1)).toBe(true);
  });

  it("filters and paginates the selected side’s matches for a played champion", async () => {
    const matches = Array.from({ length: 18 }, (_, index) => game(`round-${index}`, "aegis", `2026-10-${String(index + 1).padStart(2, "0")}`, {
      result: index % 2 ? "Défaite" : "Victoire",
      enemyPicks: index < 2 ? otherPicks : picks,
    }));
    await mount(collection({ opponentMatches: matches }), { opponentId: "aegis" });
    await selectTab("Champions");
    await selectPlayed("Leurs champions", "Jinx", 16);
    change("Résultat de notre équipe", "1");
    const detail = renderer.root.findAllByType("section").find(node => node.findAllByType("h3").some(
      heading => content(heading) === "Leurs champions · Jinx · Poste non renseigné") && node.findAllByType("a").length);
    const nextPage = () => detail.findAllByType("button").find(node => node.props["aria-label"] === "Page suivante");
    const wins = matchIds();
    expect(wins).toHaveLength(5);
    await act(async () => nextPage().props.onClick());
    wins.push(...matchIds());
    expect(wins).toEqual(["round-16", "round-14", "round-12", "round-10", "round-8", "round-6", "round-4", "round-2"]);
    expect(nextPage().props.disabled).toBe(true);
    change("Résultat de notre équipe", "0");
    expect(matchIds()).toEqual(["round-17", "round-15", "round-13", "round-11", "round-9"]);
  });

  it("keeps draft fallback and played champions separate and never filters by a ban", async () => {
    const draftGame = game("a3", "aegis", "2026-10-22T18:00:00Z", { enemyPicks: ["Jinx"], enemyPicksComplete: false });
    const draft = { id: "draft", matchId: "a3", opponentId: "aegis", allySide: "blue", snapshot: {
      source: "drafter.lol", sourceId: "series01", gameNumber: 1, status: "completed",
      redPicks: ["Kennen", "Maokai", "Anivia", "Yunara", "Jinx"],
      redBans: ["Zed", "Lux", "Poppy", "Thresh", "Diana"],
    } };
    await mount(collection({ opponentMatches: [...games, draftGame], drafts: [draft] }), { opponentId: "aegis" });
    expect(button("Zed · Voir la partie avec ce champion")).toBeUndefined();
    await selectTab("Champions");
    await selectPlayed("Leurs champions", "Jinx");
    expect(matchIds()).toEqual(["a1"]);
    await selectTab("Bans");
    expect(content(renderer.root.findByProps({ "data-camp": "enemy" }))).toContain("Zed×1");
    expect(button("Zed · Voir la partie avec ce ban")).toBeDefined();
    expect(button("Zed · Voir la partie avec ce champion")).toBeUndefined();
    await selectTab("Drafts");
    await click("Picks non confirmés");
    await click("Voir les parties avec Jinx");
    expect(matchIds()).toEqual(["a3"]);
    expect(content(history())).toContain("Picks non confirmés");
  });

  it("resets scouting search and champion selection after changing the active team", async () => {
    await mount();
    change("Rechercher une équipe", "aeg");
    await click("Aegis");
    await selectTab("Champions");
    await selectPlayed("Leurs champions", "Jinx");
    apiFetch.mockResolvedValueOnce(collection({ opponents: [opponents[0]], opponentMatches: [games[0]], drafts: [] }));
    await update({ selectedTeamId: "team-2" });
    expect(field("Rechercher une équipe").props.value).toBe("");
    await click("Zéphyr");
    expect(dossierName()).toBe("Zéphyr");
    await selectTab("Parties");
    expect(matchIds()).toEqual(["z1"]);
    expect(button("Retour aux champions")).toBeUndefined();
    expect(content(renderer.root)).not.toContain("Partie a1");
    expect(JSON.parse(apiFetch.mock.calls.at(-1)[1].body)).toMatchObject({ action: "list", teamId: "team-2" });
  });
});
